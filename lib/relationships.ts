// The student's relationships (a small CRM) are saved in this browser's
// localStorage, the same way the profile is.
import { isRecord } from "./people";

// Ordered from least to most connected. "contacted" is shown as "Sent"; the
// stored value kept its original name so saved rows keep their status.
export const RELATIONSHIP_STATUSES = [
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

// Called after an email is sent from the Email page. If someone on the list
// already has that address, their row is updated: Last contacted becomes today
// and a blank status becomes Sent (a closer status is kept). Otherwise a new
// row is added. Returns the row's id. Throws if the browser won't let us save.
export function recordSentEmail(email: string): string {
  const today = todayStamp();
  const existing = readRelationships(getRelationshipsSnapshot()).find((row) =>
    hasEmail(row.contact, email),
  );

  if (existing) {
    updateRelationships((rows) =>
      rows.map((row) =>
        row.id === existing.id
          ? { ...row, status: row.status || "contacted", lastContacted: today }
          : row,
      ),
    );
    return existing.id;
  }

  const row: Relationship = {
    ...createRelationship(),
    contact: email,
    status: "contacted",
    lastContacted: today,
  };
  updateRelationships((rows) => [...rows, row]);
  return row.id;
}

// Fills in only the row's blank cells, so nothing the student typed is
// replaced. Does nothing if the row has been removed.
export function fillBlankCells(id: string, details: RelationshipDetails) {
  updateRelationships((rows) =>
    rows.map((row) => {
      if (row.id !== id) return row;
      const filled = { ...row };
      for (const field of DETAIL_FIELDS) {
        if (!filled[field].trim() && details[field]) filled[field] = details[field];
      }
      return filled;
    }),
  );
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
