import {
  getConnectedEmail,
  getGoogleConfig,
  hasEncryptionKey,
} from "../../../../lib/email/google";
import { getSignedInUser, signInRequired } from "../../../../lib/session";

export const runtime = "nodejs";

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return Response.json({
      enabled: false,
      configured: false,
      connected: false,
      email: null,
    });
  }

  try {
    const user = await getSignedInUser();
    if (!user) return signInRequired();

    const configured = Boolean(getGoogleConfig() && hasEncryptionKey());
    const email = configured ? await getConnectedEmail(user.id) : null;
    return Response.json(
      { enabled: true, configured, connected: Boolean(email), email },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    console.error("Could not read Google account status.", error);
    return Response.json(
      { error: "Could not read Google account status." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
