"use client";

// The Profile page. Its details go into every email draft (see
// formatStudentProfile in lib/profile.ts). About you is a form with its own
// Save. Education and Experience are lists of entries, like LinkedIn's,
// that save as each one is added, edited or deleted (see ./entries.tsx). A
// resume PDF can fill in both lists, and the name if there isn't one yet.
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { SpinnerIcon, UploadIcon } from "../../../components/icons";
import { useMessageBar } from "../../../components/message-bar";
import { isRecord } from "../../../lib/people";
import {
  readEducation,
  readExperience,
  sortEducation,
  sortExperience,
  type EducationEntry,
  type ExperienceEntry,
  type StudentProfile,
} from "../../../lib/profile";
import { useAccountData } from "../../account-data-provider";
import { EducationSection, ExperienceSection, FieldError } from "./entries";

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export default function ProfilePage() {
  const { profile, profileRevision, saveProfile } = useAccountData();

  return (
    <main className="page">
      <header className="flex max-w-2xl flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-accent">Your profile</h1>
          <p className="mt-1.5 text-sm text-foreground/60">
            These details are used to personalize every email you generate.
          </p>
        </div>
        <ResumeImport profile={profile} onSave={saveProfile} />
      </header>

      {/* The form keeps its own copy while the student edits. It starts over
          only when the saved profile is replaced from elsewhere (see
          profileRevision), not after a save from this page, so the Saved
          checkmark stays. */}
      <AboutSection key={profileRevision} profile={profile} onSave={saveProfile} />
      <EducationSection profile={profile} onSave={saveProfile} />
      <ExperienceSection profile={profile} onSave={saveProfile} />
    </main>
  );
}

type About = Pick<StudentProfile, "name" | "hometown" | "lookingFor">;

