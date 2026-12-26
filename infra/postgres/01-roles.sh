#!/bin/sh
# Runs once on an empty data volume. POSTGRES_USER (barrow_owner) owns the schema and runs migrations.
# barrow_app is the runtime role: not an owner, no BYPASSRLS, so row-level security always applies.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE barrow_app LOGIN PASSWORD '${BARROW_APP_PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
-- Helper role that owns the few SECURITY DEFINER functions (audit hash chain, channel visibility).
CREATE ROLE barrow_rls_helper NOLOGIN NOSUPERUSER BYPASSRLS;
SQL
