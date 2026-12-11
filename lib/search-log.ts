// A log of what one people search decided, for finding out why a search
// returned who it did: the requirements and queries Gemini planned, the pages
// that came back, each claim and whether it passed the quote check and the
// fact-check, each name guess, and who was shown or dropped.
//
// It's printed to the terminal running `npm run dev`, one block per search, and
// is on in development unless SEARCH_DEBUG=0. It never runs in production,
// since it prints what students type and details about the people they look up.

export class SearchLog {
  readonly enabled = process.env.NODE_ENV === "development" && process.env.SEARCH_DEBUG !== "0";
  private readonly lines: string[] = [];
  private readonly startedAt = Date.now();

  constructor(title: string) {
    this.line(`━━ People search: ${title}`);
  }

  // Starts a section, with the time since the search began so slow steps stand out.
  step(title: string) {
    this.line("");
    this.line(`── ${title} (${Date.now() - this.startedAt} ms)`);
  }

  line(text: string) {
    if (this.enabled) this.lines.push(text);
  }

  // Printed all at once at the end, so two searches running together don't
  // interleave their lines.
  print() {
    if (!this.enabled) return;
    this.line("");
    this.line(`━━ Done in ${Date.now() - this.startedAt} ms`);
    console.log(this.lines.join("\n"));
  }
}
