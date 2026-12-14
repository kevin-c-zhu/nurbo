// This file is a Route Handler. When the browser sends a POST request to
// /api/generate-email, Next.js runs the POST function below on the server.

import { getEmailRules, getEmailSignature } from "../../../lib/account-data";
import { formatEmailRules } from "../../../lib/email-rules";
import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "email-draft", () => draftEmail(request, user.id));
}

async function draftEmail(request: Request, userId: string): Promise<Response> {
  const body = await request.json();
  const aboutYou = typeof body.aboutYou === "string" ? body.aboutYou.trim() : "";
  const aboutProfessional =
    typeof body.aboutProfessional === "string" ? body.aboutProfessional.trim() : "";

  if (!aboutYou || !aboutProfessional) {
    return Response.json(
      { error: "Both about-you and about-the-professional text are required." },
      { status: 400 },
    );
  }

  let rules: string[];
  let hasSignature: boolean;
  try {
    const [savedRules, signature] = await Promise.all([
      getEmailRules(userId),
      getEmailSignature(userId),
    ]);
    rules = savedRules;
    hasSignature = Boolean(signature);
  } catch (error: unknown) {
    console.error("Could not load the email rules or signature.", error);
    return Response.json(
      { error: "Couldn't load your email settings. Please try again." },
      { status: 500 },
    );
  }

  // Ask Gemini to write a short, specific networking email. The student's own
  // rules (from Settings) override the default style, but not the rules it
  // always follows: the format is how the reply is read below.
  const prompt = `Write a short, professional networking email.

About the student:
${aboutYou}

About the professional:
${aboutProfessional}

Always follow these rules:
- Include a subject line on the first line, like: Subject: ...
- Then a blank line, then the email body.
- Return only that format, without markdown or additional commentary.
- Do not invent facts that were not provided.

Default style:
- Keep the body under 150 words.
- Mention a specific connection between the student and the professional.
- Ask for a short chat, not a job.
- Sound like a student, not a salesperson.${
    // So the draft doesn't repeat what the signature says.
    hasSignature
      ? `
- End with a short sign-off and the student's name. Their email signature, with any contact details, is added below the email automatically, so don't add a signature block.`
      : ""
  }${
    rules.length
      ? `

The student's own rules. Follow them. Where one conflicts with the default style, follow the student's rule instead. They never override the rules you always follow. Facts the student gives here count as provided:
${formatEmailRules(rules)}`
      : ""
  }`;

  let generatedEmail: string;
  try {
    generatedEmail = getCandidateText(
      await generateContent({
        systemInstruction: {
          parts: [
            {
              text: "You write concise, thoughtful networking emails for college students.",
            },
          ],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.7,
        },
      }),
    );
  } catch (error: unknown) {
    return Response.json(
      {
        error:
          error instanceof GeminiError ? error.message : "Gemini could not generate the email.",
      },
      { status: 500 },
    );
  }

  if (!generatedEmail) {
    return Response.json({ error: "The AI returned an empty email." }, { status: 500 });
  }

  const draft = generatedEmail.match(/^\s*Subject:\s*(.+?)\s*\r?\n\s*\r?\n([\s\S]+)$/i);

  if (!draft?.[1]?.trim() || !draft[2]?.trim()) {
    return Response.json(
      { error: "The AI did not return a separate subject and email body. Please try again." },
      { status: 500 },
    );
  }

  return Response.json({ subject: draft[1].trim(), email: draft[2].trim() });
}
