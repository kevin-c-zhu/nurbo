"use server";

// The sign-in button on the home page (app/(home)) and the sidebar's Sign out
// button submit these server actions.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "../lib/auth";

// Starts Google sign-in and sends the browser to Google's account chooser.
// Google then sends it to /api/auth/callback/google, which signs the student
// in and goes on to the Email page.
export async function signInWithGoogle() {
  const { url } = await auth.api.signInSocial({
    body: {
      provider: "google",
      callbackURL: "/email",
      // Better Auth adds ?error=... to this when sign-in fails.
      errorCallbackURL: "/",
    },
    headers: await headers(),
  });
  if (!url) throw new Error("Better Auth didn't return Google's sign-in address.");
  redirect(url);
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
