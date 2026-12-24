import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { MessageBarProvider } from "../../components/message-bar";
import Sidebar from "../../components/sidebar";
import {
  getEmailRules,
  getEmailSignature,
  getFlagSettings,
  getRelationshipList,
  getStudentProfile,
} from "../../lib/account-data";
import { getSignedInUser } from "../../lib/session";
import { AccountDataProvider } from "../account-data-provider";
import { EmailDraftProvider } from "../email-draft-provider";

// The pages in this (app) group share the sidebar. The group's name isn't part
// of their URLs. The home page, where students sign in, is outside the group,
// so it has no sidebar.
//
// proxy.ts has already sent visitors without a session cookie to sign in.
// This checks that the cookie's session is real and hasn't expired.
//
// It also reads the student's profile, relationships, email rules, signature
// and flag settings, so every page has them without loading. Layouts don't run
// again when moving between pages; AccountDataProvider keeps them up to date
// after this.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSignedInUser();
  if (!user) redirect("/");

  const [profile, relationships, emailRules, emailSignature, flagSettings] = await Promise.all([
    getStudentProfile(user.id),
    getRelationshipList(user.id),
    getEmailRules(user.id),
    getEmailSignature(user.id),
    getFlagSettings(user.id),
  ]);

  return (
    <div className="min-h-screen md:flex">
      <Sidebar user={user} />
      <div className="min-w-0 flex-1">
        <MessageBarProvider>
          <AccountDataProvider
            initialProfile={profile}
            initialRelationships={relationships}
            initialEmailRules={emailRules}
            initialEmailSignature={emailSignature}
            initialFlagSettings={flagSettings}
          >
            <EmailDraftProvider userId={user.id}>{children}</EmailDraftProvider>
          </AccountDataProvider>
        </MessageBarProvider>
      </div>
    </div>
  );
}
