This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Database (Neon Postgres)

Server-side data is stored in a [Neon](https://neon.com) Postgres database. Today that's signed-in users and their sessions, and each user's connected Gmail tokens (see below). The Neon project's settings are in `neon.ts`; which project and branch this folder uses is saved in `.neon`, which isn't committed.

1. Sign in to Neon and pull the connection strings into `.env.local`:

   ```bash
   npx neon@latest login
   npx neon@latest env pull
   ```

   This adds `DATABASE_URL`, the pooled connection the app uses, and `DATABASE_URL_UNPOOLED`, the direct connection used for schema changes.
2. Create or update the tables:

   ```bash
   npm run db:migrate
   ```

   This applies the SQL files in `db/migrations` in order and records each in a `schema_migrations` table, so running it again only applies new files. To change the schema, add a new numbered file instead of editing an applied one.

## Signing in with Google

Every page except `/sign-in` requires signing in with Google. Sign-in uses [Better Auth](https://www.better-auth.com) (`lib/auth.ts`), which keeps users and sessions in the Neon database, so run `npm run db:migrate` first. It asks Google only for the student's name, email address and profile picture; sending from Gmail is a separate permission (see below).

1. Use the same Google OAuth client as Gmail sending (set up below). Under its **Authorized redirect URIs**, add `http://localhost:3000/api/auth/callback/google`.
2. Add these to `.env.local`:

   ```dotenv
   BETTER_AUTH_SECRET=your-base64-encoded-32-byte-secret
   BETTER_AUTH_URL=http://localhost:3000
   ```

   Generate the secret with `openssl rand -base64 32`. It signs session cookies, so keep it private; changing it signs everyone out. When deploying, set `BETTER_AUTH_URL` to the site's address and add `https://your-domain/api/auth/callback/google` as another redirect URI.

`proxy.ts` sends visitors without a session cookie to `/sign-in`, and the layout shared by the app's pages (`app/(app)/layout.tsx`) checks the session against the database.

## Sending email with Gmail

The email composer can connect to a Google account and send the reviewed subject and body from its Gmail mailbox. It requests the `gmail.send` permission and basic OpenID email identity; Gmail message content is sent through the Gmail API.

### Local setup

Each signed-in user connects their own Gmail. The app stores their Google access and refresh tokens encrypted in the `mailbox_connections` table of the Neon database, under their user ID (set up the database and sign-in first; see above); the encryption key stays in `.env.local`. The stored tokens can only be read with that key, so keep it private and back it up if you need to preserve the connection.

1. In the [Google Cloud console](https://console.cloud.google.com/), create or select a project and enable the **Gmail API**.
2. Configure the OAuth consent screen. For personal testing, choose **External**, set the publishing status to **Testing**, and add your Google account as a test user.
3. Create an OAuth client ID with application type **Web application**. Add `http://localhost:3000/api/google/callback` as an authorized redirect URI.
4. Add the client ID, client secret, and encryption key to `.env.local` in the project root:

   ```dotenv
   GOOGLE_CLIENT_ID=your-oauth-client-id
   GOOGLE_CLIENT_SECRET=your-oauth-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/google/callback
   GMAIL_TOKEN_ENCRYPTION_KEY=your-base64-encoded-32-byte-key
   ```

   Generate the encryption key with `openssl rand -base64 32`. Do not commit `.env.local`, the client secret, or the encryption key.
5. Run `npm run dev`, sign in, open the email composer, and choose **Connect Gmail account**. After Google consent, fill in the recipient and review the subject and body before selecting **Send Email**.

Google does not charge a Gmail API fee per message. Google may show an unverified-app warning while the consent screen is in testing; only accounts added as test users can connect. Google requires OAuth app verification before broad public access to sensitive or restricted scopes. For external apps left in testing, refresh tokens may expire after seven days, so you may need to reconnect during development. If your Google account is managed by your school, its Workspace administrator may also block third-party OAuth apps; a personal Gmail account can be used for local testing.

### Account and deployment boundary

Each Gmail connection belongs to the user who made it. The Google connect, status, disconnect, and send endpoints look up the signed-in user from their session, refuse requests from anyone who isn't signed in, and only ever read or change that user's own connection. Deleting a user deletes their connection. Sending from Gmail is a sensitive Google permission: while the Google consent screen is in Testing, only its test users can connect Gmail, and once it's published, students see Google's "unverified app" warning until Google verifies the app.

## Finding people to contact

The **Find a professional** chat on the Email page finds real people who match a description such as "Goldman Sachs TMT bankers who went to Vanderbilt." Each message shows up to 5 people, filling in with close partial matches when needed. Picking someone fills in **About the professional** and drafts the email; everything stays editable before sending.

How it works: Gemini turns the conversation into a few web searches, [Tavily](https://tavily.com) runs them, and Gemini picks out the people named in the results. The server then drops anyone whose name doesn't actually appear in a result, and keeps profile links and emails only if they appear in the results too. Links you paste into the chat, such as a department's faculty directory, are read as well.

- **Search setup (free).** Create a free Tavily account and add the key to `.env.local`:

  ```dotenv
  TAVILY_API_KEY=tvly-your-key
  ```

  The free plan includes 1,000 credits a month with no credit card; each chat message uses about 2–3. Without a key, the app falls back to Tavily's keyless mode, which is free but rate-limited and meant for light use.
- **Professors' faculty pages.** When you pick a professor who has a faculty page link, Gemini's URL context tool reads that one page to add their title, research interests, and public email. If the page can't be read or isn't about that person, the draft uses the search results instead.
- **LinkedIn.** Jetwork never contacts LinkedIn: searches exclude it, LinkedIn pages are never used as sources, and the app refuses to read them. Each result has a **Find on LinkedIn** link that opens a LinkedIn people search in your own browser.
- **Finding emails with Hunter.** When you pick someone whose email isn't on their faculty page or another public page, the app asks [Hunter](https://hunter.io) for their most likely work email. Create a free Hunter account and add its API key to `.env.local`:

  ```dotenv
  HUNTER_API_KEY=your-hunter-api-key
  ```

  The free plan includes 50 credits a month, and Hunter only charges when it finds an email. The email is filled in only when Hunter verified it or is at least 80% confident; otherwise its best guess is shown under the email field so you can decide. Professors are looked up by their university's email domain and everyone else by company name. Hunter receives the person's name and organization; Jetwork discards the extra details Hunter returns, such as LinkedIn URLs and phone numbers.
- **Verify before sending.** Search results and found emails can be wrong or out of date. Gemini's free tier may use prompts to improve Google's products; a billed Gemini project doesn't.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
