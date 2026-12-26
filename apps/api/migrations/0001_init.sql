-- Barrow schema. Runs as barrow_owner. The runtime role barrow_app owns nothing and cannot bypass row-level security.
-- Every request sets four transaction-local values, and every policy below reads them:
--   app.company_id, app.user_id, app.role, app.platform
-- See docs/how-it-works.md.

-- ---------- request context ----------
CREATE FUNCTION app_company() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.company_id', true), '')::uuid $$;
CREATE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION app_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.role', true), '') $$;
CREATE FUNCTION app_platform() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.platform', true), '') = 'on' $$;

-- ---------- companies, people, sites ----------
CREATE TABLE companies (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug       text NOT NULL UNIQUE,
  name       text NOT NULL,
  type       text NOT NULL CHECK (type IN ('main_contractor','subcontractor')),
  settings   jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  keycloak_sub      text NOT NULL UNIQUE,
  email             text,
  display_name      text,
  is_platform_admin boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memberships (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('subcontractor','worker','supervisor','manager')),
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','rejected','suspended')),
  full_name    text NOT NULL,
  employer     text,
  trade        text,
  phone        text,
  news_topics  text[],
  requested_at timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships(user_id);

CREATE TABLE sites (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name       text NOT NULL,
  address    text NOT NULL DEFAULT '',
  lat        double precision,
  lng        double precision,
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active','finished')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, name),
  UNIQUE (id, company_id)
);
CREATE TABLE areas (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  site_id    uuid NOT NULL,
  name       text NOT NULL,
  position   integer NOT NULL DEFAULT 0,
  archived_at timestamptz,
  FOREIGN KEY (site_id, company_id) REFERENCES sites(id, company_id) ON DELETE CASCADE,
  UNIQUE (id, site_id)
);
CREATE UNIQUE INDEX areas_name_idx ON areas(site_id, lower(name)) WHERE archived_at IS NULL;
-- Who may enter which site. Managers reach every site of their company without a row here.
CREATE TABLE site_members (
  site_id      uuid NOT NULL,
  company_id   uuid NOT NULL,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','rejected')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by   uuid,
  decided_at   timestamptz,
  PRIMARY KEY (site_id, user_id),
  FOREIGN KEY (site_id, company_id) REFERENCES sites(id, company_id) ON DELETE CASCADE
);
CREATE INDEX site_members_user_idx ON site_members(user_id);

-- ---------- notes ----------
CREATE TABLE notes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL,
  site_id           uuid NOT NULL,
  area_id           uuid,
  author_user_id    uuid NOT NULL REFERENCES users(id),
  author_name       text NOT NULL,
  author_employer   text,
  text              text NOT NULL,
  note_date         date NOT NULL,
  visibility        text NOT NULL DEFAULT 'site' CHECK (visibility IN ('site','crew')),
  lat               double precision,
  lng               double precision,
  idempotency_key   uuid NOT NULL,
  client_created_at timestamptz NOT NULL,
  edited_at         timestamptz,
  removed_at        timestamptz,
  removed_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (site_id, company_id) REFERENCES sites(id, company_id) ON DELETE CASCADE,
  FOREIGN KEY (area_id, site_id) REFERENCES areas(id, site_id),
  UNIQUE (company_id, author_user_id, idempotency_key)
);
CREATE INDEX notes_site_day_idx ON notes(site_id, note_date DESC, client_created_at DESC) WHERE removed_at IS NULL;

