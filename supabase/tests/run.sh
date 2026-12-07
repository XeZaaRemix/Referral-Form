#!/usr/bin/env bash
# Runs the migrations and database tests against an empty, throwaway Postgres database.
# Usage: DATABASE_URL=postgres://postgres@localhost:5432/postgres supabase/tests/run.sh
# Never point this at a Supabase project: it installs a stub auth schema and test data.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to an empty test database}"
cd "$(dirname "$0")/../.."
run() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$1"; }
run supabase/tests/supabase_stub.sql
for file in supabase/migrations/*.sql; do run "$file"; done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -t -f supabase/tests/referrals_test.sql
