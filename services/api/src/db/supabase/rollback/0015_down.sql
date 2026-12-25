-- Undoes 0015's shape. Run it before 0014_down.sql, with the older API.
-- It does NOT bring back erased records: their content no longer exists.
-- Dropping record_tombstones also forgets which records were deleted, so a
-- device holding an old copy could upload it again. Export the table first.

-- The same locks, in the same order, as 0015: without them this and a running
-- sync can wait on each other.
LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE semester_records, semester_subjects, semester_results, result_subjects,
  attendance_records, timetable_slots, backlog_records IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'semester_records', 'semester_subjects', 'semester_results', 'result_subjects',
    'attendance_records', 'timetable_slots', 'backlog_records'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, t || '_deleted_means_gone');
  END LOOP;
END
$$;

DROP TABLE record_tombstones;
