"use client";

// This file is a Client Component. That means it can use React state
// (remembering what the user typed) and respond to button clicks.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  formatStudentProfile,
  getServerStudentProfileSnapshot,
  getStudentProfileSnapshot,
  readStudentProfile,
  subscribeToStudentProfile,
} from "../lib/profile";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  SendIcon,
  SparklesIcon,
  SpinnerIcon,
} from "../components/icons";
import {
  formatPersonDetails,
  isEmailLookup,
  isRecord,
  type FacultyDetails,
  type Person,
} from "../lib/people";
import {
  isRelationshipDetails,
  recordSentEmail,
  type RelationshipDetails,
} from "../lib/relationships";
import { useEmailDraft } from "./email-draft-provider";
import PeopleFinder from "./people-finder";

type GoogleStatus = {
  enabled: boolean;
  configured: boolean;
  connected: boolean;
  email: string | null;
};

function isGoogleStatus(value: unknown): value is GoogleStatus {
  return (
    typeof value === "object" &&
    value !== null &&
    "enabled" in value &&
    typeof value.enabled === "boolean" &&
    "configured" in value &&
    typeof value.configured === "boolean" &&
    "connected" in value &&
    typeof value.connected === "boolean" &&
    "email" in value &&
    (typeof value.email === "string" || value.email === null)
  );
}