-- ---------- issues ----------
CREATE TABLE issues (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL,
  site_id           uuid NOT NULL,
  area_id           uuid,
  note_id           uuid UNIQUE REFERENCES notes(id),
  kind              text NOT NULL CHECK (kind IN ('hazard','near_miss','injury','damage','theft','delivery','defect')),
  priority          text NOT NULL CHECK (priority IN ('low','normal','high','urgent')),
  status            text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','closed')),
  text              text NOT NULL,
  reporter_user_id  uuid NOT NULL REFERENCES users(id),
  reporter_name     text NOT NULL,
  owner_user_id     uuid,
  owner_name        text,
  lat               double precision,
  lng               double precision,
  idempotency_key   uuid NOT NULL,
  client_created_at timestamptz NOT NULL,
  first_action_at   timestamptz,
  outcome           text CHECK (outcome IN ('fixed','made_safe','replaced','passed_on','no_action')),
  done_note         text,
  closed_by_name    text,
  closed_at         timestamptz,
  removed_at        timestamptz,
  removed_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (site_id, company_id) REFERENCES sites(id, company_id) ON DELETE CASCADE,
  FOREIGN KEY (area_id, site_id) REFERENCES areas(id, site_id),
  UNIQUE (company_id, reporter_user_id, idempotency_key),
  -- A closed issue always says what was done.
  CHECK (status <> 'closed' OR (outcome IS NOT NULL AND done_note IS NOT NULL AND closed_at IS NOT NULL))
);
CREATE INDEX issues_site_idx ON issues(site_id, status, client_created_at DESC) WHERE removed_at IS NULL;
CREATE TABLE issue_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  issue_id      uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  actor_user_id uuid,
  actor_name    text,
  type          text NOT NULL CHECK (type IN ('reported','from_note','owner','status','comment','closed','shared')),
  data          jsonb NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issue_events_idx ON issue_events(issue_id, created_at);

-- ---------- photos (of a note or an issue, never both) ----------
CREATE TABLE photos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  note_id         uuid REFERENCES notes(id) ON DELETE CASCADE,
  issue_id        uuid REFERENCES issues(id) ON DELETE CASCADE,
  stage           text NOT NULL DEFAULT 'before' CHECK (stage IN ('before','after')),
  uploaded_by     uuid NOT NULL,
  client_photo_id uuid NOT NULL,
  object_key      text NOT NULL,
  content_type    text NOT NULL,
  size_bytes      integer NOT NULL,
  sha256          text NOT NULL,
  removed_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((note_id IS NULL) <> (issue_id IS NULL)),
  UNIQUE (note_id, client_photo_id),
  UNIQUE (issue_id, client_photo_id)
);

-- ---------- site news ----------
CREATE TABLE news_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name       text NOT NULL,
  kind       text NOT NULL,
  title      text NOT NULL,
  body       text NOT NULL,
  urgent     boolean NOT NULL DEFAULT false
);
CREATE TABLE news (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id             uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  site_id                uuid,
  kind                   text NOT NULL CHECK (kind IN ('crane_lift','road_closure','concrete_pour','weather','toolbox_talk','delivery','general')),
  urgent                 boolean NOT NULL DEFAULT false,
  title                  text NOT NULL,
  body                   text NOT NULL,
  happens_at             timestamptz,
  include_subcontractors boolean NOT NULL DEFAULT true,
  status                 text NOT NULL CHECK (status IN ('pending_approval','sent','rejected')),
  created_by             uuid,
  created_by_name        text,
  decided_by             uuid,
  decided_by_name        text,
  decided_at             timestamptz,
  reject_reason          text,
  sent_at                timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (site_id, company_id) REFERENCES sites(id, company_id) ON DELETE CASCADE
);
CREATE INDEX news_company_idx ON news(company_id, created_at DESC);
CREATE TABLE news_recipients (
  news_id       uuid NOT NULL REFERENCES news(id) ON DELETE CASCADE,
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delivered_at  timestamptz,
  delivered_via text,
  read_at       timestamptz,
  PRIMARY KEY (news_id, user_id)
);
CREATE INDEX news_recipients_user_idx ON news_recipients(user_id);
CREATE TABLE push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE notification_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  news_id    uuid REFERENCES news(id) ON DELETE CASCADE,
  user_id    uuid,
  channel    text NOT NULL CHECK (channel IN ('push','live','email')),
  status     text NOT NULL,
  detail     text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- site chat: the ONE place where companies share data, and only after each one joins ----------
