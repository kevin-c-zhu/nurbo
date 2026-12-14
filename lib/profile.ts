// The student's details from the Profile page, used to personalize every
// email. They're saved to the student's account (see lib/account-data.ts) and
// shared with the pages by app/account-data-provider.tsx.
//
// Education and experience are lists of entries, like LinkedIn's, with years
// but not months.
import { isRecord } from "./people";

export type EducationEntry = {
  school: string;
  degree: string;
  majors: string;
  minors: string;
  startYear: string;
  // The graduation year, past or expected.
  endYear: string;
  activities: string;
};

export type ExperienceEntry = {
  title: string;
  organization: string;
  startYear: string;
  // Empty while the role is current.
  endYear: string;
  current: boolean;
  description: string;
};

export type StudentProfile = {
  name: string;
  hometown: string;
  lookingFor: string;
  education: EducationEntry[];
  experience: ExperienceEntry[];
};

export const EMPTY_EDUCATION: EducationEntry = {
  school: "",
  degree: "",
  majors: "",
  minors: "",
  startYear: "",
  endYear: "",
  activities: "",
};

export const EMPTY_EXPERIENCE: ExperienceEntry = {
  title: "",
  organization: "",
  startYear: "",
  endYear: "",
  current: false,
  description: "",
};

export const EMPTY_PROFILE: StudentProfile = {
  name: "",
  hometown: "",
  lookingFor: "",
  education: [],
  experience: [],
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

// A four-digit year, or empty.
function year(value: unknown): string {
  const trimmed = text(value).trim();
  return /^\d{4}$/.test(trimmed) ? trimmed : "";
}

// Entries with nothing typed in them are dropped.
export function readEducation(value: unknown): EducationEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .map((entry) => ({
      school: text(entry.school),
      degree: text(entry.degree),
      majors: text(entry.majors),
      minors: text(entry.minors),
      startYear: year(entry.startYear),
      endYear: year(entry.endYear),
      activities: text(entry.activities),
    }))
    .filter((entry) => Object.values(entry).some((field) => field.trim()));
}

export function readExperience(value: unknown): ExperienceEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .map((entry) => {
      const current = entry.current === true;
      return {
        title: text(entry.title),
        organization: text(entry.organization),
        startYear: year(entry.startYear),
        endYear: current ? "" : year(entry.endYear),
        current,
        description: text(entry.description),
      };
    })
    .filter(
      (entry) =>
        entry.current ||
        [entry.title, entry.organization, entry.startYear, entry.endYear, entry.description].some(
          (field) => field.trim(),
        ),
    );
}

// Keeps only the known fields, so anything else sent or saved is ignored.
// It also reads profiles saved in the browser before accounts existed, which
// had one school, one Major(s) and minor(s) box, a graduation year, career
// interests and experience as one block of text.
export function readStudentProfile(value: unknown): StudentProfile {
  if (!isRecord(value)) return { ...EMPTY_PROFILE };

  const oldSchool = [text(value.school), text(value.study), year(value.year)];
  return {
    name: text(value.name),
    hometown: text(value.hometown),
    lookingFor: text(value.lookingFor ?? value.interests),
    education: Array.isArray(value.education)
      ? readEducation(value.education)
      : oldSchool.some(Boolean)
        ? [
            {
              ...EMPTY_EDUCATION,
              school: oldSchool[0],
              majors: oldSchool[1],
              endYear: oldSchool[2],
            },
          ]
        : [],
    experience: Array.isArray(value.experience)
      ? readExperience(value.experience)
      : text(value.experience).trim()
        ? [{ ...EMPTY_EXPERIENCE, description: text(value.experience) }]
        : [],
  };
}

export function isProfileEmpty(profile: StudentProfile): boolean {
  return (
    !profile.name.trim() &&
    !profile.hometown.trim() &&
    !profile.lookingFor.trim() &&
    profile.education.length === 0 &&
    profile.experience.length === 0
  );
}

// The order of Education and Experience is the student's: they can drag
// entries anywhere. Dates decide only where a new entry first goes, and the
// order of the lists a resume fills in.

// Newest first, as on LinkedIn: by end year, then start year. A missing year
// counts as newer than any other, so entries without an end year (current
// roles, or none given) come first, and an entry with no years at all comes
// before everything.
function newestFirst(
  a: { startYear: string; endYear: string },
  b: { startYear: string; endYear: string },
): number {
  const rank = (year: string) => Number(year) || Number.MAX_SAFE_INTEGER;
  return rank(b.endYear) - rank(a.endYear) || rank(b.startYear) - rank(a.startYear);
}

