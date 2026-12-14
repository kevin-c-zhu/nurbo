// Revises an email draft the way the student asks ("make it shorter",
// "mention my internship"), starting from the draft as it is now, including
// any edits they made by hand. Shares the "email-draft" usage limit with
// generating a draft (lib/usage-limits.ts). The student's email rules from
// Settings apply too, but the request beats them.

import { getEmailRules } from "../../../lib/account-data";
import { formatEmailRules } from "../../../lib/email-rules";
import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";

const MAX_REQUEST_LENGTH = 500;
const MAX_SUBJECT_LENGTH = 255;
const MAX_BODY_LENGTH = 6000;
// Room for a full profile, now that experience keeps each role's bullet points.
const MAX_DETAILS_LENGTH = 8000;

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "email-draft", () => reviseEmail(request, user.id));
}

function text(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function reviseEmail(request: Request, userId: string): Promise<Response> {
  const input: unknown = await request.json().catch(() => null);
  const fields = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const change = text(fields.request, MAX_REQUEST_LENGTH);
  const subject = text(fields.subject, MAX_SUBJECT_LENGTH);
  const body = text(fields.body, MAX_BODY_LENGTH);
  const aboutYou = text(fields.aboutYou, MAX_DETAILS_LENGTH);
  const aboutProfessional = text(fields.aboutProfessional, MAX_DETAILS_LENGTH);

  if (!change || !body) {
    return Response.json(
      { error: "Write what to change, and have an email to change." },
      { status: 400 },
    );
  }

  let rules: string[];
  try {
    rules = await getEmailRules(userId);
  } catch (error: unknown) {
    console.error("Could not load the email rules.", error);
    return Response.json(
      { error: "Couldn't load your email rules. Please try again." },
      { status: 500 },
    );
  }

  const prompt = `Revise this networking email the way the student asks.

The student's request:
${change}

The email now:
Subject: ${subject || "(none)"}

${body}

About the student:
${aboutYou || "(not provided)"}

About the professional:
${aboutProfessional || "(not provided)"}

Always follow these rules:
- Return the subject on the first line, like: Subject: ...
- Then a blank line, then the email body.
- Return only that format, without markdown or additional commentary.
- Do not invent facts that aren't in the request, the email or the details above.

How to revise:
- Carry out the request fully, so the change is clearly noticeable. For example, "shorter" means cutting the email substantially (by about a third or more), not trimming a few words.
- Keep the facts, names and sign-off unless the request says otherwise.
- Change the subject line only if the request asks for it or the revised email no longer fits it.

Default style:
- Keep it sounding like a student, not a salesperson.${
    rules.length
      ? `

The student's own rules for every email. Keep the email following them. Where one conflicts with the default style, follow the student's rule instead. The request above takes priority over these rules, and they never override the rules you always follow. Facts the student gives here count as provided:
${formatEmailRules(rules)}`
      : ""
  }`;

  let revised: string;
  try {
    revised = getCandidateText(
      await generateContent({
        systemInstruction: {
          parts: [
            {
              text: "You edit networking emails for college students, changing only what they ask.",
            },
          ],
        },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4 },
      }),
    );
  } catch (error: unknown) {
    return Response.json(
      {
        error:
          error instanceof GeminiError ? error.message : "Gemini could not revise the email.",
      },
      { status: 500 },
    );
  }

  const draft = revised.match(/^\s*Subject:\s*(.+?)\s*\r?\n\s*\r?\n([\s\S]+)$/i);
  if (!draft?.[1]?.trim() || !draft[2]?.trim()) {
    return Response.json(
      { error: "The AI didn't return a revised email. Please try again." },
      { status: 500 },
    );
  }

  return Response.json({ subject: draft[1].trim(), body: draft[2].trim() });
}
