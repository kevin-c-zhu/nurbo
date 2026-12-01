"use client";

// Holds what the student has entered on the Email page so it's still there
// after they visit another page and come back. This provider lives in the
// layout the app's pages share (app/(app)/layout.tsx), which stays mounted
// during in-app navigation; a full reload still starts fresh.
import {
  createContext,
  useContext,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Message } from "./people-finder";

type StateTuple<T> = [T, Dispatch<SetStateAction<T>>];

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
};

const EmailDraftContext = createContext<EmailDraft | null>(null);

export function EmailDraftProvider({ children }: { children: ReactNode }) {
  const aboutProfessional = useState("");
  const recipientEmail = useState("");
  const recipientNote = useState("");
  const subjectLine = useState("");
  const emailDraft = useState("");
  const emailLookupRef = useRef(0);
  const chatMessages = useState<Message[]>([]);
  const chatInput = useState("");
  const selectedPersonId = useState<string | null>(null);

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
