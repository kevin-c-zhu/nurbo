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

// A day in a person's status history: the status they had at the end of a day
// it changed (see withStatus). The date is YYYY-MM-DD, or "" when it isn't
// known, as for the status people already had when Nurbo began keeping
// history in December 2026.
export type StatusChange = { status: RelationshipStatus; on: string };

// When the student first reached out to a person (see withOutreach): the date
// as YYYY-MM-DD, and the day it was recorded, or "" for one worked out from a
// list saved before Nurbo recorded it.
export type FirstOutreach = { on: string; recordedOn: string };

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
  // Every status the person has had, oldest first, starting from the day they
  // were added, for showing progress over time. It isn't a column and isn't
  // exported.
  statusHistory: StatusChange[];
  // When the student first reached out, for counting outreach over time, or
  // null if they haven't (as far as Nurbo knows). Follow-ups don't change it.
  // It isn't a column and isn't exported.
  firstOutreach: FirstOutreach | null;
};

export type RelationshipField = Exclude<
  keyof Relationship,
  "id" | "statusHistory" | "firstOutreach"
>;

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
    statusHistory: [{ status: "", on: todayStamp() }],
    firstOutreach: null,
  };
}

// Today as YYYY-MM-DD in the student's own time zone.
export function todayStamp(): string {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function isDateStamp(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// Brings firstOutreach up to date after a change. The first outreach is the
// Last contacted date a person has once they're at Sent, which is the date the
// student typed (they may log an email days after sending it), or the day an
// email is sent from Nurbo. Imported people get it the same way, so it's the
// file's date; people imported past Sent don't get one, since when they were
// first emailed isn't known. On the day it's recorded it can still change: it
// follows a corrected date (or one being typed, since the date box saves as
// you type), and moving the person back from Sent removes it. After that day
// it stays, so follow-ups don't move it.
export function withOutreach(row: Relationship, today = todayStamp()): Relationship {
  const first = row.firstOutreach;
  if (first && first.recordedOn !== today) return row;
  if (row.status === "" || row.status === "target") {
    return first ? { ...row, firstOutreach: null } : row;
  }
  if (row.status !== "contacted" || !isDateStamp(row.lastContacted)) return row;
  if (first?.on === row.lastContacted) return row;
  return { ...row, firstOutreach: { on: row.lastContacted, recordedOn: today } };
}

// The row with a new status, added to its history. The history keeps the last
// status set each day, so a status picked by mistake and changed back the same
// day leaves no trace.
export function withStatus(
  row: Relationship,
  status: RelationshipStatus,
  today = todayStamp(),
): Relationship {
  if (status === row.status) return row;
  const history = row.statusHistory;
  const earlier = history.at(-1)?.on === today ? history.slice(0, -1) : history;
  const statusHistory =
    earlier.at(-1)?.status === status ? earlier : [...earlier, { status, on: today }];
  return { ...row, status, statusHistory };
}

// The row with one cell changed. A new status goes through withStatus, so it's
// recorded, and the first outreach is kept up to date.
export function withField(
  row: Relationship,
  field: RelationshipField,
  value: string,
): Relationship {
  const changed =
    field === "status" ? withStatus(row, readStatus(value)) : { ...row, [field]: value };
  return withOutreach(changed);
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
    const row = withStatus(createRelationship(), "contacted", today);
    const sent = withOutreach({ ...row, contact: email, lastContacted: today }, today);
    return [fillBlanks(sent, found), ...rows];
  }

  const contact = hasEmail(match.contact, email)
    ? match.contact
    : [match.contact.trim(), email].filter(Boolean).join(", ");
  const sent = withStatus(match, statusAfterSending(match.status), today);
  const updated = fillBlanks(
    withOutreach({ ...sent, contact, lastContacted: today }, today),
    found,
  );
  return rows.map((row) => (row.id === match.id ? updated : row));
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isStatus(value: unknown): value is RelationshipStatus {
  return value === "" || RELATIONSHIP_STATUSES.some((status) => status.value === value);
}

function readStatus(value: unknown): RelationshipStatus {
  return isStatus(value) ? value : "";
}

function isStatusChange(value: unknown): value is StatusChange {
  return (
    isRecord(value) &&
    isStatus(value.status) &&
    (value.on === "" || isDateStamp(value.on))
  );
}

// Keeps the well-formed entries. If the history doesn't end at the person's
// status, as for someone saved before Nurbo kept history, that status is
// added undated.
function readStatusHistory(value: unknown, status: RelationshipStatus): StatusChange[] {
  const history = Array.isArray(value)
    ? value.filter(isStatusChange).map((change) => ({ status: change.status, on: change.on }))
    : [];
  return history.at(-1)?.status === status ? history : [...history, { status, on: "" }];
}

// A person saved before Nurbo recorded first outreach, who's at Sent with a
// Last contacted date, gets that date, the same way an imported person does.
function readFirstOutreach(
  value: unknown,
  status: RelationshipStatus,
  lastContacted: string,
): FirstOutreach | null {
  if (
    isRecord(value) &&
    isDateStamp(value.on) &&
    (value.recordedOn === "" || isDateStamp(value.recordedOn))
  ) {
    return { on: value.on, recordedOn: value.recordedOn };
  }
  return status === "contacted" && isDateStamp(lastContacted)
    ? { on: lastContacted, recordedOn: "" }
    : null;
}

// Keeps only rows with an ID and only the known fields, as text, so anything
// else sent or saved is ignored. Anything that isn't a list reads as empty.
export function readRelationships(value: unknown): Relationship[] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((saved) => {
    if (typeof saved.id !== "string" || !saved.id) return [];
    const status = readStatus(saved.status);
    const lastContacted = readString(saved.lastContacted);
    return [
      {
        id: saved.id,
        name: readString(saved.name),
        company: readString(saved.company),
        position: readString(saved.position),
        school: readString(saved.school),
        contact: readString(saved.contact),
        status,
        lastContacted,
        notes: readString(saved.notes),
        flagDismissedFor: readString(saved.flagDismissedFor),
        statusHistory: readStatusHistory(saved.statusHistory, status),
        firstOutreach: readFirstOutreach(saved.firstOutreach, status, lastContacted),
      },
    ];
  });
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
