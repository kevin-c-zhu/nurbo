"use client";

// A spreadsheet-style CRM for the people the student is networking with. Every
// cell is editable in place and changes save to the student's account
// automatically (see app/account-data-provider.tsx).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  createRelationship,
  RELATIONSHIP_STATUSES,
  relationshipFlag,
  todayStamp,
  type Relationship,
  type RelationshipField,
  type RelationshipFlag,
  type RelationshipStatus,
} from "../../../lib/relationships";
import { hasFlags } from "../../../lib/flag-settings";
import { relationshipsFromCsv, relationshipsToCsv } from "../../../lib/relationships-csv";
import { useMessageBar } from "../../../components/message-bar";
import { useAccountData } from "../../account-data-provider";
import { ALL, latestPageSize, PAGE_SIZES, savePageSize } from "./page-size";
import {
  ArrowUpDownIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileIcon,
  FlagIcon,
  PlusIcon,
  SearchIcon,
  SortIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from "../../../components/icons";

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
  // A hollow dot: picked, but not emailed yet.
  target: { dot: "border border-foreground/50", text: "text-foreground/60" },
  contacted: { dot: "bg-foreground/45", text: "text-foreground/75" },
  met: { dot: "bg-status-met-dot", text: "text-status-met" },
  warm: { dot: "bg-status-warm-dot", text: "text-status-warm" },
  strong: { dot: "bg-status-strong-dot", text: "text-status-strong" },
  close: { dot: "bg-status-close-dot", text: "text-status-close" },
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

// Kept outside the page so a search, and the Flagged filter, are still applied
// after visiting another page and coming back. A full reload clears them, like
// the Email page.
let savedSearch = NO_SEARCH;
let savedFlaggedIds: string[] | null = null;

// Whether a row passes the search and the Flagged filter. Each is a list of
// the rows it showed when applied, or null when it's off.
function isShown(row: Relationship, shownIds: string[] | null, flaggedIds: string[] | null) {
  return (!shownIds || shownIds.includes(row.id)) && (!flaggedIds || flaggedIds.includes(row.id));
}

function countPeople(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"}`;
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

// A CSV that's been read and is waiting for the student to choose whether to
// add it to their list or replace their list with it.
type PendingImport = { fileName: string; relationships: Relationship[] };

function downloadFile(fileName: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Give the browser a moment to start the download before letting go of it.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  "absolute top-full right-0 z-10 mt-1.5 rounded-lg border border-foreground/15 bg-background p-1 shadow-lg shadow-black/40 light:shadow-black/10";

const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-foreground/10 focus-visible:bg-foreground/10 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40";

const cellClass =
  "border-r border-b border-foreground/10 p-0 align-top focus-within:bg-accent/[0.04] focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-accent/60";

const cellInputClass =
  "block w-full bg-transparent px-3 py-2 text-sm leading-6 text-foreground placeholder:text-foreground/30 focus:outline-none";

// Checks the date again when the student comes back to the tab, so a page left
// open overnight moves on to the new day.
function subscribeToDayChanges(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

// Today as YYYY-MM-DD where the student is, for the flags. The server's date
// for them (from page.tsx) is used until the page runs in the browser, so the
// flags in the first paint are the ones the browser shows.
function useToday(serverToday: string): string {
  return useSyncExternalStore(subscribeToDayChanges, todayStamp, () => serverToday);
}

// page.tsx reads the saved page size from its cookie, and the student's date,
// on the server.
export default function Relationships({
  initialPageSize,
  serverToday,
}: {
  initialPageSize: number;
  serverToday: string;
}) {
  const { relationships: rows, updateRelationships, flagSettings } = useAccountData();
  const today = useToday(serverToday);
  // The row's flag today, with the student's settings from the Settings page.
  const flagOf = (row: Relationship) => relationshipFlag(row, today, flagSettings);
  // The row whose Name cell gets focus when it appears: a newly added person,
  // or one brought back with Undo.
  const [focusRowId, setFocusRowId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const { showMessage, showError, hideMessage, hideError } = useMessageBar();
  const [search, setSearch] = useState(() => savedSearch);
  // The Flagged filter: the people who were flagged when it was turned on, plus
  // people added since, or null when it's off. Like a search, it keeps the
  // list it showed, so someone whose status or date is changed while it's on
  // doesn't vanish mid-edit. Dismissing a flag does take them off it (see
  // dismissFlag). With both kinds of flag turned off in Settings there's
  // nothing to filter by, so it's off too, and its button is gone.
  const [flaggedFilter, setFlaggedIds] = useState(() => savedFlaggedIds);
  const flagsOn = hasFlags(flagSettings);
  const flaggedIds = flagsOn ? flaggedFilter : null;

  useEffect(() => {
    savedSearch = search;
  }, [search]);

  useEffect(() => {
    savedFlaggedIds = flaggedIds;
  }, [flaggedIds]);

  const shownIds = search.shownIds;
  const isFiltered = Boolean(shownIds || flaggedIds);
  const visibleRows = useMemo(
    () => rows.filter((row) => isShown(row, shownIds, flaggedIds)),
    [rows, shownIds, flaggedIds],
  );
  // Everyone flagged right now, on every page, whatever is shown.
  const flaggedCount = rows.filter((row) => flagOf(row)).length;

  // The table shows one page of visibleRows.
  const [pageSize, setPageSize] = useState(() => latestPageSize() ?? initialPageSize);
  // Counted from 0. It can be past the last page after people are removed, so
  // it's capped here. While a person who was just added or put back is waiting
  // for their Name cell to be focused, their page shows instead.
  const [page, setPage] = useState(0);
  const pageCount = pageSize === ALL ? 1 : Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const focusIndex = focusRowId ? visibleRows.findIndex((row) => row.id === focusRowId) : -1;
  const currentPage = focusIndex === -1 ? Math.min(page, pageCount - 1) : pageOf(focusIndex);
  const pageStart = currentPage * pageSize;
  const pageRows =
    pageSize === ALL ? visibleRows : visibleRows.slice(pageStart, pageStart + pageSize);

  // The page the person at this position in visibleRows is on.
  function pageOf(index: number, size = pageSize): number {
    return size === ALL ? 0 : Math.floor(index / size);
  }

  // Also stops waiting to focus a new person's Name cell, so their row doesn't
  // take the focus when it comes back on screen later.
  function goToPage(next: number) {
    setPage(next);
    setFocusRowId(null);
  }

  // Keeps the first person on the page in view.
  function changePageSize(size: number) {
    savePageSize(size);
    setPageSize(size);
    goToPage(pageOf(pageStart, size));
  }

  // Runs when Enter is pressed. An empty search shows everyone again.
  function runSearch() {
    goToPage(0);
    const query = search.input.trim();
    if (!query) {
      setSearch(NO_SEARCH);
      return;
    }

    const needle = query.toLowerCase();
    const matches = rows.filter((row) =>
      searchableFields.some((field) => row[field].toLowerCase().includes(needle)),
    );
    setSearch({ input: search.input, query, shownIds: matches.map((row) => row.id) });
  }

  // Typing changes only the box, so the last results stay until Enter. Emptying
  // the box shows everyone right away, since there's no search left to run.
  function editSearch(input: string) {
    if (input.trim()) {
      setSearch((current) => ({ ...current, input }));
    } else {
      if (shownIds) goToPage(0);
      setSearch({ ...NO_SEARCH, input });
    }
  }

  function clearSearch() {
    goToPage(0);
    setSearch(NO_SEARCH);
  }

  // Shows only the people flagged now, or everyone again. It combines with a
  // search, which then only finds flagged people.
  function toggleFlagged() {
    goToPage(0);
    setFlaggedIds(flaggedIds ? null : rows.filter((row) => flagOf(row)).map((row) => row.id));
  }

  // Exports everyone the search and the Flagged filter show, on every page, so
  // they can export a group.
  function exportCsv() {
    if (visibleRows.length === 0) return;
    downloadFile(
      `nurbo-relationships-${todayStamp()}.csv`,
      relationshipsToCsv(visibleRows),
      "text/csv;charset=utf-8",
    );
  }

  async function importCsv(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      showError("That file is too big. CSV files up to 5 MB can be imported.");
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      showError("Couldn't read that file. Please try again.");
      return;
    }

    const result = relationshipsFromCsv(text);
    if ("error" in result) {
      showError(result.error);
      return;
    }

    hideError();
    const pending = { fileName: file.name, relationships: result.relationships };
    // With nobody in the list yet, there's nothing to ask about.
    if (rows.length === 0) finishImport(pending, "add");
    else setPendingImport(pending);
  }

  function finishImport({ fileName, relationships }: PendingImport, mode: "add" | "replace") {
    setPendingImport(null);
    // Clear any search or filter and show the first imported person's page, so
    // the imported people can be seen.
    setSearch(NO_SEARCH);
    setFlaggedIds(null);
    goToPage(mode === "add" ? pageOf(rows.length) : 0);
    updateRelationships((current) =>
      mode === "add" ? [...current, ...relationships] : relationships,
    );
    const people = countPeople(relationships.length);
    // Replaces any Undo bar, so a removed person can't be put back into a
    // list that's since been replaced.
    showMessage(
      mode === "add"
        ? `Appended the ${people} from ${fileName}.`
        : `Replaced your list with the ${people} from ${fileName}.`,
    );
  }

  // The new person goes at the end, so their page is the last one. The page
  // is set too, so it stays there if they're removed.
  function addRow() {
    const row = createRelationship();
    setPage(pageOf(visibleRows.length));
    setFocusRowId(row.id);
    keepShown(row.id);
    updateRelationships((current) => [...current, row]);
  }

  // Keeps a person on screen while a search or the Flagged filter is applied,
  // even if they don't match it.
  function keepShown(id: string) {
    setSearch((current) =>
      current.shownIds && !current.shownIds.includes(id)
        ? { ...current, shownIds: [...current.shownIds, id] }
        : current,
    );
    setFlaggedIds((current) => (current && !current.includes(id) ? [...current, id] : current));
  }

  function updateRow(id: string, field: RelationshipField, value: string) {
    updateRelationships((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  // Sort and Reverse only reorder the people the search and the Flagged filter
  // show, on every page (everyone, when neither is on). They go back into the
  // same positions, so hidden rows stay exactly where they were. Like sorting
  // in a spreadsheet, the table stays on the same page, even if it was showing
  // a new person's page: it doesn't follow them to where they're sorted.
  function reorderShown(reorder: (rows: Relationship[]) => Relationship[]) {
    goToPage(currentPage);
    updateRelationships((current) => {
      if (!isFiltered) return reorder(current);
      const shown = (row: Relationship) => isShown(row, shownIds, flaggedIds);
      const reordered = reorder(current.filter(shown));
      let next = 0;
      return current.map((row) => (shown(row) ? reordered[next++] : row));
    });
  }

  // Like sorting in a spreadsheet: reorders the rows once, and rows that
  // compare equal keep their order. If they're already in the opposite order
  // (e.g. after Reverse), that direction is kept so they don't flip.
  function sortRows(option: SortOption) {
    const reversed: SortOption["compare"] = (a, b) => option.compare(b, a);
    reorderShown((rows) => {
      const keepReversed = !isInOrder(rows, option.compare) && isInOrder(rows, reversed);
      return rows.toSorted(keepReversed ? reversed : option.compare);
    });
  }

  function reverseRows() {
    reorderShown((rows) => rows.toReversed());
  }

  // Removes right away, with an Undo bar instead of an "Are you sure?" popup.
  // Only the latest removal can be undone. Blank rows don't get the bar, since
  // there's nothing in them to lose.
  function removeRow(row: Relationship) {
    const index = rows.findIndex((item) => item.id === row.id);
    // Stays on this page, even if it was showing a new person's page.
    goToPage(currentPage);
    updateRelationships((current) => current.filter((item) => item.id !== row.id));

    const hasContent = columns.some(({ key }) => row[key]);
    if (hasContent && index !== -1) {
      showMessage(`Removed ${row.name.trim() || "an unnamed person"}.`, {
        label: "Undo",
        onClick: () => undoRemove(row, index),
      });
    }
  }

  // Puts the person back in the same spot in the full list.
  function undoRemove(row: Relationship, index: number) {
    updateRelationships((current) =>
      current.some((item) => item.id === row.id)
        ? current
        : current.toSpliced(Math.min(index, current.length), 0, row),
    );
    hideMessage();
    keepShown(row.id);
    setFocusRowId(row.id);
  }

  // Hides the flag until Last contacted changes (see relationshipFlag), with an
  // Undo bar, since the flag is small and easy to click by mistake. With the
  // Flagged filter on, the person also leaves the list, like a finished task,
  // and Undo brings them back.
  function dismissFlag(row: Relationship) {
    const previous = row.flagDismissedFor;
    updateRow(row.id, "flagDismissedFor", row.lastContacted);
    if (flaggedIds) {
      // Stays on this page, even if it was showing a new person's page.
      goToPage(currentPage);
      setFlaggedIds((current) => current && current.filter((id) => id !== row.id));
    }
    showMessage(`Dismissed the flag for ${row.name.trim() || "an unnamed person"}.`, {
      label: "Undo",
      onClick: () => {
        updateRow(row.id, "flagDismissedFor", previous);
        keepShown(row.id);
        hideMessage();
      },
    });
  }

  return (
    <main className="page">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-accent">Relationships</h1>
          <p className="mt-1.5 text-sm text-foreground/60">
            Keep track of who you&apos;re networking with.
          </p>
        </div>
        <div className="flex items-center gap-4">
          {rows.length > 0 ? (
            <p className="text-sm text-foreground/60 tabular-nums">
              {isFiltered ? `${visibleRows.length} of ` : ""}
              {countPeople(rows.length)}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <FileMenu
              exportCount={visibleRows.length}
              isFiltered={isFiltered}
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

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <SearchBox
          value={search.input}
          canClear={Boolean(search.input || shownIds)}
          onChange={editSearch}
          onSearch={runSearch}
          onClear={clearSearch}
        />
        <SortMenu disabled={rows.length < 2} onSort={sortRows} onReverse={reverseRows} />
        {flagsOn ? (
          <FlaggedToggle isOn={Boolean(flaggedIds)} count={flaggedCount} onToggle={toggleFlagged} />
        ) : null}
        {rows.length > 0 ? (
          <div className="ml-auto">
            <Pagination
              pageSize={pageSize}
              start={pageStart}
              end={pageStart + pageRows.length}
              total={visibleRows.length}
              onPageSize={changePageSize}
              onPrevious={() => goToPage(currentPage - 1)}
              onNext={() => goToPage(currentPage + 1)}
            />
          </div>
        ) : null}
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
              {pageRows.map((row, index) => {
                const person = row.name || `row ${pageStart + index + 1}`;
                const flag = flagOf(row);
                return (
                  <tr key={row.id} className="transition-colors hover:bg-foreground/[0.02]">
                    {columns.map((column) => (
                      <td key={column.key} className={cellClass}>
                        <Cell
                          row={row}
                          column={column}
                          person={person}
                          autoFocus={column.key === "name" && row.id === focusRowId}
                          flag={flag}
                          onChange={(value) => updateRow(row.id, column.key, value)}
                          onDismissFlag={() => dismissFlag(row)}
                        />
                      </td>
                    ))}
                    <td className="border-b border-foreground/10 p-0 align-top">
                      <button
                        type="button"
                        onClick={() => removeRow(row)}
                        aria-label={`Remove ${person}`}
                        className="flex h-10 w-full items-center justify-center text-foreground/35 transition-colors hover:text-danger focus-visible:text-danger focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                      >
                        <TrashIcon />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold">No relationships yet</p>
            <p className="field-hint">
              Add the people you&apos;ve reached out to, or plan to, and track how each connection
              is going.
            </p>
          </div>
        ) : visibleRows.length === 0 && shownIds ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold">
              {`${flaggedIds ? "No flagged people match" : "No matches for"} “${search.query}”`}
            </p>
            <p className="field-hint">
              {flaggedIds
                ? "Try a different search, or clear it to see everyone flagged."
                : "Try a different search, or clear it to see everyone."}
            </p>
          </div>
        ) : visibleRows.length === 0 ? (
          // Everyone the Flagged filter showed has been dismissed or removed.
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold">No flagged people left</p>
            <p className="field-hint">Turn off Flagged to see everyone.</p>
          </div>
        ) : null}
      </div>
    </main>
  );
}

// The page controls, above the table. Under it they'd move with every click,
// since a row grows as tall as its notes and so pages differ in height. They
// show even when everyone fits on one page, with both arrows turned off, so
// they don't come and go as people are added.
function Pagination({
  pageSize,
  start,
  end,
  total,
  onPageSize,
  onPrevious,
  onNext,
}: {
  pageSize: number;
  // The positions of the first person on the page and one past the last.
  start: number;
  end: number;
  total: number;
  onPageSize: (size: number) => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center gap-4 text-xs text-foreground/60">
      <label className="flex items-center gap-2">
        Rows per page
        <span className="relative flex items-center">
          <select
            value={pageSize}
            onChange={(event) => onPageSize(Number(event.target.value))}
            className="cursor-pointer appearance-none rounded-lg border border-foreground/25 bg-transparent py-1.5 pr-7 pl-2.5 text-xs leading-4 text-foreground tabular-nums transition-colors hover:border-foreground/40 hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size === ALL ? "All" : size}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute right-2 size-3.5 text-foreground/50" />
        </span>
      </label>
      {/* Read out when the page changes. */}
      <p aria-live="polite" className="tabular-nums">
        {total === 0 ? "0 of 0" : `${start + 1}–${end} of ${total}`}
      </p>
      <div className="flex items-center">
        <button
          type="button"
          onClick={onPrevious}
          disabled={start === 0}
          aria-label="Previous page"
          className={pageButtonClass}
        >
          <ChevronLeftIcon className="size-4" />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={end >= total}
          aria-label="Next page"
          className={pageButtonClass}
        >
          <ChevronRightIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}

const pageButtonClass =
  "flex size-7.5 items-center justify-center rounded-lg text-foreground/70 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-40";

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
      // On phones it gets the first line, so Sort and Flagged share the next.
      className="relative max-w-64 min-w-0 flex-1 basis-48 max-sm:max-w-none max-sm:basis-full"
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

// Shows only flagged people. Its count is everyone flagged, so flags on other
// pages aren't missed while it's off. With no one flagged it stays, turned off,
// rather than coming and going; once on, it can always be turned off.
function FlaggedToggle({
  isOn,
  count,
  onToggle,
}: {
  isOn: boolean;
  count: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!isOn && count === 0}
      aria-pressed={isOn}
      title={isOn ? "Show everyone" : "Show only flagged people"}
      className={`btn btn-secondary px-3 py-1.5 text-xs ${
        isOn ? "border-flag/50 bg-flag/10 text-flag hover:border-flag/70 hover:bg-flag/15" : ""
      }`}
    >
      <FlagIcon filled={isOn} className={`size-3.5 ${isOn ? "" : "text-flag"}`} />
      Flagged
      <span className={`tabular-nums ${isOn ? "" : "text-foreground/50"}`}>{count}</span>
    </button>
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
        // On phones Sort starts its line (see SearchBox), so the menu opens to
        // the right instead of off the left edge of the screen.
        <div id="sort-options" className={`${menuClass} w-48 max-sm:right-auto max-sm:left-0`}>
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
                {exportCount} matching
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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-foreground/15 bg-background p-6 text-foreground shadow-2xl shadow-black/50 backdrop:bg-black/60 light:shadow-black/15 light:backdrop:bg-black/30"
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
  // The row's name, or "row 3" if it has none, for screen reader labels.
  person: string;
  autoFocus: boolean;
  // The row's flag, shown in its Last contacted cell.
  flag: RelationshipFlag | null;
  onChange: (value: string) => void;
  onDismissFlag: () => void;
};

function Cell({ row, column, person, autoFocus, flag, onChange, onDismissFlag }: CellProps) {
  const value = row[column.key];
  const label = `${column.label}, ${person}`;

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
    return (
      <DateCell
        value={value}
        label={label}
        person={person}
        flag={flag}
        onChange={onChange}
        onDismissFlag={onDismissFlag}
      />
    );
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

// Roughly how long ago, for a flag's label: "9 days", "4 months", "2 years".
// Flags start at 3 days at the soonest, so it's never 1 of anything.
function describeDays(days: number): string {
  if (days < 60) return `${days} days`;
  if (days < 730) return `${Math.floor(days / 30)} months`;
  return `${Math.floor(days / 365)} years`;
}

// Browsers always show date inputs as mm/dd/yyyy, which is too wide for this
// table. So the real date input sits invisibly on top (it still handles
// clicking, typing and the picker), and the date shows underneath as mm/dd/yy.
//
// A flagged row's calendar icon becomes its flag, a button on top of the date
// input that dismisses it. A follow-up's flag is filled in and its date turns
// amber too, since a week without an answer is more pressing than a check-in.
function DateCell({
  value,
  label,
  person,
  flag,
  onChange,
  onDismissFlag,
}: {
  value: string;
  label: string;
  person: string;
  flag: RelationshipFlag | null;
  onChange: (value: string) => void;
  onDismissFlag: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const action = flag?.kind === "follow-up" ? "follow up" : "check in";
  const ago = flag ? `last contacted ${describeDays(flag.days)} ago` : "";
  const dateColor = !value
    ? "text-foreground/35"
    : flag?.kind === "follow-up"
      ? "text-flag"
      : "text-foreground";

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className={`flex items-center justify-between gap-1.5 px-3 py-2 text-sm leading-6 tabular-nums ${dateColor}`}
      >
        {value ? formatShortDate(value) : "mm/dd/yy"}
        {/* Hidden rather than removed under a flag, so the date doesn't move. */}
        <CalendarIcon
          className={`size-3.5 shrink-0 text-foreground/40 ${flag ? "invisible" : ""}`}
        />
      </div>
      <input
        ref={inputRef}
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
      {flag ? (
        <button
          type="button"
          onClick={(event) => {
            onDismissFlag();
            // Pressed from the keyboard (detail is 0 without a pointer), focus
            // moves to the date instead of the top of the page as the button
            // goes away. Not after a tap: on phones, focusing a date input
            // can open its picker.
            if (event.detail === 0) inputRef.current?.focus();
          }}
          aria-label={`Dismiss flag for ${person}: ${action}, ${ago}`}
          title={`${action === "follow up" ? "Follow up" : "Check in"}: ${ago}. Click to dismiss.`}
          className="absolute top-2 right-[7px] flex size-6 items-center justify-center rounded-md text-flag transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <FlagIcon filled={flag.kind === "follow-up"} className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}
