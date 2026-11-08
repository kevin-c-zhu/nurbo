// Shared helper for calling Tavily's web search API from Route Handlers. With
// TAVILY_API_KEY in .env.local, requests use your free account (1,000 credits a
// month, no credit card). Without it, they fall back to Tavily's keyless mode,
// which is free but rate-limited and meant for light use.

import { isBlockedSourceUrl } from "./people";

const TAVILY_SEARCH_ENDPOINT = "https://api.tavily.com/search";
const TAVILY_EXTRACT_ENDPOINT = "https://api.tavily.com/extract";

const EXCLUDED_DOMAINS = ["linkedin.com"];

const MAX_SNIPPET_LENGTH = 1200;
const MAX_PAGE_LENGTH = 20_000;

export type WebResult = {
  title: string;
  url: string;
  content: string;
};

export class TavilyError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function errorMessage(status: number, data: unknown): string {
  const hasKey = Boolean(process.env.TAVILY_API_KEY);

  if (status === 401) {
    return "Tavily rejected TAVILY_API_KEY. Check the key in .env.local.";
  }
  if (status === 429 && !hasKey) {
    return "Tavily's keyless search is rate-limited. Add a free TAVILY_API_KEY to .env.local (1,000 searches a month, no credit card) and try again.";
  }
  if (status === 429) {
    return "Too many searches at once. Wait a moment and try again.";
  }
  if (status === 432) {
    return "This month's free Tavily credits are used up. They reset on the 1st of the month.";
  }
  if (status === 433) {
    return "Tavily's pay-as-you-go spending limit was reached.";
  }

  // Tavily reports errors as { error: { message } } or { detail: { error } }.
  const body = (data ?? {}) as { error?: { message?: unknown }; detail?: unknown };
  const detail = body.detail as { error?: unknown } | string | undefined;
  const message = [body.error?.message, typeof detail === "string" ? detail : detail?.error].find(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  return message ?? "Tavily could not complete the search. Please try again.";
}

async function callTavily(endpoint: string, body: object): Promise<unknown> {
  const apiKey = process.env.TAVILY_API_KEY;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey
          ? { Authorization: `Bearer ${apiKey}` }
          : { "X-Tavily-Access-Mode": "keyless" }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new TavilyError("Tavily took too long to respond. Please try again.", 504);
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new TavilyError(errorMessage(response.status, data), response.status);
  }

  return data;
}

function readResults(data: unknown, contentField: "content" | "raw_content"): WebResult[] {
  const items = (data as { results?: unknown } | null)?.results;
  if (!Array.isArray(items)) return [];

  const results: WebResult[] = [];
  for (const item of items) {
    const { title, url, [contentField]: content } = (item ?? {}) as Record<string, unknown>;
    if (typeof url !== "string" || isBlockedSourceUrl(url)) continue;

    results.push({
      title: typeof title === "string" ? title.trim() : "",
      url,
      content: typeof content === "string" ? content : "",
    });
  }

  return results;
}

// Rewrites relative markdown links like [Name](/people/name) to full URLs, so
// people found on a page can be linked to their own profile pages.
function absolutizeLinks(markdown: string, pageUrl: string): string {
  return markdown.replace(/\]\(([^)\s]+)\)/g, (match, href: string) => {
    if (href.startsWith("#")) return match;
    try {
      return `](${new URL(href, pageUrl).toString()})`;
    } catch {
      return match;
    }
  });
}

export async function searchWeb(query: string, maxResults = 8): Promise<WebResult[]> {
  const data = await callTavily(TAVILY_SEARCH_ENDPOINT, {
    query,
    search_depth: "basic",
    max_results: maxResults,
    exclude_domains: EXCLUDED_DOMAINS,
  });

  return readResults(data, "content").map((result) => ({
    ...result,
    content: result.content.replace(/\s+/g, " ").trim().slice(0, MAX_SNIPPET_LENGTH),
  }));
}

// Reads pages the student linked to, such as a department's faculty directory.
export async function readPages(urls: string[]): Promise<WebResult[]> {
  const allowed = urls.filter((url) => !isBlockedSourceUrl(url));
  if (allowed.length === 0) return [];

  const data = await callTavily(TAVILY_EXTRACT_ENDPOINT, {
    urls: allowed,
    extract_depth: "basic",
    format: "markdown",
  });

  return readResults(data, "raw_content").map((result) => ({
    ...result,
    content: absolutizeLinks(result.content, result.url).slice(0, MAX_PAGE_LENGTH),
  }));
}