export default function EmailComposer() {
  const savedProfile = useSyncExternalStore(
    subscribeToStudentProfile,
    getStudentProfileSnapshot,
    getServerStudentProfileSnapshot,
  );
  const aboutYou = formatStudentProfile(readStudentProfile(savedProfile));
  // These live in EmailDraftProvider so they survive switching pages.
  const draft = useEmailDraft();
  const [aboutProfessional, setAboutProfessional] = draft.aboutProfessional;
  const [recipientEmail, setRecipientEmail] = draft.recipientEmail;
  const [subjectLine, setSubjectLine] = draft.subjectLine;
  const [emailDraft, setEmailDraft] = draft.emailDraft;
  const [recipientNote, setRecipientNote] = draft.recipientNote;
  const emailLookupRef = draft.emailLookupRef;
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [mailNotice, setMailNotice] = useState("");
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [isFindingEmail, setIsFindingEmail] = useState(false);
  const aboutSectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connectionResult = params.get("google");

    if (connectionResult) {
      window.history.replaceState(null, "", window.location.pathname);
    }

    fetch("/api/google/status", { cache: "no-store" })
      .then(async (response) => {
        const data: unknown = await response.json();
        if (!response.ok) {
          const message =
            typeof data === "object" && data !== null && "error" in data &&
            typeof data.error === "string"
              ? data.error
              : "Could not check Google account status.";
          throw new Error(message);
        }
        if (!isGoogleStatus(data)) {
          throw new Error("The Google account status response was invalid.");
        }
        setGoogleStatus(data);
        if (connectionResult === "error") {
          setStatusError("Google account connection failed. Check the setup and try again.");
        } else if (connectionResult === "connected") {
          setMailNotice("Your Gmail account is connected.");
        }
      })
      .catch((error: unknown) => {
        setStatusError(
          error instanceof Error ? error.message : "Could not check Google account status.",
        );
      });
  }, []);

  async function handleGenerate(professionalDetails = aboutProfessional) {
    setErrorMessage("");

    if (!aboutYou.trim()) {
      setErrorMessage("Add your details on the Profile page before generating an email.");
      return;
    }

    if (!professionalDetails.trim()) {
      setErrorMessage("Please add details about the professional first.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/generate-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aboutYou, aboutProfessional: professionalDetails }),
      });

      const data: unknown = await response.json();

      if (!response.ok) {
        const message =
          typeof data === "object" && data !== null && "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Could not generate an email. Please try again.";
        setErrorMessage(message);
        return;
      }

      if (
        typeof data !== "object" ||
        data === null ||
        !("subject" in data) ||
        typeof data.subject !== "string" ||
        !("email" in data) ||
        typeof data.email !== "string"
      ) {
        setErrorMessage("The generated email was incomplete. Please try again.");
        return;
      }

      setSubjectLine(data.subject);
      setEmailDraft(data.email);
    } catch {
      setErrorMessage("Could not reach the server. Is npm run dev still running?");
    } finally {
      setIsLoading(false);
    }
  }

  // Picking someone in the people finder fills in their details and email, then
  // drafts the email right away. The student can still edit everything.
  async function handleSelectPerson(person: Person, faculty: FacultyDetails | null) {
    emailLookupRef.current += 1;
    const lookup = emailLookupRef.current;
    const details = formatPersonDetails(person, faculty);
    const knownEmail = faculty?.email ?? person.email;

    setAboutProfessional(details);
    setRecipientEmail(knownEmail ?? "");
    setRecipientNote(
      faculty?.email ? "From their faculty page." : knownEmail ? "From a public web page." : "",
    );
    setIsFindingEmail(false);
    setSubjectLine("");
    setEmailDraft("");
    setMailNotice("");
    aboutSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });

    // Look up their email at the same time as drafting, if it isn't public.
    await Promise.all([
      handleGenerate(details),
      knownEmail ? null : findEmail(person, faculty, lookup),
    ]);
  }

  // Asks Hunter for a work email. Only confident or verified results are filled
  // in; anything else is explained in the note under the email field.
  async function findEmail(person: Person, faculty: FacultyDetails | null, lookup: number) {
    setIsFindingEmail(true);
    let note: string;

    try {
      const response = await fetch("/api/find-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: person.name,
          organization: faculty?.institution || person.organization,
          pageUrl: faculty?.pageUrl ?? person.profileUrl,
        }),
      });
      const data: unknown = await response.json();

      if (!response.ok || !isEmailLookup(data)) {
        note =
          typeof data === "object" && data !== null && "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Couldn't look up their email.";
      } else if (data.email && data.confident) {
        const email = data.email;
        if (emailLookupRef.current === lookup) setRecipientEmail(email);
        note = `Found by Hunter (${data.verified ? "verified" : `${data.score}% confident`}). Double-check it before sending.`;
      } else if (data.email) {
        note = `Hunter's best guess is ${data.email}, but it's only ${data.score ?? 0}% confident, so it wasn't filled in.`;
      } else {
        note = data.message || `Hunter couldn't find an email for ${person.name}. Enter it yourself if you have it.`;
      }
    } catch {
      note = "Couldn't reach the server to look up their email.";
    }

    if (emailLookupRef.current === lookup) {
      setRecipientNote(note);
      setIsFindingEmail(false);
    }
  }

  // Gemini reads "About the professional" for the Relationships columns.
  // Throws if it can't.
  async function readDetails(about: string): Promise<RelationshipDetails> {
    const response = await fetch("/api/relationship-details", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aboutProfessional: about }),
    });
    const data: unknown = await response.json();
    if (!response.ok || !isRecord(data) || !isRelationshipDetails(data.details)) {
      throw new Error("No details");
    }
    return data.details;
  }

  // Runs in the background after an email is sent. It waits for Gemini to read
  // "About the professional", then saves once (see recordSentEmail): their
  // existing row is updated, found by email or by name (like a Target), or a
  // complete new row is added, so no half-filled row shows up first. If the
  // details can't be read, they're still added with just their email. Only
  // blank cells are filled, so anything typed on the Relationships page in the
  // meantime is kept. Changes the notice only if a step fails.
  async function addToRelationships(email: string, about: string, notice: string) {
    let details: RelationshipDetails | null = null;
    let failure = "";
    if (about.trim()) {
      try {
        details = await readDetails(about);
      } catch {
        failure = "Email sent, but their details couldn't be added to Relationships.";
      }
    }

    try {
      recordSentEmail(email, details);
    } catch {
      failure = "Email sent, but they couldn't be added to Relationships.";
    }

    if (failure) setMailNotice((current) => (current === notice ? failure : current));
  }

  async function handleSend() {
    setErrorMessage("");
    setMailNotice("");

    if (!recipientEmail.trim() || !subjectLine.trim() || !emailDraft.trim()) {
      setErrorMessage("Enter a recipient, subject, and email body before sending.");
      return;
    }

    if (!googleStatus?.connected) {
      setErrorMessage("Connect a Google account before sending.");
      return;
    }

    // Kept from the moment Send is clicked, in case the fields change while
    // the email is sending.
    const recipient = recipientEmail.trim();
    const about = aboutProfessional;

    setIsSending(true);
    try {
      const response = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientEmail: recipient,
          subject: subjectLine.trim(),
          body: emailDraft.trim(),
        }),
      });
      const data: unknown = await response.json();

      if (!response.ok) {
        const message =
          typeof data === "object" && data !== null && "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Could not send the email. Please try again.";
        setErrorMessage(message);
        return;
      }

      const notice = "Email sent.";
      setMailNotice(notice);
      void addToRelationships(recipient, about, notice);
    } catch {
      setErrorMessage("Could not reach the server. Is npm run dev still running?");
    } finally {
      setIsSending(false);
    }
  }

  async function handleDisconnect() {
    setErrorMessage("");
    setMailNotice("");
    try {
      const response = await fetch("/api/google/disconnect", { method: "POST" });
      const data: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof data === "object" && data !== null && "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Could not disconnect the Google account.";
        setErrorMessage(message);
        return;
      }

      const revoked =
        typeof data === "object" &&
        data !== null &&
        "revoked" in data &&
        data.revoked === true;
      setGoogleStatus((current) =>
        current ? { ...current, connected: false, email: null } : current,
      );
      setMailNotice(
        revoked
          ? "Google account disconnected."
          : "Connection removed locally, but Google could not revoke the token. Revoke it in your Google Account security settings.",
      );
    } catch {
      setErrorMessage("Could not reach the server. Is npm run dev still running?");
    }
  }

  return (
    <div className="mt-8 grid gap-6 xl:grid-cols-2 xl:items-start">
      <div className="space-y-6">
        <section className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-5">
          <div className="flex min-w-0 flex-auto items-start gap-3">
            <span
              aria-hidden="true"
              className={`mt-1.5 size-2 shrink-0 rounded-full ${
                googleStatus?.connected
                  ? "bg-accent ring-4 ring-accent/15"
                  : "bg-foreground/25"
              }`}
            />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">Sending account</h2>
              {googleStatus?.connected ? (
                <p className="field-hint wrap-anywhere">
                  Connected as <span className="text-foreground">{googleStatus.email}</span>
                </p>
              ) : googleStatus?.enabled && googleStatus.configured ? (
                <p className="field-hint">
                  Connect a Google account to send email from its Gmail mailbox.
                </p>
              ) : googleStatus?.enabled ? (
                <p className="field-hint">
                  Google email setup is incomplete. Add the required settings from the README to
                  your local environment, then restart the app.
                </p>
              ) : googleStatus ? (
                <p className="field-hint">
                  Sending is disabled until Jetwork.ai has user sign-in and per-user mailbox storage.
                </p>
              ) : (
                <p className="field-hint">Checking Google account status…</p>
              )}
              {statusError ? <p className="mt-2 text-sm text-red-400">{statusError}</p> : null}
            </div>
          </div>
          {googleStatus?.connected ? (
            <button
              type="button"
              onClick={handleDisconnect}
              className="btn btn-secondary ml-5 px-3 py-1.5"
            >
              Disconnect
            </button>
          ) : googleStatus?.enabled && googleStatus.configured ? (
            <a href="/api/google/connect" className="btn btn-primary ml-5">
              Connect Gmail account
            </a>
          ) : null}
        </section>

        <section className="card p-5">
          <div className="flex items-start gap-3">
            <StepBadge step={1} />
            <div>
              <h2 className="text-sm font-semibold">Find the professional</h2>
              <p className="field-hint">
                Chat about who you want to meet, then pick someone from the results.
              </p>
            </div>
          </div>
          <PeopleFinder aboutYou={aboutYou} isDrafting={isLoading} onSelect={handleSelectPerson} />
        </section>
      </div>

      <div className="space-y-6">
        {errorMessage ? (
          <div
            role="alert"
            className="flex gap-2.5 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-400"
          >
            <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
            <p>{errorMessage}</p>
          </div>
        ) : null}
        {mailNotice ? (
          <div
            role="status"
            className="flex gap-2.5 rounded-lg border border-accent/25 bg-accent/10 px-4 py-3 text-sm text-accent"
          >
            <CheckCircleIcon className="mt-0.5 size-4 shrink-0" />
            <p>{mailNotice}</p>
          </div>
        ) : null}

        <section ref={aboutSectionRef} className="card scroll-mt-6 p-5">
          <div className="flex items-start gap-3">
            <StepBadge step={2} />
            <div>
              <label htmlFor="about-professional" className="field-label">
                About the professional
              </label>
              <p className="field-hint">
                Pick someone from the results to populate their info, or input details manually.
              </p>
            </div>
          </div>
          <textarea
            id="about-professional"
            className="input mt-4 min-h-36 resize-y"
            placeholder="Example: Jordan Lee, PM at Stripe, Vanderbilt alumnus, Change++ alumnus"
            value={aboutProfessional}
            onChange={(event) => setAboutProfessional(event.target.value)}
          />
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={isLoading}
              className="btn btn-primary"
            >
              {isLoading ? (
                <>
                  <SpinnerIcon />
                  Generating…
                </>
              ) : (
                <>
                  <SparklesIcon />
                  Generate email
                </>
              )}
            </button>
          </div>
        </section>

        <section className="card p-5">
          <div className="flex items-start gap-3">
            <StepBadge step={3} />
            <div>
              <h2 className="text-sm font-semibold">The email</h2>
              <p className="field-hint">Review for errors, then send.</p>
            </div>
          </div>

          <div className="mt-5 space-y-5">
            <div>
              <label htmlFor="recipient-email" className="field-label">
                Recipient
              </label>
              <input
                id="recipient-email"
                type="email"
                autoComplete="email"
                className="input mt-2"
                placeholder="jordan@example.com"
                value={recipientEmail}
                onChange={(event) => {
                  // Typing takes over the field from any lookup still running.
                  emailLookupRef.current += 1;
                  setRecipientEmail(event.target.value);
                  setRecipientNote("");
                  setIsFindingEmail(false);
                }}
              />
              {isFindingEmail ? (
                <p className="field-hint mt-1.5 flex items-center gap-1.5">
                  <SpinnerIcon className="size-3.5" />
                  Looking up their email with Hunter…
                </p>
              ) : recipientNote ? (
                <p className="field-hint mt-1.5">{recipientNote}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="subject-line" className="field-label">
                Subject line
              </label>
              <input
                id="subject-line"
                type="text"
                maxLength={255}
                className="input mt-2"
                placeholder="Fellow Vanderbilt alum — quick question"
                value={subjectLine}
                onChange={(event) => setSubjectLine(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="email-draft" className="field-label">
                Email body
              </label>
              <textarea
                id="email-draft"
                className="input mt-2 min-h-80 resize-y leading-relaxed"
                placeholder="Your generated email will appear here."
                value={emailDraft}
                onChange={(event) => setEmailDraft(event.target.value)}
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end border-t border-foreground/10 pt-5">
            <button
              type="button"
              onClick={handleSend}
              disabled={isSending || !googleStatus?.connected}
              className="btn btn-primary"
            >
              {isSending ? (
                <>
                  <SpinnerIcon />
                  Sending…
                </>
              ) : (
                <>
                  <SendIcon />
                  Send email
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function StepBadge({ step }: { step: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-6 shrink-0 items-center justify-center rounded-full border border-accent/40 text-xs text-accent font-semibold tabular-nums"
    >
      {step}
    </span>
  );
}
