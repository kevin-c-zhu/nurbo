// Cleans signatures before they're saved, and adds them to outgoing emails
// the way Gmail does. See lib/email-signature.ts for what a signature may
// contain.
import "server-only";
import { convert } from "html-to-text";
import sanitizeHtml from "sanitize-html";
import {
  SAFE_STYLE_VALUE,
  SIGNATURE_ATTRIBUTES,
  SIGNATURE_DROPPED_TAGS,
  SIGNATURE_IMAGE_SCHEMES,
  SIGNATURE_LINK_SCHEMES,
  SIGNATURE_STYLE_PROPERTIES,
  SIGNATURE_TAGS,
  usesScheme,
} from "../email-signature";

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: SIGNATURE_TAGS,
  allowedAttributes: SIGNATURE_ATTRIBUTES,
  allowedSchemes: SIGNATURE_LINK_SCHEMES,
  allowedSchemesByTag: { img: SIGNATURE_IMAGE_SCHEMES },
  allowProtocolRelative: false,
  // sanitize-html keeps relative addresses, so links need a full one too.
  transformTags: {
    a: (tagName, { href, ...attribs }) => ({
      tagName,
      attribs:
        href !== undefined && usesScheme(href, SIGNATURE_LINK_SCHEMES)
          ? { ...attribs, href }
          : attribs,
    }),
  },
  allowedStyles: {
    "*": Object.fromEntries(
      SIGNATURE_STYLE_PROPERTIES.map((property) => [property, [SAFE_STYLE_VALUE]]),
    ),
  },
  nonTextTags: SIGNATURE_DROPPED_TAGS,
  // An image without a full HTTPS address would show as a broken image.
  exclusiveFilter: (frame) =>
    frame.tag === "img" && !usesScheme(frame.attribs.src ?? "", SIGNATURE_IMAGE_SCHEMES),
};

// The signature's HTML, safe to save, show and send. A signature with no
// text or images comes back empty, since deleting everything in the
// Settings box can leave an empty line behind.
export function sanitizeSignatureHtml(html: string): string {
  const clean = sanitizeHtml(html, SANITIZE_OPTIONS).trim();
  return signatureText(clean) || /<img\b/i.test(clean) ? clean : "";
}

// For the plain-text copy of an email. Links show their address after their
// text, in angle brackets like Gmail's plain-text copies, unless the text is
// the address.
function signatureText(html: string): string {
  return convert(html, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { hideLinkHrefIfSameAsText: true, linkBrackets: ["<", ">"] } },
      { selector: "img", format: "skip" },
      ...["h1", "h2", "h3", "h4", "h5", "h6"].map((selector) => ({
        selector,
        options: { uppercase: false },
      })),
    ],
  }).trim();
}

export type OutgoingEmail = {
  text: string;
  // Null for an email sent as plain text only.
  html: string | null;
};

// The email as Gmail would send it. Without a signature it stays plain text,
// as before signatures existed. With one, it's sent as HTML with a
// plain-text copy, like every email Gmail sends: the body, a blank line,
// then the signature, using Gmail's own markup. There's no "--" line above
// the signature, which Outlook never adds and Gmail can turn off.
export function composeEmail(body: string, signature: string): OutgoingEmail {
  const signatureHtml = sanitizeSignatureHtml(signature);
  if (!signatureHtml) return { text: body, html: null };

  const text = `${body}\n\n${signatureText(signatureHtml)}`;
  // One blank line, as <div><br></div>. Gmail also puts <br clear="all">
  // there, but its last line of text isn't in a <div> of its own. After
  // ours, that <br> would add a second blank line.
  const html =
    `<div dir="ltr">${bodyHtml(body)}<div><br></div>` +
    `<div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature">${signatureHtml}</div></div>`;
  return { text, html };
}

// Each line in its own <div>, and blank lines as <div><br></div>, as Gmail
// writes them. Web addresses and email addresses become links, as Gmail
// makes them when sending.
function bodyHtml(body: string): string {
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

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