function AboutSection({
  profile,
  onSave,
}: {
  profile: StudentProfile;
  onSave: (profile: StudentProfile) => Promise<void>;
}) {
  const [about, setAbout] = useState<About>({
    name: profile.name,
    hometown: profile.hometown,
    lookingFor: profile.lookingFor,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  // Like the Education and Experience popups: the error shows once Save has
  // been tried, and goes away when a name is typed.
  const [showErrors, setShowErrors] = useState(false);
  const nameError = showErrors && !about.name.trim() ? "Enter your name." : "";
  const nameRef = useRef<HTMLInputElement>(null);
  const { showError, hideError } = useMessageBar();

  // When a resume fills in the saved name, the field shows it too, unless
  // something has been typed there since.
  const [savedName, setSavedName] = useState(profile.name);
  if (profile.name !== savedName) {
    setSavedName(profile.name);
    if (!about.name.trim()) setAbout((current) => ({ ...current, name: profile.name }));
  }

  function update(field: keyof About, value: string) {
    setAbout((current) => ({ ...current, [field]: value }));
    hideError();
    setIsSaved(false);
  }

  async function save() {
    setShowErrors(true);
    if (!about.name.trim()) {
      // After the error appears, the cursor goes to the name.
      requestAnimationFrame(() => nameRef.current?.focus());
      return;
    }
    setIsSaving(true);
    try {
      // The lists as saved now, with this form's fields.
      await onSave({ ...profile, ...about });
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

  return (
    <section className="card mt-8 max-w-2xl" aria-labelledby="about-heading">
      <div className="space-y-5 p-5 sm:p-6">
        <h2 id="about-heading" className="text-sm font-semibold">
          About you
        </h2>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="block">
              <span className="field-label">Name*</span>
              <input
                ref={nameRef}
                className="input mt-2"
                required
                maxLength={150}
                value={about.name}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? "name-error" : undefined}
                onChange={(event) => update("name", event.target.value)}
              />
            </label>
            <FieldError id="name-error" message={nameError} />
          </div>
          <label className="block">
            <span className="field-label">Hometown</span>
            <input
              className="input mt-2"
              maxLength={150}
              value={about.hometown}
              onChange={(event) => update("hometown", event.target.value)}
            />
          </label>
        </div>

        <label className="block">
          <span className="field-label">What you&apos;re looking for</span>
          <span className="field-hint block">
            The more specific, the more each email can connect to the person you&apos;re writing to.
          </span>
          <textarea
            className="input mt-2 min-h-24 resize-y"
            maxLength={500}
            placeholder="Example: Deciding between product management and consulting, and recruiting for summer 2027 internships"
            value={about.lookingFor}
            onChange={(event) => update("lookingFor", event.target.value)}
          />
        </label>
      </div>

      <div className="flex items-center justify-end gap-4 border-t border-foreground/10 px-5 py-4 sm:px-6">
        <button
          type="button"
          onClick={() => void save()}
          disabled={isSaving}
          className="btn btn-primary min-w-24"
          aria-label={isSaving ? "Saving" : isSaved ? "Saved" : "Save"}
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
    </section>
  );
}

type ResumeEntries = { name: string; education: EducationEntry[]; experience: ExperienceEntry[] };

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// Like "your name, 2 schools and 3 roles".
function list(items: string[]): string {
  const shown = items.filter(Boolean);
  return shown.length > 1
    ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`
    : shown.join("");
}

// The entries a resume found, like "2 schools and 3 roles".
function describe({ education, experience }: ResumeEntries): string {
  return list([
    education.length ? plural(education.length, "school", "schools") : "",
    experience.length ? plural(experience.length, "role", "roles") : "",
  ]);
}

// Fills in Education and Experience from a resume PDF. Each list the resume
// has entries for is replaced, after asking if the profile already has some.
// The resume's name is used only when the profile has none.
function ResumeImport({
  profile,
  onSave,
}: {
  profile: StudentProfile;
  onSave: (profile: StudentProfile) => Promise<void>;
}) {
  const [isReading, setIsReading] = useState(false);
  const [pending, setPending] = useState<ResumeEntries | null>(null);
  const { showMessage, showError, hideError } = useMessageBar();
  const inputRef = useRef<HTMLInputElement>(null);

  async function apply(found: ResumeEntries) {
    setPending(null);
    const fillsName = !profile.name.trim() && Boolean(found.name);
    try {
      await onSave({
        ...profile,
        name: fillsName ? found.name : profile.name,
        education: found.education.length ? sortEducation(found.education) : profile.education,
        experience: found.experience.length ? sortExperience(found.experience) : profile.experience,
      });
      showMessage(
        `Added ${list([fillsName ? "your name" : "", describe(found)])} from your resume. Check them over and edit as needed.`,
      );
    } catch (error: unknown) {
      showError(
        error instanceof Error ? error.message : "Couldn't save your profile. Please try again.",
      );
    }
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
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
    setIsReading(true);
    let found: ResumeEntries;
    try {
      const formData = new FormData();
      formData.append("resume", file);
      const response = await fetch("/api/parse-resume", { method: "POST", body: formData });
      const data: unknown = await response.json();

      if (!response.ok || !isRecord(data)) {
        showError(
          isRecord(data) && typeof data.error === "string"
            ? data.error
            : "Could not read the resume. Please try again.",
        );
        return;
      }
      found = {
        name: typeof data.name === "string" ? data.name.trim() : "",
        education: readEducation(data.education),
        experience: readExperience(data.experience),
      };
    } catch {
      showError("Could not reach the server. Is npm run dev still running?");
      return;
    } finally {
      setIsReading(false);
    }

    const replaces =
      (found.education.length > 0 && profile.education.length > 0) ||
      (found.experience.length > 0 && profile.experience.length > 0);
    if (replaces) {
      setPending(found);
    } else {
      await apply(found);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isReading}
        className="btn btn-secondary py-[7px]"
      >
        {isReading ? (
          <>
            <SpinnerIcon />
            Reading resume…
          </>
        ) : (
          <>
            <UploadIcon />
            Fill in from resume
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleUpload}
      />
      {pending ? (
        <ReplaceDialog
          found={pending}
          onReplace={() => void apply(pending)}
          onCancel={() => setPending(null)}
        />
      ) : null}
    </>
  );
}

function ReplaceDialog({
  found,
  onReplace,
  onCancel,
}: {
  found: ResumeEntries;
  onReplace: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lists = [
    found.education.length ? "education" : "",
    found.experience.length ? "experience" : "",
  ]
    .filter(Boolean)
    .join(" and ");

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      // Fires on Escape.
      onClose={onCancel}
      aria-labelledby="replace-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-foreground/15 bg-background p-6 text-foreground shadow-2xl shadow-black/50 backdrop:bg-black/60 light:shadow-black/15 light:backdrop:bg-black/30"
    >
      <h2 id="replace-title" className="text-base font-semibold">
        Replace your {lists}?
      </h2>
      <p className="mt-1.5 text-sm text-foreground/60">
        Your resume has {describe(found)}. They&apos;ll replace the {lists} on your profile.
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="btn px-3 text-foreground/70 hover:text-foreground"
        >
          Cancel
        </button>
        <button type="button" autoFocus onClick={onReplace} className="btn btn-primary">
          Replace
        </button>
      </div>
    </dialog>
  );
}
