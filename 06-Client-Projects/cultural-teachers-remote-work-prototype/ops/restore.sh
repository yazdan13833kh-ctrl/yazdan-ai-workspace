#!/usr/bin/env bash
set -euo pipefail
: "${MYSQLHOST:?MYSQLHOST is required}"
: "${MYSQLUSER:?MYSQLUSER is required}"
: "${MYSQLPASSWORD:?MYSQLPASSWORD is required}"
: "${MYSQLDATABASE:?MYSQLDATABASE is required}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE is required}"
: "${1:?Usage: bash ops/restore.sh path/to/backup.sql.gz.enc}"

backup="$1"
[[ -f "$backup" ]] || { echo "Backup file not found." >&2; exit 1; }
[[ -f "$backup.sha256" ]] || { echo "Checksum file not found." >&2; exit 1; }
sha256sum -c "$backup.sha256"
if [[ "${RESTORE_CONFIRM:-}" != "YES" ]]; then
  read -r -p "This replaces database contents. Type RESTORE to continue: " answer
  [[ "$answer" == "RESTORE" ]] || { echo "Restore cancelled."; exit 1; }
fi
MYSQLPORT="${MYSQLPORT:-3306}"
cnf="$(mktemp)"
dump="$(mktemp)"
trap 'rm -f "$cnf" "$dump"' EXIT
chmod 600 "$cnf"
printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\n' "$MYSQLHOST" "$MYSQLPORT" "$MYSQLUSER" "$MYSQLPASSWORD" > "$cnf"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "$backup" -out "$dump" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
gzip -t "$dump"
gzip -dc "$dump" | mysql --defaults-extra-file="$cnf" "$MYSQLDATABASE"
echo "Restore completed. Verify the application before reopening access."
