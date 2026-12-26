import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, LAST_UPDATED } from "../details";

export const metadata: Metadata = {
  title: "Privacy Policy · Nurbo",
};

// Keep this in step with what the code does: what's stored (lib/account-data.ts,
// lib/email/google.ts, lib/usage-limits.ts, the session table) and what's sent
// to Gemini, Tavily and Hunter (app/api). Google's app verification requires the
// "Who we share Google user data with" section to name everyone who receives it,
// so update that section before sending any Google account data somewhere new.
export default function PrivacyPage() {
  const email = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

  return (
    <article>
      <h1>Privacy Policy</h1>
      <p className="text-foreground/55">Last updated {LAST_UPDATED}</p>

      <p>
        Nurbo (&ldquo;we&rdquo;) helps college students find
        professionals to network with, write emails to them, and keep track of those connections.
        This policy explains what information Nurbo collects, how it&apos;s used, and the choices
        you have. If you have questions, email {email}.
      </p>

      <h2>Information we collect</h2>
      <ul>
        <li>
          <strong>From your Google account when you sign in:</strong> your name, email address and
          profile picture. The access tokens Google gives Nurbo are stored encrypted.
        </li>
        <li>
          <strong>What you enter:</strong> your profile (name, hometown, what you&apos;re looking
          for, and your education and experience, such as schools, degrees, majors and minors,
          activities, roles and the years of each), the email rules, email signature and follow-up
          flag choices you set in Settings, your Relationships list (including the date each
          person&apos;s status changes and when you first reached out to them), and what you type
          into the people finder and the email composer.
        </li>
        <li>
          <strong>Resumes you upload:</strong> read once to fill in your Education and Experience,
          and your name if you haven&apos;t entered one. Nurbo doesn&apos;t keep the file.
        </li>
        <li>
          <strong>Information about the professionals you look up:</strong> names, roles,
          organizations and email addresses found on public web pages, and the details you save
          about them in Relationships.
        </li>
        <li>
          <strong>Gmail, if you connect it:</strong> Nurbo asks only for permission to send email
          from your Gmail. It can&apos;t read your inbox. The access tokens are stored encrypted.
          Nurbo doesn&apos;t keep the emails you send; the recipient, their details and the date
          are added to your Relationships list.
        </li>
        <li>
          <strong>Technical information:</strong> your IP address and browser type are saved with
          your sign-in session, and Nurbo records when you use features that have usage limits.
          Our hosting provider keeps standard server logs.
        </li>
      </ul>
      <p>
        Nurbo uses cookies only to keep you signed in, to complete Google sign-in securely, and
        to remember display choices on that device: whether you chose light or dark mode, and
        how many people the Relationships page shows at once. It doesn&apos;t use advertising or
        analytics cookies.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>
          To run Nurbo&apos;s features: saving your profile, email rules and Relationships,
          finding people,
          drafting emails, looking up email addresses, and sending the emails you choose to send.
        </li>
        <li>To keep Nurbo secure and to apply usage limits.</li>
      </ul>
      <p>We don&apos;t sell your information or use it for advertising.</p>

      <h2>Services that process your information</h2>
      <p>Each feature sends only what it needs to these services:</p>
      <ul>
        <li>
          <strong>Google Gemini</strong> (AI) receives your profile, your email rules, your people
          finder messages,
          the details about the professional you&apos;re writing to, the email drafts you ask it to
          revise and the changes you ask for, resumes you upload, and the public faculty pages you
          pick, to find people, draft and revise emails, and fill in details.
        </li>
        <li>
          <strong>Tavily</strong> (web search) receives search queries based on your people finder
          messages.
        </li>
        <li>
          <strong>Hunter</strong> (email lookup) receives the name and organization of a
          professional whose email address you look up.
        </li>
        <li>
          <strong>Gmail</strong> receives the emails you send.
        </li>
        <li>
          <strong>Neon</strong> stores Nurbo&apos;s database, and <strong>Vercel</strong> hosts
          the site, both in the United States.
        </li>
      </ul>
      <p>
        These services handle the information under their own terms and privacy policies. Those of
        Google Gemini, Tavily and Hunter may allow them to use what they receive to improve their
        services, but Nurbo doesn&apos;t send those three any Google user data. See{" "}
        <a href="#google-data-sharing">Who we share Google user data with</a>.
      </p>

      <h2>Google user data</h2>
      <p>
        Nurbo&apos;s use and transfer to any other app of information received from Google APIs
        will adhere to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. In particular:
      </p>
      <ul>
        <li>
          Your Google name, email address and picture are used only to sign you in and show your
          account. Gmail access is used only to send the emails you write and choose to send.
        </li>
        <li>
          Nurbo doesn&apos;t read your Gmail, doesn&apos;t use Google user data for advertising,
          doesn&apos;t sell it, and doesn&apos;t use it to train AI models.
        </li>
        <li>
          No one reads your Google user data unless you ask us to, it&apos;s needed for security,
          or the law requires it.
        </li>
      </ul>

      <h2 id="google-data-sharing">Who we share Google user data with</h2>
      <p>
        Google user data is the information Nurbo receives from your Google account: your name,
        email address, profile picture and Google account ID, and the tokens that let Nurbo sign
        you in and send email from your Gmail. We share, transfer or disclose it only to:
      </p>
      <ul>
        <li>
          <strong>Neon</strong>, our database provider, which stores all of it so that Nurbo can
          keep your account and Gmail connection.
        </li>
        <li>
          <strong>Vercel</strong>, our hosting provider, whose servers run Nurbo, so the data
          passes through them when you sign in, use Nurbo or send an email.
        </li>
        <li>
          <strong>Google</strong>, which receives the tokens back when Nurbo sends an email you
          chose to send, renews your Gmail connection or disconnects it.
        </li>
        <li>
          <strong>The people you email</strong>, who see your Gmail address, and the name on your
          Gmail account, as the sender of the emails you choose to send.
        </li>
        <li>
          <strong>Authorities</strong>, such as a court or government agency, only if the law
          requires it.
        </li>
      </ul>
      <p>
        We don&apos;t share, transfer or disclose Google user data to anyone else, or for any
        other purpose. Nurbo doesn&apos;t send it to Google Gemini, Tavily or Hunter. Those
        services receive only what you type, save or upload in Nurbo and information from public
        web pages, as described above. If you type your name or email address into Nurbo yourself,
        such as in your profile, it&apos;s handled as information you entered.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Your account, profile, email rules and Relationships are kept until you delete them or ask
        us to
        delete your account. Records of when you used features with usage limits stop counting
        after 30 days and are deleted the next time you use one of those features.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>
          Edit your profile, email rules and Relationships, or remove people from Relationships, at
          any time.
        </li>
        <li>
          Export your Relationships as a CSV file from the Relationships page.
        </li>
        <li>
          Disconnect Gmail on the Email page. You can also remove Nurbo&apos;s access in your{" "}
          <a href="https://myaccount.google.com/connections">Google Account</a>.
        </li>
        <li>
          To delete your account and everything tied to it, email {email} from the address you
          sign in with. We&apos;ll delete it within 30 days.
        </li>
      </ul>

      <h2>Security</h2>
      <p>
        Nurbo uses encrypted connections, stores Google access tokens encrypted, and lets each account
        see only its own information. No system is perfectly secure, so we can&apos;t guarantee
        your information will never be accessed without permission.
      </p>

      <h2>Children</h2>
      <p>
        Nurbo is made for college students and isn&apos;t meant for children under 13. If you
        believe a child under 13 has used Nurbo, email {email} and we&apos;ll delete their
        information.
      </p>

      <h2>Changes</h2>
      <p>
        If this policy changes, we&apos;ll update the date at the top. For significant changes,
        we&apos;ll also let you know in Nurbo or by email. See also our{" "}
        <Link href="/terms">Terms of Service</Link>.
      </p>

      <h2>Contact</h2>
      <p>Questions or requests: {email}</p>
    </article>
  );
}
