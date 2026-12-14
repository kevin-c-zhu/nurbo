// Caps how often each student can use the features that cost money or draw
// on a monthly allowance shared by every student: Tavily (about 1,000 credits
// a month, 3-4 per people search), Hunter (about 50 lookups a month) and
// Gemini. Change the numbers here.
//
// Windows are rolling (the last 24 hours or 30 days), so there's no time zone
// to pick. Requests that fail don't count. Each request is recorded in the
// api_usage table (db/migrations/0005_api_usage.sql).
import "server-only";
import { getDatabase } from "./db";

type Window = "day" | "month";

const WINDOWS: Record<Window, { interval: string; label: string }> = {
  day: { interval: "24 hours", label: "day" },
  month: { interval: "30 days", label: "month" },
};

// `noun` names what's counted; `action` finishes "You can ___ again".
export const USAGE_LIMITS = {
  "people-search": {
    limit: 50,
    window: "month",
    noun: "people searches",
    action: "search for people",
  },
  "email-lookup": {
    limit: 3,
    window: "month",
    noun: "email lookups",
    action: "look up emails",
  },
  // Generating a draft and revising one share this limit.
  "email-draft": {
    limit: 60,
    window: "day",
    noun: "email drafts and revisions",
    action: "draft or revise emails",
  },
  "faculty-page": {
    limit: 30,
    window: "day",
    noun: "faculty page reads",
    action: "read faculty pages",
  },
  resume: {
    limit: 5,
    window: "day",
    noun: "resume uploads",
    action: "upload a resume",
  },
  "relationship-details": {
    limit: 50,
    window: "day",
    noun: "relationship detail reads",
    action: "add details to Relationships",
  },
} satisfies Record<string, { limit: number; window: Window; noun: string; action: string }>;

export type Feature = keyof typeof USAGE_LIMITS;

// "in 25 minutes", "in about 3 hours" or "in 6 days".
function formatWait(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) return `in about ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.ceil(hours / 24);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

// Records a use if the student is under the limit. Returns the row's ID, or
// how many seconds until the oldest counted use drops out of the window.
async function reserve(
  userId: string,
  feature: Feature,
): Promise<{ id: string } | { waitSeconds: number }> {
  const { limit, window } = USAGE_LIMITS[feature];
  const { interval } = WINDOWS[window];
  const client = await getDatabase().connect();

  try {
    await client.query("BEGIN");
    // One request at a time per student and feature, so requests sent at the
    // same moment can't all slip in under the limit.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `${userId}:${feature}`,
    ]);
    await client.query(
      `DELETE FROM api_usage
       WHERE user_id = $1 AND used_at < now() - $2::interval`,
      [userId, WINDOWS.month.interval],
    );
    const { rows } = await client.query<{ used: number; wait_seconds: number | null }>(
      `SELECT
         count(*)::int AS used,
         extract(epoch FROM min(used_at) + $3::interval - now())::float8 AS wait_seconds
       FROM api_usage
       WHERE user_id = $1 AND feature = $2 AND used_at > now() - $3::interval`,
      [userId, feature, interval],
    );

    if (rows[0].used >= limit) {
      await client.query("COMMIT");
      return { waitSeconds: rows[0].wait_seconds ?? 0 };
    }

    const inserted = await client.query<{ id: string }>(
      "INSERT INTO api_usage (user_id, feature) VALUES ($1, $2) RETURNING id",
      [userId, feature],
    );
    await client.query("COMMIT");
    return { id: inserted.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// A failed request gives its use back.
async function release(id: string) {
  try {
    await getDatabase().query("DELETE FROM api_usage WHERE id = $1", [id]);
  } catch (error: unknown) {
    console.error("Could not give back a failed request's usage.", error);
  }
}

// Runs a route's work if the student is under the feature's limit, and
// answers 429 with a message to show if not. The use counts only if the work
// succeeds (a response under 400).
export async function withUsageLimit(
  userId: string,
  feature: Feature,
  work: () => Promise<Response>,
): Promise<Response> {
  const reservation = await reserve(userId, feature);

  if ("waitSeconds" in reservation) {
    const { limit, window, noun, action } = USAGE_LIMITS[feature];
    return Response.json(
      {
        error: `You've reached the limit of ${limit} ${noun} per ${WINDOWS[window].label}. You can ${action} again ${formatWait(reservation.waitSeconds)}.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(Math.max(1, Math.ceil(reservation.waitSeconds))) },
      },
    );
  }

  let response: Response;
  try {
    response = await work();
  } catch (error) {
    await release(reservation.id);
    throw error;
  }
  if (!response.ok) await release(reservation.id);
  return response;
}
