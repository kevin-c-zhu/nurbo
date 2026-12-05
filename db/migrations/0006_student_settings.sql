-- What the student chose on the Settings page. For now that's their email
-- rules (see lib/email-rules.ts), in the order they added them. Deleted with
-- the user.
CREATE TABLE student_settings (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  email_rules text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
