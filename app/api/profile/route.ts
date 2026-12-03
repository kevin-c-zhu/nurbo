// The signed-in student's profile, from the Profile page. GET returns it and
// PUT replaces it. See lib/account-data.ts.
import { getStudentProfile, saveStudentProfile } from "../../../lib/account-data";
import { isRecord } from "../../../lib/people";
import { readStudentProfile } from "../../../lib/profile";
import { getSignedInUser, signInRequired } from "../../../lib/session";

// Experience, often filled in from a resume, is the longest field. This is
// far more than any profile needs.
const MAX_PROFILE_LENGTH = 200_000;

export async function GET() {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  try {
    return Response.json(await getStudentProfile(user.id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    console.error("Could not load the profile.", error);
    return Response.json({ error: "Couldn't load your profile." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  const text = await request.text();
  if (text.length > MAX_PROFILE_LENGTH) {
    return Response.json(
      { error: "Your profile is too long to save. Try shortening Experience." },
      { status: 413 },
    );
  }

  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {}
  if (!isRecord(body)) {
    return Response.json({ error: "The profile couldn't be read." }, { status: 400 });
  }

  try {
    await saveStudentProfile(user.id, readStudentProfile(body));
    return Response.json({ success: true });
  } catch (error: unknown) {
    console.error("Could not save the profile.", error);
    return Response.json(
      { error: "Couldn't save your profile. Please try again." },
      { status: 500 },
    );
  }
}
