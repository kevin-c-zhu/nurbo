"use client";

// A spreadsheet-style CRM for the people the student is networking with. Every
// cell is editable in place and changes save automatically in this browser.
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  createRelationship,
  getRelationshipsSnapshot,
  getServerRelationshipsSnapshot,
  readRelationships,
  RELATIONSHIP_STATUSES,
  subscribeToRelationships,
  updateRelationships,
  type Relationship,
  type RelationshipField,
  type RelationshipStatus,
} from "../../lib/relationships";
import { relationshipsFromCsv, relationshipsToCsv } from "../../lib/relationships-csv";
import {
  AlertCircleIcon,
  ArrowUpDownIcon,
  CalendarIcon,
  ChevronDownIcon,
  DownloadIcon,
  FileIcon,
  PlusIcon,
  SearchIcon,
  SortIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from "../../components/icons";

const columns: {
  key: RelationshipField;
  label: string;
  kind: "text" | "status" | "date" | "notes";
  width: string;
}[] = [
  { key: "name", label: "Name", kind: "text", width: "w-34" },
  { key: "company", label: "Company", kind: "text", width: "w-32" },
  { key: "position", label: "Position", kind: "text", width: "w-34" },
  { key: "school", label: "School", kind: "text", width: "w-28" },
  { key: "contact", label: "Contact", kind: "text", width: "w-46" },
  { key: "status", label: "Status", kind: "status", width: "w-26" },
  { key: "lastContacted", label: "Last contacted", kind: "date", width: "w-28" },
  { key: "notes", label: "Notes", kind: "notes", width: "w-41" },
];

const statusStyles: Record<RelationshipStatus, { dot: string; text: string }> = {
  "": { dot: "", text: "text-foreground/35" },
  contacted: { dot: "bg-foreground/45", text: "text-foreground/75" },
  met: { dot: "bg-sky-300", text: "text-sky-300" },
  warm: { dot: "bg-amber-300", text: "text-amber-300" },
  strong: { dot: "bg-accent", text: "text-accent" },
  close: { dot: "bg-violet-300", text: "text-violet-300" },
};

// Higher is more connected; rows without a status rank below all of them.
function statusRank(status: RelationshipStatus): number {
  return RELATIONSHIP_STATUSES.findIndex((option) => option.value === status);
}

type SortOption = {
  label: string;
  compare: (a: Relationship, b: Relationship) => number;
};

// The choices in the Sort menu. To add one, add an entry here. The menu's
// Reverse button flips whatever order the list is in, so it works for all.
const sortOptions: SortOption[] = [
  // Closest connections first; rows without a status go last.
  { label: "Status", compare: (a, b) => statusRank(b.status) - statusRank(a.status) },
  // Most recent first. Dates are YYYY-MM-DD, so they sort as text, and rows
  // without a date ("") go last.
  { label: "Last contacted", compare: (a, b) => b.lastContacted.localeCompare(a.lastContacted) },
];

function isInOrder(rows: Relationship[], compare: SortOption["compare"]): boolean {
  return rows.every((row, index) => index === 0 || compare(rows[index - 1], row) <= 0);
}

const searchableFields: RelationshipField[] = [
  "name",
  "company",
  "position",
  "school",
  "contact",
  "notes",
];

type Search = {
  // What's typed in the box.
  input: string;
  // What was searched for when Enter was last pressed.
  query: string;
  // The rows that matched then, plus people added since, so rows don't vanish
  // while being edited. null shows everyone.
  shownIds: string[] | null;
};

const NO_SEARCH: Search = { input: "", query: "", shownIds: null };

// Kept outside the page so a search is still applied after visiting another
// page and coming back. A full reload clears it, like the Email page.
let savedSearch = NO_SEARCH;

function countPeople(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"}`;
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

// A CSV that's been read and is waiting for the student to choose whether to
// add it to their list or replace their list with it.
type PendingImport = { fileName: string; relationships: Relationship[] };

// The person just removed and where they were in the full list, so Undo can
// put them back in the same spot.
type RemovedRow = { row: Relationship; index: number };

// What the bar at the bottom of the screen says. Only the newest message
// shows. `removed` is set when it's about a removal, which adds an Undo button.
type BarMessage = { id: string; text: string; removed?: RemovedRow };

const BAR_MS = 8000;

function downloadFile(fileName: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Give the browser a moment to start the download before letting go of it.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Today as YYYY-MM-DD in the student's own time zone.
function todayStamp(): string {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

// Open/closed state for a dropdown menu. It closes when clicking anywhere
// outside it, or on Escape, which also puts focus back on its button.
function useDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) setIsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return { isOpen, setIsOpen, wrapperRef, buttonRef };
}

const menuClass =
  "absolute top-full right-0 z-10 mt-1.5 rounded-lg border border-foreground/15 bg-background p-1 shadow-lg shadow-black/40";

const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-foreground/10 focus-visible:bg-foreground/10 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40";

const cellClass =
  "border-r border-b border-foreground/10 p-0 align-top focus-within:bg-accent/[0.04] focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-accent/60";

const cellInputClass =
  "block w-full bg-transparent px-3 py-2 text-sm leading-6 text-foreground placeholder:text-foreground/30 focus:outline-none";

export default function RelationshipsPage() {
  const saved = useSyncExternalStore(
    subscribeToRelationships,
    getRelationshipsSnapshot,
    getServerRelationshipsSnapshot,
  );
  const rows = useMemo(() => (saved === null ? null : readRelationships(saved)), [saved]);
  // The row whose Name cell gets focus when it appears: a newly added person,
  // or one brought back with Undo.
  const [focusRowId, setFocusRowId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [barMessage, setBarMessage] = useState<BarMessage | null>(null);
  const [search, setSearch] = useState(() => savedSearch);

  useEffect(() => {
    savedSearch = search;
  }, [search]);

  const shownIds = search.shownIds;
  const visibleRows = useMemo(
    () => (rows && shownIds ? rows.filter((row) => shownIds.includes(row.id)) : rows),
    [rows, shownIds],
  );

  // Runs when Enter is pressed. An empty search shows everyone again.
  function runSearch() {
    const query = search.input.trim();
    if (!query) {
      setSearch(NO_SEARCH);
      return;
    }

    const needle = query.toLowerCase();
    const matches = (rows ?? []).filter((row) =>
      searchableFields.some((field) => row[field].toLowerCase().includes(needle)),
    );
    setSearch({ input: search.input, query, shownIds: matches.map((row) => row.id) });
  }

  // Returns whether the change was saved.
  function save(change: (current: Relationship[]) => Relationship[]): boolean {
    try {
      updateRelationships(change);
      setErrorMessage("");
      return true;
    } catch {
      setErrorMessage("Could not save your changes in this browser.");
      return false;
    }
  }

  // Exports only the people on screen, so a search can export a group.
  function exportCsv() {
    if (!visibleRows || visibleRows.length === 0) return;
    downloadFile(
      `jetwork-relationships-${todayStamp()}.csv`,
      relationshipsToCsv(visibleRows),
      "text/csv;charset=utf-8",
    );
  }

  async function importCsv(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      setErrorMessage("That file is too big. CSV files up to 5 MB can be imported.");
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      setErrorMessage("Couldn't read that file. Please try again.");
      return;
    }

    const result = relationshipsFromCsv(text);
    if ("error" in result) {
      setErrorMessage(result.error);
      return;
    }

    setErrorMessage("");
    const pending = { fileName: file.name, relationships: result.relationships };
    // With nobody in the list yet, there's nothing to ask about.
    if (!rows || rows.length === 0) finishImport(pending, "add");
    else setPendingImport(pending);
  }

  function finishImport({ fileName, relationships }: PendingImport, mode: "add" | "replace") {
    setPendingImport(null);
    // Clear any search so the imported people can be seen.
    setSearch(NO_SEARCH);
    const didSave = save((current) =>
      mode === "add" ? [...current, ...relationships] : relationships,
    );
    if (didSave) {
      const people = countPeople(relationships.length);
      // Replaces any Undo bar, so a removed person can't be put back into a
      // list that's since been replaced.
      setBarMessage({
        id: crypto.randomUUID(),
        text:
          mode === "add"
            ? `Appended the ${people} from ${fileName}.`
            : `Replaced your list with the ${people} from ${fileName}.`,
      });
    }
  }

  function addRow() {
    const row = createRelationship();
    setFocusRowId(row.id);
    showDuringSearch(row.id);
    save((current) => [...current, row]);
  }

  // Keeps a person on screen while a search is applied, even if they don't
  // match it.
  function showDuringSearch(id: string) {
    setSearch((current) =>
      current.shownIds && !current.shownIds.includes(id)
        ? { ...current, shownIds: [...current.shownIds, id] }
        : current,
    );
  }

  function updateRow(id: string, field: RelationshipField, value: string) {
    save((current) => current.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  }

  // Sort and Reverse only reorder the rows on screen (everyone, when there's no
  // search). They go back into the same positions, so rows hidden by a search
  // stay exactly where they were.
  function reorderOnScreen(reorder: (rows: Relationship[]) => Relationship[]) {
    save((current) => {
      if (!shownIds) return reorder(current);
      const isOnScreen = (row: Relationship) => shownIds.includes(row.id);
      const reordered = reorder(current.filter(isOnScreen));
      let next = 0;
      return current.map((row) => (isOnScreen(row) ? reordered[next++] : row));
    });
  }

  // Like sorting in a spreadsheet: reorders the rows once, and rows that
  // compare equal keep their order. If they're already in the opposite order
  // (e.g. after Reverse), that direction is kept so they don't flip.
  function sortRows(option: SortOption) {
    const reversed: SortOption["compare"] = (a, b) => option.compare(b, a);
    reorderOnScreen((rows) => {
      const keepReversed = !isInOrder(rows, option.compare) && isInOrder(rows, reversed);
      return rows.toSorted(keepReversed ? reversed : option.compare);
    });
  }

  function reverseRows() {
    reorderOnScreen((rows) => rows.toReversed());
  }

  // Removes right away, with an Undo bar instead of an "Are you sure?" popup.
  // Only the latest removal can be undone. Blank rows don't get the bar, since
  // there's nothing in them to lose.
  function removeRow(row: Relationship) {
    const index = rows?.findIndex((item) => item.id === row.id) ?? -1;
    const didSave = save((current) => current.filter((item) => item.id !== row.id));
    if (!didSave) return;

    const hasContent = columns.some(({ key }) => row[key]);
    if (hasContent && index !== -1) {
      setBarMessage({
        id: crypto.randomUUID(),
        text: `Removed ${row.name.trim() || "an unnamed person"}.`,
        removed: { row, index },
      });
    }
  }

  function undoRemove() {
    const removed = barMessage?.removed;
    if (!removed) return;
    const { row, index } = removed;
    const didSave = save((current) =>
      current.some((item) => item.id === row.id)
        ? current
        : current.toSpliced(Math.min(index, current.length), 0, row),
    );
    if (!didSave) return;

    setBarMessage(null);
    showDuringSearch(row.id);
    setFocusRowId(row.id);
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-6 py-10 md:px-10 md:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-accent">Relationships</h1>
          <p className="mt-1.5 text-sm text-foreground/60">
            Keep track of who you&apos;re networking with.
          </p>
        </div>
        <div className="flex items-center gap-4">
          {rows && visibleRows && rows.length > 0 ? (
            <p className="text-sm text-foreground/60 tabular-nums">
              {shownIds ? `${visibleRows.length} of ` : ""}
              {countPeople(rows.length)}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <FileMenu
              exportCount={visibleRows?.length ?? 0}
              isFiltered={Boolean(shownIds)}
              onImport={(file) => void importCsv(file)}
              onExport={exportCsv}
            />
            <button type="button" onClick={addRow} className="btn btn-primary">
              <PlusIcon />
              Add person
            </button>
          </div>
        </div>
      </header>

      {pendingImport ? (
        <ImportDialog
          pending={pendingImport}
          onAdd={() => finishImport(pendingImport, "add")}
          onReplace={() => finishImport(pendingImport, "replace")}
          onCancel={() => setPendingImport(null)}
        />
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-6 flex gap-2.5 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-400"
        >
          <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
          <p>{errorMessage}</p>
        </div>
      ) : null}

      <div className="mt-8 flex items-center justify-between gap-3">
        <SearchBox
          value={search.input}
          canClear={Boolean(search.input || shownIds)}
          onChange={(input) => setSearch((current) => ({ ...current, input }))}
          onSearch={runSearch}
          onClear={() => setSearch(NO_SEARCH)}
        />
        <SortMenu disabled={!rows || rows.length < 2} onSort={sortRows} onReverse={reverseRows} />
      </div>

      <div className="card mt-3 overflow-hidden">
        {/* relative keeps the sr-only header label inside this scroll box. */}
        <div className="relative overflow-x-auto">
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              {columns.map(({ key, width }) => (
                <col key={key} className={width} />
              ))}
              <col className="w-10" />
            </colgroup>
            <thead>
              <tr className="bg-foreground/[0.04]">
                {columns.map(({ key, label }) => (
                  <th
                    key={key}
                    scope="col"
                    className="border-r border-b border-foreground/10 px-3 py-2.5 text-left text-xs font-medium text-foreground/60"
                  >
                    {label}
                  </th>
                ))}
                <th scope="col" className="border-b border-foreground/10">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRows?.map((row, index) => (
                <tr key={row.id} className="transition-colors hover:bg-foreground/[0.02]">
                  {columns.map((column) => (
                    <td key={column.key} className={cellClass}>
                      <Cell
                        row={row}
                        column={column}
                        label={`${column.label}, ${row.name || `row ${index + 1}`}`}
                        autoFocus={column.key === "name" && row.id === focusRowId}
                        onChange={(value) => updateRow(row.id, column.key, value)}
                      />
                    </td>
                  ))}
                  <td className="border-b border-foreground/10 p-0 align-top">
                    <button
                      type="button"
                      onClick={() => removeRow(row)}
                      aria-label={`Remove ${row.name || `row ${index + 1}`}`}
                      className="flex h-10 w-full items-center justify-center text-foreground/35 transition-colors hover:text-red-400 focus-visible:text-red-400 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                    >
                      <TrashIcon />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {rows && rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold">No relationships yet</p>
            <p className="field-hint">
              Add the people you&apos;ve reached out to, or plan to, and track how each connection
              is going.
            </p>
          </div>
        ) : rows && visibleRows?.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold">No matches for &ldquo;{search.query}&rdquo;</p>
            <p className="field-hint">Try a different search, or clear it to see everyone.</p>
          </div>
        ) : null}
      </div>

      {barMessage ? (
        <MessageBar
          // A new key restarts the countdown for each new message.
          key={barMessage.id}
          message={barMessage.text}
          onUndo={barMessage.removed ? undoRemove : undefined}
          onDismiss={() => setBarMessage(null)}
        />
      ) : null}
    </main>
  );
}

// Floats at the bottom of the screen, centered over the page (beside the
// sidebar on wide screens). It goes away after 8 seconds; while the mouse is
// over it or it has focus, it waits, and the 8 seconds start over after.
// The Undo button shows only when there's something to undo.
function MessageBar({
  message,
  onUndo,
  onDismiss,
}: {
  message: string;
  onUndo?: () => void;
  onDismiss: () => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const isPaused = isHovered || hasFocus;
  // Reads the latest onDismiss without restarting the countdown on every render.
  const dismiss = useEffectEvent(onDismiss);

  useEffect(() => {
    if (isPaused) return;
    const timer = setTimeout(() => dismiss(), BAR_MS);
    return () => clearTimeout(timer);
  }, [isPaused]);

  return (
    <div
      role="status"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setHasFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false);
      }}
      className="fixed bottom-6 left-1/2 z-20 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 rounded-lg border border-foreground/15 bg-background py-1.5 pr-1.5 pl-4 text-sm shadow-lg shadow-black/40 transition-[opacity,translate] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none md:left-[calc(50%+7.5rem)] md:max-w-[calc(100vw-17rem)]"
    >
      {/* Wraps instead of cutting off, so long file names stay readable. */}
      <p className="min-w-0 py-1 pr-2 wrap-anywhere">{message}</p>
      {onUndo ? (
        <button
          type="button"
          onClick={onUndo}
          className="shrink-0 rounded-md px-2.5 py-1 font-medium text-accent transition-colors hover:bg-accent/10 focus-visible:bg-accent/10 focus-visible:outline-none"
        >
          Undo
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-foreground/50 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:bg-foreground/10 focus-visible:text-foreground focus-visible:outline-none"
      >
        <XIcon className="size-3.5" />
      </button>
    </div>
  );
}

function SearchBox({
  value,
  canClear,
  onChange,
  onSearch,
  onClear,
}: {
  value: string;
  canClear: boolean;
  onChange: (value: string) => void;
  onSearch: () => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
      className="relative w-full max-w-64"
    >
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-foreground/40" />
      <input
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        aria-label="Search relationships"
        placeholder="Search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="input py-1.5 pr-8 pl-8 leading-4"
      />
      {canClear ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onClear();
            inputRef.current?.focus();
          }}
          className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-foreground/50 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
        >
          <XIcon className="size-3.5" />
        </button>
      ) : null}
    </form>
  );
}

function SortMenu({
  disabled,
  onSort,
  onReverse,
}: {
  disabled: boolean;
  onSort: (option: SortOption) => void;
  onReverse: () => void;
}) {
  // Sorting leaves the menu open so the table can be watched as it changes.
  const { isOpen, setIsOpen, wrapperRef, buttonRef } = useDropdown();

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        disabled={disabled}
        aria-expanded={isOpen}
        aria-controls="sort-options"
        className="btn btn-secondary px-3 py-1.5 text-xs"
      >
        <SortIcon className="size-3.5" />
        Sort
        <ChevronDownIcon
          className={`size-3.5 text-foreground/50 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen ? (
        <div id="sort-options" className={`${menuClass} w-48`}>
          <div className="flex items-center justify-between gap-2 pt-0.5 pb-1 pl-2.5">
            <p className="text-xs font-medium text-foreground/50">Sort by</p>
            {/* Flips the list's current order. */}
            <button
              type="button"
              onClick={onReverse}
              aria-label="Reverse the order"
              title="Reverse"
              className="flex size-7 items-center justify-center rounded-md text-foreground/60 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:bg-foreground/10 focus-visible:text-foreground focus-visible:outline-none"
            >
              <ArrowUpDownIcon className="size-3.5" />
            </button>
          </div>
          <ul>
            {sortOptions.map((option, index) => (
              <li key={option.label}>
                <button
                  type="button"
                  autoFocus={index === 0}
                  aria-label={`Sort by ${option.label.toLowerCase()}`}
                  onClick={() => onSort(option)}
                  className="block w-full rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-foreground/10 focus-visible:bg-foreground/10 focus-visible:outline-none"
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function FileMenu({
  exportCount,
  isFiltered,
  onImport,
  onExport,
}: {
  exportCount: number;
  isFiltered: boolean;
  onImport: (file: File) => void;
  onExport: () => void;
}) {
  const { isOpen, setIsOpen, wrapperRef, buttonRef } = useDropdown();
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls="file-options"
        className="btn btn-secondary py-[7px]"
      >
        <FileIcon />
        File
        <ChevronDownIcon
          className={`size-3.5 text-foreground/50 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Clear the picker so choosing the same file again still works.
          event.target.value = "";
          if (file) onImport(file);
        }}
      />

      {isOpen ? (
        <div id="file-options" className={`${menuClass} w-52`}>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setIsOpen(false);
              fileInputRef.current?.click();
            }}
            className={menuItemClass}
          >
            <UploadIcon className="size-4 text-foreground/60" />
            Import CSV
          </button>
          <button
            type="button"
            disabled={exportCount === 0}
            onClick={() => {
              setIsOpen(false);
              onExport();
            }}
            className={menuItemClass}
          >
            <DownloadIcon className="size-4 text-foreground/60" />
            Export CSV
            {isFiltered ? (
              <span className="ml-auto text-xs text-foreground/50 tabular-nums">
                {exportCount} shown
              </span>
            ) : null}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ImportDialog({
  pending,
  onAdd,
  onReplace,
  onCancel,
}: {
  pending: PendingImport;
  onAdd: () => void;
  onReplace: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const count = pending.relationships.length;

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      // Fires on Escape.
      onClose={onCancel}
      aria-labelledby="import-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-foreground/15 bg-background p-6 text-foreground shadow-2xl shadow-black/50 backdrop:bg-black/60"
    >
      <h2 id="import-title" className="text-base font-semibold wrap-anywhere">
        {pending.fileName}
      </h2>
      <p className="mt-1.5 text-sm text-foreground/60">
        Append {count === 1 ? "this person" : `these ${count} people`} to your list, or replace
        your current list with them?
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="btn px-3 text-foreground/70 hover:text-foreground"
        >
          Cancel
        </button>
        <button type="button" onClick={onReplace} className="btn btn-secondary py-[7px]">
          Replace
        </button>
        <button type="button" autoFocus onClick={onAdd} className="btn btn-primary">
          Append
        </button>
      </div>
    </dialog>
  );
}

type CellProps = {
  row: Relationship;
  column: (typeof columns)[number];
  label: string;
  autoFocus: boolean;
  onChange: (value: string) => void;
};

function Cell({ row, column, label, autoFocus, onChange }: CellProps) {
  const value = row[column.key];

  if (column.kind === "status") {
    const style = statusStyles[row.status];
    return (
      <div className="relative flex items-center">
        {style.dot ? (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-3 size-2 rounded-full ${style.dot}`}
          />
        ) : null}
        <select
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${cellInputClass} cursor-pointer appearance-none pr-7 ${style.dot ? "pl-7" : ""} ${style.text}`}
        >
          <option value="">—</option>
          {RELATIONSHIP_STATUSES.map((status) => (
            <option key={status.value} value={status.value}>
              {status.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-2 size-3.5 text-foreground/40" />
      </div>
    );
  }

  if (column.kind === "date") {
    return <DateCell value={value} label={label} onChange={onChange} />;
  }

  if (column.kind === "notes") {
    return (
      <textarea
        aria-label={label}
        rows={1}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${cellInputClass} field-sizing-content resize-none`}
      />
    );
  }

  return (
    <input
      aria-label={label}
      type="text"
      autoFocus={autoFocus}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cellInputClass}
    />
  );
}

// "2026-11-02" → "11/02/26"
function formatShortDate(value: string): string {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${month}/${day}/${year.slice(-2)}` : value;
}

function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // Not every browser allows this; the input can still be typed into.
  }
}

// Browsers always show date inputs as mm/dd/yyyy, which is too wide for this
// table. So the real date input sits invisibly on top (it still handles
// clicking, typing and the picker), and the date shows underneath as mm/dd/yy.
function DateCell({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className={`flex items-center justify-between gap-1.5 px-3 py-2 text-sm leading-6 tabular-nums ${
          value ? "text-foreground" : "text-foreground/35"
        }`}
      >
        {value ? formatShortDate(value) : "mm/dd/yy"}
        <CalendarIcon className="size-3.5 shrink-0 text-foreground/40" />
      </div>
      <input
        type="date"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onClick={(event) => openPicker(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openPicker(event.currentTarget);
          }
        }}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </div>
  );
}
