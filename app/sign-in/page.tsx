import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MailIcon, SearchIcon, SendIcon, UsersIcon } from "../../components/icons";
import { getSignedInUser, safeNextPath } from "../../lib/session";
import { signInWithGoogle } from "../auth-actions";
import GoogleSignInButton from "./google-sign-in-button";
import HeroDemo from "./hero-demo";

export const metadata: Metadata = {
  title: "Nurbo · Network, Turbo Speed",
};

const steps = [
  {
    Icon: SearchIcon,
    title: "Find people",
    text: "Describe who you want to meet, like “Goldman Sachs TMT bankers who went to Vanderbilt.”",
  },
  {
    Icon: MailIcon,
    title: "Draft and send",
    text: "Get a personal email based on your profile, and send it from your own Gmail.",
  },
  {
    Icon: UsersIcon,
    title: "Keep track",
    text: "Everyone you email is added to your Relationships list.",
  },
];

// The home page for visitors who aren't signed in (see proxy.ts), and where
// they sign in. Outside the (app) group, so it shows without the sidebar: the
// headline and sign-in on the left, a demo of a search on the right (see
// ./hero-demo.tsx), and how it works underneath.
export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next: nextParam, error } = await searchParams;
  const next = safeNextPath(nextParam);

  // Students who are already signed in go straight on.
  if (await getSignedInUser()) redirect(next);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2.5 px-5 pt-6 sm:px-8">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-ink">
          <SendIcon className="size-4" />
        </span>
        <span className="text-base font-semibold tracking-tight">Nurbo</span>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-x-16 gap-y-14 px-5 pt-14 pb-20 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-20 lg:pb-28">
          <div>
            <p className="w-fit rounded-full border border-foreground/15 bg-foreground/[0.04] px-3 py-1 text-xs text-foreground/70">
              For students of all pursuits
            </p>
            <h1 className="mt-6 text-5xl leading-[1.02] font-semibold tracking-tight sm:text-6xl lg:text-7xl">
              Network,
              <br />
              <span className="text-accent">Turbo Speed</span>
            </h1>
            <p className="mt-6 max-w-md text-lg text-foreground/70">
              Describe who you want to meet. Nurbo finds them, writes the email and sends it from
              your Gmail.
            </p>

            <div className="mt-8 max-w-xs">
              {error ? (
                <p
                  role="alert"
                  className="mb-4 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
                >
                  Google sign-in didn&apos;t finish. Please try again.
                </p>
              ) : null}
              <form action={signInWithGoogle}>
                <input type="hidden" name="next" value={next} />
                <GoogleSignInButton />
              </form>
            </div>
            <p className="mt-4 max-w-sm text-xs text-foreground/55">
              You review every email before it&apos;s sent. Google shares only your name, email
              address and profile picture, and you&apos;re asked separately before Nurbo can send
              from your Gmail.
            </p>
            <p className="mt-3 max-w-sm text-xs text-foreground/55">
              By continuing, you agree to Nurbo&apos;s{" "}
              <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
                Privacy Policy
              </Link>
              .
            </p>
          </div>

          {/* The demo, on two panels set behind it at angles to the window,
              like a desk. */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute -top-6 -right-4 h-[72%] w-[70%] rounded-3xl bg-brand/85 sm:-top-8 sm:-right-8"
            />
            <div
              aria-hidden="true"
              className="absolute -bottom-6 -left-4 h-[55%] w-[60%] rounded-3xl border border-foreground/10 bg-[radial-gradient(currentColor_1px,transparent_1.5px)] [background-size:14px_14px] text-foreground/20 sm:-bottom-8 sm:-left-8"
            />
            <div className="relative">
              <HeroDemo />
            </div>
          </div>
        </section>

        <section
          aria-labelledby="how-it-works"
          className="border-t border-foreground/10 bg-foreground/[0.02]"
        >
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
            <h2 id="how-it-works" className="text-sm font-semibold text-accent">
              How it works
            </h2>
            <ol className="mt-6 grid gap-8 sm:grid-cols-3">
              {steps.map(({ Icon, title, text }) => (
                <li key={title}>
                  <span className="flex size-9 items-center justify-center rounded-lg border border-foreground/15 bg-foreground/[0.04] text-accent">
                    <Icon className="size-4" />
                  </span>
                  <p className="mt-4 text-base font-semibold">{title}</p>
                  <p className="mt-1.5 text-sm text-foreground/65">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl gap-5 px-5 py-8 text-xs text-foreground/55 sm:px-8">
        <Link href="/privacy" className="hover:text-foreground">
          Privacy Policy
        </Link>
        <Link href="/terms" className="hover:text-foreground">
          Terms of Service
        </Link>
      </footer>
    </div>
  );
}
