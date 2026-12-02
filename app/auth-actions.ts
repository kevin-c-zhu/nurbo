"use server";

// The sign-in button (app/sign-in) and the sidebar's Sign out button submit
// these server actions.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "../lib/auth";
import { safeNextPath } from "../lib/session";

// Starts Google sign-in and sends the browser to Google's account chooser.
// Google then sends it to /api/auth/callback/google, which signs the student
// in and goes on to the page they first asked for.
export async function signInWithGoogle(formData: FormData) {
  const next = safeNextPath(formData.get("next"));
  const { url } = await auth.api.signInSocial({
    body: {
      provider: "google",
      callbackURL: next,
      // Better Auth adds ?error=... to this when sign-in fails.
      errorCallbackURL: `/sign-in?next=${encodeURIComponent(next)}`,
    },
    headers: await headers(),
  });
  if (!url) throw new Error("Better Auth didn't return Google's sign-in address.");
  redirect(url);
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in");
}
