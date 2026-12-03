-- One row per request a student makes to a feature that uses a paid API, like
-- a people search or an email lookup. lib/usage-limits.ts counts them to cap
-- how many each student makes in a day or a month. Rows older than the
-- longest window are deleted as the student makes new requests.
CREATE TABLE api_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  feature text NOT NULL,
  used_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX api_usage_user_feature_used_at_idx ON api_usage (user_id, feature, used_at);
