// How many people each page of the Relationships table shows. The student's
// choice is saved in a cookie on their device, rather than in browser storage,
// so the server can show that many people from the first paint (see page.tsx).

// A row grows as tall as its notes, so the pages are short. ALL puts everyone
// on one page.
export const ALL = 0;
export const PAGE_SIZES = [5, 10, 20, ALL];
const DEFAULT_PAGE_SIZE = 10;

export const PAGE_SIZE_COOKIE = "relationships-page-size";
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

// For the server, given the cookie's value.
export function parsePageSize(value: string | undefined): number {
  return PAGE_SIZES.find((size) => String(size) === value) ?? DEFAULT_PAGE_SIZE;
}

// The size chosen since the page was loaded, if any. A copy of the page the
// browser kept from before, as when going back, can still have the size that
// was saved then, so this one wins.
let latestChoice: number | undefined;

export function latestPageSize(): number | undefined {
  return latestChoice;
}

// In the browser. The cookie is sent only with requests for the Relationships
// page, the one place it's read.
export function savePageSize(size: number) {
  latestChoice = size;
  document.cookie = `${PAGE_SIZE_COOKIE}=${size}; path=/relationships; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
}
