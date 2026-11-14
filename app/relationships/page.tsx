"use client";

// A spreadsheet-style CRM for the people the student is networking with. Every
// cell is editable in place and changes save automatically in this browser.
import { useMemo, useState, useSyncExternalStore } from "react";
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
import {
  AlertCircleIcon,
  CalendarIcon,
  ChevronDownIcon,
  PlusIcon,
  TrashIcon,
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
  { key: "status", label: "Status", kind: "status", width: "w-31" },
  { key: "lastContacted", label: "Last contacted", kind: "date", width: "w-28" },
  { key: "notes", label: "Notes", kind: "notes", width: "w-36" },
];

const statusStyles: Record<RelationshipStatus, { dot: string; text: string }> = {
  "": { dot: "", text: "text-foreground/35" },
  contacted: { dot: "bg-foreground/45", text: "text-foreground/75" },
  met: { dot: "bg-sky-300", text: "text-sky-300" },
  warm: { dot: "bg-amber-300", text: "text-amber-300" },
  strong: { dot: "bg-accent", text: "text-accent" },
  close: { dot: "bg-violet-300", text: "text-violet-300" },
};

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
  const [newRowId, setNewRowId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  function save(change: (current: Relationship[]) => Relationship[]) {
    try {
      updateRelationships(change);
      setErrorMessage("");
    } catch {
      setErrorMessage("Could not save your changes in this browser.");
    }
  }

  function addRow() {
    const row = createRelationship();
    setNewRowId(row.id);
    save((current) => [...current, row]);
  }

  function updateRow(id: string, field: RelationshipField, value: string) {
    save((current) => current.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  }

  function removeRow(row: Relationship) {
    const hasContent = columns.some(({ key }) => row[key]);
    if (hasContent && !window.confirm(`Remove ${row.name || "this person"} from your relationships?`)) {
      return;
    }
    save((current) => current.filter((item) => item.id !== row.id));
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
          {rows && rows.length > 0 ? (
            <p className="text-sm text-foreground/60 tabular-nums">
              {rows.length} {rows.length === 1 ? "person" : "people"}
            </p>
          ) : null}
          <button type="button" onClick={addRow} className="btn btn-primary">
            <PlusIcon />
            Add person
          </button>
        </div>
      </header>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-6 flex gap-2.5 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-400"
        >
          <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
          <p>{errorMessage}</p>
        </div>
      ) : null}

      <div className="card mt-8 overflow-hidden">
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
              {rows?.map((row, index) => (
                <tr key={row.id} className="transition-colors hover:bg-foreground/[0.02]">
                  {columns.map((column) => (
                    <td key={column.key} className={cellClass}>
                      <Cell
                        row={row}
                        column={column}
                        label={`${column.label}, ${row.name || `row ${index + 1}`}`}
                        autoFocus={column.key === "name" && row.id === newRowId}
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
        ) : null}
      </div>
    </main>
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
