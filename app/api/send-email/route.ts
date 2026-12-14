import { getEmailSignature } from "../../../lib/account-data";
import { getGoogleAccessToken, sendGmailMessage } from "../../../lib/email/google";
import { composeEmail, type OutgoingEmail } from "../../../lib/email/signature";
import { getSignedInUser, signInRequired } from "../../../lib/session";

export const runtime = "nodejs";

type SendEmailBody = {
  recipientEmail: string;
  subject: string;
  body: string;
};

function readEmailBody(value: unknown): SendEmailBody | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const { recipientEmail, subject, body } = value as Record<string, unknown>;
  if (
    typeof recipientEmail !== "string" ||
    typeof subject !== "string" ||
    typeof body !== "string"
  ) {
    return null;
  }

  const trimmed = {
    recipientEmail: recipientEmail.trim(),
    subject: subject.trim(),
    body: body.trim(),
  };
  if (
    !/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,63}$/i.test(
      trimmed.recipientEmail,
    ) ||
    trimmed.recipientEmail.length > 320 ||
    /[\r\n]/.test(trimmed.subject) ||
    !trimmed.subject ||
    trimmed.subject.length > 255 ||
    !trimmed.body ||
    trimmed.body.length > 20_000
  ) {
    return null;
  }

  return trimmed;
}

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const email = readEmailBody(input);
  if (!email) {
    return Response.json(
      { error: "Enter a valid recipient email, subject, and email body." },
      { status: 400 },
    );
  }

  // The signature is added here, from the saved one, rather than sent by the
  // page, so it's always the cleaned version from Settings.
  let outgoing: OutgoingEmail;
  try {
    outgoing = composeEmail(email.body, await getEmailSignature(user.id));
  } catch (error: unknown) {
    console.error("Could not load the email signature.", error);
    return Response.json(
      { error: "Couldn't load your signature. Please try again." },
      { status: 500 },
    );
  }

  try {
    // Sends from the signed-in student's own connected Gmail.
    const accessToken = await getGoogleAccessToken(user.id);
    const response = await sendGmailMessage(
      accessToken,
      email.recipientEmail,
      email.subject,
      outgoing,
    );

    if (!response.ok) {
      const googleError: unknown = await response.json().catch(() => null);
      const message =
        typeof googleError === "object" &&
        googleError !== null &&
        "error" in googleError &&
        typeof googleError.error === "object" &&
        googleError.error !== null &&
        "message" in googleError.error &&
        typeof googleError.error.message === "string"
          ? googleError.error.message
          : "Gmail could not send the email.";
      return Response.json({ error: message }, { status: 502 });
    }

    return Response.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gmail could not send the email.";
    console.error("Email send failed.", error);
    return Response.json({ error: message }, { status: 502 });
  }
}
