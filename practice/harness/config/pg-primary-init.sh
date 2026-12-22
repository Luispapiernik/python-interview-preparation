#!/bin/bash
# Runs once, on first start of the primary (docker-entrypoint-initdb.d).
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
  CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'replicator';
EOSQL
# allow the replica to stream WAL (the default pg_hba "all" line does not cover replication)
echo "host replication replicator all scram-sha-256" >> "$PGDATA/pg_hba.conf"
