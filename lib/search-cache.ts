// A cache of Tavily responses for development only, so running the same search
// again while working on the app doesn't spend another credit. Each response is
// saved as a JSON file in .search-cache/ (ignored by git), keyed by the exact
// request sent to Tavily, so changing a search setting such as the number of
// results fetches fresh pages. Failed requests aren't saved.
//
// Saved responses never expire: delete the folder to start over, or set
// SEARCH_CACHE=0 in .env.local to always search live. It never runs in
// production. Reusing one student's results for another would need Tavily's
// approval first, and the privacy policy doesn't cover keeping the pages, which
// describe real people.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type Cached<T> = {
  value: T;
  // When the saved response was fetched, or null if it was fetched just now.
  cachedAt: number | null;
};

function isEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.SEARCH_CACHE !== "0";
}

export async function cached<T>(request: object, load: () => Promise<T>): Promise<Cached<T>> {
  if (!isEnabled()) return { value: await load(), cachedAt: null };

  const key = JSON.stringify(request);
  const file = path.join(
    process.cwd(),
    ".search-cache",
    `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`,
  );

  try {
    const entry = JSON.parse(await readFile(file, "utf8")) as { request?: unknown; cachedAt?: unknown; value?: T };
    if (JSON.stringify(entry.request) === key && typeof entry.cachedAt === "number") {
      return { value: entry.value as T, cachedAt: entry.cachedAt };
    }
  } catch {
    // Not saved yet, or unreadable: fetch it.
  }

  const value = await load();
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ request, cachedAt: Date.now(), value }, null, 2));
  } catch {
    // If it can't be saved, the next run just searches again.
  }
  return { value, cachedAt: null };
}
