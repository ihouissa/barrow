-- Videos and documents: evidence that people add to a note, now or later. Photos keep their own table, because they are cleaned and shown in another way.
CREATE TABLE files (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  note_id         uuid REFERENCES notes(id) ON DELETE CASCADE,
  issue_id        uuid REFERENCES issues(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('video','document')),
  name            text NOT NULL,
  uploaded_by     uuid NOT NULL,
  client_file_id  uuid NOT NULL,
  object_key      text NOT NULL,
  -- A still picture from a video, so a list does not load the video itself.
  poster_key      text,
  content_type    text NOT NULL,
  size_bytes      integer NOT NULL,
  seconds         real,
  sha256          text NOT NULL,
  removed_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((note_id IS NULL) <> (issue_id IS NULL))
);
CREATE UNIQUE INDEX files_note_client_idx ON files(note_id, client_file_id);
CREATE INDEX files_note_idx ON files(note_id) WHERE removed_at IS NULL;
CREATE INDEX files_issue_idx ON files(issue_id) WHERE removed_at IS NULL;

ALTER TABLE files ENABLE ROW LEVEL SECURITY;
ALTER TABLE files FORCE ROW LEVEL SECURITY;
-- Exactly as visible as the note or issue it belongs to.
CREATE POLICY files_select ON files FOR SELECT USING (app_platform() OR (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues))));
CREATE POLICY files_insert ON files FOR INSERT WITH CHECK (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues)));
CREATE POLICY files_update ON files FOR UPDATE USING (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues))) WITH CHECK (company_id = app_company());
GRANT SELECT, INSERT, UPDATE ON files TO barrow_app;
