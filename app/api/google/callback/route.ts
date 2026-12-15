import {
  exchangeAuthorizationCode,
  getGoogleAccount,
  getGoogleConfig,
  saveGoogleMailboxTokens,
} from "../../../../lib/email/google";
import { getSignedInUser } from "../../../../lib/session";

export const runtime = "nodejs";

function readCookie(request: Request, name: string): string | null {
  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  const cookie = cookies.find((value) => value.trim().startsWith(`${name}=`));
  return cookie ? cookie.trim().slice(name.length + 1) : null;
}

// Back to the Email page, where Connect Gmail is, with the result.
function redirectToEmailPage(request: Request, result: "connected" | "error"): Response {
  const url = new URL("/email", request.url);
  url.searchParams.set("google", result);
  const response = new Response(null, {
    status: 303,
    headers: { Location: url.toString() },
  });
  for (const name of ["nurbo-google-state", "nurbo-google-verifier"]) {
    response.headers.append(
      "Set-Cookie",
      `${name}=; HttpOnly; SameSite=Lax; Path=/api/google; Max-Age=0`,
    );
  }
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const codeVerifier = readCookie(request, "nurbo-google-verifier");

  if (
    !code ||
    !state ||
    state !== readCookie(request, "nurbo-google-state") ||
    !codeVerifier
  ) {
    return redirectToEmailPage(request, "error");
  }

  // The Gmail account is connected to the Nurbo account signed in in
  // this browser. The state cookie check above makes sure this browser is
  // the one that clicked Connect.
  const user = await getSignedInUser();
  if (!user) {
    return redirectToEmailPage(request, "error");
  }

  try {
    const tokens = await exchangeAuthorizationCode(code, codeVerifier);
    const account = await getGoogleAccount(tokens.access_token!);
    const config = getGoogleConfig();
    if (!config) {
      throw new Error("Google OAuth configuration is incomplete.");
    }

    await saveGoogleMailboxTokens({
      userId: user.id,
      providerAccountId: account.id,
      email: account.email,
      accessToken: tokens.access_token!,
      refreshToken: tokens.refresh_token!,
      expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    });
    return redirectToEmailPage(request, "connected");
  } catch (error: unknown) {
    console.error("Google account connection failed.", error);
    return redirectToEmailPage(request, "error");
  }
}
