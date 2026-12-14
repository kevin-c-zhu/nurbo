import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { getDatabase } from "../db";
import type { OutgoingEmail } from "./signature";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const GOOGLE_GMAIL_SEND_ENDPOINT =
  "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const GOOGLE_TOKEN_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const GOOGLE_SCOPES = `openid email ${GMAIL_SEND_SCOPE}`;

type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

type MailboxTokens = {
  userId: string;
  providerAccountId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

// A row of the mailbox_connections table (see db/migrations). Each signed-in
// user has at most one, keyed by their user ID. The tokens are stored
// encrypted.
type MailboxRow = {
  provider_account_id: string;
  email: string;
  access_token: string;
  refresh_token: string;
  expires_at: Date;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

export function getGoogleConfig(): GoogleConfig | null {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    return null;
  }

  return {
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    redirectUri: GOOGLE_REDIRECT_URI,
  };
}

export function hasEncryptionKey(): boolean {
  return Boolean(process.env.GMAIL_TOKEN_ENCRYPTION_KEY);
}

function getEncryptionKey(): Buffer {
  const value = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
  if (!value) {
    throw new Error("Missing GMAIL_TOKEN_ENCRYPTION_KEY.");
  }

  const key = Buffer.from(value, "base64");
  if (key.length !== 32) {
    throw new Error("GMAIL_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }

  return key;
}

async function findGoogleMailbox(userId: string): Promise<MailboxRow | undefined> {
  const { rows } = await getDatabase().query<MailboxRow>(
    `SELECT provider_account_id, email, access_token, refresh_token, expires_at
     FROM mailbox_connections
     WHERE user_id = $1 AND provider = 'google'`,
    [userId],
  );
  return rows[0];
}

function encrypt(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(".");
}

function decrypt(value: string): string {
  const [ivText, tagText, ciphertextText] = value.split(".");
  if (!ivText || !tagText || !ciphertextText) {
    throw new Error("Stored Google credentials are invalid. Reconnect the account.");
  }

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(ivText, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextText, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error(
      "Could not decrypt Google credentials. Check GMAIL_TOKEN_ENCRYPTION_KEY or reconnect the account.",
    );
  }
}

export async function getConnectedEmail(userId: string): Promise<string | null> {
  return (await findGoogleMailbox(userId))?.email ?? null;
}

export async function saveGoogleMailboxTokens(tokens: MailboxTokens): Promise<void> {
  await getDatabase().query(
    `INSERT INTO mailbox_connections (
       user_id, provider, provider_account_id, email, access_token, refresh_token, expires_at
     ) VALUES ($1, 'google', $2, $3, $4, $5, $6)
     ON CONFLICT (user_id) DO UPDATE SET
       provider = excluded.provider,
       provider_account_id = excluded.provider_account_id,
       email = excluded.email,
       access_token = excluded.access_token,
       refresh_token = excluded.refresh_token,
       expires_at = excluded.expires_at,
       updated_at = now()`,
    [
      tokens.userId,
      tokens.providerAccountId,
      tokens.email,
      encrypt(tokens.accessToken),
      encrypt(tokens.refreshToken),
      new Date(tokens.expiresAt),
    ],
  );
}

export async function disconnectMailbox(userId: string): Promise<boolean> {
  let revoked = true;
  const row = await findGoogleMailbox(userId);

  if (row) {
    try {
      const response = await fetch(GOOGLE_TOKEN_REVOKE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: decrypt(row.refresh_token) }),
      });
      if (!response.ok) {
        revoked = false;
        console.error("Google token revocation failed.", response.status);
      }
    } catch (error: unknown) {
      revoked = false;
      console.error("Google token revocation failed.", error);
    }
  }

  await getDatabase().query(
    "DELETE FROM mailbox_connections WHERE user_id = $1 AND provider = 'google'",
    [userId],
  );
  return revoked;
}

async function exchangeRefreshToken(
  config: GoogleConfig,
  refreshToken: string,
): Promise<TokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  const tokens: TokenResponse = await response.json();

  if (!response.ok || !tokens.access_token) {
    throw new Error(tokens.error_description || "Google sign-in expired. Reconnect your account.");
  }

  return tokens;
}

