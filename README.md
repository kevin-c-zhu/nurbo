# Nurbo

Nurbo is a web app that streamlines networking for college students. A student describes who they want to meet in plain language; Nurbo finds matching professionals on the web, drafts a personalized cold email from the student's profile, sends it from the student's own Gmail, and adds the contact to a built-in relationship tracker. Every person, link and email address it shows is checked against the retrieved web results, so details the model invents never reach the screen.

Live at [www.nurbo.app](https://www.nurbo.app).

## Overview

Cold outreach for internships and informational interviews usually spans several tools: searching for the right people, guessing their email addresses, writing an email for each one, and tracking replies in a spreadsheet. Nurbo puts that loop on one page, then keeps the history on a second:

1. **Find** people with a chat, such as "Goldman Sachs TMT bankers who went to Vanderbilt."
2. **Pick** one. Nurbo fills in what it found about them, looks up a work email if none is public, and drafts the email.
3. **Revise** by request ("shorter", "mention my internship") or by hand, then **send** from Gmail.
4. **Track** the person on the Relationships page, which fills in their row automatically after sending.

## Key Features

- **Grounded people search.** Gemini turns the request into a list of separate requirements (such as "Indian heritage", "founder or entrepreneur" and "studied at Vanderbilt") and then up to three web search queries built only from them. Gender and heritage are left out of the queries, since they're judged afterward, so every query goes toward the other requirements and aims at pages that state someone's role and background together, such as personal websites, portfolios and alumni spotlights. The student's profile is used only to fill in phrases like "my school", so what the student says they're looking for doesn't steer the search. [Tavily](https://tavily.com) runs the queries, and Gemini extracts people as schema-constrained JSON, citing for each requirement a result and a phrase copied from it. The server drops anyone whose first and last name don't appear together in any result, keeps a profile link or email only if it appears in the results, and keeps a job title only if a result naming the person states it.
- **Two-step evidence check.** A requirement counts only if the cited result names the person and contains the quoted phrase word for word, and a separate Gemini call, which sees only each phrase and the text around it, agrees that the text states it. That call rejects evidence that only hints, such as "working at a tech startup" for "software engineer". Pronouns in the text count as stated evidence of gender.
- **Name guesses for gender and heritage.** Bios rarely state either, so the same call also judges whether a person's name makes a gender or heritage requirement very likely (Joshua for "male", Zhu for "Chinese heritage"), and answers no for names common across genders or heritages, such as Jordan or Lee. A guess counts toward a match and shows as met on a partial-match card, but it isn't labeled as a guess, written into the summary, or passed to the email draft. Other traits, such as religion, are never guessed.
- **Full and partial matches.** Each reply starts with what was searched for ("Searching for: Asian heritage · software engineer · studied at Vanderbilt"). Only people who meet every requirement are shown as matches, those confirmed entirely by their sources first. People who meet at least half the requirements are held back behind a "Show partial matches" button that says which requirements their sources don't confirm, such as "Asian heritage · 4 people", under a "No exact matches" heading when nobody matches everything. Each partial-match card lists every requirement with a filled or empty circle. Cards don't show the quoted evidence, which stays in the search log.
- **Faculty page reading.** For professors, Gemini's URL context tool reads their faculty page to pick up their title, research interests and public email. The server trusts Google's retrieval status rather than the model's own claim, so a page that failed to load can't produce details.
- **Email lookup.** When no email is public, [Hunter](https://hunter.io) suggests the most likely work address. Nurbo fills it in only when Hunter verified it or is at least 80% confident; otherwise it shows the guess as a note. Professors are looked up by their university's root domain (`cs.princeton.edu` becomes `princeton.edu`).
- **Drafting and revision.** Emails are drafted from the student's profile and what's known about the recipient. Students can revise by request with undo, and can set up to 10 standing rules in Settings (like "Sign off with 'Best,'") that override the default style but not the output format or the rule against inventing facts.
- **Sending from the student's Gmail.** A separate OAuth flow (PKCE with S256) requests only the `gmail.send` scope. Tokens are encrypted with AES-256-GCM before they're stored and revoked on disconnect. Send stays locked after a successful send until the recipient, subject, body or sending account changes, so a double-click can't send the same email twice.
- **Relationship tracker.** A spreadsheet-style list with in-place editing, newly added, imported and emailed people at the top, six statuses (Target through Close), sort, search, pages of 5, 10, 20 or all people, follow-up flags, and CSV import and export that accepts common spreadsheet headers and the date formats Excel re-saves. After a send, Gemini reads the free-text notes about the recipient into columns, and the row is merged with an existing one by email or by name without overwriting cells the student typed.
- **Follow-up flags.** Someone still at Sent a week after the last contact is flagged to follow up, and someone met is flagged to check in after three months. Students can change both waits, or turn either kind off, in Settings; the choices are saved to their account, and a student who hasn't chosen is stored as NULL so the defaults can change later. A dismissed flag stays hidden until Last contacted changes, and a Flagged button, whose count covers every page, shows only flagged people and works together with search and sort. The flags use the student's own date: the server works it out from Vercel's IP time zone header, so the server-rendered page shows the same flags as the browser, even during an American evening when the server's UTC date is already the next day.
- **Conflict-safe sync across tabs and devices.** Each Relationships save names the version it's based on. If another tab or device saved since, the server answers `409` with the latest list, and the client reapplies its pending edits on top and saves again, so neither side's changes are lost.
- **Per-student usage limits.** Paid and quota-limited APIs are rate-limited per student over rolling windows. A Postgres advisory lock makes concurrent requests count one at a time, failed requests give their use back, and limited responses include `Retry-After`.
- **Model fallback.** Gemini calls go through a list of four models. A `429` or `503` moves on to the next one, and if all are busy the list is retried once after 1.5 seconds.
- **Student profile.** Besides name, hometown and what the student is looking for, the profile has Education and Experience as lists of entries, like LinkedIn's, with years but not months. Entries are added and edited in popups and save right away. A new entry is placed by its years, newest first, with entries that have no years at the top and a new entry above others with the same years. After that, entries keep their place, even when edited, and can be dragged into any order by a handle with a mouse, a finger or the keyboard, and drafts get them in that order. Fill in from resume sorts the lists it fills by date. The drafting prompt is told whether each graduation year is past or expected, so a graduate isn't written as a current student. When the profile has no schools or roles, the email composer says so and links to the Profile page.
- **Resume import.** A PDF resume (up to 5 MB) is sent to Gemini, which returns the student's name, schools and roles as schema-constrained JSON for the Education and Experience lists. The name is used only when the profile doesn't have one. If the profile already has entries in a list the resume fills, the page asks before replacing them.
- **Email signatures.** A signature pasted from Gmail into Settings keeps its formatting, links and images, and shows in a Gmail-styled box. It's cleaned against an allowlist of tags, attributes, styles and URL schemes in the browser when pasted and again on the server before it's saved. An email with a signature is sent as HTML with a plain-text copy, laid out with Gmail's own markup: the body, a blank line, then the signature, with no "--" line above it. When a signature will follow, the draft prompt asks for just a sign-off and name, so contact details aren't repeated.
- **Email preview.** Preview, beside Send, shows the email as Outlook on the web shows it: the subject, then the body and signature on white, with Outlook's text sizes, color and line spacing, in its Segoe UI font where the device has it. The browser builds it with the same function and saved signature the server sends with, and shows it in a sandboxed frame that the app's styles can't reach and where nothing can run.
- **Light and dark themes.** Settings offers System, Light and Dark; System follows the device's setting. In the light theme, text in the foreground, accent, error and status colors has at least 4.5:1 contrast with the background (WCAG AA).

Nurbo never contacts LinkedIn: searches exclude it, LinkedIn pages are never used as sources, and the server refuses to read them. Each search result instead has a link that opens a LinkedIn people search in the student's own browser.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Email, Relationships,<br/>Profile, Settings pages"]
  end

  UI -->|page requests| Proxy["proxy.ts<br/>session cookie check"]
  Proxy --> Layout["(app) layout<br/>session lookup, loads account data"]
  UI -->|fetch| API["Route Handlers<br/>app/api/*"]

  Layout --> DB[("Neon Postgres")]
  API --> Auth["Better Auth<br/>Google sign-in"]
  Auth --> DB
  API --> DB
  API --> Gemini["Gemini API"]
  API --> Tavily["Tavily<br/>search and extract"]
  API --> Hunter["Hunter<br/>email finder"]
  API --> Gmail["Gmail API"]
```

Nurbo is a single Next.js App Router application deployed on Vercel. The browser never calls a third-party API directly: every call to Gemini, Tavily, Hunter or Gmail goes through a Route Handler, which keeps API keys on the server and lets each route check the session and the student's usage limit first.

**People search pipeline** ([`app/api/find-people/route.ts`](app/api/find-people/route.ts)):

1. Gemini reads the last 12 chat turns and returns up to five requirements and up to three search queries, best first, or a clarifying question. Requirements come from the latest message; earlier ones carry over only when it continues them, as with "find more". Each earlier reply lists the queries it ran, so a follow-up searches from a different angle instead of fetching the same pages again.
2. Tavily runs the first two queries in parallel and reads up to two links the student pasted, such as a faculty directory. One failed search doesn't sink the others.
3. Gemini picks up to eight people from those results, full matches first and then the closest partial matches, with a quoted phrase for each requirement it says a result confirms. The server keeps those whose names and quotes appear in the results.
4. If fewer than five people are left, Tavily runs the third query and Gemini picks people from the new pages only. So an easy search costs 2 Tavily credits and a harder one 3, with one more Gemini call.
5. A separate Gemini call fact-checks every phrase that passed, given only the person, the requirement and about 400 characters of text on each side of the phrase. The same call judges name guesses for gender and heritage requirements.
6. The server returns up to five full matches and up to five partial matches. It writes the reply's count of matches itself, since only it knows who passed the checks.

**Design decisions:**

- **Two-layer authentication.** [`proxy.ts`](proxy.ts) only checks that a session cookie exists, because looking up the session on every request (prefetches included) would be slow. The layout shared by signed-in pages validates the session against the database.
- **Sign-in and Gmail are separate permissions.** Google sign-in ([`lib/auth.ts`](lib/auth.ts)) asks only for name, email and profile picture. Sending email is a second consent the student gives on the Email page, so using Nurbo doesn't require granting Gmail access.
- **The Relationships list is stored as one JSONB document** per student with an integer version for optimistic concurrency. Each save replaces the list in one row update guarded by that version; the trade-off is that each save sends the whole list, capped just under Vercel's 4.5 MB request limit.
- **Each person keeps a status history** inside that document, for charting progress over time: the status they had at the end of each day it changed, starting from the day they were added (for imported people, the import day). Since only each day's last status is kept, a status picked by mistake and changed back the same day leaves no trace. People already on a list when history began start with their status undated, so charts start from that day instead of inventing earlier dates.
- **Each person also keeps a first outreach date**, so outreach is counted once per person: the Last contacted date they have once they're at Sent. That's the date the student typed rather than the day they logged it, or the file's date for an import, so it can be earlier than the student joined. It follows corrections on the day it's recorded, and after that follow-ups don't move it. People imported past Sent, or at Sent without a date, get none, since when they were first emailed isn't known. Neither this date nor the status history is exported to CSV.
- **Usage limits use rolling windows** (the last 24 hours or 30 days), so there is no time zone to choose. Each use is a row in the `api_usage` table.
- **The theme is applied by an inline script, not the server.** A Light or Dark choice is saved in a cookie on the device ([`lib/theme.ts`](lib/theme.ts)), and a script in `<head>` reads it and sets `data-theme` on `<html>` before the first paint, so the page doesn't flash the other theme. Reading the cookie in the root layout instead would force every page to render per request. Only the Settings page reads it on the server, so its control shows the saved choice on reload; that page renders per request anyway. System needs no script: CSS switches on `prefers-color-scheme`.
- **Database access uses Neon's pooled connection**, which suits serverless functions. Migrations use the direct connection, since schema changes shouldn't go through the pooler.

## Tech Stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Route Handlers, proxy), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Drag and drop | dnd-kit, for reordering profile entries |
| Database | Neon Postgres via `node-postgres`, plain SQL migrations with a small runner ([`scripts/migrate.mts`](scripts/migrate.mts)) |
| Authentication | Better Auth with Google sign-in, sessions stored in Postgres |
| AI | Gemini API over REST: planning searches, extracting people, reading faculty pages and resumes, drafting and revising |
| External APIs | Tavily (web search and page extraction), Hunter (email finding), Gmail API (sending) |
| Email HTML | `sanitize-html` (cleaning signatures), `html-to-text` (their plain-text copies) |
| Hosting | Vercel |

## Getting Started

### Prerequisites

- Node.js 22.18 or later and npm
- A [Neon](https://neon.com) account
- A [Google Cloud](https://console.cloud.google.com/) project, for sign-in and Gmail
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/)
- Optional: free [Tavily](https://tavily.com) and [Hunter](https://hunter.io) accounts

### 1. Install dependencies

```bash
npm install
```

### 2. Set up the database

Sign in to Neon and pull the connection strings into `.env.local`. The Neon project's settings are in [`neon.ts`](neon.ts); which project and branch this folder uses is saved in `.neon`, which isn't committed.

```bash
npx neon@latest login
npx neon@latest env pull
npm run db:migrate
```

`env pull` adds `DATABASE_URL` (the pooled connection the app uses) and `DATABASE_URL_UNPOOLED` (the direct connection used for migrations). `db:migrate` applies the SQL files in [`db/migrations`](db/migrations) in order and records each in a `schema_migrations` table, so running it again applies only new files. To change the schema, add a new numbered file instead of editing an applied one.

### 3. Create a Google OAuth client

Sign-in and Gmail sending use the same OAuth client.

1. In the Google Cloud console, enable the **Gmail API**.
2. Configure the OAuth consent screen. For personal testing, choose **External**, leave the publishing status on **Testing**, and add your Google account as a test user.
3. Create an OAuth client ID of type **Web application** with these authorized redirect URIs:
   - `http://localhost:3000/api/auth/callback/google` (sign-in)
   - `http://localhost:3000/api/google/callback` (connecting Gmail)

### 4. Configure environment variables

Add the rest to `.env.local`. Never commit this file.

```dotenv
# Sign-in (Better Auth)
BETTER_AUTH_SECRET=your-base64-encoded-32-byte-secret
BETTER_AUTH_URL=http://localhost:3000

# Google OAuth client and Gmail
GOOGLE_CLIENT_ID=your-oauth-client-id
GOOGLE_CLIENT_SECRET=your-oauth-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/google/callback
GMAIL_TOKEN_ENCRYPTION_KEY=your-base64-encoded-32-byte-key

# AI and search
GEMINI_API_KEY=your-gemini-api-key
TAVILY_API_KEY=tvly-your-key
HUNTER_API_KEY=your-hunter-api-key
```

Generate `BETTER_AUTH_SECRET` and `GMAIL_TOKEN_ENCRYPTION_KEY` with `openssl rand -base64 32`. The first signs session cookies, so changing it signs everyone out. The second encrypts stored Gmail tokens, so changing it means everyone has to reconnect Gmail.

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Yes | Added by `neon env pull` |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Yes | `BETTER_AUTH_URL` is the site's address, with no trailing slash |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Yes | `GOOGLE_REDIRECT_URI` must match a redirect URI on the OAuth client exactly |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | Yes | Base64-encoded 32-byte key |
| `GEMINI_API_KEY` | Yes | Used for search, drafting, revision and resume import |
| `TAVILY_API_KEY` | No | Without it, Tavily's keyless mode is used, which is free but rate-limited. The free plan includes 1,000 credits a month with no credit card. |
| `HUNTER_API_KEY` | No | Without it, email lookup is unavailable and students enter emails by hand. The free plan includes 50 credits a month, charged only when an email is found. |
| `SEARCH_DEBUG` | No | Set to `0` to turn off the people search log that `npm run dev` prints. The log never runs in production. |
| `SEARCH_CACHE` | No | Set to `0` to make `npm run dev` always search live instead of reusing saved Tavily results. The cache never runs in production. |

### 5. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with the Google account you added as a test user.

While `npm run dev` runs, each people search prints a log to the terminal ([`lib/search-log.ts`](lib/search-log.ts)): the requirements and queries Gemini planned, the pages that came back, each claimed match and whether it passed the quote check and the fact-check, each name guess, and why each person was shown, held back as a partial match, or dropped. It's printed only in development, since it includes what the student typed and details about the people found.

`npm run dev` also saves every Tavily response to `.search-cache/` ([`lib/search-cache.ts`](lib/search-cache.ts)), a folder git ignores, and reuses it when the same request comes up again, so repeating a search while testing doesn't spend credits. The search log marks reused results with "from the dev cache" and how old they are. Saved results never expire, so delete the folder to fetch fresh pages. The cache is off in production: reusing one student's results for another would need Tavily's approval first, and the privacy policy doesn't cover keeping pages about the people found.

### Deploying

Set the same variables in Vercel's environment settings, with `BETTER_AUTH_URL` and `GOOGLE_REDIRECT_URI` pointing to the production address, and add the production versions of both redirect URIs to the OAuth client. Environment variable changes apply to new deployments only, so redeploy after changing them.

## Usage

1. **Profile.** Add your name, which is required, your hometown and what you're looking for, then your schools and roles under Education and Experience, or fill both in from a resume PDF. Every draft uses these details.
2. **Find someone.** On the Email page, describe who you want to reach. Follow-ups like "find more" don't repeat people already suggested or rerun the same searches.
3. **Pick a result.** Nurbo fills in **About the professional**, looks up an email if none is public, and drafts the email.
4. **Revise and send.** Type a change such as "make it shorter" in the box beside Send, or edit directly. **Preview** shows how the email, with your signature from Settings, will look in Outlook. Connect Gmail once, then send.
5. **Track.** The person appears at the top of the Relationships page with their company, position, school, contact and today's date. Update the status as the relationship develops, or export the list as CSV. A week after you email someone who's still at Sent, their date turns amber with a flag as a reminder to follow up; people you've met get a check-in flag after three months without contact. Change how long each waits, or turn them off, under **Follow-up flags** in Settings. Click a flag to dismiss it until you next contact them, or press **Flagged** to see only the people who need attention.

**Usage limits** per student, defined in [`lib/usage-limits.ts`](lib/usage-limits.ts):

| Feature | Limit |
| --- | --- |
| People searches | 50 per 30 days |
| Email lookups (Hunter) | 3 per 30 days |
| Email drafts and revisions (shared) | 60 per 24 hours |
| Faculty page reads | 30 per 24 hours |
| Resume uploads | 5 per 24 hours |
| Relationship detail reads | 50 per 24 hours |

## Testing

There is no automated test suite yet. These checks type-check, lint and build the app:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## Repository Structure

```text
app/
  (app)/              Signed-in pages sharing the sidebar: Email (/email), Relationships, Profile, Settings
  (home)/             Home page (/): headline, Google sign-in and an animated demo; sends signed-in students to /email
  (legal)/            Privacy Policy and Terms of Service, open without signing in
  api/                Route Handlers for search, drafting, Gmail OAuth and sending, and account data
  people-finder.tsx   The people search chat
  email-composer.tsx  Drafting, revision and sending
  email-preview.tsx   The Preview popup, styled like Outlook on the web
  account-data-provider.tsx  Syncs profile, relationships and rules with the server
components/           Sidebar, icons and the message bar
db/migrations/        Numbered SQL migrations
lib/                  Auth, database, Gemini and Tavily clients, Gmail, email signatures, usage limits, relationships, search log and cache, theme
scripts/migrate.mts   Migration runner
proxy.ts              Redirects visitors without a session to the home page
```

## Limitations

- **Results can be wrong or out of date.** Search results reflect what's on the web, and found emails are predictions. Students should verify both before sending.
- **Strict matching hides some real matches.** A person is a full match only when a result states every requirement. Traits that bios rarely mention, such as heritage, often leave real matches among the partial ones, as does a quote Gemini didn't copy exactly. The fact-check is itself a model's judgment, so it can still accept or reject evidence wrongly. Name guesses are wrong for some people, such as someone who took a spouse's surname, and the card doesn't mark which matches rely on one. Names also signal some heritages, such as East and South Asian, far better than others, so searches for other groups find fewer full matches. Each person's summary is Gemini's own wording and isn't checked, so it can still claim something the checklist marks as unconfirmed.
- **Search coverage is uneven without LinkedIn.** Company team pages name many employees, but people in roles like alumni software engineers are often named only on LinkedIn, so some searches find few people or none.
- **The preview matches one email app.** It copies Outlook on the web, using sizes and colors measured from screenshots. Other email apps, dark modes and settings that block pictures can change how the email looks, and devices without Segoe UI show it in their own font.
- **Gmail access requires Google verification for public use.** `gmail.send` is a sensitive scope. While the consent screen is in Testing, only listed test users can connect Gmail, and their refresh tokens may expire after seven days. After the app is published, students see Google's "unverified app" warning until Google verifies it. School-managed Google Workspace accounts may also block third-party OAuth apps.
- **Free-tier quotas cap usage.** Tavily, Hunter and Gemini allowances are shared by every student, which is why per-student limits exist. On Gemini's free tier, Google may use prompts to improve its products; a billed Gemini project doesn't.
- **No automated tests.** Correctness currently relies on type-checking, linting and manual testing.
