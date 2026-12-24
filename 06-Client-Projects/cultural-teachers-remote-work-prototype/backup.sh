#!/usr/bin/env bash
set -euo pipefail
: "${MYSQLHOST:?MYSQLHOST is required}"
: "${MYSQLUSER:?MYSQLUSER is required}"
: "${MYSQLPASSWORD:?MYSQLPASSWORD is required}"
: "${MYSQLDATABASE:?MYSQLDATABASE is required}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
MYSQLPORT="${MYSQLPORT:-3306}"
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
cnf="$(mktemp)"; dump="$(mktemp)"; trap 'rm -f "$cnf" "$dump"' EXIT
chmod 600 "$cnf"
[[ "$MYSQLPASSWORD" != *
stamp="$(date -u +%Y%m%dT%H%M%SZ)"; out="$BACKUP_DIR/farhangian-$stamp.sql.gz.enc"
mysqldump --defaults-extra-file="$cnf" --single-transaction --routines --triggers --events --hex-blob --set-gtid-purged=OFF "$MYSQLDATABASE" | gzip -9 > "$dump"
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -in "$dump" -out "$out" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
sha256sum "$out" > "$out.sha256"
openssl dgst -sha256 -hmac "$BACKUP_ENCRYPTION_PASSPHRASE" "$out" | awk '{print $NF}' > "$out.hmac"
find "$BACKUP_DIR" -type f -name 'farhangian-*.sql.gz.enc' -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -type f -name 'farhangian-*.sql.gz.enc.sha256' -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -type f -name 'farhangian-*.sql.gz.enc.hmac' -mtime +"$RETENTION_DAYS" -delete
echo "Encrypted backup created: $out"
\\n'* ]] || { echo "MYSQLPASSWORD must not contain a newline." >&2; exit 1; }
escaped_password="${MYSQLPASSWORD//\\/\\\\}"
escaped_password="${escaped_password//\"/\\\"}"
printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword="%s"\n' "$MYSQLHOST" "$MYSQLPORT" "$MYSQLUSER" "$escaped_password" > "$cnf"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"; out="$BACKUP_DIR/farhangian-$stamp.sql.gz.enc"
mysqldump --defaults-extra-file="$cnf" --single-transaction --routines --triggers --events --hex-blob --set-gtid-purged=OFF "$MYSQLDATABASE" | gzip -9 > "$dump"
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -in "$dump" -out "$out" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
sha256sum "$out" > "$out.sha256"
find "$BACKUP_DIR" -type f -name 'farhangian-*.sql.gz.enc' -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -type f -name 'farhangian-*.sql.gz.enc.sha256' -mtime +"$RETENTION_DAYS" -delete
echo "Encrypted backup created: $out"
