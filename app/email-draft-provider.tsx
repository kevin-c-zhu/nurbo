"use client";

// Holds what the student has entered on the Email page so it's still there
// after they visit another page and come back. This provider lives in the
// layout the app's pages share (app/(app)/layout.tsx), which stays mounted
// during in-app navigation.
//
// A full page load would start fresh, which matters when connecting Gmail:
// that leaves the site for Google's permission screen and comes back with a
// reload, often mid-draft. So saveBeforeLeaving() copies everything to this
// tab's sessionStorage first, and the provider puts it back when it mounts.
// The copy is only restored for the same student, within 30 minutes, and is
// deleted once read.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Message } from "./people-finder";

type StateTuple<T> = [T, Dispatch<SetStateAction<T>>];

// The last email sent from the Email page, as compared before sending another:
// the address in lowercase, and everything trimmed.
export type SentEmail = {
  from: string;
  to: string;
  subject: string;
  body: string;
};

type EmailDraft = {
  aboutProfessional: StateTuple<string>;
  recipientEmail: StateTuple<string>;
  recipientNote: StateTuple<string>;
  subjectLine: StateTuple<string>;
  emailDraft: StateTuple<string>;
  // Counts selections, so an email lookup that finishes after the student has
  // picked someone else (or typed an email themselves) is ignored.
  emailLookupRef: RefObject<number>;
  chatMessages: StateTuple<Message[]>;
  chatInput: StateTuple<string>;
  selectedPersonId: StateTuple<string | null>;
  // Kept here so Send stays locked after visiting another page. Not part of
  // saveBeforeLeaving: that only runs when Gmail isn't connected.
  lastSent: StateTuple<SentEmail | null>;
  // Call right before a link that leaves the site and comes back.
  saveBeforeLeaving: () => void;
};

// Bump the version if the saved shape changes, so a copy saved by an older
// version of the app is ignored rather than misread.
const STORAGE_KEY = "jetwork-email-draft-v1";
const MAX_AGE_MS = 30 * 60 * 1000;

type SavedDraft = {
  userId: string;
  savedAt: number;
  aboutProfessional: string;
  recipientEmail: string;
  recipientNote: string;
  subjectLine: string;
  emailDraft: string;
  chatMessages: Message[];
  chatInput: string;
  selectedPersonId: string | null;
};

function isSavedDraft(value: unknown): value is SavedDraft {
  if (typeof value !== "object" || value === null) return false;
  const draft = value as Record<string, unknown>;
  return (
    typeof draft.userId === "string" &&
    typeof draft.savedAt === "number" &&
    typeof draft.aboutProfessional === "string" &&
    typeof draft.recipientEmail === "string" &&
    typeof draft.recipientNote === "string" &&
    typeof draft.subjectLine === "string" &&
    typeof draft.emailDraft === "string" &&
    Array.isArray(draft.chatMessages) &&
    typeof draft.chatInput === "string" &&
    (typeof draft.selectedPersonId === "string" || draft.selectedPersonId === null)
  );
}

// Reads and deletes the saved copy. Storage can be unavailable (some private
// windows), in which case there's nothing to restore.
function takeSavedDraft(userId: string): SavedDraft | null {
  try {
    const text = window.sessionStorage.getItem(STORAGE_KEY);
    if (text === null) return null;
    window.sessionStorage.removeItem(STORAGE_KEY);

    const saved: unknown = JSON.parse(text);
    if (!isSavedDraft(saved)) return null;
    if (saved.userId !== userId || Date.now() - saved.savedAt > MAX_AGE_MS) return null;
    return saved;
  } catch {
    return null;
  }
}

const EmailDraftContext = createContext<EmailDraft | null>(null);

export function EmailDraftProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const aboutProfessional = useState("");
  const recipientEmail = useState("");
  const recipientNote = useState("");
  const subjectLine = useState("");
  const emailDraft = useState("");
  const emailLookupRef = useRef(0);
  const chatMessages = useState<Message[]>([]);
  const chatInput = useState("");
  const selectedPersonId = useState<string | null>(null);
  const lastSent = useState<SentEmail | null>(null);

  // After mounting rather than in the initial state, so the server-rendered
  // page and the first render in the browser match.
  useEffect(() => {
    const saved = takeSavedDraft(userId);
    if (!saved) return;
    aboutProfessional[1](saved.aboutProfessional);
    recipientEmail[1](saved.recipientEmail);
    recipientNote[1](saved.recipientNote);
    subjectLine[1](saved.subjectLine);
    emailDraft[1](saved.emailDraft);
    chatMessages[1](saved.chatMessages);
    chatInput[1](saved.chatInput);
    selectedPersonId[1](saved.selectedPersonId);
    // Runs once, when the app first loads in this tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function saveBeforeLeaving() {
    const draft: SavedDraft = {
      userId,
      savedAt: Date.now(),
      aboutProfessional: aboutProfessional[0],
      recipientEmail: recipientEmail[0],
      recipientNote: recipientNote[0],
      subjectLine: subjectLine[0],
      emailDraft: emailDraft[0],
      chatMessages: chatMessages[0],
      chatInput: chatInput[0],
      selectedPersonId: selectedPersonId[0],
    };
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Without storage the draft can't be kept; leaving still works.
    }
  }

  return (
    <EmailDraftContext
      value={{
        aboutProfessional,
        recipientEmail,
        recipientNote,
        subjectLine,
        emailDraft,
        emailLookupRef,
        chatMessages,
        chatInput,
        selectedPersonId,
        lastSent,
        saveBeforeLeaving,
      }}
    >
      {children}
    </EmailDraftContext>
  );
}

export function useEmailDraft(): EmailDraft {
  const draft = useContext(EmailDraftContext);
  if (!draft) {
    throw new Error("useEmailDraft must be used inside EmailDraftProvider.");
  }
  return draft;
}