export async function getGoogleAccessToken(userId: string): Promise<string> {
  const config = getGoogleConfig();
  if (!config) {
    throw new Error("Gmail is not configured. Follow the setup steps in the README.");
  }

  const row = await findGoogleMailbox(userId);
  if (!row) {
    throw new Error("Connect a Google account before sending email.");
  }

  const accessToken = decrypt(row.access_token);
  const refreshToken = decrypt(row.refresh_token);
  if (row.expires_at.getTime() > Date.now() + 60_000) {
    return accessToken;
  }

  const tokens = await exchangeRefreshToken(config, refreshToken);
  await saveGoogleMailboxTokens({
    userId,
    providerAccountId: row.provider_account_id,
    email: row.email,
    accessToken: tokens.access_token!,
    refreshToken: tokens.refresh_token ?? refreshToken,
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
  });

  return tokens.access_token!;
}

export async function getGoogleAccount(
  accessToken: string,
): Promise<{ id: string; email: string }> {
  const response = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data: unknown = await response.json();

  if (!response.ok) {
    throw new Error("Google could not verify the connected Gmail account.");
  }

  if (
    typeof data !== "object" ||
    data === null ||
    !("sub" in data) ||
    typeof data.sub !== "string" ||
    !("email" in data) ||
    typeof data.email !== "string" ||
    !("email_verified" in data) ||
    data.email_verified !== true
  ) {
    throw new Error("Google returned an incomplete or unverified account profile.");
  }

  return { id: data.sub, email: data.email };
}

export async function exchangeAuthorizationCode(
  code: string,
  codeVerifier: string,
): Promise<TokenResponse> {
  const config = getGoogleConfig();
  if (!config) {
    throw new Error("Gmail is not configured. Follow the setup steps in the README.");
  }

  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  const tokens: TokenResponse = await response.json();

  if (!response.ok || !tokens.access_token || !tokens.refresh_token) {
    throw new Error(
      tokens.error_description || "Google did not return a Gmail connection. Please reconnect.",
    );
  }

  return tokens;
}

// MIME base64 bodies wrap at 76 characters.
function encodeMimeBody(text: string): string {
  return (
    Buffer.from(text, "utf8")
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n") ?? ""
  );
}

export async function sendGmailMessage(
  accessToken: string,
  recipientEmail: string,
  subject: string,
  email: OutgoingEmail,
): Promise<Response> {
  const subjectWords: string[] = [];
  let subjectChunk = "";
  let subjectChunkBytes = 0;
  for (const character of subject) {
    const characterBytes = Buffer.byteLength(character, "utf8");
    if (subjectChunkBytes + characterBytes > 45) {
      subjectWords.push(`=?UTF-8?B?${Buffer.from(subjectChunk, "utf8").toString("base64")}?=`);
      subjectChunk = "";
      subjectChunkBytes = 0;
    }
    subjectChunk += character;
    subjectChunkBytes += characterBytes;
  }
  if (subjectChunk) {
    subjectWords.push(`=?UTF-8?B?${Buffer.from(subjectChunk, "utf8").toString("base64")}?=`);
  }
  const headers = [
    `To: ${recipientEmail}`,
    `Subject: ${subjectWords.join(" ")}`,
    "MIME-Version: 1.0",
  ];
  const textPart = [
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodeMimeBody(email.text),
  ];
  // With HTML, both versions go in one message and the recipient's email app
  // shows the one it can, as with every email Gmail sends.
  const boundary = `nurbo-${randomUUID()}`;
  const message = (
    email.html === null
      ? [...headers, ...textPart]
      : [
          ...headers,
          `Content-Type: multipart/alternative; boundary="${boundary}"`,
          "",
          `--${boundary}`,
          ...textPart,
          `--${boundary}`,
          'Content-Type: text/html; charset="UTF-8"',
          "Content-Transfer-Encoding: base64",
          "",
          encodeMimeBody(email.html),
          `--${boundary}--`,
          "",
        ]
  ).join("\r\n");
  const raw = Buffer.from(message, "utf8").toString("base64url");

  return fetch(GOOGLE_GMAIL_SEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw }),
  });
}

export const googleScopes = GOOGLE_SCOPES;
