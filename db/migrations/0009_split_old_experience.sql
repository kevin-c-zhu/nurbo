-- 0008 turned experience written as one block of text into one untitled
-- entry. Most of those blocks came from the old resume import, which wrote
-- one role per line, like
--   - Researcher, Euler Circle (June 2025 – July 2025): Researched ...
-- Each block in that format is split into one entry per line, with the
-- role, organization, years and summary in their own fields, newest first,
-- as the Profile page keeps them. "Present" in the dates marks a current
-- role. A block with any line in another format is left as it is.
WITH old_blocks AS (
  SELECT user_id, experience_entries -> 0 ->> 'description' AS block
  FROM student_profiles
  WHERE jsonb_array_length(experience_entries) = 1
    AND experience_entries -> 0 ->> 'title' = ''
    AND experience_entries -> 0 ->> 'organization' = ''
    AND experience_entries -> 0 ->> 'startYear' = ''
    AND experience_entries -> 0 ->> 'endYear' = ''
    AND experience_entries -> 0 -> 'current' = 'false'
),
lines AS (
  -- The organization runs to the last parenthesized dates with a year in
  -- them, so one with parentheses of its own, like "Club (VSC)", stays whole.
  SELECT
    old_blocks.user_id,
    line.n,
    regexp_match(
      btrim(line.text),
      '^-?\s*([^,]+),\s*(.*)\s\(([^()]*[0-9]{4}[^()]*)\):\s*(.*)$'
    ) AS parts
  FROM old_blocks,
    regexp_split_to_table(old_blocks.block, '\r?\n') WITH ORDINALITY AS line(text, n)
  WHERE btrim(line.text) <> ''
),
entries AS (
  SELECT
    user_id,
    n,
    btrim(parts[1]) AS title,
    btrim(parts[2]) AS organization,
    (regexp_match(parts[3], '[0-9]{4}'))[1] AS start_year,
    (regexp_match(parts[3], '.*([0-9]{4})'))[1] AS end_year,
    parts[3] ~* 'present|current' AS is_current,
    btrim(parts[4]) AS description
  FROM lines
),
split AS (
  SELECT
    user_id,
    jsonb_agg(
      jsonb_build_object(
        'title', title,
        'organization', organization,
        'startYear', coalesce(start_year, ''),
        'endYear', CASE WHEN is_current THEN '' ELSE coalesce(end_year, '') END,
        'current', is_current,
        'description', description
      )
      ORDER BY
        CASE WHEN is_current THEN NULL ELSE end_year::int END DESC NULLS FIRST,
        start_year::int DESC NULLS LAST,
        n
    ) AS entries
  FROM entries
  GROUP BY user_id
  -- Every line matched the format.
  HAVING bool_and(title IS NOT NULL)
)
UPDATE student_profiles
SET experience_entries = split.entries, updated_at = now()
FROM split
WHERE student_profiles.user_id = split.user_id;
