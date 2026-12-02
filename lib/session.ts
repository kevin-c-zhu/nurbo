// Who is signed in, checked against the database. Server code that needs the
// signed-in user should get it here rather than trusting the session cookie
// alone.
import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "./auth";

export type SignedInUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

// cache() runs the lookup at most once per request, however many components
// ask for the user.
export const getSignedInUser = cache(async (): Promise<SignedInUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email, image } = session.user;
  return { id, name, email, image: image ?? null };
});

// What API routes answer when nobody is signed in, for example because the
// session expired while the page was open.
export function signInRequired(): Response {
  return Response.json(
    { error: "You've been signed out. Reload the page to sign in again." },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}

// The sign-in page's ?next= value says where to go after signing in. Anyone
// can write that link, so only paths on this site are used; anything else,
// like "https://example.com" or "//example.com", goes to the Email page.
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  const base = "https://jetwork.invalid";
  try {
    const url = new URL(value, base);
    if (url.origin !== base || url.pathname.startsWith("/sign-in")) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
