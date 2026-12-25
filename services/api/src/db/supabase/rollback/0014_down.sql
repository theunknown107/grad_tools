-- Undoes 0014. Returns the single-column profile keys. Changes no rows.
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
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, t || '_belong_to_their_profile');
    EXECUTE format(
      'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (profile_id) REFERENCES student_profiles (id) ON DELETE CASCADE',
      t, t || '_profile_id_fkey');
  END LOOP;
END
$$;

ALTER TABLE student_profiles DROP CONSTRAINT student_profiles_id_owner;
