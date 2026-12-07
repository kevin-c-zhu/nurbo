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

- **Grounded people search.** Gemini turns the conversation into up to three web search queries, [Tavily](https://tavily.com) runs them, and Gemini extracts up to five people as schema-constrained JSON. The server then drops anyone whose first and last name don't appear together in any result, and keeps a profile link or email only if it appears in the results.
- **Faculty page reading.** For professors, Gemini's URL context tool reads their faculty page to pick up their title, research interests and public email. The server trusts Google's retrieval status rather than the model's own claim, so a page that failed to load can't produce details.
- **Email lookup.** When no email is public, [Hunter](https://hunter.io) suggests the most likely work address. Nurbo fills it in only when Hunter verified it or is at least 80% confident; otherwise it shows the guess as a note. Professors are looked up by their university's root domain (`cs.princeton.edu` becomes `princeton.edu`).
- **Drafting and revision.** Emails are drafted from the student's profile and what's known about the recipient. Students can revise by request with undo, and can set up to 10 standing rules in Settings (like "Sign off with 'Best,'") that override the default style but not the output format or the rule against inventing facts.
- **Sending from the student's Gmail.** A separate OAuth flow (PKCE with S256) requests only the `gmail.send` scope. Tokens are encrypted with AES-256-GCM before they're stored and revoked on disconnect. Send stays locked after a successful send until the recipient, subject, body or sending account changes, so a double-click can't send the same email twice.
- **Relationship tracker.** A spreadsheet-style list with in-place editing, six statuses (Target through Close), sort, search, and CSV import and export that accepts common spreadsheet headers and the date formats Excel re-saves. After a send, Gemini reads the free-text notes about the recipient into columns, and the row is merged with an existing one by email or by name without overwriting cells the student typed.
- **Conflict-safe sync across tabs and devices.** Each Relationships save names the version it's based on. If another tab or device saved since, the server answers `409` with the latest list, and the client reapplies its pending edits on top and saves again, so neither side's changes are lost.
- **Per-student usage limits.** Paid and quota-limited APIs are rate-limited per student over rolling windows. A Postgres advisory lock makes concurrent requests count one at a time, failed requests give their use back, and limited responses include `Retry-After`.
- **Model fallback.** Gemini calls go through a list of four models. A `429` or `503` moves on to the next one, and if all are busy the list is retried once after 1.5 seconds.
- **Resume import.** A PDF resume (up to 5 MB) is sent to Gemini, which fills in the Experience field of the student's profile.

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

1. Gemini reads the last 12 chat turns and returns up to three search queries, or a clarifying question.
2. Tavily runs the queries in parallel and reads up to two links the student pasted, such as a faculty directory. One failed search doesn't sink the others.
3. Gemini picks up to five people from the combined results, best matches first, filling remaining spots with close partial matches.
4. The server verifies each person against the results before returning them.

**Design decisions:**

- **Two-layer authentication.** [`proxy.ts`](proxy.ts) only checks that a session cookie exists, because looking up the session on every request (prefetches included) would be slow. The layout shared by signed-in pages validates the session against the database.
- **Sign-in and Gmail are separate permissions.** Google sign-in ([`lib/auth.ts`](lib/auth.ts)) asks only for name, email and profile picture. Sending email is a second consent the student gives on the Email page, so using Nurbo doesn't require granting Gmail access.
- **The Relationships list is stored as one JSONB document** per student with an integer version for optimistic concurrency. Each save replaces the list in one row update guarded by that version; the trade-off is that each save sends the whole list, capped just under Vercel's 4.5 MB request limit.
- **Usage limits use rolling windows** (the last 24 hours or 30 days), so there is no time zone to choose. Each use is a row in the `api_usage` table.
- **Database access uses Neon's pooled connection**, which suits serverless functions. Migrations use the direct connection, since schema changes shouldn't go through the pooler.

## Tech Stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Route Handlers, proxy), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Database | Neon Postgres via `node-postgres`, plain SQL migrations with a small runner ([`scripts/migrate.mts`](scripts/migrate.mts)) |
| Authentication | Better Auth with Google sign-in, sessions stored in Postgres |
| AI | Gemini API over REST: planning searches, extracting people, reading faculty pages and resumes, drafting and revising |
| External APIs | Tavily (web search and page extraction), Hunter (email finding), Gmail API (sending) |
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

### 5. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with the Google account you added as a test user.

### Deploying

Set the same variables in Vercel's environment settings, with `BETTER_AUTH_URL` and `GOOGLE_REDIRECT_URI` pointing to the production address, and add the production versions of both redirect URIs to the OAuth client. Environment variable changes apply to new deployments only, so redeploy after changing them.

## Usage

1. **Profile.** Fill in your school, year, interests and experience, or upload a resume PDF to fill in Experience. Every draft uses these details.
2. **Find someone.** On the Email page, describe who you want to reach. Follow-ups like "find more" don't repeat people already suggested.
3. **Pick a result.** Nurbo fills in **About the professional**, looks up an email if none is public, and drafts the email.
4. **Revise and send.** Type a change such as "make it shorter" in the box beside Send, or edit directly. Connect Gmail once, then send.
5. **Track.** The person appears on the Relationships page with their company, position, school, contact and today's date. Update the status as the relationship develops, or export the list as CSV.

**Usage limits** per student, defined in [`lib/usage-limits.ts`](lib/usage-limits.ts):

| Feature | Limit |
| --- | --- |
| People searches | 25 per 30 days |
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
  (app)/              Signed-in pages sharing the sidebar: Email, Relationships, Profile, Settings
  (legal)/            Privacy Policy and Terms of Service, open without signing in
  api/                Route Handlers for search, drafting, Gmail OAuth and sending, and account data
  sign-in/            Google sign-in page
  people-finder.tsx   The people search chat
  email-composer.tsx  Drafting, revision and sending
  account-data-provider.tsx  Syncs profile, relationships and rules with the server
components/           Sidebar, icons and the message bar
db/migrations/        Numbered SQL migrations
lib/                  Auth, database, Gemini and Tavily clients, Gmail, usage limits, relationships
scripts/migrate.mts   Migration runner
proxy.ts              Redirects visitors without a session to /sign-in
```

## Limitations

- **Results can be wrong or out of date.** Search results reflect what's on the web, and found emails are predictions. Students should verify both before sending.
- **Gmail access requires Google verification for public use.** `gmail.send` is a sensitive scope. While the consent screen is in Testing, only listed test users can connect Gmail, and their refresh tokens may expire after seven days. After the app is published, students see Google's "unverified app" warning until Google verifies it. School-managed Google Workspace accounts may also block third-party OAuth apps.
- **Free-tier quotas cap usage.** Tavily, Hunter and Gemini allowances are shared by every student, which is why per-student limits exist. On Gemini's free tier, Google may use prompts to improve its products; a billed Gemini project doesn't.
- **No automated tests.** Correctness currently relies on type-checking, linting and manual testing.
