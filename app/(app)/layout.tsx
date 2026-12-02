import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { MessageBarProvider } from "../../components/message-bar";
import Sidebar from "../../components/sidebar";
import { getSignedInUser } from "../../lib/session";
import { EmailDraftProvider } from "../email-draft-provider";

// The pages in this (app) group share the sidebar. The group's name isn't part
// of their URLs. The sign-in page is outside the group, so it has no sidebar.
//
// proxy.ts has already sent visitors without a session cookie to sign in.
// This checks that the cookie's session is real and hasn't expired.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSignedInUser();
  if (!user) redirect("/sign-in");

  return (
    <div className="min-h-screen md:flex">
      <Sidebar user={user} />
      <div className="min-w-0 flex-1">
        <MessageBarProvider>
          <EmailDraftProvider>{children}</EmailDraftProvider>
        </MessageBarProvider>
      </div>
    </div>
  );
}
