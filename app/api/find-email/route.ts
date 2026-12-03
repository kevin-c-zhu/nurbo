// This file is a Route Handler. When the student picks someone whose email isn't
// public, /api/find-email asks Hunter, an email-finding service, for their most
// likely work email. Hunter only charges a credit when it finds one.

import { isEmailAddress, isRecord, type EmailLookup } from "../../../lib/people";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";

const HUNTER_EMAIL_FINDER_ENDPOINT = "https://api.hunter.io/v2/email-finder";

// Only fill in emails Hunter verified or is at least this confident about, so a
// guessed address doesn't bounce and hurt the student's Gmail reputation.
const MIN_CONFIDENCE = 80;

const HUNTER_ERRORS: Record<number, string> = {
  401: "Hunter rejected HUNTER_API_KEY. Check the key in .env.local.",
  403: "Too many email lookups at once. Wait a moment and try again.",
  429: "This month's free Hunter lookups are used up. They renew next month.",
};

function clean(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";
}

// Professors' emails use their school's main domain (a page on cs.princeton.edu
// means princeton.edu), which finds addresses more reliably than a school name.
function universityDomain(pageUrl: unknown): string | null {
  if (typeof pageUrl !== "string") return null;

  try {
    const host = new URL(pageUrl).hostname.toLowerCase();
    return host.endsWith(".edu") ? host.split(".").slice(-2).join(".") : null;
  } catch {
    return null;
  }
}

function notFound(message = ""): EmailLookup {
  return { email: null, score: null, verified: false, confident: false, message };
}

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "email-lookup", () => lookUpEmail(request));
}

async function lookUpEmail(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const name = isRecord(body) ? clean(body.name, 120) : "";
  const company = isRecord(body) ? clean(body.organization, 200).split(",")[0].trim() : "";
  const domain = isRecord(body) ? universityDomain(body.pageUrl) : null;

  if (!name || (!company && !domain)) {
    return Response.json({ error: "A name and organization are required." }, { status: 400 });
  }

  const apiKey = process.env.HUNTER_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "Add a free HUNTER_API_KEY to .env.local to look up emails automatically." },
      { status: 503 },
    );
  }

  const params = new URLSearchParams({ full_name: name, max_duration: "10" });
  if (domain) {
    params.set("domain", domain);
  } else {
    params.set("company", company);
  }

  let response: Response;
  try {
    response = await fetch(`${HUNTER_EMAIL_FINDER_ENDPOINT}?${params}`, {
      headers: { "X-API-KEY": apiKey },
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return Response.json(
      { error: "Hunter took too long to respond. Please try again." },
      { status: 504 },
    );
  }

  const data: unknown = await response.json().catch(() => null);

  if (response.status === 451) {
    return Response.json(notFound("This person asked Hunter not to share their email."));
  }
  // Hunter rejects names or companies it can't use; treat that as no result.
  if (response.status === 400 || response.status === 404) {
    return Response.json(notFound());
  }
  if (!response.ok) {
    return Response.json(
      { error: HUNTER_ERRORS[response.status] ?? "Hunter couldn't look up the email. Please try again." },
      { status: response.status === 403 || response.status === 429 ? 429 : 502 },
    );
  }

  // Hunter also returns details like LinkedIn URLs and phone numbers. Jetwork
  // only uses the email and how confident Hunter is in it.
  const result = isRecord(data) && isRecord(data.data) ? data.data : {};
  const email = clean(result.email, 320);
  const score = typeof result.score === "number" ? result.score : null;
  const status = isRecord(result.verification) ? result.verification.status : null;

  if (!isEmailAddress(email)) {
    return Response.json(notFound());
  }
  if (status === "invalid") {
    return Response.json(notFound("Hunter's best guess failed verification."));
  }

  const lookup: EmailLookup = {
    email,
    score,
    verified: status === "valid",
    confident: status === "valid" || (score ?? 0) >= MIN_CONFIDENCE,
    message: "",
  };
  return Response.json(lookup);
}
