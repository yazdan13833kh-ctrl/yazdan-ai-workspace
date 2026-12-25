#!/usr/bin/env bash
set -Eeuo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
cleanup() {
  docker compose -f docker-compose.yml -f docker-compose.ci.yml down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f .env
  rm -rf backups .ci-bin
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

mkdir -p .ci-bin
cat > .ci-bin/mysqldump <<'WRAPPER'
#!/usr/bin/env bash
exec docker run --rm --network host -v /tmp:/tmp mysql:8.4 mysqldump "$@"
WRAPPER
cat > .ci-bin/mysql <<'WRAPPER'
#!/usr/bin/env bash
exec docker run --rm -i --network host -v /tmp:/tmp mysql:8.4 mysql "$@"
WRAPPER
chmod +x .ci-bin/mysqldump .ci-bin/mysql
export PATH="$PWD/.ci-bin:$PATH"
docker compose config --quiet
docker compose -f docker-compose.yml -f docker-compose.ci.yml up -d --build
if ! SMOKE_BASE_URL="http://127.0.0.1:3000" node scripts/smoke-test.mjs; then
  docker compose -f docker-compose.yml -f docker-compose.ci.yml ps
  docker compose -f docker-compose.yml -f docker-compose.ci.yml logs --tail=200 app mysql
  exit 1
fi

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
if ! SMOKE_BASE_URL="http://127.0.0.1:3000" node scripts/smoke-test.mjs; then
  docker compose -f docker-compose.yml -f docker-compose.ci.yml ps
  docker compose -f docker-compose.yml -f docker-compose.ci.yml logs --tail=200 app mysql
  exit 1
fi
echo "Clean Docker install, API smoke tests and encrypted backup/restore passed."
