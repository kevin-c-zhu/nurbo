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
