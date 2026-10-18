"use client";

import { useState, useSyncExternalStore } from "react";
import {
  getServerStudentProfileSnapshot,
  getStudentProfileSnapshot,
  readStudentProfile,
  saveStudentProfile,
  subscribeToStudentProfile,
  type StudentProfile,
} from "../../lib/profile";

const textFields: {
  key: "study" | "interests";
  label: string;
}[] = [
  { key: "study", label: "Major(s) + Minor(s)" },
  { key: "interests", label: "Career Interests" },
];

const graduationYears = [2026, 2027, 2028, 2029, 2030];

export default function ProfilePage() {
  const savedProfile = useSyncExternalStore(
    subscribeToStudentProfile,
    getStudentProfileSnapshot,
    getServerStudentProfileSnapshot,
  );

  return (
    <ProfileForm
      key={savedProfile}
      initialProfile={readStudentProfile(savedProfile)}
    />
  );
}

function ProfileForm({ initialProfile }: { initialProfile: StudentProfile }) {
  const [profile, setProfile] = useState<StudentProfile>(initialProfile);
  const [message, setMessage] = useState("");
  const [isSaved, setIsSaved] = useState(false);

  function updateField(field: keyof StudentProfile, value: string) {
    setProfile((current) => ({ ...current, [field]: value }));
    setMessage("");
    setIsSaved(false);
  }

  function saveProfile() {
    try {
      saveStudentProfile(profile);
      setIsSaved(true);
    } catch {
      setIsSaved(false);
      setMessage("Could not save the profile in this browser.");
    }
  }

  return (
    <main className="max-w-2xl space-y-6 p-8">
      <div>
        <h1 className="text-3xl font-bold">Your Profile</h1>

      </div>

      <label className="block">
        <span className="font-medium">Name</span>
        <input
          className="mt-2 w-full rounded border p-3"
          value={profile.name}
          onChange={(event) => updateField("name", event.target.value)}
        />
      </label>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block flex-1">
          <span className="font-medium">School</span>
          <input
            className="mt-2 h-12 w-full rounded border px-3"
            value={profile.school}
            onChange={(event) => updateField("school", event.target.value)}
          />
        </label>

        <label className="block sm:w-48">
          <span className="font-medium">Graduation Year</span>
          <select
            className="mt-2 h-12 w-full rounded border px-3"
            value={profile.year}
            onChange={(event) => updateField("year", event.target.value)}
          >
            <option value="">select year</option>
            {graduationYears.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
      </div>

      {textFields.map(({ key, label }) => (
        <label key={key} className="block">
          <span className="font-medium">{label}</span>
          <input
            className="mt-2 w-full rounded border p-3"
            value={profile[key]}
            onChange={(event) => updateField(key, event.target.value)}
          />
        </label>
      ))}

      <label className="block">
        <span className="font-medium">Experience</span>
        <textarea
          className="mt-2 min-h-32 w-full rounded border p-3"
          value={profile.experience}
          onChange={(event) => updateField("experience", event.target.value)}
        />
      </label>

      <button
        type="button"
        onClick={saveProfile}
        className="rounded border px-4 py-2 font-medium"
        aria-label={isSaved ? "Profile saved" : "Save profile"}
      >
        {isSaved ? (
          <svg
            aria-hidden="true"
            className="h-5 w-5 animate-[bounce_0.5s_ease-in-out_1]"
            viewBox="0 0 20 20"
            fill="none"
          >
            <path
              d="m4 10 4 4 8-8"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          "Save"
        )}
      </button>

      <p aria-live="polite" className="text-sm">
        {message}
      </p>
    </main>
  );
}