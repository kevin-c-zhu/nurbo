import type { ReactNode } from "react";
import Sidebar from "../../components/sidebar";
import { EmailDraftProvider } from "../email-draft-provider";

// The pages in this (app) group share the sidebar. The group's name isn't part
// of their URLs. The sign-in page is outside the group, so it has no sidebar.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen md:flex">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <EmailDraftProvider>{children}</EmailDraftProvider>
      </div>
    </div>
  );
}
