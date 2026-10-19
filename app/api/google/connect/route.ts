import { createHash, randomBytes } from "node:crypto";
import { getGoogleConfig, googleScopes, hasEncryptionKey } from "../../../../lib/email/google";

export const runtime = "nodejs";

function redirectToHome(request: Request, result: string): Response {
  const url = new URL("/", request.url);
  url.searchParams.set("google", result);
  return Response.redirect(url, 303);
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return Response.json(
      { error: "Gmail sending is disabled until Jetwork.ai user authentication is configured." },
      { status: 503 },
    );
  }

  const config = getGoogleConfig();
  if (!config || !hasEncryptionKey()) {
    return redirectToHome(request, "error");
  }

  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorizeUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");

  authorizeUrl.search = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: config.redirectUri,
    scope: googleScopes,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  }).toString();

  const response = new Response(null, {
    status: 303,
    headers: { Location: authorizeUrl.toString() },
  });
  response.headers.append(
    "Set-Cookie",
    `jetwork-google-state=${state}; HttpOnly; SameSite=Lax; Path=/api/google; Max-Age=600`,
  );
  response.headers.append(
    "Set-Cookie",
    `jetwork-google-verifier=${verifier}; HttpOnly; SameSite=Lax; Path=/api/google; Max-Age=600`,
  );

  return response;
}
