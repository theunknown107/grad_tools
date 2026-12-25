-- =============================================================================
-- 0014 — A record belongs to the same student as its profile
-- =============================================================================
--
-- THE GAP. Each table below had two independent foreign keys: `auth_user_id` to
-- the account and `profile_id` to the profile. Row-level security checks only
-- `auth_user_id`. So a student writing directly to the database could save a row
-- they own against SOMEBODY ELSE'S profile. It exposed nothing, but in
-- `semester_records`, which is UNIQUE (profile_id, number), it took the other
-- student's semester and stopped them saving their own.
--
-- The API was never a way in: it fills `profile_id` from the verified session.
--
-- THE FIX is the one 0002 made for result subjects. The two columns are checked
-- as a PAIR, so INSERT and UPDATE are both covered, for every role, including
-- those that bypass row-level security.
--
-- `source_notifications.profile_id` may be null. A foreign key with a null
-- column is not checked, so those rows stay valid, as before.
--
-- EXISTING DATA is checked as each key is added. A row that already breaks the
-- rule stops the migration, and nothing is changed.
--
-- ATOMIC: one multi-statement query = one implicit transaction (postgres.js).
-- Undo with rollback/0014_down.sql, which must run BEFORE rollback/0012_down.sql.
-- =============================================================================

ALTER TABLE student_profiles
  ADD CONSTRAINT student_profiles_id_owner UNIQUE (id, auth_user_id);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'semester_records', 'semester_subjects', 'semester_results',
    'attendance_records', 'timetable_slots', 'backlog_records',
    'source_notifications'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, t || '_profile_id_fkey');
    EXECUTE format(
      'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (profile_id, auth_user_id) REFERENCES student_profiles (id, auth_user_id) ON DELETE CASCADE',
      t, t || '_belong_to_their_profile');
  END LOOP;
END
$$;
