// This file is a Route Handler. When the student picks a professor in the people
// finder, /api/read-faculty-page asks Gemini to read that professor's faculty
// page (with its URL context tool) so the email can mention their actual work.

import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import {
  isBlockedSourceUrl,
  isEmailAddress,
  isRecord,
  type FacultyDetails,
} from "../../../lib/people";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";

const FACULTY_SCHEMA = {
  type: "object",
  properties: {
    pageLoaded: { type: "boolean" },
    matchesPerson: { type: "boolean" },
    name: { type: "string" },
    title: { type: "string" },
    department: { type: "string" },
    institution: { type: "string" },
    email: { type: ["string", "null"] },
    researchInterests: { type: "string" },
    background: { type: "string" },
  },
  required: [
    "pageLoaded",
    "matchesPerson",
    "name",
    "title",
    "department",
    "institution",
    "email",
    "researchInterests",
    "background",
  ],
};

const RETRIEVAL_ERRORS: Record<string, string> = {
  URL_RETRIEVAL_STATUS_PAYWALL: "That faculty page is behind a login or paywall.",
  URL_RETRIEVAL_STATUS_UNSAFE: "Google flagged that faculty page as unsafe.",
};

function readUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function clean(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";
}

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "faculty-page", () => readFacultyPage(request));
}

async function readFacultyPage(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const url = isRecord(body) ? readUrl(body.url) : null;
  const name = isRecord(body) ? clean(body.name, 120) : "";

  if (!url || !name) {
    return Response.json({ error: "A faculty page URL and name are required." }, { status: 400 });
  }

  if (isBlockedSourceUrl(url)) {
    return Response.json({ error: "Jetwork doesn't read LinkedIn pages." }, { status: 400 });
  }

  try {
    const candidate = await generateContent({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Read this faculty profile page: ${url}

Extract details about ${name}. Use only information on that page, and use an empty string or null for anything it doesn't say. Set matchesPerson to false if the page isn't about ${name}.`,
            },
          ],
        },
      ],
      tools: [{ urlContext: {} }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: FACULTY_SCHEMA,
      },
    });

    // Trust Google's retrieval status rather than the model's own claim, so a
    // page that failed to load can never produce made-up details.
    const retrievals = candidate.urlContextMetadata?.urlMetadata ?? [];
    if (!retrievals.some((item) => item.urlRetrievalStatus === "URL_RETRIEVAL_STATUS_SUCCESS")) {
      const status = retrievals.find((item) => item.urlRetrievalStatus)?.urlRetrievalStatus ?? "";
      return Response.json(
        { error: RETRIEVAL_ERRORS[status] ?? "Couldn't open that faculty page." },
        { status: 422 },
      );
    }

    let page: unknown = null;
    try {
      page = JSON.parse(getCandidateText(candidate));
    } catch {
      // Handled below as an unreadable page.
    }

    if (!isRecord(page) || page.pageLoaded !== true || page.matchesPerson !== true) {
      return Response.json(
        { error: `That page doesn't appear to be ${name}'s faculty profile.` },
        { status: 422 },
      );
    }

    const email = clean(page.email, 320);
    const details: FacultyDetails = {
      name: clean(page.name, 120) || name,
      title: clean(page.title, 200),
      department: clean(page.department, 200),
      institution: clean(page.institution, 200),
      email: isEmailAddress(email) ? email : null,
      researchInterests: clean(page.researchInterests, 600),
      background: clean(page.background, 1200),
      pageUrl: url,
    };

    return Response.json({ details });
  } catch (error: unknown) {
    return Response.json(
      {
        error:
          error instanceof GeminiError ? error.message : "Couldn't read that faculty page.",
      },
      { status: 500 },
    );
  }
}