CREATE TABLE chat_rooms (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_company_id uuid NOT NULL,
  site_id         uuid NOT NULL,
  name            text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (site_id, host_company_id) REFERENCES sites(id, company_id) ON DELETE CASCADE
);
CREATE TABLE chat_participants (
  room_id    uuid NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  joined     boolean NOT NULL DEFAULT false,
  joined_at  timestamptz,
  PRIMARY KEY (room_id, company_id)
);
CREATE TABLE chat_messages (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id        uuid NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  author_user_id uuid,
  author_name    text NOT NULL,
  company_name   text NOT NULL,
  kind           text NOT NULL DEFAULT 'message' CHECK (kind IN ('message','issue')),
  body           text NOT NULL,
  data           jsonb NOT NULL DEFAULT '{}',
  removed_at     timestamptz,
  removed_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_idx ON chat_messages(room_id, created_at);

-- ---------- change log (append-only, hash-chained per company) ----------
CREATE TABLE audit_log (
  id            bigserial PRIMARY KEY,
  chain_key     text NOT NULL,
  seq           bigint NOT NULL,
  company_id    uuid,
  actor_user_id uuid,
  actor_name    text,
  actor_role    text,
  action        text NOT NULL,
  target_type   text,
  target_id     text,
  metadata      jsonb NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now(),
  prev_hash     text NOT NULL,
  hash          text NOT NULL,
  UNIQUE (chain_key, seq)
);
CREATE INDEX audit_log_company_idx ON audit_log(company_id, seq DESC);
CREATE TABLE audit_archives (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_key    text NOT NULL,
  company_id   uuid,
  from_seq     bigint NOT NULL,
  to_seq       bigint NOT NULL,
  row_count    integer NOT NULL,
  bucket       text NOT NULL,
  object_key   text NOT NULL,
  sha256       text NOT NULL,
  retain_until timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------- helper functions ----------
-- barrow_rls_helper may read past row-level security. It owns only these small functions, and each one filters by the caller.
GRANT SELECT, INSERT, UPDATE ON users TO barrow_rls_helper;
GRANT SELECT ON companies, sites, site_members, memberships, chat_rooms, chat_participants, audit_log TO barrow_rls_helper;

CREATE FUNCTION app_ensure_user(p_sub text, p_email text, p_name text) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO users (keycloak_sub, email, display_name) VALUES (p_sub, p_email, p_name)
  ON CONFLICT (keycloak_sub) DO UPDATE SET email = coalesce(excluded.email, users.email), display_name = coalesce(excluded.display_name, users.display_name)
  RETURNING id
$$;

-- Names a signed-in person may see before joining: active sites and the companies that run them. Nothing else.
CREATE FUNCTION app_public_sites() RETURNS TABLE (site_id uuid, site_name text, company_id uuid, company_name text)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
  SELECT s.id, s.name, c.id, c.name FROM sites s JOIN companies c ON c.id = s.company_id WHERE s.status = 'active' ORDER BY c.name, s.name
$$;
CREATE FUNCTION app_company_names() RETURNS TABLE (id uuid, name text, type text)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$ SELECT c.id, c.name, c.type FROM companies c ORDER BY c.name $$;

-- Sites the current person may enter, inside the current company.
CREATE FUNCTION app_my_sites() RETURNS SETOF uuid
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
  SELECT id FROM sites WHERE company_id = app_company() AND app_role() = 'manager'
  UNION
  SELECT site_id FROM site_members WHERE company_id = app_company() AND user_id = app_user() AND status = 'active' AND app_role() <> ''
$$;

-- Everything a person needs to pick a site, across all their companies. Only their own rows.
CREATE FUNCTION app_user_sites(p_user uuid) RETURNS TABLE (site_id uuid, company_id uuid)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
  SELECT s.id, s.company_id FROM sites s JOIN memberships m ON m.company_id = s.company_id AND m.user_id = p_user AND m.status = 'active'
  WHERE p_user = app_user() AND (m.role = 'manager' OR EXISTS (SELECT 1 FROM site_members sm WHERE sm.site_id = s.id AND sm.user_id = p_user AND sm.status = 'active'))
$$;

-- Chat rooms for the current person: their company joined, and if their company hosts the room they must also be on that site.
CREATE FUNCTION app_my_rooms() RETURNS SETOF uuid
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
  SELECT p.room_id FROM chat_participants p JOIN chat_rooms r ON r.id = p.room_id
  WHERE p.company_id = app_company() AND p.joined AND app_role() <> ''
    AND (r.host_company_id <> app_company() OR r.site_id IN (SELECT app_my_sites()))
$$;
-- What a company is invited to, before it joins: room, site and company names only. No messages.
CREATE FUNCTION app_chat_invitations() RETURNS TABLE (room_id uuid, name text, site_name text, host_name text, joined boolean, is_host boolean)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
  SELECT r.id, r.name, s.name, c.name, p.joined, r.host_company_id = app_company()
  FROM chat_participants p JOIN chat_rooms r ON r.id = p.room_id JOIN sites s ON s.id = r.site_id JOIN companies c ON c.id = r.host_company_id
  WHERE p.company_id = app_company() ORDER BY r.name
$$;

CREATE FUNCTION audit_row_hash(p_chain text, p_seq bigint, p_prev text, p_company uuid, p_actor uuid, p_action text, p_ttype text, p_tid text, p_meta jsonb, p_at timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(concat_ws('|', p_chain, p_seq::text, p_prev, coalesce(p_company::text, ''), coalesce(p_actor::text, ''), p_action,
    coalesce(p_ttype, ''), coalesce(p_tid, ''), p_meta::text, to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')), 'UTF8')), 'hex')
$$;
CREATE FUNCTION audit_before_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE last_seq bigint; last_hash text;
BEGIN
  NEW.chain_key := coalesce(NEW.company_id::text, 'platform');
  PERFORM pg_advisory_xact_lock(hashtextextended('audit:' || NEW.chain_key, 0));
  SELECT seq, hash INTO last_seq, last_hash FROM audit_log WHERE chain_key = NEW.chain_key ORDER BY seq DESC LIMIT 1;
  NEW.seq := coalesce(last_seq, 0) + 1;
  NEW.prev_hash := coalesce(last_hash, repeat('0', 64));
  NEW.created_at := clock_timestamp();
  NEW.hash := audit_row_hash(NEW.chain_key, NEW.seq, NEW.prev_hash, NEW.company_id, NEW.actor_user_id, NEW.action, NEW.target_type, NEW.target_id, NEW.metadata, NEW.created_at);
  RETURN NEW;
END $$;
CREATE TRIGGER audit_chain BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_before_insert();
CREATE FUNCTION audit_block_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_log is append-only (% blocked)', TG_OP USING ERRCODE = 'insufficient_privilege'; END $$;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_block_mutation();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_block_mutation();
CREATE TRIGGER audit_archives_no_update BEFORE UPDATE OR DELETE ON audit_archives FOR EACH ROW EXECUTE FUNCTION audit_block_mutation();
-- Recompute one chain. A company may check only its own.
CREATE FUNCTION audit_verify(p_chain text) RETURNS TABLE (ok boolean, rows_checked bigint, broken_at bigint, head_hash text)
LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
DECLARE r record; prev text := repeat('0', 64); expect_seq bigint := 1; n bigint := 0;
BEGIN
  IF NOT app_platform() AND p_chain IS DISTINCT FROM app_company()::text THEN
    RAISE EXCEPTION 'not allowed to verify chain %', p_chain USING ERRCODE = 'insufficient_privilege';
  END IF;
  FOR r IN SELECT * FROM audit_log WHERE chain_key = p_chain ORDER BY seq LOOP
    n := n + 1;
    IF r.seq <> expect_seq OR r.prev_hash <> prev OR r.hash <> audit_row_hash(r.chain_key, r.seq, r.prev_hash, r.company_id, r.actor_user_id, r.action, r.target_type, r.target_id, r.metadata, r.created_at) THEN
      RETURN QUERY SELECT false, n, r.seq, prev; RETURN;
    END IF;
    prev := r.hash; expect_seq := expect_seq + 1;
  END LOOP;
  RETURN QUERY SELECT true, n, NULL::bigint, CASE WHEN n = 0 THEN NULL ELSE prev END;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app_ensure_user(text, text, text)','app_public_sites()','app_company_names()','app_my_sites()','app_user_sites(uuid)','app_my_rooms()','app_chat_invitations()','audit_before_insert()','audit_verify(text)'] LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO barrow_rls_helper', f);
  END LOOP;
END $$;

-- ---------- row-level security ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['companies','users','memberships','sites','areas','site_members','notes','issues','issue_events','photos','news_templates','news','news_recipients',
    'push_subscriptions','notification_log','chat_rooms','chat_participants','chat_messages','audit_log','audit_archives'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['news_templates','notification_log'] LOOP
    EXECUTE format('CREATE POLICY company_isolation ON %I FOR ALL USING (company_id = app_company() OR app_platform()) WITH CHECK (company_id = app_company() OR app_platform())', t);
  END LOOP;
END $$;

CREATE POLICY companies_select ON companies FOR SELECT USING (id = app_company() OR app_platform());
CREATE POLICY companies_update ON companies FOR UPDATE USING (id = app_company() OR app_platform()) WITH CHECK (id = app_company() OR app_platform());
CREATE POLICY companies_insert ON companies FOR INSERT WITH CHECK (app_platform());
CREATE POLICY companies_delete ON companies FOR DELETE USING (app_platform());

CREATE POLICY users_select ON users FOR SELECT USING (id = app_user() OR app_platform() OR id IN (SELECT user_id FROM memberships WHERE company_id = app_company()));
CREATE POLICY users_update ON users FOR UPDATE USING (id = app_user() OR app_platform()) WITH CHECK (id = app_user() OR app_platform());
CREATE POLICY users_delete ON users FOR DELETE USING (app_platform());

CREATE POLICY memberships_select ON memberships FOR SELECT USING (company_id = app_company() OR user_id = app_user() OR app_platform());
CREATE POLICY memberships_insert ON memberships FOR INSERT WITH CHECK (app_platform() OR (company_id = app_company() AND (app_role() = 'manager' OR (user_id = app_user() AND status = 'pending' AND role = 'worker'))));
-- A person may change their own row (news topics, asking again). Column checks below stop them from promoting themselves.
CREATE POLICY memberships_update ON memberships FOR UPDATE USING (app_platform() OR (company_id = app_company() AND (app_role() = 'manager' OR user_id = app_user())))
  WITH CHECK (app_platform() OR (company_id = app_company() AND (app_role() = 'manager' OR user_id = app_user())));
CREATE POLICY memberships_delete ON memberships FOR DELETE USING (app_platform());
CREATE FUNCTION memberships_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'barrow_app' AND NOT app_platform() AND app_role() <> 'manager'
     AND (NEW.role IS DISTINCT FROM OLD.role OR (NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'rejected' AND NEW.status = 'pending'))) THEN
    RAISE EXCEPTION 'only a manager can change a role or status' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER memberships_guard BEFORE UPDATE ON memberships FOR EACH ROW EXECUTE FUNCTION memberships_guard();

-- The manager test comes first so that INSERT ... RETURNING can see the row it just made.
CREATE POLICY sites_select ON sites FOR SELECT USING (app_platform() OR (company_id = app_company() AND (app_role() = 'manager' OR id IN (SELECT app_my_sites()))));
CREATE POLICY sites_insert ON sites FOR INSERT WITH CHECK (app_platform() OR (company_id = app_company() AND app_role() = 'manager'));
CREATE POLICY sites_update ON sites FOR UPDATE USING (company_id = app_company() AND app_role() = 'manager') WITH CHECK (company_id = app_company() AND app_role() = 'manager');
CREATE POLICY areas_select ON areas FOR SELECT USING (app_platform() OR (company_id = app_company() AND site_id IN (SELECT app_my_sites())));
CREATE POLICY areas_insert ON areas FOR INSERT WITH CHECK (company_id = app_company() AND app_role() IN ('manager','supervisor') AND site_id IN (SELECT app_my_sites()));
CREATE POLICY areas_update ON areas FOR UPDATE USING (company_id = app_company() AND app_role() IN ('manager','supervisor') AND site_id IN (SELECT app_my_sites())) WITH CHECK (company_id = app_company());

CREATE POLICY site_members_select ON site_members FOR SELECT USING (app_platform() OR user_id = app_user() OR (company_id = app_company() AND site_id IN (SELECT app_my_sites())));
CREATE POLICY site_members_insert ON site_members FOR INSERT WITH CHECK (app_platform() OR (company_id = app_company() AND (app_role() = 'manager' OR (user_id = app_user() AND status = 'pending'))));
CREATE POLICY site_members_update ON site_members FOR UPDATE USING (app_platform() OR (company_id = app_company() AND (app_role() = 'manager' OR (user_id = app_user() AND status = 'rejected'))))
  WITH CHECK (app_platform() OR (company_id = app_company() AND (app_role() = 'manager' OR (user_id = app_user() AND status = 'pending'))));
CREATE POLICY site_members_delete ON site_members FOR DELETE USING (app_platform() OR (company_id = app_company() AND app_role() = 'manager'));

-- notes: on a site the person may enter. Crew notes stay hidden from subcontractors (except their own).
CREATE POLICY notes_select ON notes FOR SELECT USING (app_platform() OR (company_id = app_company() AND site_id IN (SELECT app_my_sites())
  AND (visibility = 'site' OR app_role() <> 'subcontractor' OR author_user_id = app_user())));
CREATE POLICY notes_insert ON notes FOR INSERT WITH CHECK (company_id = app_company() AND site_id IN (SELECT app_my_sites()) AND author_user_id = app_user());
CREATE POLICY notes_update ON notes FOR UPDATE USING (company_id = app_company() AND site_id IN (SELECT app_my_sites()) AND (author_user_id = app_user() OR app_role() = 'manager'))
  WITH CHECK (company_id = app_company() AND site_id IN (SELECT app_my_sites()));

-- issues: supervisors see all of them on their sites. Others see the ones they reported or own.
CREATE POLICY issues_select ON issues FOR SELECT USING (app_platform() OR (company_id = app_company() AND site_id IN (SELECT app_my_sites())
  AND (app_role() IN ('supervisor','manager') OR reporter_user_id = app_user() OR owner_user_id = app_user())));
CREATE POLICY issues_insert ON issues FOR INSERT WITH CHECK (company_id = app_company() AND site_id IN (SELECT app_my_sites()) AND (reporter_user_id = app_user() OR app_role() IN ('supervisor','manager')));
CREATE POLICY issues_update ON issues FOR UPDATE USING (company_id = app_company() AND site_id IN (SELECT app_my_sites()) AND (app_role() IN ('supervisor','manager') OR owner_user_id = app_user()))
  WITH CHECK (company_id = app_company());
-- The sub-select runs under the policies above, so events and photos are exactly as visible as the thing they belong to.
CREATE POLICY issue_events_select ON issue_events FOR SELECT USING (app_platform() OR (company_id = app_company() AND issue_id IN (SELECT id FROM issues)));
CREATE POLICY issue_events_insert ON issue_events FOR INSERT WITH CHECK (company_id = app_company() AND issue_id IN (SELECT id FROM issues));
CREATE POLICY photos_select ON photos FOR SELECT USING (app_platform() OR (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues))));
CREATE POLICY photos_insert ON photos FOR INSERT WITH CHECK (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues)));
CREATE POLICY photos_update ON photos FOR UPDATE USING (company_id = app_company() AND (note_id IN (SELECT id FROM notes) OR issue_id IN (SELECT id FROM issues))) WITH CHECK (company_id = app_company());

