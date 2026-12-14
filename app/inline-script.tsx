"use client";

// A script that runs while the page's HTML loads, before React starts. The
// server's copy runs. When React builds the page in the browser instead, as
// it does after an error, its copy is marked as plain text: React warns about
// scripts it renders in the browser, since they never run there, and this one
// already has. suppressHydrationWarning covers the difference. This is the
// helper from Next.js's guide to preventing a flash before hydration.
export default function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
