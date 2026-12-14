import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { THEME_SCRIPT } from "../lib/theme";
import "./globals.css";
import InlineScript from "./inline-script";
import ThemeRestorer from "./theme-restorer";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Nurbo",
  description: "Network, Turbo Speed",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The inline script adds data-theme to <html> before React loads, so
    // React is told not to treat the extra attribute as a mismatch.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="min-h-screen font-sans">
        <ThemeRestorer />
        {children}
      </body>
    </html>
  );
}
