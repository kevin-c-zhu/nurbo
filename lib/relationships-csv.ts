// Turns relationships into CSV and back, so the list can be backed up or
// opened in Excel, Google Sheets or Numbers.
import {
  createRelationship,
  RELATIONSHIP_STATUSES,
  type Relationship,
  type RelationshipField,
  type RelationshipStatus,
  withOutreach,
  withStatus,
} from "./relationships";

// The headers written on export. Import matches these, or the field names
// (e.g. "lastContacted"), ignoring case, spaces and punctuation.
const CSV_COLUMNS: { field: RelationshipField; header: string }[] = [
  { field: "name", header: "Name" },
  { field: "company", header: "Company" },
  { field: "position", header: "Position" },
  { field: "school", header: "School" },
  { field: "contact", header: "Contact" },
  { field: "status", header: "Status" },
  { field: "lastContacted", header: "Last contacted" },
  { field: "notes", header: "Notes" },
];

// Other headers people often use in their own spreadsheets.
const HEADER_ALIASES: Record<string, RelationshipField> = {
  email: "contact",
  emailaddress: "contact",
  title: "position",
  jobtitle: "position",
};

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function fieldForHeader(header: string): RelationshipField | undefined {
  const key = normalizeHeader(header);
  const column = CSV_COLUMNS.find(
    (column) => normalizeHeader(column.header) === key || normalizeHeader(column.field) === key,
  );
  return column?.field ?? HEADER_ALIASES[key];
}

// Quotes a value if it has commas, quotes or line breaks, so it stays one cell.
function escapeCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function statusLabel(status: RelationshipStatus): string {
  return RELATIONSHIP_STATUSES.find((option) => option.value === status)?.label ?? "";
}

export function relationshipsToCsv(relationships: Relationship[]): string {
  const lines = [
    CSV_COLUMNS.map(({ header }) => header),
    ...relationships.map((relationship) =>
      CSV_COLUMNS.map(({ field }) =>
        field === "status" ? statusLabel(relationship.status) : relationship[field],
      ),
    ),
  ];
  // The byte order mark tells Excel the file is UTF-8, so accented names show
  // correctly.
  return "﻿" + lines.map((cells) => cells.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}

// Splits CSV text into rows of cells, handling quoted cells that contain
// commas, quotes ("") or line breaks.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// Accepts a status's name ("Warm") or its saved value, in any case.
function readStatus(value: string): RelationshipStatus {
  const key = value.trim().toLowerCase();
  return (
    RELATIONSHIP_STATUSES.find(
      (option) => option.label.toLowerCase() === key || option.value === key,
    )?.value ?? ""
  );
}

// Accepts 2026-11-02, or 11/2/2026 and 11/2/26 (how Excel often re-saves
// dates). Returns YYYY-MM-DD, or "" if it isn't a real date.
function readDate(value: string): string {
  const text = value.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text);

  let year: number;
  let month: number;
  let day: number;
  if (iso) {
    [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (us) {
    [year, month, day] = [Number(us[3]), Number(us[1]), Number(us[2])];
    if (us[3].length === 2) year += 2000;
  } else {
    return "";
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  const isRealDate =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!isRealDate) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type CsvImport = { relationships: Relationship[] } | { error: string };

export function relationshipsFromCsv(text: string): CsvImport {
  const [headerRow = [], ...dataRows] = parseCsv(text.replace(/^﻿/, ""));

  // If two columns match the same field, the first one wins.
  const fields = headerRow
    .map(fieldForHeader)
    .map((field, index, all) => (field && all.indexOf(field) === index ? field : undefined));
  if (!fields.some(Boolean)) {
    const expected = CSV_COLUMNS.map(({ header }) => header).join(", ");
    return { error: `That file doesn't have any of these columns: ${expected}.` };
  }

  const relationships = dataRows
    .filter((cells) => cells.some((cell) => cell.trim()))
    .map((cells) => {
      const relationship = createRelationship();
      let status: RelationshipStatus = "";
      fields.forEach((field, index) => {
        const value = cells[index] ?? "";
        if (!field) return;
        if (field === "status") status = readStatus(value);
        else if (field === "lastContacted") relationship.lastContacted = readDate(value);
        else relationship[field] = value.trim();
      });
      // Their history starts with the status they're imported with.
      return withOutreach(withStatus(relationship, status));
    });

  if (relationships.length === 0) return { error: "That file doesn't have anyone in it." };
  return { relationships };
}
