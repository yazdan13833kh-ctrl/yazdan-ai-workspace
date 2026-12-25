#!/usr/bin/env bash
set -Eeuo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
cleanup() {
  docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f .env
  rm -rf backups
}
trap cleanup EXIT

set_env() {
  local key="$1" value="$2"
  sed -i "s|^${key}=.*|${key}=${value}|" .env
}
cp .env.example .env
set_env MYSQLPASSWORD "$(openssl rand -hex 24)"
set_env MYSQL_ROOT_PASSWORD "$(openssl rand -hex 24)"
set_env SESSION_SECRET "$(openssl rand -hex 32)"
set_env CSRF_SECRET "$(openssl rand -hex 32)"
set_env PII_ENCRYPTION_KEY "$(openssl rand -hex 32)"
set_env ADMIN_INITIAL_PASSWORD "$(openssl rand -hex 24)"
set_env BACKUP_ENCRYPTION_PASSPHRASE "$(openssl rand -hex 32)"
set_env ALLOW_WEAK_INITIAL_PASSWORD "false"
set_env MYSQL_LOCAL_PORT "3306"

sudo apt-get update -qq
sudo apt-get install -y -qq default-mysql-client

docker compose config --quiet
docker compose up -d --build
SMOKE_BASE_URL="http://127.0.0.1:3000" node scripts/smoke-test.mjs

set -a
# shellcheck disable=SC1091
source .env
set +a
export MYSQLHOST="127.0.0.1"
export MYSQLPORT="3306"
bash backup.sh
backup_file="$(find backups -maxdepth 1 -type f -name 'farhangian-*.sql.gz.enc' -print -quit)"
[[ -n "$backup_file" && -s "$backup_file" ]] || { echo "Encrypted backup file was not created." >&2; exit 1; }
printf 'RESTORE\n' | bash restore.sh "$backup_file"
SMOKE_BASE_URL="http://127.0.0.1:3000" node scripts/smoke-test.mjs
echo "Clean Docker install, API smoke tests and encrypted backup/restore passed."
