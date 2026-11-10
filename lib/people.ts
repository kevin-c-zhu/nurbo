// Shared types and helpers for the people finder. This file has no server-only
// imports, so both Client Components and Route Handlers can use it.

export type PersonKind = "professional" | "professor";

export type PersonSource = {
  title: string;
  url: string;
};

export type Person = {
  id: string;
  name: string;
  title: string;
  organization: string;
  kind: PersonKind;
  location: string;
  education: string;
  summary: string;
  profileUrl: string | null;
  email: string | null;
  sources: PersonSource[];
};

export type FacultyDetails = {
  name: string;
  title: string;
  department: string;
  institution: string;
  email: string | null;
  researchInterests: string;
  background: string;
  pageUrl: string;
};

export type ChatTurn = {
  role: "user" | "assistant";
  text: string;
};

export type FindPeopleResult = {
  reply: string;
  people: Person[];
  sources: PersonSource[];
  queries: string[];
};

export type EmailLookup = {
  email: string | null;
  score: number | null;
  verified: boolean;
  confident: boolean;
  message: string;
};

// Jetwork never reads LinkedIn pages or uses them as sources.
const BLOCKED_SOURCE_DOMAINS = ["linkedin.com", "lnkd.in"];

export function isBlockedSourceUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return BLOCKED_SOURCE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return true;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

export function isEmailAddress(value: string): boolean {
  return /^[^\s@<>()[\]",;:]+@[^\s@<>()[\]",;:]+\.[a-z]{2,63}$/i.test(value) && value.length <= 320;
}

function isPersonSource(value: unknown): value is PersonSource {
  return isRecord(value) && typeof value.title === "string" && typeof value.url === "string";
}

function isPerson(value: unknown): value is Person {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.title === "string" &&
    typeof value.organization === "string" &&
    (value.kind === "professional" || value.kind === "professor") &&
    typeof value.location === "string" &&
    typeof value.education === "string" &&
    typeof value.summary === "string" &&
    isNullableString(value.profileUrl) &&
    isNullableString(value.email) &&
    Array.isArray(value.sources) &&
    value.sources.every(isPersonSource)
  );
}

export function isFindPeopleResult(value: unknown): value is FindPeopleResult {
  return (
    isRecord(value) &&
    typeof value.reply === "string" &&
    Array.isArray(value.people) &&
    value.people.every(isPerson) &&
    Array.isArray(value.sources) &&
    value.sources.every(isPersonSource) &&
    Array.isArray(value.queries) &&
    value.queries.every((query) => typeof query === "string")
  );
}

export function isEmailLookup(value: unknown): value is EmailLookup {
  return (
    isRecord(value) &&
    isNullableString(value.email) &&
    (typeof value.score === "number" || value.score === null) &&
    typeof value.verified === "boolean" &&
    typeof value.confident === "boolean" &&
    typeof value.message === "string"
  );
}

export function isFacultyDetails(value: unknown): value is FacultyDetails {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.title === "string" &&
    typeof value.department === "string" &&
    typeof value.institution === "string" &&
    isNullableString(value.email) &&
    typeof value.researchInterests === "string" &&
    typeof value.background === "string" &&
    typeof value.pageUrl === "string"
  );
}

// Turns a selected person into the "About the professional" text that the
// email generator already understands.
export function formatPersonDetails(
  person: Person,
  faculty: FacultyDetails | null = null,
): string {
  const title = faculty?.title || person.title;
  const organization =
    (faculty && [faculty.department, faculty.institution].filter(Boolean).join(", ")) ||
    person.organization;

  return [
    `Name: ${faculty?.name || person.name}`,
    title ? `Title: ${title}` : "",
    organization ? `Organization: ${organization}` : "",
    person.education ? `Education: ${person.education}` : "",
    person.location ? `Location: ${person.location}` : "",
    faculty?.researchInterests ? `Research interests: ${faculty.researchInterests}` : "",
    faculty?.background ? `Background: ${faculty.background}` : "",
    person.summary ? `Notes: ${person.summary}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
