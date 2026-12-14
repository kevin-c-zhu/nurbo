-- The student's email signature from the Settings page, as cleaned HTML (see
-- lib/email-signature.ts). Empty means no signature.
ALTER TABLE student_settings
  ADD COLUMN email_signature text NOT NULL DEFAULT '';
