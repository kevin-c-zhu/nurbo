"use client";

// This file is a Client Component. That means it can use React state
// (remembering what the user typed) and respond to button clicks.
import { useState, useSyncExternalStore } from "react";
import {
  formatStudentProfile,
  getServerStudentProfileSnapshot,
  getStudentProfileSnapshot,
  readStudentProfile,
  subscribeToStudentProfile,
} from "../lib/profile";

export default function EmailComposer() {
  const savedProfile = useSyncExternalStore(
    subscribeToStudentProfile,
    getStudentProfileSnapshot,
    getServerStudentProfileSnapshot,
  );
  const aboutYou = formatStudentProfile(readStudentProfile(savedProfile));
  const [aboutProfessional, setAboutProfessional] = useState("");
  const [emailDraft, setEmailDraft] = useState("");

  // True while we are waiting for the AI to finish writing.
  const [isLoading, setIsLoading] = useState(false);

  // Shown if something goes wrong (empty fields, missing API key, etc.).
  const [errorMessage, setErrorMessage] = useState("");

  // This function runs when the user clicks the Generate button.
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
      // Send the two text boxes to our own backend at /api/generate-email.
      // The API key stays on the server, not in the browser.
      const response = await fetch("/api/generate-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aboutYou, aboutProfessional }),
      });

      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.error || "Could not generate an email. Please try again.");
        return;
      }

      // Put the AI's email into the third text box.
      setEmailDraft(data.email);
    } catch {
      setErrorMessage("Could not reach the server. Is npm run dev still running?");
    } finally {
      // Whether it worked or failed, stop showing "Generating..."
      setIsLoading(false);
    }
  }

  return (
    <section className="mt-8 space-y-6">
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

      {errorMessage ? (
        <p className="text-sm text-red-600">{errorMessage}</p>
      ) : null}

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
    </section>
  );
}
