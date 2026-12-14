"use client";

// The Email signature section of Settings. The box takes formatted text, so a
// signature copied from Gmail keeps its formatting, links and images, and it's
// styled like Gmail (.email-html in app/globals.css), so the signature looks
// here as it will in the email. Bold, italic and underline work with the
// usual keyboard shortcuts.
import { useRef, useState, type ClipboardEvent } from "react";
import { CheckIcon, SpinnerIcon } from "../../../components/icons";
import { useMessageBar } from "../../../components/message-bar";
import { cleanPastedHtml } from "../../../lib/email-signature";
import { useAccountData } from "../../account-data-provider";

export default function EmailSignatureSettings() {
  const { emailSignature, saveEmailSignature } = useAccountData();
  const { showError, hideError } = useMessageBar();
  const editorRef = useRef<HTMLDivElement>(null);
  // Only what the box starts with. After that it holds the student's edits,
  // and React mustn't put the saved signature back over them.
  const [initialHtml] = useState(emailSignature);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  function handleChange() {
    hideError();
    setIsSaved(false);
  }

  // Cleans formatted text before it goes in. Plain text goes in as it is.
  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    const html = event.clipboardData.getData("text/html");
    insertAtCaret(
      html ? cleanPastedHtml(html) : textToHtml(event.clipboardData.getData("text/plain")),
    );
    handleChange();
  }

  function insertAtCaret(html: string) {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;

    // A template's contents don't load or run anything until inserted.
    const template = document.createElement("template");
    template.innerHTML = html;
    const last = template.content.lastChild;
    range.deleteContents();
    range.insertNode(template.content);
    if (last) {
      range.setStartAfter(last);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  async function handleSave() {
    const editor = editorRef.current;
    if (!editor) return;
    setIsSaving(true);
    try {
      const saved = await saveEmailSignature(editor.innerHTML);
      // The server's cleaned copy, so the box shows exactly what will be sent.
      if (editor.innerHTML !== saved) editor.innerHTML = saved;
      hideError();
      setIsSaved(true);
    } catch (error: unknown) {
      setIsSaved(false);
      showError(
        error instanceof Error ? error.message : "Couldn't save your signature. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card mt-6 max-w-2xl p-5 sm:p-6" aria-labelledby="email-signature-heading">
      <h2 id="email-signature-heading" className="text-sm font-semibold">
        Email signature
      </h2>
      <p id="email-signature-hint" className="field-hint">
        Copy your signature from Gmail&apos;s settings and paste it here to keep its formatting,
        links and images.
      </p>

      {/* The saved HTML was cleaned by the server (lib/email/signature.ts). */}
      <div
        ref={editorRef}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-labelledby="email-signature-heading"
        aria-describedby="email-signature-hint"
        data-placeholder="Paste or type your signature"
        dangerouslySetInnerHTML={{ __html: initialHtml }}
        onInput={handleChange}
        onPaste={handlePaste}
        // Dropped content would skip the cleaning that pasting does.
        onDrop={(event) => event.preventDefault()}
        className="email-html mt-5 max-h-80 min-h-28 overflow-auto rounded-lg border border-foreground/20 px-3.5 py-3 transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-accent/60 focus:ring-4 focus:ring-accent/15 focus:outline-none empty:before:text-[#767676] empty:before:content-[attr(data-placeholder)]"
      />

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={isSaving}
          className="btn btn-primary h-9 min-w-24 py-0"
          aria-label={
            isSaving ? "Saving signature" : isSaved ? "Signature saved" : "Save signature"
          }
        >
          {isSaving ? (
            <>
              <SpinnerIcon />
              Saving…
            </>
          ) : isSaved ? (
            <>
              <CheckIcon />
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

function textToHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\r?\n/g, "<br>");
}
