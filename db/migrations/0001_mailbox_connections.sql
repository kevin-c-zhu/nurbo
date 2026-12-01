-- Each user's connected Gmail account. The app encrypts the access and
-- refresh tokens (AES-256-GCM, with GMAIL_TOKEN_ENCRYPTION_KEY) before
-- storing them.
CREATE TABLE mailbox_connections (
  user_id text PRIMARY KEY,
  provider text NOT NULL,
  provider_account_id text NOT NULL,
  email text NOT NULL,
  access_token text NOT NULL,
  refresh_token text NOT NULL,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
