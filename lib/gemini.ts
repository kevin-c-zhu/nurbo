// Shared helper for the people finder's Route Handlers that call Gemini. The API
// key lives in .env.local so it is never sent to the browser.

export const GEMINI_MODEL = "gemini-3.5-flash-lite";

const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export type GeminiCandidate = {
  content?: { parts?: { text?: string }[] };
  urlContextMetadata?: {
    urlMetadata?: { retrievedUrl?: string; urlRetrievalStatus?: string }[];
  };
};

export class GeminiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function generateContent(body: object): Promise<GeminiCandidate> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiError(
      "Missing GEMINI_API_KEY. Add it to a .env.local file in the project folder, then restart the dev server.",
      500,
    );
  }

  let response: Response;
  try {
    response = await fetch(GEMINI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
      // Reading a web page can take a while, but should never hang forever.
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new GeminiError("Gemini took too long to respond. Please try again.", 504);
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new GeminiError(
      response.status === 429
        ? "Gemini's rate limit was reached. Wait a minute and try again."
        : data?.error?.message || "Gemini could not complete the request.",
      response.status,
    );
  }

  const candidate: GeminiCandidate | undefined = data?.candidates?.[0];
  if (!candidate) {
    throw new GeminiError("Gemini returned an empty response. Please try again.", 502);
  }

  return candidate;
}

export function getCandidateText(candidate: GeminiCandidate): string {
  return (
    candidate.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? ""
  );
}
