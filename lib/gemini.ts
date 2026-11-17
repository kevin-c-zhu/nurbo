// Shared helper for the Route Handlers that call Gemini. The API key lives in
// .env.local so it is never sent to the browser.

// Tried in order. When a model is overloaded ("high demand", 503) or over its
// rate limit (429), the next one usually isn't, since each model has its own
// capacity and limits. A slightly weaker answer beats no answer. The last one
// is a bigger model that's slower and costs more per request, so it's only used
// when both Lite models are busy.
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];
const FALLBACK_STATUSES = [429, 503];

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

  let lastError: unknown;
  for (const model of GEMINI_MODELS) {
    try {
      return await generateWithModel(model, apiKey, body);
    } catch (error: unknown) {
      if (!(error instanceof GeminiError) || !FALLBACK_STATUSES.includes(error.status)) {
        throw error;
      }
      lastError = error;
    }
  }
  throw lastError;
}

async function generateWithModel(
  model: string,
  apiKey: string,
  body: object,
): Promise<GeminiCandidate> {
  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        // Reading a web page can take a while, but should never hang forever.
        signal: AbortSignal.timeout(60_000),
      },
    );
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