-- news: senders see all news for their sites, everybody sees what was sent to them
CREATE POLICY news_select ON news FOR SELECT USING (app_platform() OR (company_id = app_company() AND (
  (app_role() IN ('supervisor','manager') AND (site_id IS NULL OR site_id IN (SELECT app_my_sites())))
  OR id IN (SELECT news_id FROM news_recipients WHERE user_id = app_user()))));
CREATE POLICY news_insert ON news FOR INSERT WITH CHECK (company_id = app_company() AND app_role() IN ('supervisor','manager') AND (site_id IS NULL OR site_id IN (SELECT app_my_sites())));
CREATE POLICY news_update ON news FOR UPDATE USING (company_id = app_company() AND app_role() IN ('supervisor','manager')) WITH CHECK (company_id = app_company());
CREATE POLICY recipients_select ON news_recipients FOR SELECT USING (app_platform() OR (company_id = app_company() AND (app_role() IN ('supervisor','manager') OR user_id = app_user())));
CREATE POLICY recipients_insert ON news_recipients FOR INSERT WITH CHECK (company_id = app_company() AND app_role() IN ('supervisor','manager'));
CREATE POLICY recipients_update ON news_recipients FOR UPDATE USING (company_id = app_company() AND (app_role() IN ('supervisor','manager') OR user_id = app_user())) WITH CHECK (company_id = app_company());

