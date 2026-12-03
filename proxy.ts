// Runs before every page request (Next.js's proxy, formerly middleware).
// Visitors without a session cookie are sent to the sign-in page, which
// remembers the page they asked for. The sign-in page and the Privacy Policy
// and Terms of Service are open to everyone; Google's sign-in screen links to
// the last two.
//
// It only checks that the cookie exists, not that its session is valid,
// because looking that up in the database on every request (prefetches
// included) would be slow. The (app) layout does the real check.
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PAGES = new Set(["/sign-in", "/privacy", "/terms"]);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PAGES.has(pathname) || getSessionCookie(request)) {
    return NextResponse.next();
  }

  const signInUrl = new URL("/sign-in", request.url);
  if (pathname !== "/") {
    signInUrl.searchParams.set("next", pathname + search);
  }
  return NextResponse.redirect(signInUrl);
}

export const config = {
  // Every page, but not API routes (they answer with errors, not redirects),
  // Next.js's own files, or files with an extension, like the SVGs in public/.
  matcher: ["/((?!api/|_next/static|_next/image|.*\\.[^/]+$).*)"],
};
