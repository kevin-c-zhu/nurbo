import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon, SendIcon } from "../../components/icons";
import { CONTACT_EMAIL } from "./details";

// The Privacy Policy and Terms of Service. They're outside the (app) group, so
// they show without the sidebar, and proxy.ts lets anyone read them without
// signing in. Google's sign-in screen links to both.
//
// The back arrow and the logo go to "/": the Email page for signed-in
// students, and the sign-in page (via proxy.ts) for everyone else. On wide
// screens the arrow hangs in the left margin, so the logo lines up with the
// text; on phones there's no margin, so it sits beside the logo.
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="relative flex items-center gap-3">
        <Link
          href="/"
          aria-label="Back"
          title="Back"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-foreground/15 text-foreground/60 transition-colors hover:border-foreground/30 hover:bg-foreground/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:absolute md:-left-12"
        >
          <ArrowLeftIcon className="size-4" />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-background">
            <SendIcon className="size-4" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">Jetwork.ai</span>
        </Link>
      </div>

      <main className="legal mt-10">{children}</main>

      <footer className="mt-14 flex flex-wrap gap-x-5 gap-y-2 border-t border-foreground/10 pt-6 text-sm text-foreground/55">
        <Link href="/privacy" className="hover:text-foreground">
          Privacy Policy
        </Link>
        <Link href="/terms" className="hover:text-foreground">
          Terms of Service
        </Link>
        <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-foreground">
          {CONTACT_EMAIL}
        </a>
      </footer>
    </div>
  );
}
