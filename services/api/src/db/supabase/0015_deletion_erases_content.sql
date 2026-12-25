-- =============================================================================
-- 0015 — Deleting a synced record erases it
-- =============================================================================
--
-- Until now a deleted record kept every field, hidden behind `deleted_at`, until
-- the whole account was deleted. From here on the row itself is deleted and one
-- content-free line is kept: which record, in which collection, at which
-- revision, and when. Nothing the student typed is in it.
--
-- WHY A LINE IS KEPT AT ALL. A device that was offline has to learn about the
-- deletion, and one holding an old copy must not be able to upload it again. A
-- record that simply vanished looks exactly like one never uploaded.
--
-- KEPT until the account is deleted (ON DELETE CASCADE). There is no safe
-- shorter period: a device can come back after any length of time.
--
-- EXISTING hidden rows are converted: a line is written for each, then the row
-- is deleted. THIS CANNOT BE UNDONE; rollback/0015_down.sql restores the old
-- shape, not the erased content.
--
-- ORDER: after 0014, and BEFORE the API version that uses it. An older API
-- fails safely in between: its attempt to hide a row is refused by the CHECK
-- below and reported to the device, which asks again at the next sync.
--
-- ATOMIC: one multi-statement query = one implicit transaction (postgres.js).
-- =============================================================================

-- Nobody writes while this runs: a row hidden between the line being written and
-- the row being deleted would be erased without a line, or stop the migration.
-- `accounts` first, as every request does, so the two cannot wait on each other.
LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE semester_records, semester_subjects, semester_results, result_subjects,
  attendance_records, timetable_slots, backlog_records IN ACCESS EXCLUSIVE MODE;

CREATE TABLE record_tombstones (
  auth_user_id text NOT NULL DEFAULT (auth.jwt() ->> 'sub') REFERENCES accounts (id) ON DELETE CASCADE,
  collection   text NOT NULL CHECK (collection IN (
    'semesters', 'semesterSubjects', 'results', 'resultSubjects', 'attendance', 'timetable', 'backlogs'
  )),
  record_id    uuid NOT NULL,
  revision     integer NOT NULL CHECK (revision > 0),
  deleted_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (auth_user_id, collection, record_id)
);

COMMENT ON TABLE record_tombstones IS
  'One line per deleted synced record: which, at which revision, and when. Holds '
  'no academic content. Append-only; removed with the account.';

ALTER TABLE record_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE record_tombstones FORCE ROW LEVEL SECURITY;

-- No UPDATE and no DELETE policy: a deletion cannot be taken back.
CREATE POLICY record_tombstones_select_own ON record_tombstones
  FOR SELECT TO authenticated USING (auth_user_id = (SELECT auth.jwt() ->> 'sub'));
CREATE POLICY record_tombstones_insert_own ON record_tombstones
  FOR INSERT TO authenticated WITH CHECK (auth_user_id = (SELECT auth.jwt() ->> 'sub'));

REVOKE ALL ON record_tombstones FROM anon, authenticated, PUBLIC;
GRANT SELECT, INSERT ON record_tombstones TO authenticated;

-- The subject rows of a hidden result go with it, so each needs its own line.
INSERT INTO record_tombstones (auth_user_id, collection, record_id, revision)
SELECT s.auth_user_id, 'resultSubjects', s.id, s.revision + 1
FROM result_subjects s
JOIN semester_results r ON r.id = s.result_id
WHERE r.deleted_at IS NOT NULL;

DO $$
DECLARE
  c text;
  t text;
BEGIN
  FOR c, t IN VALUES
    ('resultSubjects', 'result_subjects'), ('results', 'semester_results'),
    ('semesters', 'semester_records'), ('semesterSubjects', 'semester_subjects'),
    ('attendance', 'attendance_records'), ('timetable', 'timetable_slots'),
    ('backlogs', 'backlog_records')
  LOOP
    EXECUTE format(
      'INSERT INTO record_tombstones (auth_user_id, collection, record_id, revision, deleted_at)
       SELECT auth_user_id, %L, id, revision, deleted_at FROM %I WHERE deleted_at IS NOT NULL
       ON CONFLICT DO NOTHING', c, t);
    EXECUTE format('DELETE FROM %I WHERE deleted_at IS NOT NULL', t);
    -- Hiding a row instead of deleting it is no longer possible, whoever tries.
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (deleted_at IS NULL)',
      t, t || '_deleted_means_gone');
  END LOOP;
END
$$;
