"use client";

import { useFormStatus } from "react-dom";
import { GoogleLogoIcon } from "../../components/icons";

// Google's dark-theme sign-in button. It's a client component only so it can
// show that it's working while the server action gets Google's address.
export default function GoogleSignInButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="flex h-10 w-full items-center justify-center gap-2.5 rounded-full border border-[#8e918f] bg-[#131314] px-4 text-sm font-medium text-[#e3e3e3] transition-colors hover:bg-[#1f1f21] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-70"
    >
      <GoogleLogoIcon />
      {pending ? "Opening Google…" : "Sign in with Google"}
    </button>
  );
}
