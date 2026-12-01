#!/usr/bin/env bash
# Corre a migração + testes num Postgres local. Uso: PGHOST=... PGPORT=... tests/sql/run.sh
set -euo pipefail
cd "$(dirname "$0")"
DB=ponto_test_$$
psql -q -U "${PGUSER:-postgres}" -c "create database $DB" >/dev/null
trap 'psql -q -U "${PGUSER:-postgres}" -c "drop database $DB" >/dev/null' EXIT
P="psql -q -X -v ON_ERROR_STOP=1 -U ${PGUSER:-postgres} -d $DB"
$P -f supabase_stub.sql >/dev/null
$P -f ../../supabase/migrations/20261201000000_ponto_v2.sql >/dev/null
$P -f testes.sql
