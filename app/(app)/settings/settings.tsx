"use client";

// How the student wants Nurbo to work for them. Details about who they are
// belong on the Profile page instead, so it has room to grow.
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ChevronDownIcon, PlusIcon, TrashIcon } from "../../../components/icons";
import { useMessageBar } from "../../../components/message-bar";
import { cleanEmailRule, MAX_EMAIL_RULE_LENGTH, MAX_EMAIL_RULES } from "../../../lib/email-rules";
import {
  CHECK_IN_CHOICES,
  FOLLOW_UP_CHOICES,
  type FlagChoice,
  type FlagSettings,
} from "../../../lib/flag-settings";
import { saveTheme, savedTheme, subscribeToTheme, type Theme } from "../../../lib/theme";
import { useAccountData } from "../../account-data-provider";
import EmailSignatureSettings from "./email-signature";

// The saved theme comes from page.tsx, which reads its cookie on the server.
export default function Settings({ initialTheme }: { initialTheme: Theme }) {
  return (
    <main className="page">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-accent">Settings</h1>
        <p className="mt-1.5 text-sm text-foreground/60">Adjust how Nurbo works for you.</p>
      </header>

      <Appearance initialTheme={initialTheme} />
      <EmailRules />
      <EmailSignatureSettings />
      <FollowUpFlags />
    </main>
  );
}

// The limit only comes up when it's reached, as an error.
const LIMIT_MESSAGE = `You can have up to ${MAX_EMAIL_RULES} rules. Delete one to add another.`;

// Adds a rule at index, or at the end if the list is shorter now.
function withRule(rules: string[], rule: string, index = rules.length): string[] {
  if (rules.length >= MAX_EMAIL_RULES) throw new Error(LIMIT_MESSAGE);
  return rules.toSpliced(Math.min(index, rules.length), 0, rule);
}

// Removes the rule at index, or the same rule elsewhere if the list has
// changed since it was shown.
function withoutRule(rules: string[], rule: string, index: number): string[] {
  const at = rules[index] === rule ? index : rules.indexOf(rule);
  return at === -1 ? rules : rules.toSpliced(at, 1);
}