CREATE POLICY push_all ON push_subscriptions FOR ALL
  USING (user_id = app_user() OR app_platform() OR user_id IN (SELECT user_id FROM memberships WHERE company_id = app_company() AND app_role() IN ('supervisor','manager')))
  WITH CHECK (user_id = app_user() OR app_platform());

-- chat
CREATE POLICY rooms_select ON chat_rooms FOR SELECT USING (app_platform() OR id IN (SELECT app_my_rooms()));
CREATE POLICY rooms_insert ON chat_rooms FOR INSERT WITH CHECK (host_company_id = app_company() AND app_role() = 'manager' AND site_id IN (SELECT app_my_sites()));
CREATE FUNCTION app_hosts_room(p_room uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM chat_rooms WHERE id = p_room AND host_company_id = app_company()) $$;
ALTER FUNCTION app_hosts_room(uuid) OWNER TO barrow_rls_helper;
CREATE POLICY participants_select ON chat_participants FOR SELECT USING (app_platform() OR company_id = app_company() OR room_id IN (SELECT app_my_rooms()));
-- The host invites; only the invited company can say yes.
CREATE POLICY participants_insert ON chat_participants FOR INSERT WITH CHECK (app_role() = 'manager' AND app_hosts_room(room_id) AND (joined = false OR company_id = app_company()));
CREATE POLICY participants_update ON chat_participants FOR UPDATE USING (company_id = app_company() AND app_role() = 'manager') WITH CHECK (company_id = app_company());
CREATE POLICY messages_select ON chat_messages FOR SELECT USING (app_platform() OR room_id IN (SELECT app_my_rooms()));
CREATE POLICY messages_insert ON chat_messages FOR INSERT WITH CHECK (company_id = app_company() AND author_user_id = app_user() AND room_id IN (SELECT app_my_rooms()));
-- Take a message down: the author, a manager of the author's company, or a manager of the company that runs the site.
CREATE POLICY messages_update ON chat_messages FOR UPDATE USING (room_id IN (SELECT app_my_rooms()) AND (author_user_id = app_user() OR (app_role() = 'manager' AND (company_id = app_company() OR app_hosts_room(room_id)))))
  WITH CHECK (room_id IN (SELECT app_my_rooms()));

