import { disconnectMailbox, getLocalUserId } from "../../../../lib/email/google";

export const runtime = "nodejs";

export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return Response.json(
      { error: "Gmail sending is disabled until Jetwork.ai user authentication is configured." },
      { status: 503 },
    );
  }

  try {
    const revoked = await disconnectMailbox(getLocalUserId());
    return Response.json({ success: true, revoked });
  } catch (error: unknown) {
    console.error("Could not disconnect Google account.", error);
    return Response.json({ error: "Could not disconnect Google account." }, { status: 500 });
  }
}
