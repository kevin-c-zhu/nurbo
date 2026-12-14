-- The Profile page's new layout: the student's hometown, what they're
-- looking for, and education and experience as lists of entries, like
-- LinkedIn's (see lib/profile.ts).
ALTER TABLE student_profiles
  ADD COLUMN hometown text NOT NULL DEFAULT '',
  ADD COLUMN looking_for text NOT NULL DEFAULT '',
  ADD COLUMN education_entries jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN experience_entries jsonb NOT NULL DEFAULT '[]';

-- Saved profiles move into the new columns: career interests become what
-- the student is looking for, the school, Major(s) and minor(s) and
-- graduation year become one education entry, and the experience text
-- becomes one experience entry for the student to split up or replace.
UPDATE student_profiles SET
  looking_for = interests,
  education_entries = CASE
    WHEN school <> '' OR study <> '' OR year <> '' THEN jsonb_build_array(jsonb_build_object(
      'school', school, 'degree', '', 'majors', study, 'minors', '',
      'startYear', '', 'endYear', year, 'activities', ''))
    ELSE '[]'
  END,
  experience_entries = CASE
    WHEN btrim(experience) <> '' THEN jsonb_build_array(jsonb_build_object(
      'title', '', 'organization', '', 'startYear', '', 'endYear', '',
      'current', false, 'description', experience))
    ELSE '[]'
  END;

-- The old columns (school, study, year, interests, experience) stay for now,
-- since the version of Nurbo deployed before this one still reads them. A
-- later migration can drop them.
