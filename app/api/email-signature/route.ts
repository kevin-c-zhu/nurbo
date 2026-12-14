// The signed-in student's email signature, from the Settings page. GET
// returns it and PUT replaces it. See lib/email-signature.ts.
import { getEmailSignature, saveEmailSignature } from "../../../lib/account-data";
import { MAX_SIGNATURE_LENGTH } from "../../../lib/email-signature";
import { sanitizeSignatureHtml } from "../../../lib/email/signature";
import { isRecord } from "../../../lib/people";
import { getSignedInUser, signInRequired } from "../../../lib/session";

// Well over the longest signature allowed, before cleaning shortens it.
const MAX_REQUEST_LENGTH = 200_000;

export async function GET() {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  try {
    return Response.json(
      { signature: await getEmailSignature(user.id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    console.error("Could not load the email signature.", error);
    return Response.json({ error: "Couldn't load your signature." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  const text = await request.text();
  let body: unknown = null;
  if (text.length <= MAX_REQUEST_LENGTH) {
    try {
      body = JSON.parse(text);
    } catch {}
  }

  if (!isRecord(body) || typeof body.signature !== "string") {
    return Response.json({ error: "That signature couldn't be read." }, { status: 400 });
  }
  const signature = sanitizeSignatureHtml(body.signature);
  if (signature.length > MAX_SIGNATURE_LENGTH) {
    return Response.json(
      { error: "Your signature is too long. Try a shorter one, or fewer images." },
      { status: 400 },
    );
  }

  try {
    await saveEmailSignature(user.id, signature);
    // As saved, so the page shows exactly what will be sent.
    return Response.json({ signature });
  } catch (error: unknown) {
    console.error("Could not save the email signature.", error);
    return Response.json(
      { error: "Couldn't save your signature. Please try again." },
      { status: 500 },
    );
  }
}
