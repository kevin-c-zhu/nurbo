// The student's relationships (a small CRM) are saved in this browser's
// localStorage, the same way the profile is.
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

const RELATIONSHIPS_STORAGE_KEY = "jetwork.relationships";
const RELATIONSHIPS_UPDATED_EVENT = "jetwork-relationships-updated";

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
  };
}

export function subscribeToRelationships(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(RELATIONSHIPS_UPDATED_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(RELATIONSHIPS_UPDATED_EVENT, onStoreChange);
  };
}

export function getRelationshipsSnapshot(): string {
  try {
    return window.localStorage.getItem(RELATIONSHIPS_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

// null means "not read yet" (server render and hydration), so the page can
// avoid flashing its empty state before the saved rows load.
export function getServerRelationshipsSnapshot(): string | null {
  return null;
}

// Applies a change to the latest saved rows and saves the result. Throws if
// the browser won't let us write to localStorage.
export function updateRelationships(change: (rows: Relationship[]) => Relationship[]) {
  const next = change(readRelationships(getRelationshipsSnapshot()));
  window.localStorage.setItem(RELATIONSHIPS_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(RELATIONSHIPS_UPDATED_EVENT));
}

// Today as YYYY-MM-DD in the student's own time zone.
export function todayStamp(): string {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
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

// Called after an email is sent from the Email page, with the details Gemini
// read from "About the professional" (null when there were none or they
// couldn't be read). It saves once, so the person never shows up twice: the
// row that has that email is updated, or else the same person listed by name
// without an email (see findSamePersonByName), or else a new row is added. The
// row gets the email, today's date and Sent (a closer status is kept), and its
// blank cells are filled from the details. Throws if the browser won't let us
// save.
export function recordSentEmail(email: string, details: RelationshipDetails | null) {
  const today = todayStamp();
  const found = details ?? NO_DETAILS;

  updateRelationships((rows) => {
    const match =
      rows.find((row) => hasEmail(row.contact, email)) ?? findSamePersonByName(rows, found);

    if (!match) {
      const row = { ...createRelationship(), contact: email, status: "contacted" as const, lastContacted: today };
      return [...rows, fillBlanks(row, found)];
    }

    const contact = hasEmail(match.contact, email)
      ? match.contact
      : [match.contact.trim(), email].filter(Boolean).join(", ");
    const updated = fillBlanks(
      { ...match, contact, status: statusAfterSending(match.status), lastContacted: today },
      found,
    );
    return rows.map((row) => (row.id === match.id ? updated : row));
  });
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readStatus(value: unknown): RelationshipStatus {
  return RELATIONSHIP_STATUSES.find((status) => status.value === value)?.value ?? "";
}

export function readRelationships(raw: string): Relationship[] {
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(isRecord).flatMap((saved) =>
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
            },
          ]
        : [],
    );
  } catch {
    return [];
  }
}
