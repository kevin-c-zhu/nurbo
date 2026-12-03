-- The Profile and Relationships pages save to the signed-in user's account
-- instead of the browser, so they follow the student to any device and stay
-- private on shared computers. Both are deleted with the user.

-- What the student entered on the Profile page.
CREATE TABLE student_profiles (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  school text NOT NULL DEFAULT '',
  study text NOT NULL DEFAULT '',
  year text NOT NULL DEFAULT '',
  interests text NOT NULL DEFAULT '',
  experience text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The Relationships list, saved whole, in the order it's shown. version goes
-- up with every save, so a save based on an older version (from another tab
-- or device) is refused instead of overwriting newer changes.
CREATE TABLE relationship_lists (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  relationships jsonb NOT NULL DEFAULT '[]',
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
