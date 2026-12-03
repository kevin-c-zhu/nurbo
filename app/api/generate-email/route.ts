// This file is a Route Handler. When the browser sends a POST request to
// /api/generate-email, Next.js runs the POST function below on the server.

import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "email-draft", () => draftEmail(request));
}

async function draftEmail(request: Request): Promise<Response> {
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

  // Ask Gemini to write a short, specific networking email.
  const prompt = `Write a short, professional networking email.

About the student:
${aboutYou}

About the professional:
${aboutProfessional}

Rules:
- Include a subject line on the first line, like: Subject: ...
- Then a blank line, then the email body.
- Return only that format, without markdown or additional commentary.
- Keep the body under 150 words.
- Mention a specific connection between the student and the professional.
- Ask for a short chat, not a job.
- Do not invent facts that were not provided.
- Sound like a student, not a salesperson.`;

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
