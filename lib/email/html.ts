// The HTML of an outgoing email. It's shared by the server, which sends it
// (lib/email/signature.ts), and the Email page's Preview (app/email-preview.tsx),
// so the preview shows the same HTML that's sent.

// The email with a signature, as Gmail writes it: the body, a blank line,
// then the signature, using Gmail's own markup. The blank line is
// <div><br></div>. Gmail also puts <br clear="all"> there, but its last line
// of text isn't in a <div> of its own. After ours, that <br> would add a
// second blank line. The signature must already be cleaned.
export function emailHtml(body: string, signatureHtml: string): string {
  return (
    `<div dir="ltr">${bodyHtml(body)}<div><br></div>` +
    `<div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature">${signatureHtml}</div></div>`
  );
}

// Each line in its own <div>, and blank lines as <div><br></div>, as Gmail
// writes them. Web addresses and email addresses become links, as Gmail
// makes them when sending.
export function bodyHtml(body: string): string {
  return body
    .split(/\r?\n/)
    .map((line) => (line ? `<div>${linkify(line)}</div>` : "<div><br></div>"))
    .join("");
}

const LINK_PATTERN =
  /\bhttps?:\/\/[^\s<>"]*[^\s<>".,;:!?)'\]]|[\w.+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;

function linkify(line: string): string {
  let html = "";
  let end = 0;
  for (const match of line.matchAll(LINK_PATTERN)) {
    const link = match[0];
    const href = link.includes("://") ? link : `mailto:${link}`;
    html += `${escapeHtml(line.slice(end, match.index))}<a href="${escapeHtml(href)}">${escapeHtml(link)}</a>`;
    end = match.index + link.length;
  }
  return html + escapeHtml(line.slice(end));
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
