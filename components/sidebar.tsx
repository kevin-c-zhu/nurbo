"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "../app/auth-actions";
import type { SignedInUser } from "../lib/session";
import { MailIcon, SendIcon, SettingsIcon, SignOutIcon, UserIcon, UsersIcon } from "./icons";

// On phones the links share one row, which has no room for a fourth, so
// Settings is a gear beside Sign out there instead (see below).
const navLinks = [
  { href: "/email", label: "Email", Icon: MailIcon },
  { href: "/relationships", label: "Relationships", Icon: UsersIcon },
  { href: "/profile", label: "Profile", Icon: UserIcon },
  { href: "/settings", label: "Settings", Icon: SettingsIcon, wideScreensOnly: true },
];

function linkColors(isActive: boolean) {
  return isActive
    ? "bg-accent/10 text-accent"
    : "text-foreground/60 hover:bg-foreground/5 hover:text-foreground";
}

export default function Sidebar({ user }: { user: SignedInUser }) {
  const pathname = usePathname();

  return (
    <aside className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-foreground/10 bg-foreground/[0.02] px-4 py-3 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:border-b-0 md:border-r md:px-3 md:py-5">
      <Link
        href="/email"
        className="flex items-center gap-2.5 rounded-lg px-2 py-1 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-ink">
          <SendIcon className="size-4" />
        </span>
        <span className="leading-tight">
          <span className="block text-[15px] font-semibold tracking-tight">Nurbo</span>
          <span className="hidden text-xs text-foreground/55 md:block">Network, Turbo Speed</span>
        </span>
      </Link>

      {/* On phones the links get their own row, below the logo and user. */}
      <nav
        aria-label="Main navigation"
        className="order-2 flex basis-full gap-1 md:order-none md:mt-6 md:basis-auto md:flex-col"
      >
        {navLinks.map(({ href, label, Icon, wideScreensOnly }) => {
          const isActive = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`${wideScreensOnly ? "hidden md:flex" : "flex"} items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${linkColors(isActive)}`}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* The signed-in student, at the bottom of the sidebar on wide screens.
          On phones, only the picture and the button show, beside the logo. */}
      <div className="order-1 flex items-center gap-2.5 md:order-none md:mt-auto md:border-t md:border-foreground/10 md:px-2 md:pt-4">
        {user.image ? (
          <Image
            src={user.image}
            alt=""
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-full"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-sm font-semibold text-accent"
          >
            {(user.name || user.email).charAt(0).toUpperCase()}
          </span>
        )}
        <span className="hidden min-w-0 flex-1 leading-tight md:block">
          <span className="block truncate text-sm font-medium">{user.name}</span>
          <span className="block truncate text-xs text-foreground/55">{user.email}</span>
        </span>
        <Link
          href="/settings"
          title="Settings"
          aria-current={pathname === "/settings" ? "page" : undefined}
          className={`rounded-lg p-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent md:hidden ${linkColors(pathname === "/settings")}`}
        >
          <SettingsIcon className="size-4" />
          <span className="sr-only">Settings</span>
        </Link>
        <form action={signOut}>
          <button
            type="submit"
            title="Sign out"
            className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
          >
            <SignOutIcon className="size-4" />
            <span className="md:sr-only">Sign out</span>
          </button>
        </form>
      </div>

      {/* Wide screens only; on phones they're linked from the home page. */}
      <div className="hidden gap-3 px-2 pt-3 text-xs text-foreground/45 md:flex">
        <Link href="/privacy" className="hover:text-foreground">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-foreground">
          Terms
        </Link>
      </div>
    </aside>
  );
}
