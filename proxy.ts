// Runs before every page request (Next.js's proxy, formerly middleware).
// Visitors without a session cookie are sent to the home page, where they sign
// in. The home page and the Privacy Policy and Terms of Service are open to
// everyone; Google's sign-in screen links to the last two.
//
// It only checks that the cookie exists, not that its session is valid,
// because looking that up in the database on every request (prefetches
// included) would be slow. The (app) layout does the real check.
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PAGES = new Set(["/", "/privacy", "/terms"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PAGES.has(pathname) || getSessionCookie(request)) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL("/", request.url));
}

export const config = {
  // Every page, but not API routes (they answer with errors, not redirects),
  // Next.js's own files, or files with an extension, like the SVGs in public/.
  matcher: ["/((?!api/|_next/static|_next/image|.*\\.[^/]+$).*)"],
};
