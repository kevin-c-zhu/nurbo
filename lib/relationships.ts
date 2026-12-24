// The student's relationships (a small CRM). They're saved to the student's
// account (see lib/account-data.ts) and shared with the pages by
// app/account-data-provider.tsx, which saves changes as they're made.
import { OFF, type FlagSettings } from "./flag-settings";
import { isRecord } from "./people";

// Ordered from least to most connected; sorting by status relies on this order.
// "target" is someone the student plans to email but hasn't yet. "contacted" is
// shown as "Sent"; the stored value kept its original name so saved rows keep
// their status.
export const RELATIONSHIP_STATUSES = [
  { value: "target", label: "Target" },
  { value: "contacted", label: "Sent" },
  { value: "met", label: "Met" },
  { value: "warm", label: "Warm" },
  { value: "strong", label: "Strong" },
  { value: "close", label: "Close" },
] as const;

export type RelationshipStatus = "" | (typeof RELATIONSHIP_STATUSES)[number]["value"];

export type Relationship = {
  id: string;
  name: string;
  company: string;
  position: string;
  school: string;
  contact: string;
  status: RelationshipStatus;
  // Stored as YYYY-MM-DD (what <input type="date"> uses), or "".
  lastContacted: string;
  notes: string;
  // The Last contacted date whose flag the student dismissed (see
  // relationshipFlag), or "". It isn't a column and isn't exported.
  flagDismissedFor: string;
};

export type RelationshipField = Exclude<keyof Relationship, "id">;

// What Gemini reads out of "About the professional" when an email is sent
// from the Email page (see /api/relationship-details).
export type RelationshipDetails = Pick<
  Relationship,
  "name" | "company" | "position" | "school" | "notes"
>;

const DETAIL_FIELDS = ["name", "company", "position", "school", "notes"] as const;

export function isRelationshipDetails(value: unknown): value is RelationshipDetails {
  return isRecord(value) && DETAIL_FIELDS.every((field) => typeof value[field] === "string");
}

export function createRelationship(): Relationship {
  return {
    id: crypto.randomUUID(),
    name: "",
    company: "",
    position: "",
    school: "",
    contact: "",
    status: "",
    lastContacted: "",
    notes: "",
    flagDismissedFor: "",
  };
}

// Today as YYYY-MM-DD in the student's own time zone.
export function todayStamp(): string {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

// Whole days from one YYYY-MM-DD date to another, or null if either isn't one.
function daysBetween(from: string, to: string): number | null {
  const [start, end] = [from, to].map((date) => {
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    return parts ? Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])) : NaN;
  });
  return Number.isNaN(start) || Number.isNaN(end) ? null : Math.round((end - start) / 86_400_000);
}

const CHECK_IN_STATUSES: RelationshipStatus[] = ["met", "warm", "strong", "close"];

export type RelationshipFlag = { kind: "follow-up" | "check-in"; days: number };

// The row's flag on the given day (YYYY-MM-DD), or null. Someone emailed
// who's still at Sent hasn't been met yet, so they're flagged to follow up
// soon; someone met can go longer before a check-in. How long each waits is
// the student's choice on the Settings page (see lib/flag-settings.ts).
// Dismissing a flag hides it until Last contacted changes, so contacting the
// person again, by editing the date or by sending from the Email page, starts
// the clock over. Target and blank statuses are never flagged.
export function relationshipFlag(
  row: Relationship,
  today: string,
  settings: FlagSettings,
): RelationshipFlag | null {
  if (!row.lastContacted || row.flagDismissedFor === row.lastContacted) return null;

  const days = daysBetween(row.lastContacted, today);
  if (days === null) return null;
  const { followUpDays, checkInDays } = settings;
  if (row.status === "contacted" && followUpDays !== OFF && days >= followUpDays) {
    return { kind: "follow-up", days };
  }
  if (CHECK_IN_STATUSES.includes(row.status) && checkInDays !== OFF && days >= checkInDays) {
    return { kind: "check-in", days };
  }
  return null;
}

// The Contact cell can hold more than one thing, like an email and a phone
// number, so this looks for the address among them.
function hasEmail(contact: string, email: string): boolean {
  return contact.toLowerCase().split(/[\s,;]+/).includes(email.toLowerCase());
}