CREATE POLICY audit_select ON audit_log FOR SELECT USING ((company_id = app_company() AND app_role() = 'manager') OR app_platform());
CREATE POLICY audit_insert ON audit_log FOR INSERT WITH CHECK (company_id = app_company() OR app_platform());
CREATE POLICY archives_select ON audit_archives FOR SELECT USING ((company_id = app_company() AND app_role() = 'manager') OR app_platform());
CREATE POLICY archives_insert ON audit_archives FOR INSERT WITH CHECK (app_platform());

-- ---------- privileges for the runtime role ----------
GRANT USAGE ON SCHEMA public TO barrow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON companies, memberships, site_members, news_templates, push_subscriptions TO barrow_app;
GRANT SELECT, INSERT, UPDATE ON sites, areas, notes, issues, issue_events, photos, news, news_recipients, chat_rooms, chat_participants, chat_messages TO barrow_app;
GRANT SELECT, INSERT ON notification_log TO barrow_app;
GRANT SELECT, DELETE ON users TO barrow_app;
GRANT UPDATE (display_name, email) ON users TO barrow_app;
GRANT SELECT, INSERT ON audit_log, audit_archives TO barrow_app;      -- no UPDATE, DELETE or TRUNCATE
GRANT USAGE, SELECT ON SEQUENCE audit_log_id_seq TO barrow_app;
