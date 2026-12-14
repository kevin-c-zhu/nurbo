"use client";

// This file is a Client Component. That means it can use React state
// (remembering what the user typed) and respond to button clicks.
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatStudentProfile } from "../lib/profile";
import {
  ArrowUpIcon,
  CheckIcon,
  EyeIcon,
  SendIcon,
  SparklesIcon,
  SpinnerIcon,
} from "../components/icons";
import { useMessageBar } from "../components/message-bar";
import {
  formatPersonDetails,
  isEmailLookup,
  isRecord,
  type FacultyDetails,
  type Person,
} from "../lib/people";
import {
  isRelationshipDetails,
  withSentEmail,
  type RelationshipDetails,
} from "../lib/relationships";
import { useAccountData } from "./account-data-provider";
import { useEmailDraft, type SentEmail } from "./email-draft-provider";
import EmailPreview from "./email-preview";
import PeopleFinder from "./people-finder";

type GoogleStatus = {
  configured: boolean;
  connected: boolean;
  email: string | null;
};

function isGoogleStatus(value: unknown): value is GoogleStatus {
  return (
    typeof value === "object" &&
    value !== null &&
    "configured" in value &&
    typeof value.configured === "boolean" &&
    "connected" in value &&
    typeof value.connected === "boolean" &&
    "email" in value &&
    (typeof value.email === "string" || value.email === null)
  );
}

