// This file is a Route Handler. After an email is sent, the Email page adds the
// person to the Relationships page and calls /api/relationship-details to fill
// in their row. "About the professional" can be anything the student typed, so
// Gemini reads it and picks out each column.

import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import { isRecord } from "../../../lib/people";
import type { RelationshipDetails } from "../../../lib/relationships";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";

const DETAILS_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    company: { type: "string" },
    position: { type: "string" },
    school: { type: "string" },
    notes: { type: "string" },
  },
  required: ["name", "company", "position", "school", "notes"],
};

const MAX_ABOUT_LENGTH = 8000;

function clean(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";
}

// generateContent already switches models when one is busy and goes through
// them once more after a short wait, but a "high demand" (503) spike can last
// longer than that. This runs in the background after the email is sent, so it
// can afford to wait and try again (after 1.5 seconds, then 3) before giving up.
const RETRY_DELAYS_MS = [1500, 3000];

async function generateWithRetry(body: object) {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await generateContent(body);
    } catch (error: unknown) {
      if (!(error instanceof GeminiError) || error.status !== 503) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return generateContent(body);
}

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "relationship-details", () => readRelationshipDetails(request));
}

async function readRelationshipDetails(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const aboutProfessional =
    isRecord(body) && typeof body.aboutProfessional === "string"
      ? body.aboutProfessional.trim().slice(0, MAX_ABOUT_LENGTH)
      : "";

  if (!aboutProfessional) {
    return Response.json({ error: "About the professional is required." }, { status: 400 });
  }

  try {
    const candidate = await generateWithRetry({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `A college student just emailed a professional. This is what the student wrote about them:

"""
${aboutProfessional}
"""

Fill in the student's networking spreadsheet row for this person. Use only what the text above says, and an empty string for anything it doesn't say.

- name: Their full name.
- company: Where they work now. For a professor, the university they teach at. Just the organization's name, as written in the text, e.g. "Stripe" or "Stanford University".
- position: Their current job title, capitalized like a title even if the text isn't, e.g. "Software Engineer" for "software engineer". Keep abbreviations like "PM" as they are. If the text gives a professor's department, add it to their title, e.g. "Associate Professor of Computer Science".
- school: Where they studied, not where they teach, as written in the text, e.g. "Vanderbilt". If there are several, separate them with commas.
- notes: 2 to 3 short sentences, under 35 words in total, that add to the other columns. Don't repeat their name, company, position or school, even in other words. Cover things like what they work on, their research or interests, past roles, and groups or programs they're part of. Write plainly, without starting with their name, e.g. "Works on payments infrastructure. Previously an engineer at Google. Change++ alumnus." Use an empty string if there's nothing else to say.`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseJsonSchema: DETAILS_SCHEMA,
      },
    });

    let row: unknown = null;
    try {
      row = JSON.parse(getCandidateText(candidate));
    } catch {
      // Handled below.
    }

    if (!isRecord(row)) {
      return Response.json(
        { error: "Gemini's answer couldn't be read. Please try again." },
        { status: 502 },
      );
    }

    const details: RelationshipDetails = {
      name: clean(row.name, 120),
      company: clean(row.company, 120),
      position: clean(row.position, 160),
      school: clean(row.school, 160),
      notes: clean(row.notes, 500),
    };
    return Response.json({ details });
  } catch (error: unknown) {
    return Response.json(
      {
        error:
          error instanceof GeminiError
            ? error.message
            : "Couldn't read the details about the professional.",
      },
      { status: error instanceof GeminiError ? error.status : 500 },
    );
  }
}