function hasAnyEmail(contact: string): boolean {
  return /\S@\S/.test(contact);
}

// Words only, ignoring case, accents and punctuation: "José O'Neil" and
// "jose o neil" match.
function nameKey(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(" ");
}

// Companies match when either is blank or one contains the other as whole
// words, so "Goldman Sachs" matches "Goldman" and "Goldman Sachs & Co.", but
// "Meta" doesn't match "Metalab".
function sameCompany(a: string, b: string): boolean {
  const x = nameKey(a);
  const y = nameKey(b);
  return !x || !y || ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `);
}

// Emailing someone moves a blank or Target status to Sent; a closer one is kept.
function statusAfterSending(status: RelationshipStatus): RelationshipStatus {
  return status === "" || status === "target" ? "contacted" : status;
}

const NO_DETAILS: RelationshipDetails = { name: "", company: "", position: "", school: "", notes: "" };

// Fills in only the row's blank cells, so nothing the student typed is replaced.
function fillBlanks(row: Relationship, details: RelationshipDetails): Relationship {
  const filled = { ...row };
  for (const field of DETAIL_FIELDS) {
    if (!filled[field].trim() && details[field].trim()) filled[field] = details[field];
  }
  return filled;
}

// The one row that is this person by name, for when no one on the list has
// their email. Only rows without an email count (like a Target added by name),
// the companies must agree when both are known, and two or more matches count
// as none, so different people are never merged.
function findSamePersonByName(
  rows: Relationship[],
  details: RelationshipDetails,
): Relationship | undefined {
  const name = nameKey(details.name);
  if (!name) return undefined;

  const matches = rows.filter(
    (row) =>
      !hasAnyEmail(row.contact) &&
      nameKey(row.name) === name &&
      sameCompany(row.company, details.company),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

// The list after an email is sent from the Email page, given the details
// Gemini read from "About the professional" (null when there were none or they
// couldn't be read). The person never shows up twice: the row that has that
// email is updated, or else the same person listed by name without an email
// (see findSamePersonByName), or else a new row is added at the top. The row
// gets the email, today's date and Sent (a closer status is kept), and its
// blank cells are filled from the details.
export function withSentEmail(
  rows: Relationship[],
  email: string,
  details: RelationshipDetails | null,
): Relationship[] {
  const today = todayStamp();
  const found = details ?? NO_DETAILS;
  const match =
    rows.find((row) => hasEmail(row.contact, email)) ?? findSamePersonByName(rows, found);

  if (!match) {
    const row = { ...createRelationship(), contact: email, status: "contacted" as const, lastContacted: today };
    return [fillBlanks(row, found), ...rows];
  }

  const contact = hasEmail(match.contact, email)
    ? match.contact
    : [match.contact.trim(), email].filter(Boolean).join(", ");
  const updated = fillBlanks(
    { ...match, contact, status: statusAfterSending(match.status), lastContacted: today },
    found,
  );
  return rows.map((row) => (row.id === match.id ? updated : row));
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readStatus(value: unknown): RelationshipStatus {
  return RELATIONSHIP_STATUSES.find((status) => status.value === value)?.value ?? "";
}

// Keeps only rows with an ID and only the known fields, as text, so anything
// else sent or saved is ignored. Anything that isn't a list reads as empty.
export function readRelationships(value: unknown): Relationship[] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((saved) =>
    typeof saved.id === "string" && saved.id
      ? [
          {
            id: saved.id,
            name: readString(saved.name),
            company: readString(saved.company),
            position: readString(saved.position),
            school: readString(saved.school),
            contact: readString(saved.contact),
            status: readStatus(saved.status),
            lastContacted: readString(saved.lastContacted),
            notes: readString(saved.notes),
            flagDismissedFor: readString(saved.flagDismissedFor),
          },
        ]
      : [],
  );
}

// The list as it's saved, with the version the database gave that save (0
// before the first save). See db/migrations/0004_profiles_and_relationships.sql.
export type RelationshipList = { rows: Relationship[]; version: number };

export function isRelationshipList(value: unknown): value is RelationshipList {
  return (
    isRecord(value) &&
    Array.isArray(value.rows) &&
    typeof value.version === "number" &&
    Number.isInteger(value.version)
  );
}
