import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MailIcon, SearchIcon, SendIcon, UsersIcon } from "../../components/icons";
import { getSignedInUser, safeNextPath } from "../../lib/session";
import { signInWithGoogle } from "../auth-actions";
import GoogleSignInButton from "./google-sign-in-button";

export const metadata: Metadata = {
  title: "Sign in · Jetwork.ai",
};

const features = [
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

// Outside the (app) group, so it shows without the sidebar. It also serves as
// the landing page for visitors who aren't signed in (see proxy.ts).
export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next: nextParam, error } = await searchParams;
  const next = safeNextPath(nextParam);

  // Students who are already signed in go straight on.
  if (await getSignedInUser()) redirect(next);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-background">
            <SendIcon className="size-[18px]" />
          </span>
          <span className="leading-tight">
            <span className="block text-base font-semibold tracking-tight">Jetwork.ai</span>
            <span className="block text-xs text-foreground/55">Network, Jet Speed</span>
          </span>
        </div>

        <h1 className="mt-10 text-2xl font-semibold tracking-tight text-balance text-accent">
          Reach the professionals you want to meet
        </h1>

        <ul className="mt-6 space-y-4">
          {features.map(({ Icon, title, text }) => (
            <li key={title} className="flex gap-3 text-sm">
              <Icon className="mt-0.5 size-4 shrink-0 text-accent" />
              <p>
                <span className="font-medium">{title}.</span>{" "}
                <span className="text-foreground/60">{text}</span>
              </p>
            </li>
          ))}
        </ul>

        <div className="card mt-8 p-5 sm:p-6">
          {error ? (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-400"
            >
              Google sign-in didn&apos;t finish. Please try again.
            </p>
          ) : null}
          <form action={signInWithGoogle}>
            <input type="hidden" name="next" value={next} />
            <GoogleSignInButton />
          </form>
          <p className="field-hint mt-3 text-center text-xs">
            Google shares only your name, email address and profile picture. You&apos;ll be asked
            separately before Jetwork.ai can send email from your Gmail.
          </p>
        </div>

        <p className="mt-5 text-center text-xs text-foreground/55">
          By continuing, you agree to Jetwork.ai&apos;s{" "}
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
    </main>
  );
}
