// The signed-in student's email rules, from the Settings page. GET returns
// them and PUT replaces them. See lib/email-rules.ts.
import { getEmailRules, saveEmailRules } from "../../../lib/account-data";
import { MAX_EMAIL_RULE_LENGTH, MAX_EMAIL_RULES, readEmailRules } from "../../../lib/email-rules";
import { isRecord } from "../../../lib/people";
import { getSignedInUser, signInRequired } from "../../../lib/session";

// Far more than the most rules allowed, sent as JSON, need.
const MAX_REQUEST_LENGTH = 20_000;

export async function GET() {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  try {
    return Response.json(
      { rules: await getEmailRules(user.id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    console.error("Could not load the email rules.", error);
    return Response.json({ error: "Couldn't load your email rules." }, { status: 500 });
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

  const rules = isRecord(body) ? readEmailRules(body.rules) : null;
  if (!rules) {
    return Response.json(
      {
        error: `You can have up to ${MAX_EMAIL_RULES} rules, each up to ${MAX_EMAIL_RULE_LENGTH} characters.`,
      },
      { status: 400 },
    );
  }

  try {
    await saveEmailRules(user.id, rules);
    // As saved, so the page shows exactly what will be used.
    return Response.json({ rules });
  } catch (error: unknown) {
    console.error("Could not save the email rules.", error);
    return Response.json(
      { error: "Couldn't save your rules. Please try again." },
      { status: 500 },
    );
  }
}
