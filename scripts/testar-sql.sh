#!/bin/sh
# Testa supabase/sql/admin.sql num Postgres local. Nunca aponte para o banco de verdade: o banco "rittu_teste" é apagado a cada rodada.
# Uso: PGHOST=... PGPORT=... PGUSER=postgres sh scripts/testar-sql.sh
set -e
cd "$(dirname "$0")/.."
case "${PGHOST:-/tmp}" in /*|localhost|127.0.0.1) ;; *) echo "Só em banco local."; exit 1;; esac
psql -qAt -d postgres -c 'drop database if exists rittu_teste' -c 'create database rittu_teste' 2>/dev/null
P="psql -qAt -d rittu_teste -v ON_ERROR_STOP=1"
export PGOPTIONS='--client-min-messages=warning'
# admin.sql roda duas vezes: precisa poder repetir.
for f in tests/sql/base.sql supabase/sql/convites.sql supabase/sql/planos.sql supabase/sql/pedidos.sql supabase/sql/admin.sql supabase/sql/relatorio.sql supabase/sql/admin.sql supabase/sql/relatorio.sql; do $P -f "$f" >/dev/null; done
$P -f tests/sql/admin.sql | grep -v '^$'
