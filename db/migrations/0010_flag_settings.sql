-- When the Relationships page flags people, from the Settings page (see
-- lib/flag-settings.ts): the days after Last contacted to flag someone still
-- at Sent to follow up, and someone met to check in. 0 turns that kind of flag
-- off. NULL means the student hasn't chosen, so Nurbo's default applies.
ALTER TABLE student_settings
  ADD COLUMN follow_up_days integer,
  ADD COLUMN check_in_days integer;
