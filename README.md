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

## Sending email with Gmail

The email composer can connect to a Google account and send the reviewed subject and body from its Gmail mailbox. It requests the `gmail.send` permission and basic OpenID email identity; Gmail message content is sent through the Gmail API.

### Local setup

This first version is for one local developer account. It stores Google access and refresh tokens encrypted in `.data/jetwork.sqlite`; the encryption key stays in `.env.local`. Keep both private and back them up together if you need to preserve the connection.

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
5. Run `npm run dev`, open the email composer, and choose **Connect Gmail account**. After Google consent, fill in the recipient and review the subject and body before selecting **Send Email**.

Google does not charge a Gmail API fee per message. Google may show an unverified-app warning while the consent screen is in testing; only accounts added as test users can connect. Google requires OAuth app verification before broad public access to sensitive or restricted scopes. For external apps left in testing, refresh tokens may expire after seven days, so you may need to reconnect during development. If your Google account is managed by your school, its Workspace administrator may also block third-party OAuth apps; a personal Gmail account can be used for local testing.

### Account and deployment boundary

Mailbox rows are keyed by `user_id` and provider so a future authentication system can associate each user's own Google connection. Today, the app uses one local development identity because it does not yet have login or a persistent production database. For that reason, the Google connect, status, disconnect, and send endpoints are deliberately disabled in production. Before enabling them for website users, replace the local identity with the authenticated user ID, move the token store to a durable database, and retain server-side token encryption and authorization checks. The local SQLite file is not suitable for ephemeral or multi-instance hosting.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
