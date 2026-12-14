"use client";

// Education and Experience on the Profile page: lists of entries, like
// LinkedIn's. Each entry is added or edited in a popup, and saving the popup
// saves the profile right away. Entries are kept newest first.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  BriefcaseIcon,
  ChevronDownIcon,
  GraduationCapIcon,
  PencilIcon,
  PlusIcon,
  SpinnerIcon,
} from "../../../components/icons";
import {
  EMPTY_EDUCATION,
  EMPTY_EXPERIENCE,
  sortEducation,
  sortExperience,
  yearRange,
  type EducationEntry,
  type ExperienceEntry,
  type StudentProfile,
} from "../../../lib/profile";

type SaveProfile = (profile: StudentProfile) => Promise<void>;

// The entry the popup is open for: its place in the list, or "new" for one
// being added.
type Editing = number | "new" | null;

export function EducationSection({
  profile,
  onSave,
}: {
  profile: StudentProfile;
  onSave: SaveProfile;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const entries = profile.education;

  function save(list: EducationEntry[]) {
    return onSave({ ...profile, education: sortEducation(list) });
  }

  return (
    <EntrySection
      title="Education"
      addLabel="Add school"
      emptyText="Add your schools, like your college and high school, with your majors, minors and activities."
      onAdd={() => setEditing("new")}
      dialog={
        editing === null ? null : (
          <EducationDialog
            initial={editing === "new" ? EMPTY_EDUCATION : entries[editing]}
            onSave={(entry) =>
              save(
                // A new entry goes first, so it shows above any with the
                // same years once the list is sorted.
                editing === "new"
                  ? [entry, ...entries]
                  : entries.map((old, index) => (index === editing ? entry : old)),
              )
            }
            onDelete={
              editing === "new"
                ? undefined
                : () => save(entries.filter((_, index) => index !== editing))
            }
            onClose={() => setEditing(null)}
          />
        )
      }
    >
      {entries.map((entry, index) => (
        <EntryRow
          key={index}
          icon={<GraduationCapIcon className="size-5" />}
          title={entry.school || "School not given"}
          onEdit={() => setEditing(index)}
        >
          <Detail>{[entry.degree, entry.majors].filter(Boolean).join(", ")}</Detail>
          <Detail>{entry.minors ? `Minor in ${entry.minors}` : ""}</Detail>
          <Detail muted>{yearRange(entry.startYear, entry.endYear)}</Detail>
          <Detail muted>
            {entry.activities ? `Activities and societies: ${entry.activities}` : ""}
          </Detail>
        </EntryRow>
      ))}
    </EntrySection>
  );
}

export function ExperienceSection({
  profile,
  onSave,
}: {
  profile: StudentProfile;
  onSave: SaveProfile;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const entries = profile.experience;

  function save(list: ExperienceEntry[]) {
    return onSave({ ...profile, experience: sortExperience(list) });
  }

  return (
    <EntrySection
      title="Experience"
      addLabel="Add role"
      emptyText="Add jobs, internships, research, leadership roles and projects."
      onAdd={() => setEditing("new")}
      dialog={
        editing === null ? null : (
          <ExperienceDialog
            initial={editing === "new" ? EMPTY_EXPERIENCE : entries[editing]}
            onSave={(entry) =>
              save(
                // A new entry goes first, so it shows above any with the
                // same years once the list is sorted.
                editing === "new"
                  ? [entry, ...entries]
                  : entries.map((old, index) => (index === editing ? entry : old)),
              )
            }
            onDelete={
              editing === "new"
                ? undefined
                : () => save(entries.filter((_, index) => index !== editing))
            }
            onClose={() => setEditing(null)}
          />
        )
      }
    >
      {entries.map((entry, index) => (
        <EntryRow
          key={index}
          icon={<BriefcaseIcon className="size-5" />}
          title={entry.title || "Role not given"}
          onEdit={() => setEditing(index)}
        >
          <Detail>{entry.organization}</Detail>
          <Detail muted>
            {entry.current
              ? `${entry.startYear ? `${entry.startYear} – ` : ""}Present`
              : yearRange(entry.startYear, entry.endYear)}
          </Detail>
          <Detail preserveLines>{entry.description}</Detail>
        </EntryRow>
      ))}
    </EntrySection>
  );
}

function EntrySection({
  title,
  addLabel,
  emptyText,
  onAdd,
  dialog,
  children,
}: {
  title: string;
  addLabel: string;
  emptyText: string;
  onAdd: () => void;
  dialog: ReactNode;
  children: ReactNode[];
}) {
  const headingId = `${title.toLowerCase()}-heading`;
  return (
    <section className="card mt-6 max-w-2xl" aria-labelledby={headingId}>
      <div className="flex items-center justify-between gap-4 px-5 pt-5 sm:px-6 sm:pt-6">
        <h2 id={headingId} className="text-sm font-semibold">
          {title}
        </h2>
        <button type="button" onClick={onAdd} className="btn btn-secondary px-2.5 py-1 text-xs">
          <PlusIcon className="size-3.5" />
          {addLabel}
        </button>
      </div>
      {children.length > 0 ? (
        <ul className="divide-y divide-foreground/10 px-5 pb-1 sm:px-6">{children}</ul>
      ) : (
        <p className="field-hint px-5 pt-2 pb-5 sm:px-6 sm:pb-6">{emptyText}</p>
      )}
      {dialog}
    </section>
  );
}

function EntryRow({
  icon,
  title,
  onEdit,
  children,
}: {
  icon: ReactNode;
  title: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3.5 py-4">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-foreground/15 bg-foreground/[0.04] text-foreground/60"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold wrap-anywhere">{title}</p>
        {children}
      </div>
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${title}`}
        title="Edit"
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-foreground/60 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
      >
        <PencilIcon className="size-4" />
      </button>
    </li>
  );
}

// One line under an entry's title. Nothing is shown when it's empty.
function Detail({
  muted = false,
  preserveLines = false,
  children,
}: {
  muted?: boolean;
  // Keeps line breaks, as in experience written as one block of text before
  // the Profile page had entries.
  preserveLines?: boolean;
  children: string;
}) {
  if (!children.trim()) return null;
  return (
    <p
      className={`mt-0.5 text-sm wrap-anywhere ${muted ? "text-foreground/60" : "text-foreground/80"} ${
        preserveLines ? "mt-1.5 whitespace-pre-line" : ""
      }`}
    >
      {children}
    </p>
  );
}

function EducationDialog({
  initial,
  onSave,
  onDelete,
  onClose,
}: {
  initial: EducationEntry;
  onSave: (entry: EducationEntry) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [entry, setEntry] = useState(initial);
  // Empty required fields show their errors once Save has been tried. Years
  // that can't be right show theirs as soon as both are picked.
  const [showErrors, setShowErrors] = useState(false);
  const errors = {
    school: showErrors && !entry.school.trim() ? "Enter a school." : "",
    endYear: yearsProblem(entry.startYear, entry.endYear),
  };
  function update(field: keyof EducationEntry, value: string) {
    setEntry((current) => ({ ...current, [field]: value }));
  }

  return (
    <EntryDialog
      heading={onDelete ? "Edit school" : "Add school"}
      check={() => {
        setShowErrors(true);
        return Boolean(entry.school.trim()) && !errors.endYear;
      }}
      onSave={() => onSave(trimmed(entry))}
      onDelete={onDelete}
      onClose={onClose}
    >
      <TextField
        label="School"
        required
        autoFocus
        value={entry.school}
        error={errors.school}
        onChange={(value) => update("school", value)}
      />
      <TextField
        label="Degree"
        value={entry.degree}
        onChange={(value) => update("degree", value)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Major(s)"
          value={entry.majors}
          onChange={(value) => update("majors", value)}
        />
        <TextField
          label="Minor(s)"
          value={entry.minors}
          onChange={(value) => update("minors", value)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <YearField
          label="Start year"
          value={entry.startYear}
          onChange={(value) => update("startYear", value)}
        />
        <YearField
          label="End year"
          value={entry.endYear}
          error={errors.endYear}
          onChange={(value) => update("endYear", value)}
        />
      </div>
      <TextField
        label="Activities and societies"
        multiline
        maxLength={300}
        value={entry.activities}
        placeholder="Example: Delta Sigma Pi, 180 Degrees Consulting"
        onChange={(value) => update("activities", value)}
      />
    </EntryDialog>
  );
}

function ExperienceDialog({
  initial,
  onSave,
  onDelete,
  onClose,
}: {
  initial: ExperienceEntry;
  onSave: (entry: ExperienceEntry) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [entry, setEntry] = useState(initial);
  // Empty required fields show their errors once Save has been tried. Years
  // that can't be right show theirs as soon as both are picked.
  const [showErrors, setShowErrors] = useState(false);
  const errors = {
    title: showErrors && !entry.title.trim() ? "Enter a title." : "",
    organization: showErrors && !entry.organization.trim() ? "Enter an organization." : "",
    endYear: entry.current ? "" : yearsProblem(entry.startYear, entry.endYear),
  };
  function update(field: Exclude<keyof ExperienceEntry, "current">, value: string) {
    setEntry((current) => ({ ...current, [field]: value }));
  }

  return (
    <EntryDialog
      heading={onDelete ? "Edit role" : "Add role"}
      check={() => {
        setShowErrors(true);
        return Boolean(entry.title.trim() && entry.organization.trim()) && !errors.endYear;
      }}
      onSave={() => onSave(trimmed({ ...entry, endYear: entry.current ? "" : entry.endYear }))}
      onDelete={onDelete}
      onClose={onClose}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Title"
          required
          autoFocus
          value={entry.title}
          error={errors.title}
          onChange={(value) => update("title", value)}
        />
        <TextField
          label="Organization"
          required
          value={entry.organization}
          error={errors.organization}
          onChange={(value) => update("organization", value)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <YearField
          label="Start year"
          value={entry.startYear}
          onChange={(value) => update("startYear", value)}
        />
        <YearField
          label="End year"
          value={entry.current ? "" : entry.endYear}
          emptyLabel={entry.current ? "Present" : undefined}
          disabled={entry.current}
          error={errors.endYear}
          onChange={(value) => update("endYear", value)}
        />
      </div>
      <label className="flex items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={entry.current}
          onChange={(event) =>
            setEntry((current) => ({ ...current, current: event.target.checked }))
          }
          className="size-4 accent-accent"
        />
        I currently work here
      </label>
      <TextField
        label="Description"
        multiline
        // About three resume bullets, which usually take two lines each here.
        rows={6}
        maxLength={1500}
        value={entry.description}
        placeholder="Projects, problems you solved, or results you achieved"
        onChange={(value) => update("description", value)}
      />
    </EntryDialog>
  );
}

// The popup both kinds of entry use. Problems with a field show under that
// field. Saving or deleting closes it once the profile is saved. If that
// fails, it stays open with the error at the bottom, since the page's
// message bar is behind it. Deleting doesn't ask first: what's in an entry is
// usually on the student's resume too.
function EntryDialog({
  heading,
  check,
  onSave,
  onDelete,
  onClose,
  children,
}: {
  heading: string;
  // Shows any problems under their fields, and returns whether the entry can
  // be saved.
  check: () => boolean;
  onSave: () => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Which button's action is on its way.
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function run(kind: "save" | "delete", action: () => Promise<void>) {
    setBusy(kind);
    setError("");
    try {
      await action();
      dialogRef.current?.close();
    } catch (failure: unknown) {
      setError(
        failure instanceof Error ? failure.message : "Couldn't save your profile. Please try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!check()) {
      // After the errors appear, the cursor goes to the first field with one.
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(),
      );
      return;
    }
    void run("save", onSave);
  }

  return (
    <dialog
      ref={dialogRef}
      // Fires on Escape and on close().
      onClose={onClose}
      // Escape waits while a save is on its way.
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      aria-labelledby="entry-dialog-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-foreground/15 bg-background p-6 text-foreground shadow-2xl shadow-black/50 backdrop:bg-black/60 light:shadow-black/15 light:backdrop:bg-black/30"
    >
      {/* noValidate: required fields show this page's own errors, not the
          browser's bubbles. */}
      <form ref={formRef} noValidate onSubmit={handleSubmit} onInput={() => setError("")}>
        <h2 id="entry-dialog-title" className="text-base font-semibold">
          {heading}
        </h2>
        <div className="mt-5 space-y-4">{children}</div>

        {error ? (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {onDelete ? (
            <button
              type="button"
              onClick={() => void run("delete", onDelete)}
              disabled={busy !== null}
              className="btn -ml-3 px-3 text-danger hover:bg-danger/10"
            >
              Delete
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={busy !== null}
            className="btn ml-auto px-3 text-foreground/70 hover:text-foreground"
          >
            Cancel
          </button>
          <button type="submit" disabled={busy !== null} className="btn btn-primary min-w-20">
            {busy === "save" ? (
              <>
                <SpinnerIcon />
                Saving…
              </>
            ) : (
              "Save"
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  error = "",
  required = false,
  autoFocus = false,
  multiline = false,
  rows,
  maxLength = 150,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  required?: boolean;
  autoFocus?: boolean;
  multiline?: boolean;
  // How many lines tall a multiline field starts.
  rows?: number;
  maxLength?: number;
}) {
  const errorId = useId();
  const shared = {
    value,
    placeholder,
    required,
    autoFocus,
    maxLength,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div>
      <label className="block">
        <span className="field-label">
          {label}
          {required ? "*" : null}
        </span>
        {multiline ? (
          <textarea {...shared} rows={rows} className="input mt-2 min-h-20 resize-y" />
        ) : (
          <input {...shared} type="text" className="input mt-2" />
        )}
      </label>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

// A problem with the field above it, or nothing.
export function FieldError({ id, message }: { id: string; message: string }) {
  return message ? (
    <p id={id} className="mt-1.5 text-sm text-danger">
      {message}
    </p>
  ) : null;
}

// The years to choose from, newest first. A saved year outside the list is
// added, so it still shows.
const YEARS = Array.from({ length: 136 }, (_, index) => String(2035 - index));

function yearOptions(value: string): string[] {
  return value && !YEARS.includes(value)
    ? [...YEARS, value].sort((a, b) => Number(b) - Number(a))
    : YEARS;
}

function YearField({
  label,
  value,
  onChange,
  error = "",
  disabled = false,
  emptyLabel = "Year",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  const errorId = useId();
  return (
    <div>
      <label className="block">
        <span className="field-label">{label}</span>
        <span className="relative mt-2 block">
          <select
            value={value}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => onChange(event.target.value)}
            className="input appearance-none pr-10 disabled:opacity-60"
          >
            <option value="">{emptyLabel}</option>
            {yearOptions(value).map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-foreground/50" />
        </span>
      </label>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function yearsProblem(startYear: string, endYear: string): string {
  return startYear && endYear && Number(endYear) < Number(startYear)
    ? "The end year can't be before the start year."
    : "";
}

// Spaces at either end of each field are dropped.
function trimmed<T extends Record<string, string | boolean>>(entry: T): T {
  return Object.fromEntries(
    Object.entries(entry).map(([key, value]) => [
      key,
      typeof value === "string" ? value.trim() : value,
    ]),
  ) as T;
}
