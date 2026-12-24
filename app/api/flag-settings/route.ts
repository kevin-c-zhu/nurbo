// The signed-in student's flag settings, from the Settings page: when the
// Relationships page flags people. GET returns them and PUT replaces them.
// See lib/flag-settings.ts.
import { getFlagSettings, saveFlagSettings } from "../../../lib/account-data";
import { readFlagSettings } from "../../../lib/flag-settings";
import { getSignedInUser, signInRequired } from "../../../lib/session";

// Far more than two numbers, sent as JSON, need.
const MAX_REQUEST_LENGTH = 1000;

export async function GET() {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  try {
    return Response.json(await getFlagSettings(user.id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    console.error("Could not load the flag settings.", error);
    return Response.json({ error: "Couldn't load your flag settings." }, { status: 500 });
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

  const settings = readFlagSettings(body);
  if (!settings) {
    return Response.json({ error: "Choose one of the listed options." }, { status: 400 });
  }

  try {
    await saveFlagSettings(user.id, settings);
    return Response.json(settings);
  } catch (error: unknown) {
    console.error("Could not save the flag settings.", error);
    return Response.json(
      { error: "Couldn't save your flag settings. Please try again." },
      { status: 500 },
    );
  }
}
