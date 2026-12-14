"use client";

// The Preview popup on the Email page. It shows the email as Outlook on the
// web shows it, since most professionals read email in Outlook: the
// subject, then the body and signature. Outlook's header, buttons and
// banners are left out, since they're the same on every email.
//
// The HTML is built by the same code the server sends with
// (lib/email/html.ts), from the same saved signature, so the preview is the
// email that's sent. An email without a signature is sent as plain text,
// which Outlook shows with each line kept and links made clickable, as here.
//
// The email is shown in a sandboxed frame: the app's styles can't reach it,
// and nothing in it can run. Links open in a new tab, as they do in Outlook.
import { useEffect, useRef } from "react";
import { XIcon } from "../components/icons";
import { bodyHtml, emailHtml, escapeHtml } from "../lib/email/html";

// Outlook on the web's reading pane, measured from screenshots of it: a 20px
// subject and 15px text in near-black, in Microsoft's Segoe UI font. Outlook
// downloads Segoe UI on devices without it; the preview can only use it
// where it's installed, as on Windows, and uses the device's own font
// elsewhere. Links without a color of their own keep the browser's default
// blue, as they do in Outlook.
const OUTLOOK_STYLES = `
  body {
    margin: 0;
    padding: 20px 24px 32px;
    background: #fff;
    color: #242424;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", sans-serif;
  }
  .subject {
    margin: 0 0 20px;
    font-size: 20px;
    font-weight: 400;
    line-height: 28px;
    overflow-wrap: anywhere;
  }
  /* 1.33 is Segoe UI's normal line height, so lines are as far apart as in
     Outlook even in another font. The signature's own fonts keep theirs. */
  .message {
    font-size: 15px;
    line-height: 1.33;
    overflow-wrap: break-word;
  }
  .gmail_signature {
    line-height: normal;
  }
`;

function previewDocument(subject: string, html: string): string {
  // Outlook shows "(No subject)" for an email without one.
  const heading = subject ? escapeHtml(subject) : "(No subject)";
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8">` +
    `<meta name="color-scheme" content="light"><base target="_blank">` +
    `<style>${OUTLOOK_STYLES}</style></head>` +
    `<body><h1 class="subject">${heading}</h1><div class="message">${html}</div></body></html>`
  );
}

export default function EmailPreview({
  subject,
  body,
  signature,
  onClose,
}: {
  subject: string;
  body: string;
  // The saved signature, cleaned by the server. Empty means none.
  signature: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const html = signature ? emailHtml(body, signature) : bodyHtml(body);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      // Fires on Escape and on close().
      onClose={onClose}
      // A click on the dialog itself, not its contents, is on the dimmed
      // backdrop around it.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      aria-labelledby="email-preview-title"
      className="m-auto w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-xl border border-foreground/15 bg-background p-0 text-foreground shadow-2xl shadow-black/50 backdrop:bg-black/60 light:shadow-black/15 light:backdrop:bg-black/30"
    >
      <div className="flex items-center justify-between gap-4 border-b border-foreground/10 px-5 py-3">
        <div className="min-w-0">
          <h2 id="email-preview-title" className="text-sm font-semibold">
            Preview
          </h2>
          <p className="field-hint">How your email will look in Outlook.</p>
        </div>
        <button
          type="button"
          aria-label="Close preview"
          title="Close"
          onClick={() => dialogRef.current?.close()}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-foreground/60 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
        >
          <XIcon className="size-4" />
        </button>
      </div>
      <iframe
        title="Email preview"
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        srcDoc={previewDocument(subject, html)}
        className="block h-[min(36rem,70vh)] w-full bg-white"
      />
    </dialog>
  );
}
