import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Sidebar from "../components/sidebar";
import { EmailDraftProvider } from "./email-draft-provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Jetwork.ai",
  description: "Network, Jet Speed",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-screen font-sans">
        <div className="min-h-screen md:flex">
          <Sidebar />
          <div className="min-w-0 flex-1">
            <EmailDraftProvider>{children}</EmailDraftProvider>
          </div>
        </div>
      </body>
    </html>
  );
}
