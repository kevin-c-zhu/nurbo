import type { Metadata } from "next";
import {
  GoogleLogoIcon,
  MailIcon,
  SearchIcon,
  SendIcon,
  UsersIcon,
} from "../../components/icons";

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
// the landing page for visitors who aren't signed in.
export default function SignInPage() {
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
          {/* Google's dark-theme sign-in button. It does nothing until Google
              sign-in is added in the next step. */}
          <button
            type="button"
            disabled
            className="flex h-10 w-full items-center justify-center gap-2.5 rounded-full border border-[#8e918f] bg-[#131314] px-4 text-sm font-medium text-[#e3e3e3] transition-colors hover:bg-[#1f1f21] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <GoogleLogoIcon />
            Sign in with Google
          </button>
          <p className="field-hint mt-3 text-center text-xs">
            Google shares only your name, email address and profile picture. You&apos;ll be asked
            separately before Jetwork.ai can send email from your Gmail.
          </p>
        </div>
      </div>
    </main>
  );
}
