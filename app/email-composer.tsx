"use client";

// This file is a Client Component. That means it can use React state
// (remembering what the user typed) and respond to button clicks.
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  formatStudentProfile,
  getServerStudentProfileSnapshot,
  getStudentProfileSnapshot,
  readStudentProfile,
  subscribeToStudentProfile,
} from "../lib/profile";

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
  const [aboutProfessional, setAboutProfessional] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [subjectLine, setSubjectLine] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [mailNotice, setMailNotice] = useState("");
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [statusError, setStatusError] = useState("");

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

  async function handleGenerate() {
    setErrorMessage("");

    if (!aboutYou.trim()) {
      setErrorMessage("Add your details on the Profile page before generating an email.");
      return;
    }

    if (!aboutProfessional.trim()) {
      setErrorMessage("Please add details about the professional first.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/generate-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aboutYou, aboutProfessional }),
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

    setIsSending(true);
    try {
      const response = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientEmail: recipientEmail.trim(),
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

      setMailNotice("Email sent.");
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
    <section className="mt-8 space-y-6">
      <div className="rounded-lg border p-4">
        <h2 className="font-medium">Sending account</h2>
        {googleStatus?.connected ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <p className="text-sm opacity-80">Connected as {googleStatus.email}</p>
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-sm underline"
            >
              Disconnect
            </button>
          </div>
        ) : googleStatus?.enabled && googleStatus.configured ? (
          <div className="mt-2">
            <p className="text-sm opacity-70">
              Connect a Google account to send email from its Gmail mailbox.
            </p>
            <a
              href="/api/google/connect"
              className="mt-3 inline-block rounded-lg border px-4 py-2 font-medium"
            >
              Connect Gmail account
            </a>
          </div>
        ) : googleStatus?.enabled ? (
          <p className="mt-2 text-sm opacity-70">
            Google email setup is incomplete. Add the required settings from the README to
            your local environment, then restart the app.
          </p>
        ) : googleStatus ? (
          <p className="mt-2 text-sm opacity-70">
            Sending is disabled until Jetwork.ai has user sign-in and per-user mailbox storage.
          </p>
        ) : (
          <p className="mt-2 text-sm opacity-70">Checking Google account status...</p>
        )}
        {statusError ? <p className="mt-2 text-sm text-red-600">{statusError}</p> : null}
      </div>

      <div>
        <label htmlFor="about-professional" className="block font-medium">
          About the Professional
        </label>
        <p className="mt-1 text-sm opacity-70">
          name, title, company, alma mater, etc.
        </p>
        <textarea
          id="about-professional"
          className="mt-2 w-full min-h-36 border p-3 rounded-lg"
          placeholder="Example: Jordan Lee, PM at Stripe, Vanderbilt alumnus, Change++ alumnus"
          value={aboutProfessional}
          onChange={(event) => setAboutProfessional(event.target.value)}
        />
      </div>

      <button
        type="button"
        onClick={handleGenerate}
        disabled={isLoading}
        className="rounded-lg border px-4 py-2 font-medium disabled:opacity-50"
      >
        {isLoading ? "Generating..." : "Generate Email"}
      </button>

      <div>
        <label htmlFor="recipient-email" className="block font-medium">
          Professional Email
        </label>
        <input
          id="recipient-email"
          type="email"
          autoComplete="email"
          className="mt-2 w-full border p-3 rounded-lg"
          placeholder="jordan@example.com"
          value={recipientEmail}
          onChange={(event) => setRecipientEmail(event.target.value)}
        />
      </div>

      <div>
        <label htmlFor="subject-line" className="block font-medium">
          Subject Line
        </label>
        <input
          id="subject-line"
          type="text"
          maxLength={255}
          className="mt-2 w-full border p-3 rounded-lg"
          placeholder="A quick question from a fellow Vanderbilt alum"
          value={subjectLine}
          onChange={(event) => setSubjectLine(event.target.value)}
        />
      </div>

      {errorMessage ? (
        <p className="text-sm text-red-600">{errorMessage}</p>
      ) : null}
      {mailNotice ? <p className="text-sm text-green-700">{mailNotice}</p> : null}

      <div>
        <label htmlFor="email-draft" className="block font-medium">
          Tailored Email
        </label>
        <textarea
          id="email-draft"
          className="mt-2 w-full min-h-80 border p-3 rounded-lg"
          placeholder="Your generated email will appear here."
          value={emailDraft}
          onChange={(event) => setEmailDraft(event.target.value)}
        />
      </div>

      <button
        type="button"
        onClick={handleSend}
        disabled={isSending || !googleStatus?.connected}
        className="rounded-lg border px-4 py-2 font-medium disabled:opacity-50"
      >
        {isSending ? "Sending..." : "Send Email"}
      </button>
    </section>
  );
}
