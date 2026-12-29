#!/usr/bin/env bash
set -euo pipefail

# Timestamped MySQL backup script for MediCare AI.
# Usage: ./scripts/backup-db.sh [output_dir]
OUT_DIR="${1:-./backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
OUT_FILE="$OUT_DIR/medicare-$STAMP.sql.gz"

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-3306}"
DB_USER="${DB_USER:-medicare}"
DB_NAME="${DB_NAME:-medicare}"

echo "Backing up $DB_NAME to $OUT_FILE ..."
mysqldump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$MYSQL_PWD" \
  --single-transaction --routines --triggers "$DB_NAME" | gzip > "$OUT_FILE"
echo "Backup complete: $OUT_FILE"