// Rules Nurbo adds to its own when drafting and revising emails (see
// lib/email-rules.ts). Adding or deleting one shows right away and saves in
// the background; if the save fails, the change is undone on screen and an
// error shows. Deleting shows an Undo bar instead of asking first, like
// removing a person from Relationships.
function EmailRules() {
  const { emailRules, saveEmailRules } = useAccountData();
  const { showMessage, showError, hideMessage, hideError } = useMessageBar();
  const [newRule, setNewRule] = useState("");

  async function save(change: (rules: string[]) => string[]): Promise<boolean> {
    hideError();
    try {
      await saveEmailRules(change);
      return true;
    } catch (error: unknown) {
      showError(
        error instanceof Error ? error.message : "Couldn't save your rules. Please try again.",
      );
      return false;
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const rule = cleanEmailRule(newRule);
    if (!rule) return;

    // At the limit, the new rule stays in the box, so it can be added after
    // deleting another.
    if (emailRules.length >= MAX_EMAIL_RULES) {
      showError(LIMIT_MESSAGE);
      return;
    }

    setNewRule("");
    if (!(await save((rules) => withRule(rules, rule)))) {
      // Back in the box to try again, unless something new was typed since.
      setNewRule((current) => current || rule);
    }
  }

  function handleDelete(rule: string, index: number) {
    showMessage("Rule deleted.", {
      label: "Undo",
      onClick: () => undoDelete(rule, index),
    });
    void save((rules) => withoutRule(rules, rule, index));
  }

  // Puts the rule back in the same spot.
  function undoDelete(rule: string, index: number) {
    hideMessage();
    void save((rules) => withRule(rules, rule, index));
  }

  return (
    <section className="card mt-6 max-w-2xl p-5 sm:p-6" aria-labelledby="email-rules-heading">
      <h2 id="email-rules-heading" className="text-sm font-semibold">
        Email rules
      </h2>
      <p className="field-hint">Your own rules for every email Nurbo writes or revises.</p>

      {emailRules.length > 0 ? (
        <ol className="mt-5 divide-y divide-foreground/10 rounded-lg border border-foreground/15">
          {emailRules.map((rule, index) => (
            <li key={`${index}-${rule}`} className="flex items-start gap-3 py-1.5 pr-1.5 pl-3.5">
              <span className="w-5 shrink-0 py-1 text-sm leading-6 text-foreground/45 tabular-nums">
                {index + 1}.
              </span>
              <span className="min-w-0 flex-1 py-1 text-sm leading-6 break-words">{rule}</span>
              <button
                type="button"
                onClick={() => handleDelete(rule, index)}
                aria-label={`Delete the rule “${rule}”`}
                title="Delete rule"
                className="flex size-8 shrink-0 items-center justify-center rounded-md text-foreground/50 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-40"
              >
                <TrashIcon className="size-4" />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-5 rounded-lg border border-dashed border-foreground/15 px-4 py-6 text-center text-sm text-foreground/50">
          No rules yet, so Nurbo uses its default style.
        </p>
      )}

      <form onSubmit={handleAdd} className="mt-4 flex gap-3">
        <label htmlFor="new-email-rule" className="sr-only">
          New rule
        </label>
        <input
          id="new-email-rule"
          type="text"
          autoComplete="off"
          maxLength={MAX_EMAIL_RULE_LENGTH}
          className="input h-9 min-w-0 flex-1 py-0"
          placeholder="Add a rule, like “Sign off with ‘Best,’”"
          value={newRule}
          onChange={(event) => setNewRule(event.target.value)}
        />
        <button
          type="submit"
          disabled={!newRule.trim()}
          className="btn btn-primary h-9 py-0"
        >
          <PlusIcon />
          Add
        </button>
      </form>
    </section>
  );
}

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// Light or dark colors, saved on this device rather than with the account
// (see lib/theme.ts). The server renders the saved choice it read from the
// cookie, so a reload doesn't briefly show another option selected.
function Appearance({ initialTheme }: { initialTheme: Theme }) {
  const theme = useSyncExternalStore(subscribeToTheme, savedTheme, () => initialTheme);

  return (
    <section className="card mt-8 max-w-2xl p-5 sm:p-6" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" className="text-sm font-semibold">
        Appearance
      </h2>
      <p className="field-hint">
        System matches your device&apos;s light or dark mode. Saved on this device only.
      </p>

      <div
        role="radiogroup"
        aria-labelledby="appearance-heading"
        className="mt-5 inline-flex gap-1 rounded-lg border border-foreground/15 p-1"
      >
        {THEME_OPTIONS.map(({ value, label }) => (
          <label
            key={value}
            className="cursor-pointer rounded-md px-3.5 py-1.5 text-sm font-medium text-foreground/60 transition-colors hover:text-foreground has-checked:bg-foreground/10 has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => saveTheme(value)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </section>
  );
}

// When the Relationships page flags people, saved to the account (see
// lib/flag-settings.ts). A choice shows right away and saves in the
// background; if the save fails, it goes back and an error shows.
function FollowUpFlags() {
  const { flagSettings, saveFlagSettings } = useAccountData();
  const { showError, hideError } = useMessageBar();

  async function save(change: Partial<FlagSettings>) {
    hideError();
    try {
      await saveFlagSettings(change);
    } catch (error: unknown) {
      showError(
        error instanceof Error
          ? error.message
          : "Couldn't save your flag settings. Please try again.",
      );
    }
  }

  return (
    <section className="card mt-6 max-w-2xl p-5 sm:p-6" aria-labelledby="flags-heading">
      <h2 id="flags-heading" className="text-sm font-semibold">
        Follow-up flags
      </h2>
      <p className="field-hint">
        Flags on the Relationships page for people it&apos;s time to contact again.
      </p>

      <div className="mt-5 divide-y divide-foreground/10 rounded-lg border border-foreground/15">
        <FlagSetting
          id="follow-up-days"
          label="Follow up"
          hint="People you've contacted who haven't replied yet."
          value={flagSettings.followUpDays}
          choices={FOLLOW_UP_CHOICES}
          onChange={(days) => void save({ followUpDays: days })}
        />
        <FlagSetting
          id="check-in-days"
          label="Check in"
          hint="People you've met."
          value={flagSettings.checkInDays}
          choices={CHECK_IN_CHOICES}
          onChange={(days) => void save({ checkInDays: days })}
        />
      </div>
    </section>
  );
}

function FlagSetting({
  id,
  label,
  hint,
  value,
  choices,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: number;
  choices: FlagChoice[];
  onChange: (days: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 py-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-xs leading-5 text-foreground/55">
          {hint}
        </p>
      </div>
      <span className="relative flex items-center">
        <select
          id={id}
          aria-describedby={`${id}-hint`}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="w-40 cursor-pointer appearance-none rounded-lg border border-foreground/25 bg-transparent py-1.5 pr-8 pl-3 text-sm text-foreground transition-colors hover:border-foreground/40 hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {choices.map((choice) => (
            <option key={choice.days} value={choice.days}>
              {choice.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-2.5 size-3.5 text-foreground/50" />
      </span>
    </div>
  );
}
