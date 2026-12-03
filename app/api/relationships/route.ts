// The signed-in student's Relationships list. GET returns it with its version;
// PUT saves a whole new list, based on the version the page last had. If the
// list has been saved since (from another tab or device), PUT answers 409 with
// the latest list, so the page can apply its edits to that and try again. See
// lib/account-data.ts and app/account-data-provider.tsx.
import { getRelationshipList, saveRelationshipList } from "../../../lib/account-data";
import { isRelationshipList, readRelationships } from "../../../lib/relationships";
import { getSignedInUser, signInRequired } from "../../../lib/session";

// Vercel refuses requests over 4.5 MB, so the limit is set just under that.
// It's thousands of people with long notes.
const MAX_LIST_LENGTH = 4_000_000;

export async function GET() {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  try {
    return Response.json(await getRelationshipList(user.id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    console.error("Could not load relationships.", error);
    return Response.json({ error: "Couldn't load your relationships." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();

  const text = await request.text();
  if (text.length > MAX_LIST_LENGTH) {
    return Response.json(
      {
        error:
          "Your relationships list is too big to save. Remove some people or shorten long notes, then try again.",
      },
      { status: 413 },
    );
  }

  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {}
  if (!isRelationshipList(body)) {
    return Response.json({ error: "The relationships list couldn't be read." }, { status: 400 });
  }

  try {
    const version = await saveRelationshipList(
      user.id,
      readRelationships(body.rows),
      body.version,
    );
    if (version === null) {
      return Response.json(await getRelationshipList(user.id), { status: 409 });
    }
    return Response.json({ version });
  } catch (error: unknown) {
    console.error("Could not save relationships.", error);
    return Response.json(
      { error: "Couldn't save your relationships. Please try again." },
      { status: 500 },
    );
  }
}
