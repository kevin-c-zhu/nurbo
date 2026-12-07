"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { ArrowLeftIcon } from "../../components/icons";

// TypeScript's DOM types don't include the Navigation API yet. canGoBack is
// true only when the page before this one in the tab is on this site.
type WindowWithNavigation = Window & { navigation?: { canGoBack: boolean } };

// The back arrow on the Privacy Policy and Terms of Service. When the page
// before this one in the tab is part of Nurbo, like Settings, it goes back
// there, the same as the browser's back button. Otherwise it's a link to "/":
// the Email page for signed-in students, and the sign-in page (via proxy.ts)
// for everyone else. That covers opening the page from Google's sign-in
// screen, in a new tab, or in a browser without the Navigation API.
export default function BackLink({ className }: { className: string }) {
  const router = useRouter();

  function goBack(event: MouseEvent<HTMLAnchorElement>) {
    // Cmd-click and the like open "/" in a new tab, as with any link.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(window as WindowWithNavigation).navigation?.canGoBack) return;

    event.preventDefault();
    router.back();
  }

  return (
    <Link href="/" onClick={goBack} aria-label="Back" title="Back" className={className}>
      <ArrowLeftIcon className="size-4" />
    </Link>
  );
}
