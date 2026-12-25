#!/usr/bin/env bash
set -euo pipefail
: "$MYSQLHOST"
: "$MYSQLUSER"
: "$MYSQLPASSWORD"
: "$MYSQLDATABASE"
: "$BACKUP_ENCRYPTION_PASSPHRASE"
if [[ $# -ne 1 ]]; then
  echo "Usage: bash restore.sh path/to/backup.sql.gz.enc" >&2
  exit 1
fi
if [[ ! "$MYSQLPASSWORD" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "Use a URL-safe MYSQLPASSWORD containing only letters, digits, dot, underscore or hyphen." >&2
  exit 1
fi
backup="$1"
[[ -f "$backup" ]] || { echo "Backup file not found." >&2; exit 1; }
[[ -f "$backup.sha256" && -f "$backup.hmac" ]] || { echo "Checksum/HMAC sidecar not found." >&2; exit 1; }
sha256sum -c "$backup.sha256"
expected_hmac="$(cat "$backup.hmac")"
actual_hmac="$(openssl dgst -sha256 -hmac "$BACKUP_ENCRYPTION_PASSPHRASE" "$backup" | awk '{print $NF}')"
[[ -n "$expected_hmac" && "$expected_hmac" == "$actual_hmac" ]] || { echo "Backup HMAC verification failed." >&2; exit 1; }
read -r -p "This replaces database contents. Type RESTORE to continue: " answer
[[ "$answer" == "RESTORE" ]] || { echo "Restore cancelled."; exit 1; }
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
