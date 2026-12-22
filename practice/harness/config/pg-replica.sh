#!/bin/bash
# Streaming replica: clone the primary once with pg_basebackup -R, then run as a hot standby.
set -e
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  until pg_isready -h postgres -p 5432 -U lab; do echo "waiting for primary"; sleep 1; done
  rm -rf "${PGDATA:?}"/*
  PGPASSWORD=replicator pg_basebackup -h postgres -U replicator -D "$PGDATA" -R -X stream -P
  chmod 0700 "$PGDATA"
fi
# max_connections must be at least the primary's value (200 in docker-compose.yml) or the standby refuses to start.
exec postgres -c hot_standby=on -c max_connections=200
