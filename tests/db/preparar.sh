#!/usr/bin/env bash
# Crea una base limpia con el mismo SQL que se ejecuta en Supabase.
# Uso: DATABASE_URL=postgres://usuario:clave@localhost:5432/postgres tests/db/preparar.sh [nombre_de_base]
set -euo pipefail
cd "$(dirname "$0")/../.."
URL="${DATABASE_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
BASE="${1:-padel_pruebas}"
psql "$URL" -qX -c "drop database if exists $BASE with (force)" -c "create database $BASE" 2>/dev/null
DESTINO="$(echo "$URL" | sed -E "s#/[^/?]+(\?|\$)#/$BASE\1#")"
for f in tests/db/00_auth_local.sql supabase/0*.sql; do
  PGOPTIONS="-c client_min_messages=warning" psql "$DESTINO" -qX -v ON_ERROR_STOP=1 -f "$f" > /dev/null
done
