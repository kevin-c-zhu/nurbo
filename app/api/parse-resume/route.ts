// This file is a Route Handler. When the Profile page uploads a resume PDF to
// /api/parse-resume, Next.js runs the POST function below on the server and asks
// Gemini to pull the student's name, education and experience out of it. The
// page fills in the name only when the profile doesn't have one yet.

import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import { isRecord } from "../../../lib/people";
import { readEducation, readExperience } from "../../../lib/profile";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const MAX_EDUCATION = 6;
const MAX_EXPERIENCE = 15;
// The same limit as the Profile page's Name field.
const MAX_NAME_LENGTH = 150;

const TEXT = { type: "string" };

const RESUME_SCHEMA = {
  type: "object",
  properties: {
    name: TEXT,
    education: {
      type: "array",
      items: {
        type: "object",
        properties: {
          school: TEXT,
          degree: TEXT,
          majors: TEXT,
          minors: TEXT,
          startYear: TEXT,
          endYear: TEXT,
          activities: TEXT,
        },
        required: ["school", "degree", "majors", "minors", "startYear", "endYear", "activities"],
      },
    },
    experience: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: TEXT,
          organization: TEXT,
          startYear: TEXT,
          endYear: TEXT,
          current: { type: "boolean" },
          description: TEXT,
        },
        required: ["title", "organization", "startYear", "endYear", "current", "description"],
      },
    },
  },
  required: ["name", "education", "experience"],
};

const RESUME_PROMPT = `Fill in the student's name, education and experience from the attached resume. Go through the resume from top to bottom, and list entries in the order they appear. The app sorts them by date itself.

name: the student's name as written at the top of the resume. Empty if it isn't there.

education: every school on the resume, including high school, at most ${MAX_EDUCATION}.
- school: the school's name as written.
- degree: the degree as written, such as "B.S." or "Bachelor of Arts". Empty if none is given.
- majors: the majors or fields of study, separated by commas. Empty if none.
- minors: the minors, separated by commas. Empty if none.
- startYear and endYear: four-digit years, or empty if not given. endYear is the graduation year, including an expected one, as in "Expected May 2029".
- activities: clubs, teams and societies at that school, separated by commas, including ones listed elsewhere on the resume, such as under memberships, when their name shows they belong to that school. Empty if none. A role with a title, like president of a club, goes in experience instead.

experience: every role in every section that lists roles, whatever its heading, such as experience, research, leadership, extracurriculars, activities or projects, at most ${MAX_EXPERIENCE}. Don't skip or merge any. A role at a university, such as in a department or lab, is experience, not education.
- title: the role, such as "Researcher" or "Founder".
- organization: the company, lab, club or school. "Personal project" for a project of the student's own.
- startYear and endYear: four-digit years, or empty if not given.
- current: true if the role is ongoing, as with "Present". Then endYear is empty.
- description: the role's bullet points, copied word for word, one per line, each starting with "• ". If the role has a paragraph instead, copy it. Empty if there's nothing under the role.

Use only what the resume says. Don't invent, reword or summarize anything. Use empty lists if the resume has no education or no experience.`;

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "resume", () => parseResume(request));
}

async function parseResume(request: Request): Promise<Response> {
  // Reject oversized uploads before reading the whole body into memory.
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_RESUME_BYTES + 64 * 1024) {
    return Response.json({ error: "The resume must be 5 MB or smaller." }, { status: 413 });
  }

  let resume: FormDataEntryValue | null;
  try {
    resume = (await request.formData()).get("resume");
  } catch {
    return Response.json({ error: "Upload a resume PDF." }, { status: 400 });
  }

  if (!(resume instanceof File) || resume.size === 0) {
    return Response.json({ error: "Upload a resume PDF." }, { status: 400 });
  }

  if (resume.size > MAX_RESUME_BYTES) {
    return Response.json({ error: "The resume must be 5 MB or smaller." }, { status: 413 });
  }

  // Every PDF starts with a "%PDF-" header (sometimes after a few leading bytes).
  const pdfBytes = Buffer.from(await resume.arrayBuffer());
  if (!pdfBytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
    return Response.json({ error: "The resume must be a PDF file." }, { status: 400 });
  }

  // Gemini reads PDFs directly when they are sent as inline data, and fills
  // in the same fields as the Profile page's popups.
  let answer: unknown = null;
  try {
    const text = getCandidateText(
      await generateContent({
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: "application/pdf",
                  data: pdfBytes.toString("base64"),
                },
              },
              { text: RESUME_PROMPT },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseJsonSchema: RESUME_SCHEMA,
        },
      }),
    );
    try {
      answer = JSON.parse(text);
    } catch {
      // Handled below.
    }
  } catch (error: unknown) {
    return Response.json(
      { error: error instanceof GeminiError ? error.message : "Gemini could not read the resume." },
      { status: 500 },
    );
  }

  if (!isRecord(answer)) {
    return Response.json(
      { error: "Gemini's answer couldn't be read. Please try again." },
      { status: 502 },
    );
  }

  const education = readEducation(answer.education).slice(0, MAX_EDUCATION);
  const experience = readExperience(answer.experience).slice(0, MAX_EXPERIENCE);
  if (education.length === 0 && experience.length === 0) {
    return Response.json(
      { error: "Couldn't find any education or experience in that resume." },
      { status: 422 },
    );
  }

  const name = typeof answer.name === "string" ? answer.name.trim().slice(0, MAX_NAME_LENGTH) : "";
  return Response.json({ name, education, experience });
}
