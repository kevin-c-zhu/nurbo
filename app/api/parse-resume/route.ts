// This file is a Route Handler. When the Profile page uploads a resume PDF to
// /api/parse-resume, Next.js runs the POST function below on the server and asks
// Gemini to pull the student's experience out of it.

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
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

  // The API key lives in .env.local so it is never sent to the browser.
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return Response.json(
      {
        error:
          "Missing GEMINI_API_KEY. Add it to a .env.local file in the project folder, then restart the dev server.",
      },
      { status: 500 },
    );
  }

  const prompt = `Extract the student's experience from the attached resume.

Rules:
- Include jobs, internships, research, leadership roles, and significant projects.
- Put each entry on its own line in this format: - Role, Organization (dates): one-sentence summary of what they did.
- Keep each line under 30 words and list at most 8 entries, most recent first.
- Return only those lines, without markdown formatting, headings, or additional commentary.
- Do not invent facts that are not in the resume.
- If the resume lists no experience, reply with exactly: NONE`;

  // Gemini reads PDFs directly when they are sent as inline data.
  const geminiResponse = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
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
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
        },
      }),
    },
  );

  const geminiData = await geminiResponse.json();

  if (!geminiResponse.ok) {
    const geminiError =
      geminiData?.error?.message || "Gemini could not read the resume.";
    return Response.json({ error: geminiError }, { status: 500 });
  }

  const experience = geminiData.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text ?? "")
    .join("")
    .trim();

  if (!experience || experience === "NONE") {
    return Response.json(
      { error: "Could not find any experience in that resume." },
      { status: 422 },
    );
  }

  return Response.json({ experience });
}
