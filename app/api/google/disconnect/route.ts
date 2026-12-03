import { disconnectMailbox } from "../../../../lib/email/google";
import { getSignedInUser, signInRequired } from "../../../../lib/session";

export const runtime = "nodejs";

export async function POST() {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  try {
    const revoked = await disconnectMailbox(user.id);
    return Response.json({ success: true, revoked });
  } catch (error: unknown) {
    console.error("Could not disconnect Google account.", error);
    return Response.json({ error: "Could not disconnect Google account." }, { status: 500 });
  }
}