function compareExperience(a: ExperienceEntry, b: ExperienceEntry): number {
  return newestFirst(a.current ? { ...a, endYear: "" } : a, b.current ? { ...b, endYear: "" } : b);
}

export function sortEducation(entries: EducationEntry[]): EducationEntry[] {
  return [...entries].sort(newestFirst);
}

export function sortExperience(entries: ExperienceEntry[]): ExperienceEntry[] {
  return [...entries].sort(compareExperience);
}

// Puts a new entry above the first one, from the top, that isn't newer than
// it, so it also goes above entries with the same years. In a list in date
// order, that's its place in the order.
function insertByDate<T>(entries: T[], entry: T, compare: (a: T, b: T) => number): T[] {
  const index = entries.findIndex((other) => compare(entry, other) <= 0);
  if (index === -1) return [...entries, entry];
  return [...entries.slice(0, index), entry, ...entries.slice(index)];
}

export function addEducation(entries: EducationEntry[], entry: EducationEntry): EducationEntry[] {
  return insertByDate(entries, entry, newestFirst);
}

export function addExperience(
  entries: ExperienceEntry[],
  entry: ExperienceEntry,
): ExperienceEntry[] {
  return insertByDate(entries, entry, compareExperience);
}

// Whether a graduation year is still to come. Most schools graduate in the
// spring, so a graduation this year counts as past from June on.
export function isGraduationExpected(endYear: string, now = new Date()): boolean {
  const graduation = Number(endYear);
  const thisYear = now.getFullYear();
  return graduation > thisYear || (graduation === thisYear && now.getMonth() < 5);
}

// For the Profile page, like "2026 – 2030".
export function yearRange(startYear: string, endYear: string): string {
  return startYear && endYear && startYear !== endYear
    ? `${startYear} – ${endYear}`
    : startYear || endYear;
}

// A description's lines, like bullet points copied from a resume, joined
// with semicolons, so each role stays on one line of the profile.
function oneLine(description: string): string {
  return description
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[•▪◦*-]\s*/, "").trim())
    .filter(Boolean)
    .join("; ");
}

// Like "Degree: B.S." with no second period, or empty.
function sentence(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /[.!?]$/.test(trimmed) ? `${label}: ${trimmed}` : `${label}: ${trimmed}.`;
}

// The profile as the prompts read it. Each graduation year says whether it's
// past or expected, so someone who has graduated isn't written as a current
// student.
export function formatStudentProfile(profile: StudentProfile, now = new Date()): string {
  const lines = [
    profile.name ? `Name: ${profile.name}` : "",
    profile.hometown ? `Hometown: ${profile.hometown}` : "",
    profile.lookingFor ? `Looking for: ${profile.lookingFor}` : "",
  ];

  if (profile.education.length > 0) {
    lines.push("Education:");
    for (const entry of profile.education) {
      const years = [
        entry.startYear ? `started ${entry.startYear}` : "",
        entry.endYear
          ? isGraduationExpected(entry.endYear, now)
            ? `expected to graduate ${entry.endYear}`
            : `graduated ${entry.endYear}`
          : "",
      ]
        .filter(Boolean)
        .join(", ");
      const details = [
        sentence("Degree", entry.degree),
        sentence("Major(s)", entry.majors),
        sentence("Minor(s)", entry.minors),
        sentence("Activities", entry.activities),
      ];
      const school = entry.school || "School not given";
      const heading = years ? `${school} (${years}).` : `${school}.`;
      lines.push(`- ${[heading, ...details].filter(Boolean).join(" ")}`);
    }
  }

  if (profile.experience.length > 0) {
    lines.push("Experience:");
    for (const entry of profile.experience) {
      const role = [entry.title, entry.organization].filter(Boolean).join(" at ");
      const years = entry.current
        ? entry.startYear
          ? `${entry.startYear} to present`
          : "current"
        : yearRange(entry.startYear, entry.endYear).replace(" – ", " to ");
      const heading = [role, years ? `(${years})` : ""].filter(Boolean).join(" ");
      lines.push(`- ${[heading, oneLine(entry.description)].filter(Boolean).join(": ")}`);
    }
  }

  return lines.filter(Boolean).join("\n");
}
