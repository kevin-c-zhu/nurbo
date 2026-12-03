import type { ReactNode } from "react";
import Link from "next/link";
import { SendIcon } from "../../components/icons";
import { CONTACT_EMAIL } from "./details";

// The Privacy Policy and Terms of Service. They're outside the (app) group, so
// they show without the sidebar, and proxy.ts lets anyone read them without
// signing in. Google's sign-in screen links to both.
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/"
        className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-background">
          <SendIcon className="size-4" />
        </span>
        <span className="text-[15px] font-semibold tracking-tight">Jetwork.ai</span>
      </Link>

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
