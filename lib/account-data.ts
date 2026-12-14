// Reads and saves each student's profile, relationships and settings in the
// database (see db/migrations/0004_profiles_and_relationships.sql,
// 0006_student_settings.sql and 0007_email_signature.sql). Every function
// takes the signed-in user's ID, so students only ever read or change their
// own.
import "server-only";
import { getDatabase } from "./db";
import { EMPTY_PROFILE, type StudentProfile } from "./profile";
import { readRelationships, type Relationship, type RelationshipList } from "./relationships";

export async function getStudentProfile(userId: string): Promise<StudentProfile> {
  const { rows } = await getDatabase().query<StudentProfile>(
    `SELECT name, school, study, year, interests, experience
     FROM student_profiles
     WHERE user_id = $1`,
    [userId],
  );
  return rows[0] ?? { ...EMPTY_PROFILE };
}

export async function saveStudentProfile(userId: string, profile: StudentProfile): Promise<void> {
  await getDatabase().query(
    `INSERT INTO student_profiles (user_id, name, school, study, year, interests, experience)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id) DO UPDATE SET
       name = excluded.name,
       school = excluded.school,
       study = excluded.study,
       year = excluded.year,
       interests = excluded.interests,
       experience = excluded.experience,
       updated_at = now()`,
    [
      userId,
      profile.name,
      profile.school,
      profile.study,
      profile.year,
      profile.interests,
      profile.experience,
    ],
  );
}

// Version 0 means the student hasn't saved a list yet.
export async function getRelationshipList(userId: string): Promise<RelationshipList> {
  const { rows } = await getDatabase().query<{ relationships: unknown; version: number }>(
    "SELECT relationships, version FROM relationship_lists WHERE user_id = $1",
    [userId],
  );
  const saved = rows[0];
  return saved
    ? { rows: readRelationships(saved.relationships), version: saved.version }
    : { rows: [], version: 0 };
}

// Saves the list only if it's based on the version saved now, and returns the
// new version. Returns null if the list has been saved since (from another tab
// or device), so a page with an older copy can't overwrite those changes.
export async function saveRelationshipList(
  userId: string,
  relationships: Relationship[],
  basedOnVersion: number,
): Promise<number | null> {
  const { rows } = await getDatabase().query<{ version: number }>(
    `INSERT INTO relationship_lists (user_id, relationships)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET
       relationships = excluded.relationships,
       version = relationship_lists.version + 1,
       updated_at = now()
     WHERE relationship_lists.version = $3
     RETURNING version`,
    // node-postgres would send a plain array as a Postgres array, not JSON.
    [userId, JSON.stringify(relationships), basedOnVersion],
  );
  return rows[0]?.version ?? null;
}

// The email rules from the Settings page, in the order they were added. None
// means Nurbo's default style.
export async function getEmailRules(userId: string): Promise<string[]> {
  const { rows } = await getDatabase().query<{ email_rules: string[] }>(
    "SELECT email_rules FROM student_settings WHERE user_id = $1",
    [userId],
  );
  return rows[0]?.email_rules ?? [];
}

// Replaces the rules. Check them with readEmailRules (lib/email-rules.ts) first.
export async function saveEmailRules(userId: string, rules: string[]): Promise<void> {
  await getDatabase().query(
    `INSERT INTO student_settings (user_id, email_rules)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET
       email_rules = excluded.email_rules,
       updated_at = now()`,
    [userId, rules],
  );
}

// The signature's HTML from the Settings page, added below every email the
// student sends. Empty means none.
export async function getEmailSignature(userId: string): Promise<string> {
  const { rows } = await getDatabase().query<{ email_signature: string }>(
    "SELECT email_signature FROM student_settings WHERE user_id = $1",
    [userId],
  );
  return rows[0]?.email_signature ?? "";
}

// Replaces the signature. Clean it with sanitizeSignatureHtml
// (lib/email/signature.ts) first.
export async function saveEmailSignature(userId: string, signature: string): Promise<void> {
  await getDatabase().query(
    `INSERT INTO student_settings (user_id, email_signature)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET
       email_signature = excluded.email_signature,
       updated_at = now()`,
    [userId, signature],
  );
}
