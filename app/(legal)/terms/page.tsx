import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, LAST_UPDATED } from "../details";

export const metadata: Metadata = {
  title: "Terms of Service · Jetwork.ai",
};

export default function TermsPage() {
  const email = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

  return (
    <article>
      <h1>Terms of Service</h1>
      <p className="text-foreground/55">Last updated {LAST_UPDATED}</p>

      <p>
        These terms are an agreement between you and Jetwork.ai (&ldquo;Jetwork,&rdquo;
        &ldquo;we&rdquo;). By signing in to or using Jetwork, you agree to them. If you don&apos;t
        agree, please don&apos;t use Jetwork.
      </p>

      <h2>Using Jetwork</h2>
      <ul>
        <li>
          Jetwork helps college students find professionals to network with, draft emails to them,
          and keep track of those connections.
        </li>
        <li>
          You must be at least 13 years old. If you&apos;re under the age of majority where you
          live, you need a parent&apos;s or guardian&apos;s permission.
        </li>
        <li>
          You sign in with your own Google account and are responsible for what happens under it.
        </li>
        <li>Jetwork is free to use. Features have usage limits, which may change.</li>
      </ul>

      <h2>Your responsibilities</h2>
      <p>
        You&apos;re responsible for the emails you send and how you contact people. Don&apos;t use
        Jetwork to:
      </p>
      <ul>
        <li>
          send spam, bulk or unsolicited commercial messages, or emails to people who have asked
          you to stop
        </li>
        <li>harass, threaten, mislead or impersonate anyone</li>
        <li>
          collect, share or sell people&apos;s personal information for anything other than your
          own networking
        </li>
        <li>break any law, including anti-spam and privacy laws</li>
        <li>get around usage limits, or interfere with, overload or scrape Jetwork</li>
      </ul>

      <h2>AI drafts and search results</h2>
      <p>
        Jetwork uses AI and web searches. Drafts, details about people, and email addresses can be
        wrong, out of date, or not what you meant, so review everything before you send it.
        People shown in Jetwork come from public web pages; Jetwork isn&apos;t affiliated with
        them or their employers, and can&apos;t promise that anyone will reply.
      </p>

      <h2>Your content</h2>
      <p>
        You own what you enter into Jetwork. You let Jetwork store and process it only to provide
        the service, as described in our <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>Other services</h2>
      <p>
        Jetwork relies on other services, including Google sign-in, Gmail, Google Gemini, Tavily
        and Hunter. Your use of Gmail is also covered by Google&apos;s terms. We aren&apos;t
        responsible for those services.
      </p>

      <h2>Changes and ending your use</h2>
      <p>
        We may change or stop features, and may suspend accounts that break these terms. You can
        stop using Jetwork at any time and ask us to delete your account, as described in the
        Privacy Policy. If these terms change, we&apos;ll update the date at the top; using Jetwork
        after that means you accept the new terms.
      </p>

      <h2>Disclaimers</h2>
      <p>
        Jetwork is provided &ldquo;as is&rdquo; and &ldquo;as available,&rdquo; without warranties
        of any kind. To the fullest extent the law allows, Jetwork isn&apos;t liable for indirect,
        incidental or consequential damages, or for lost opportunities, arising from your use of
        Jetwork. Some places don&apos;t allow these limits, so they may not apply to you.
      </p>

      <h2>Contact</h2>
      <p>Questions about these terms: {email}</p>
    </article>
  );
}
