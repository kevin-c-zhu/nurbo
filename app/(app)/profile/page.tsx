"use client";

import { useRef, useState, type ChangeEvent } from "react";
import type { StudentProfile } from "../../../lib/profile";
import { ChevronDownIcon, SpinnerIcon, UploadIcon } from "../../../components/icons";
import { useMessageBar } from "../../../components/message-bar";
import { useAccountData } from "../../account-data-provider";

const textFields: {
  key: "study" | "interests";
  label: string;
}[] = [
  { key: "study", label: "Major(s) and minor(s)" },
  { key: "interests", label: "Career interests" },
];

const graduationYears = [2026, 2027, 2028, 2029, 2030];

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export default function ProfilePage() {
  const { profile, profileRevision, saveProfile } = useAccountData();

  // The form keeps its own copy while the student edits. It starts over only
  // when the saved profile is replaced from elsewhere (see profileRevision),
  // not after its own Save, so the Saved checkmark stays.
  return <ProfileForm key={profileRevision} initialProfile={profile} onSave={saveProfile} />;
}

function ProfileForm({
  initialProfile,
  onSave,
}: {
  initialProfile: StudentProfile;
  onSave: (profile: StudentProfile) => Promise<void>;
}) {
  const [profile, setProfile] = useState<StudentProfile>(initialProfile);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isReadingResume, setIsReadingResume] = useState(false);
  const { showError, hideError } = useMessageBar();
  const resumeInputRef = useRef<HTMLInputElement>(null);

  function updateField(field: keyof StudentProfile, value: string) {
    setProfile((current) => ({ ...current, [field]: value }));
    hideError();
    setIsSaved(false);
  }

  async function saveProfile() {
    setIsSaving(true);
    try {
      await onSave(profile);
      hideError();
      setIsSaved(true);
    } catch (error: unknown) {
      setIsSaved(false);
      showError(
        error instanceof Error ? error.message : "Couldn't save your profile. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleResumeUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear the picker so choosing the same file again still triggers a change.
    event.target.value = "";
    if (!file) return;

    if (file.type && file.type !== "application/pdf") {
      showError("Upload your resume as a PDF file.");
      return;
    }

    if (file.size > MAX_RESUME_BYTES) {
      showError("The resume must be 5 MB or smaller.");
      return;
    }

    hideError();
    setIsReadingResume(true);

    try {
      const formData = new FormData();
      formData.append("resume", file);
      const response = await fetch("/api/parse-resume", { method: "POST", body: formData });
      const data: unknown = await response.json();

      if (!response.ok) {
        const errorMessage =
          typeof data === "object" && data !== null && "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Could not read the resume. Please try again.";
        showError(errorMessage);
        return;
      }

      if (
        typeof data !== "object" ||
        data === null ||
        !("experience" in data) ||
        typeof data.experience !== "string"
      ) {
        showError("The resume could not be read. Please try again.");
        return;
      }

      updateField("experience", data.experience);
    } catch {
      showError("Could not reach the server. Is npm run dev still running?");
    } finally {
      setIsReadingResume(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10 md:px-10 md:py-12">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-accent">Your profile</h1>
        <p className="mt-1.5 text-sm text-foreground/60">
          These details are used to personalize every email you generate.
        </p>
      </header>

      <div className="card mt-8">
        <div className="space-y-5 p-5 sm:p-6">
          <label className="block">
            <span className="field-label">Name</span>
            <input
              className="input mt-2"
              value={profile.name}
              onChange={(event) => updateField("name", event.target.value)}
            />
          </label>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
            <label className="block flex-1">
              <span className="field-label">School</span>
              <input
                className="input mt-2"
                value={profile.school}
                onChange={(event) => updateField("school", event.target.value)}
              />
            </label>

            <label className="block sm:w-48">
              <span className="field-label">Graduation year</span>
              <span className="relative mt-2 block">
                <select
                  className="input appearance-none pr-10"
                  value={profile.year}
                  onChange={(event) => updateField("year", event.target.value)}
                >
                  <option value="">Select year</option>
                  {graduationYears.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-foreground/50" />
              </span>
            </label>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {textFields.map(({ key, label }) => (
              <label key={key} className="block">
                <span className="field-label">{label}</span>
                <input
                  className="input mt-2"
                  value={profile[key]}
                  onChange={(event) => updateField(key, event.target.value)}
                />
              </label>
            ))}
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <label htmlFor="experience" className="field-label">
                Experience
              </label>
              <button
                type="button"
                onClick={() => resumeInputRef.current?.click()}
                disabled={isReadingResume}
                className="btn btn-secondary px-2.5 py-1 text-xs"
              >
                {isReadingResume ? (
                  <>
                    <SpinnerIcon className="size-3.5" />
                    Reading resume…
                  </>
                ) : (
                  <>
                    <UploadIcon className="size-3.5" />
                    Upload resume PDF
                  </>
                )}
              </button>
              <input
                ref={resumeInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={handleResumeUpload}
              />
            </div>
            <textarea
              id="experience"
              className="input mt-2 min-h-32 resize-y"
              value={profile.experience}
              onChange={(event) => updateField("experience", event.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-4 border-t border-foreground/10 px-5 py-4 sm:px-6">
          <button
            type="button"
            onClick={() => void saveProfile()}
            disabled={isSaving}
            className="btn btn-primary min-w-24"
            aria-label={isSaving ? "Saving profile" : isSaved ? "Profile saved" : "Save profile"}
          >
            {isSaving ? (
              <>
                <SpinnerIcon />
                Saving…
              </>
            ) : isSaved ? (
              <>
                <svg
                  aria-hidden="true"
                  className="size-4 animate-[bounce_0.5s_ease-in-out_1]"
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
                Saved
              </>
            ) : (
              "Save"
            )}
          </button>
        </div>
      </div>
    </main>
  );
}
