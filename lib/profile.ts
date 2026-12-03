// The student's details from the Profile page, used to personalize every
// email. They're saved to the student's account (see lib/account-data.ts) and
// shared with the pages by app/account-data-provider.tsx.
import { isRecord } from "./people";

export type StudentProfile = {
  name: string;
  school: string;
  study: string;
  year: string;
  interests: string;
  experience: string;
};

export const EMPTY_PROFILE: StudentProfile = {
  name: "",
  school: "",
  study: "",
  year: "",
  interests: "",
  experience: "",
};

const PROFILE_FIELDS = Object.keys(EMPTY_PROFILE) as (keyof StudentProfile)[];

// Keeps only the known fields, as text, so anything else sent or saved is
// ignored.
export function readStudentProfile(value: unknown): StudentProfile {
  const profile = { ...EMPTY_PROFILE };
  if (!isRecord(value)) return profile;

  for (const field of PROFILE_FIELDS) {
    const saved = value[field];
    if (typeof saved === "string") profile[field] = saved;
  }
  return profile;
}

export function isProfileEmpty(profile: StudentProfile): boolean {
  return PROFILE_FIELDS.every((field) => !profile[field].trim());
}

export function formatStudentProfile(profile: StudentProfile): string {
  return [
    profile.name ? `Name: ${profile.name}` : "",
    profile.school ? `School: ${profile.school}` : "",
    profile.study ? `Study: ${profile.study}` : "",
    profile.year ? `Year: ${profile.year}` : "",
    profile.interests ? `Career Interests: ${profile.interests}` : "",
    profile.experience ? `Experience: ${profile.experience}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
