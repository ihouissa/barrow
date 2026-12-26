-- Voice notes. One recording per note, and one per stage of an issue (the problem, the fix).
-- This table is also the work queue for turning speech into words: rows wait, are taken one at a time, and are tried again when something breaks.
CREATE TABLE recordings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  note_id             uuid REFERENCES notes(id) ON DELETE CASCADE,
  issue_id            uuid REFERENCES issues(id) ON DELETE CASCADE,
  stage               text NOT NULL DEFAULT 'before' CHECK (stage IN ('before','after')),
  uploaded_by         uuid NOT NULL,
  client_recording_id uuid NOT NULL,
  object_key          text NOT NULL,
  size_bytes          integer NOT NULL,
  seconds             real NOT NULL,
  sha256              text NOT NULL,
  -- waiting: in the queue. working: being written down. ready: words found. silent: nobody spoke. failed: gave up.
  state               text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','working','ready','silent','failed')),
  attempts            integer NOT NULL DEFAULT 0,
  next_try_at         timestamptz NOT NULL DEFAULT now(),
  lease_until         timestamptz,
  error               text,
  words               text NOT NULL DEFAULT '',
  language            text,
  words_edited_at     timestamptz,
  words_edited_by     text,
  removed_at          timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK ((note_id IS NULL) <> (issue_id IS NULL))
);
CREATE UNIQUE INDEX recordings_note_idx ON recordings(note_id) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX recordings_issue_idx ON recordings(issue_id, stage) WHERE removed_at IS NULL;
CREATE INDEX recordings_queue_idx ON recordings(created_at) WHERE removed_at IS NULL AND state IN ('waiting','working');

ALTER TABLE recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE recordings FORCE ROW LEVEL SECURITY;
-- Exactly as visible as the note or issue it belongs to. The platform context is the queue worker.
CREATE POLICY recordings_select ON recordings FOR SELECT USING (app_platform() OR (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues))));
CREATE POLICY recordings_insert ON recordings FOR INSERT WITH CHECK (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues)));
CREATE POLICY recordings_update ON recordings FOR UPDATE USING (app_platform() OR (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues))))
  WITH CHECK (app_platform() OR company_id = app_company());
GRANT SELECT, INSERT, UPDATE ON recordings TO barrow_app;
