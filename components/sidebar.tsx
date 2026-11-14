"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MailIcon, SendIcon, UserIcon, UsersIcon } from "./icons";

const navLinks = [
  { href: "/", label: "Email", Icon: MailIcon },
  { href: "/relationships", label: "Relationships", Icon: UsersIcon },
  { href: "/profile", label: "Profile", Icon: UserIcon },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-foreground/10 bg-foreground/[0.02] px-4 py-3 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:border-b-0 md:border-r md:px-3 md:py-5">
      <Link
        href="/"
        className="flex items-center gap-2.5 rounded-lg px-2 py-1 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-background">
          <SendIcon className="size-4" />
        </span>
        <span className="leading-tight">
          <span className="block text-[15px] font-semibold tracking-tight">Jetwork.ai</span>
          <span className="hidden text-xs text-foreground/55 md:block">Network, Jet Speed</span>
        </span>
      </Link>

      <nav aria-label="Main navigation" className="flex gap-1 md:mt-6 md:flex-col">
        {navLinks.map(({ href, label, Icon }) => {
          const isActive = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                isActive
                  ? "bg-accent/10 text-accent"
                  : "text-foreground/60 hover:bg-foreground/5 hover:text-foreground"
              }`}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
