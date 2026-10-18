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

export const PROFILE_STORAGE_KEY = "jetwork.student-profile";
const PROFILE_UPDATED_EVENT = "jetwork-profile-updated";

export function subscribeToStudentProfile(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(PROFILE_UPDATED_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(PROFILE_UPDATED_EVENT, onStoreChange);
  };
}

export function getStudentProfileSnapshot(): string {
  try {
    return window.localStorage.getItem(PROFILE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function getServerStudentProfileSnapshot(): string {
  return "";
}

export function saveStudentProfile(profile: StudentProfile) {
  window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
}

export function readStudentProfile(raw: string | null): StudentProfile {
  if (!raw) return { ...EMPTY_PROFILE };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { ...EMPTY_PROFILE };
    }

    const saved = parsed as Partial<StudentProfile>;
    return {
      name: typeof saved.name === "string" ? saved.name : "",
      school: typeof saved.school === "string" ? saved.school : "",
      study: typeof saved.study === "string" ? saved.study : "",
      year: typeof saved.year === "string" ? saved.year : "",
      interests: typeof saved.interests === "string" ? saved.interests : "",
      experience: typeof saved.experience === "string" ? saved.experience : "",
    };
  } catch {
    return { ...EMPTY_PROFILE };
  }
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