export default function EmailComposer() {
  const { profile, updateRelationships, emailSignature } = useAccountData();
  const aboutYou = formatStudentProfile(profile);
  // These live in EmailDraftProvider so they survive switching pages.
  const draft = useEmailDraft();
  const [aboutProfessional, setAboutProfessional] = draft.aboutProfessional;
  const [recipientEmail, setRecipientEmail] = draft.recipientEmail;
  const [subjectLine, setSubjectLine] = draft.subjectLine;
  const [emailDraft, setEmailDraft] = draft.emailDraft;
  const [recipientNote, setRecipientNote] = draft.recipientNote;
  const emailLookupRef = draft.emailLookupRef;
  const [lastSent, setLastSent] = draft.lastSent;
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [revisionRequest, setRevisionRequest] = useState("");
  const [isRevising, setIsRevising] = useState(false);
  const { showMessage, showError, hideMessage, hideError } = useMessageBar();
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [statusCheckFailed, setStatusCheckFailed] = useState(false);
  const [isFindingEmail, setIsFindingEmail] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const aboutSectionRef = useRef<HTMLElement>(null);

  // Send stays locked after an email goes out until the sending account,
  // recipient, subject or body changes, so a second click can't send the same
  // email to the same person again. Capitals in the address and spaces at
  // either end don't count as changes.
  const outgoing: SentEmail = {
    from: googleStatus?.email ?? "",
    to: recipientEmail.trim().toLowerCase(),
    subject: subjectLine.trim(),
    body: emailDraft.trim(),
  };
  const alreadySent =
    lastSent !== null &&
    lastSent.from === outgoing.from &&
    lastSent.to === outgoing.to &&
    lastSent.subject === outgoing.subject &&
    lastSent.body === outgoing.body;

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
          showError("Google account connection failed. Check the setup and try again.");
        } else if (connectionResult === "connected") {
          showMessage("Your Gmail account is connected.");
        }
      })
      .catch((error: unknown) => {
        setStatusCheckFailed(true);
        showError(
          error instanceof Error ? error.message : "Could not check Google account status.",
        );
      });
  }, [showError, showMessage]);

  async function handleGenerate(professionalDetails = aboutProfessional) {
    hideError();

    if (!aboutYou.trim()) {
      showError("Add your details on the Profile page before generating an email.");
      return;
    }

    if (!professionalDetails.trim()) {
      showError("Please add details about the professional first.");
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
        showError(message);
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
        showError("The generated email was incomplete. Please try again.");
        return;
      }

      setSubjectLine(data.subject);
      setEmailDraft(data.email);
    } catch {
      showError("Could not reach the server. Is npm run dev still running?");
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
  // "About the professional", then changes the list once (see withSentEmail):
  // their existing row is updated, found by email or by name (like a Target),
  // or a complete new row is added, so no half-filled row shows up first. If
  // the details can't be read, they're still added with just their email, and
  // an error replaces "Email sent." Only blank cells are filled, so anything
  // typed on the Relationships page in the meantime is kept.
  async function addToRelationships(email: string, about: string) {
    let details: RelationshipDetails | null = null;
    if (about.trim()) {
      try {
        details = await readDetails(about);
      } catch {
        showError("Email sent, but their details couldn't be added to Relationships.");
      }
    }

    updateRelationships((rows) => withSentEmail(rows, email, details));
  }

  // Asks the AI to change the current draft (including the student's own
  // edits) the way they describe. Undo in the message bar puts back the
  // version from before.
  async function handleRevise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const change = revisionRequest.trim();
    if (!change || isRevising || isLoading) return;

    hideError();
    if (!emailDraft.trim()) {
      showError("Write or generate an email first, then ask for changes.");
      return;
    }

    const before = { subject: subjectLine, body: emailDraft };
    setIsRevising(true);
    try {
      const response = await fetch("/api/revise-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request: change,
          subject: subjectLine,
          body: emailDraft,
          aboutYou,
          aboutProfessional,
        }),
      });
      const data: unknown = await response.json();

      if (
        !response.ok ||
        typeof data !== "object" ||
        data === null ||
        !("subject" in data) ||
        typeof data.subject !== "string" ||
        !("body" in data) ||
        typeof data.body !== "string"
      ) {
        const message =
          typeof data === "object" && data !== null && "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Could not revise the email. Please try again.";
        showError(message);
        return;
      }

      setSubjectLine(data.subject);
      setEmailDraft(data.body);
      setRevisionRequest("");
      showMessage("Email revised.", {
        label: "Undo",
        onClick: () => {
          setSubjectLine(before.subject);
          setEmailDraft(before.body);
        },
      });
    } catch {
      showError("Couldn't reach Nurbo. Check your connection and try again.");
    } finally {
      setIsRevising(false);
    }
  }

  async function handleSend() {
    hideMessage();
    if (alreadySent) return;

    // A change typed in the revise box but not applied yet means the student
    // isn't done with the draft, so this version isn't sent.
    if (revisionRequest.trim()) {
      showError(
        "You typed a change that hasn't been applied. Press Enter to apply it, or clear the box to send the email as is.",
      );
      return;
    }

    if (!recipientEmail.trim() || !subjectLine.trim() || !emailDraft.trim()) {
      showError("Enter a recipient, subject, and email body before sending.");
      return;
    }

    if (!googleStatus?.connected) {
      showError("Connect a Google account before sending.");
      return;
    }

    // Kept from the moment Send is clicked, in case the fields change while
    // the email is sending.
    const recipient = recipientEmail.trim();
    const about = aboutProfessional;
    const sending = outgoing;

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
        showError(message);
        return;
      }

      setLastSent(sending);
      showMessage("Email sent.");
      void addToRelationships(recipient, about);
    } catch {
      showError("Could not reach the server. Is npm run dev still running?");
    } finally {
      setIsSending(false);
    }
  }

  async function handleDisconnect() {
    hideMessage();
    try {
      const response = await fetch("/api/google/disconnect", { method: "POST" });
      const data: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof data === "object" && data !== null && "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Could not disconnect the Google account.";
        showError(message);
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
      if (revoked) {
        showMessage("Google account disconnected.");
      } else {
        // An error, so it stays up until it's closed: it asks the student to
        // do something.
        showError(
          "Connection removed locally, but Google could not revoke the token. Revoke it in your Google Account security settings.",
        );
      }
    } catch {
      showError("Could not reach the server. Is npm run dev still running?");
    }
  }

  // One box. On wide screens it fills the rest of the window (see app/(app)/page.tsx)
  // and splits in two: finding the professional on the left, the email on the
  // right. The people finder chat and the email body stretch to fill it and
  // scroll inside, so the page itself doesn't scroll. Narrower screens stack
  // the steps in order, in a column as wide as the Profile form, and scroll
  // as usual.
  // Without schools or roles, a draft has little about the student to work
  // with, so the page says where to add them.
  const isProfileThin = profile.education.length === 0 && profile.experience.length === 0;

  return (
    <>
      {isProfileThin ? (
        <p className="mt-6 max-w-2xl shrink-0 rounded-lg border border-foreground/15 bg-foreground/5 px-4 py-3 text-sm text-foreground/80 xl:max-w-none">
          Your profile doesn&apos;t have any schools or roles yet, so emails can&apos;t mention
          them.{" "}
          <Link href="/profile" className="font-medium text-accent underline-offset-2 hover:underline">
            Add them on your Profile
          </Link>
        </p>
      ) : null}
      <div
        className={`card grid max-w-2xl grid-cols-1 xl:min-h-0 xl:max-w-none xl:flex-1 xl:grid-cols-2 xl:grid-rows-1 ${isProfileThin ? "mt-4" : "mt-8"}`}
      >
        <div className="flex min-h-0 flex-col">
          <section className="flex min-h-0 flex-col p-5 xl:flex-1">
            <div className="flex items-start gap-3">
              <StepBadge step={1} />
              <div>
                <h2 className="text-sm font-semibold">Find the professional</h2>
                <p className="field-hint">Describe who you want to meet, then pick someone.</p>
              </div>
            </div>
            <PeopleFinder aboutYou={aboutYou} isDrafting={isLoading} onSelect={handleSelectPerson} />
          </section>

          {/* Picking someone drafts the email on its own, so Generate is mostly for
              details typed in by hand or a fresh draft. That's why it's outlined, not
              green like Send. It sits beside the heading, or under the box on
              phones, where the heading needs the whole width. */}
          <section
            ref={aboutSectionRef}
            className="grid scroll-mt-6 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-t border-foreground/10 p-5"
          >
            <div className="col-span-2 flex items-start gap-3 sm:col-span-1">
              <StepBadge step={2} />
              <div>
                <label htmlFor="about-professional" className="field-label">
                  About the professional
                </label>
                <p className="field-hint">
                  Filled in when you pick someone.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={isLoading}
              className="btn btn-secondary order-last col-span-2 mt-4 justify-self-end sm:order-none sm:col-span-1 sm:mt-0"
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
            <textarea
              id="about-professional"
              className="input col-span-2 mt-4 min-h-36 resize-y xl:min-h-24"
              placeholder="Example: Jordan Lee, PM at Stripe, Vanderbilt alumnus, Change++ alumnus"
              value={aboutProfessional}
              onChange={(event) => setAboutProfessional(event.target.value)}
            />
          </section>
        </div>

        {/* The email, with the sending account in its own section underneath,
            the same shape as step 2 on the left. */}
        <div className="flex min-h-0 flex-col border-t border-foreground/10 xl:border-t-0 xl:border-l">
          <section className="flex min-h-0 flex-col p-5 xl:flex-1">
            <div className="flex items-start gap-3">
              <StepBadge step={3} />
              <div>
                <h2 className="text-sm font-semibold">The email</h2>
                <p className="field-hint">Review for errors, then send.</p>
              </div>
            </div>

            <div className="mt-5 flex min-h-0 flex-1 flex-col gap-5">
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
                  readOnly={isRevising}
                  value={subjectLine}
                  onChange={(event) => setSubjectLine(event.target.value)}
                />
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                <label htmlFor="email-draft" className="field-label">
                  Email body
                </label>
                <textarea
                  id="email-draft"
                  className="input mt-2 min-h-80 flex-1 resize-y leading-relaxed xl:min-h-0 xl:resize-none"
                  placeholder="Your generated email will appear here."
                  readOnly={isRevising}
                  value={emailDraft}
                  onChange={(event) => setEmailDraft(event.target.value)}
                />
              </div>
            </div>

            {/* Beside Send, a box for asking the AI to change the draft. It's
                always there, so the email body never changes height, and it's
                the same height as Send. Enter there revises; it never sends. */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <form onSubmit={handleRevise} className="min-w-0 flex-1 basis-56">
                <label htmlFor="revise-request" className="sr-only">
                  Ask for changes to the email
                </label>
                <div className="relative">
                  <SparklesIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground/40" />
                  <input
                    id="revise-request"
                    type="text"
                    maxLength={500}
                    autoComplete="off"
                    className="input h-9 py-0 pr-11 pl-9"
                    placeholder="Ask for changes, like “shorter”"
                    value={revisionRequest}
                    onChange={(event) => setRevisionRequest(event.target.value)}
                    disabled={isRevising || isLoading}
                  />
                  <button
                    type="submit"
                    aria-label="Revise email"
                    title="Revise email"
                    disabled={!revisionRequest.trim() || isRevising || isLoading}
                    className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-foreground/60 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-40"
                  >
                    {isRevising ? <SpinnerIcon /> : <ArrowUpIcon className="size-4" />}
                  </button>
                </div>
              </form>

              <div className="ml-auto flex items-center gap-2">
                {/* The email as it will look in Outlook, with the signature
                    from Settings. */}
                <button
                  type="button"
                  onClick={() => setIsPreviewOpen(true)}
                  disabled={!emailDraft.trim()}
                  className="btn btn-secondary py-[7px]"
                >
                  <EyeIcon />
                  Preview
                </button>

                {/* The tooltip is on a wrapper because some browsers don't show
                    tooltips on disabled buttons. */}
                <span
                  title={
                    alreadySent
                      ? "Change the recipient, subject or body to send another."
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={isSending || isRevising || !googleStatus?.connected || alreadySent}
                    className="btn btn-primary"
                  >
                    {isSending ? (
                      <>
                        <SpinnerIcon />
                        Sending…
                      </>
                    ) : alreadySent ? (
                      <>
                        <CheckIcon />
                        Sent
                      </>
                    ) : (
                      <>
                        <SendIcon />
                        Send email
                      </>
                    )}
                  </button>
                </span>
              </div>
            </div>

            {isPreviewOpen ? (
              <EmailPreview
                subject={subjectLine.trim()}
                body={emailDraft.trim()}
                signature={emailSignature}
                onClose={() => setIsPreviewOpen(false)}
              />
            ) : null}
          </section>

          <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-foreground/10 p-5">
            <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
              <span
                aria-hidden="true"
                className={`mt-1.5 size-2 shrink-0 rounded-full ${
                  googleStatus?.connected ? "bg-accent ring-4 ring-accent/15" : "bg-foreground/25"
                }`}
              />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">Sending account</h2>
                {googleStatus?.connected ? (
                  // One line; a long address is cut short, with the whole of it on hover.
                  <p className="field-hint truncate" title={googleStatus.email ?? undefined}>
                    Connected as <span className="text-foreground">{googleStatus.email}</span>
                  </p>
                ) : googleStatus?.configured ? (
                  <p className="field-hint">Not connected yet.</p>
                ) : googleStatus ? (
                  <p className="field-hint">
                    Google email setup is incomplete. Add the required settings from the README to
                    the environment, then restart the app.
                  </p>
                ) : statusCheckFailed ? (
                  <p className="field-hint">Couldn&apos;t check the Google account status.</p>
                ) : (
                  <p className="field-hint">Checking Google account status…</p>
                )}
              </div>
            </div>
            {googleStatus?.connected ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="btn btn-secondary ml-auto px-3 py-1.5"
              >
                Disconnect
              </button>
            ) : googleStatus?.configured ? (
              // Connecting leaves the site and reloads it, so the draft is saved first.
              <a
                href="/api/google/connect"
                onClick={() => draft.saveBeforeLeaving()}
                className="btn btn-primary ml-auto"
              >
                Connect Gmail account
              </a>
            ) : null}
          </section>
        </div>
      </div>
    </>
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
