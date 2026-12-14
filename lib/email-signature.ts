// The signature from the Settings page, added below every email the student
// sends from Nurbo, after a blank line. It's HTML, so a signature copied from
// Gmail keeps its formatting, links and images. Empty means no signature.
//
// Pasted HTML is cleaned twice with the lists below: in the browser before
// it's shown (cleanPastedHtml), and on the server before it's saved, which is
// the check that counts (lib/email/signature.ts). Anything that could run
// code, load something other than an image, or restyle the page around the
// signature is removed.

// Generous, since copying a signature in the browser adds inline styles.
export const MAX_SIGNATURE_LENGTH = 20_000;

// What Gmail's signature editor makes (it sets fonts with <font>), plus the
// tables that signature generators use.
export const SIGNATURE_TAGS = [
  "a", "b", "strong", "i", "em", "u", "s", "strike", "sub", "sup", "small", "big",
  "span", "font", "div", "p", "br", "hr", "img", "center", "blockquote",
  "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li",
  "table", "thead", "tbody", "tfoot", "tr", "td", "th",
];

// Removed along with everything inside them. Other tags not in the list
// above are removed but keep their text.
export const SIGNATURE_DROPPED_TAGS = [
  "script", "style", "head", "title", "meta", "link", "base", "template", "noscript",
  "iframe", "frame", "object", "embed", "svg", "math", "canvas", "video", "audio",
  "form", "input", "button", "select", "option", "textarea",
];

// No class or id, so pasted HTML can't pick up the app's own styles.
export const SIGNATURE_ATTRIBUTES: Record<string, string[]> = {
  "*": ["style", "dir", "align", "title"],
  a: ["href"],
  img: ["src", "alt", "width", "height", "border"],
  font: ["face", "color", "size"],
  table: ["width", "height", "border", "cellpadding", "cellspacing", "bgcolor"],
  tr: ["valign", "bgcolor"],
  td: ["width", "height", "colspan", "rowspan", "valign", "bgcolor", "nowrap"],
  th: ["width", "height", "colspan", "rowspan", "valign", "bgcolor", "nowrap"],
  ol: ["start", "type"],
  ul: ["type"],
};

// Without the colon. Images must be on the web over HTTPS, like the ones
// Gmail hosts for signatures; images pasted as data aren't kept.
export const SIGNATURE_LINK_SCHEMES = ["http", "https", "mailto", "tel"];
export const SIGNATURE_IMAGE_SCHEMES = ["https"];

const SIDES = ["top", "right", "bottom", "left"];

// Text and box styles. Not position, so a signature can't cover the page,
// and not backgrounds other than a color, since those can load URLs.
// Shorthands and longhands both, since the browser expands shorthands.
export const SIGNATURE_STYLE_PROPERTIES = [
  "color", "background-color",
  "font", "font-family", "font-size", "font-weight", "font-style", "font-variant",
  "text-decoration", "text-decoration-line", "text-decoration-style", "text-decoration-color",
  "text-align", "text-transform", "vertical-align", "line-height", "letter-spacing",
  "white-space", "display",
  "width", "height", "min-width", "min-height", "max-width", "max-height",
  ...["margin", "padding"].flatMap((box) => [box, ...SIDES.map((side) => `${box}-${side}`)]),
  "border", "border-width", "border-style", "border-color", "border-collapse", "border-spacing",
  ...SIDES.flatMap((side) => [
    `border-${side}`,
    `border-${side}-width`,
    `border-${side}-style`,
    `border-${side}-color`,
  ]),
  "border-radius",
  ...["top-left", "top-right", "bottom-right", "bottom-left"].map(
    (corner) => `border-${corner}-radius`,
  ),
];

// A style value without functions that load or look up something, and
// without characters that could end the declaration.
export const SAFE_STYLE_VALUE =
  /^(?![\s\S]*\b(?:url|expression|image-set|-webkit-image-set|image|element|attr|var|env)\s*\()[^;{}<>\\]*$/i;

// For the Settings page: HTML from the clipboard, cleaned with the lists
// above so it's safe to put on the page. Uses the browser's parser, whose
// documents don't load images or run anything.
export function cleanPastedHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  cleanChildren(parsed.body);
  return parsed.body.innerHTML;
}

function cleanChildren(parent: Element) {
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === Node.COMMENT_NODE) {
      node.remove();
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;

    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (SIGNATURE_DROPPED_TAGS.includes(tag)) {
      element.remove();
      continue;
    }
    cleanChildren(element);
    if (!SIGNATURE_TAGS.includes(tag)) {
      element.replaceWith(...element.childNodes);
      continue;
    }
    cleanAttributes(element, tag);
    if (tag === "img" && !element.hasAttribute("src")) element.remove();
  }
}

function cleanAttributes(element: HTMLElement, tag: string) {
  const allowed = [...SIGNATURE_ATTRIBUTES["*"], ...(SIGNATURE_ATTRIBUTES[tag] ?? [])];
  for (const { name } of [...element.attributes]) {
    if (!allowed.includes(name)) element.removeAttribute(name);
  }

  const href = element.getAttribute("href");
  if (href !== null && !usesScheme(href, SIGNATURE_LINK_SCHEMES)) element.removeAttribute("href");
  const src = element.getAttribute("src");
  if (src !== null && !usesScheme(src, SIGNATURE_IMAGE_SCHEMES)) element.removeAttribute("src");

  for (const property of [...element.style]) {
    if (
      !SIGNATURE_STYLE_PROPERTIES.includes(property) ||
      !SAFE_STYLE_VALUE.test(element.style.getPropertyValue(property))
    ) {
      element.style.removeProperty(property);
    }
  }
  if (!element.style.length) element.removeAttribute("style");
}

// Whether the address is a full one, like https://…, with one of the
// schemes. Relative addresses point nowhere useful in an email.
export function usesScheme(url: string, schemes: string[]): boolean {
  try {
    return schemes.includes(new URL(url.trim()).protocol.slice(0, -1));
  } catch {
    return false;
  }
}
