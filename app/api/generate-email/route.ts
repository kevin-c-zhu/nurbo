// This file is a Route Handler. When the browser sends a POST request to
// /api/generate-email, Next.js runs the POST function below on the server.

export async function POST(request: Request) {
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

  // The API key lives in .env.local so it is never sent to the browser.
  // Create that file in the project root with:
  // GEMINI_API_KEY=your-key-from-google-ai-studio
  // Then restart `npm run dev`.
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

  // Google AI Studio keys work with this Gemini REST endpoint.
  // You can swap the model name in AI Studio if you prefer another one.
  const geminiResponse = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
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
    },
  );

  const geminiData = await geminiResponse.json();

  if (!geminiResponse.ok) {
    const geminiError =
      geminiData?.error?.message || "Gemini could not generate the email.";
    return Response.json({ error: geminiError }, { status: 500 });
  }

  const generatedEmail = geminiData.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text ?? "")
    .join("")
    .trim();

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
