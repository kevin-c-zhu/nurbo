// Google sign-in, handled by Better Auth (better-auth.com). It keeps users,
// their sessions and their linked Google accounts in the app's Neon database
// (the tables come from db/migrations/0002_auth.sql) through the same
// connection pool as the rest of the app. It reads BETTER_AUTH_SECRET, which
// signs the session cookie, and BETTER_AUTH_URL, the site's address, from the
// environment.
//
// Sign-in asks Google only for the student's name, email address and profile
// picture. Sending from their Gmail is a separate permission, asked for on the
// Email page (see lib/email/google.ts).
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { getDatabase } from "./db";

export const auth = betterAuth({
  database: getDatabase(),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      // Shows Google's account chooser every time, so students signed in to
      // several Google accounts can pick which one to use.
      prompt: "select_account",
      // Google would otherwise add permissions the student gave the app
      // earlier, like sending from Gmail, to the sign-in token. Sign-in only
      // needs to know who they are.
      includeGrantedScopes: false,
    },
  },
  account: {
    // Encrypts the Google access and refresh tokens Better Auth saves with
    // each account. Google's ID token, which only says who the student is
    // and expires within the hour, is saved as is.
    encryptOAuthTokens: true,
  },
  // Sends errors that happen before Better Auth knows where to send the
  // student (for example, an expired sign-in attempt) back to the sign-in page
  // instead of Better Auth's own error page.
  onAPIError: {
    errorURL: "/sign-in",
  },
  // Lets the sign-in and sign-out server actions (app/auth-actions.ts) set
  // cookies. Better Auth asks for this plugin to be last.
  plugins: [nextCookies()],
});
