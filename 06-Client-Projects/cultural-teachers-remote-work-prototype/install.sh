#!/usr/bin/env bash
set -Eeuo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"
fail() { printf 'خطا: %s\n' "$*" >&2; exit 1; }
command -v docker >/dev/null 2>&1 || fail "Docker نصب نیست."
docker compose version >/dev/null 2>&1 || fail "Docker Compose plugin در دسترس نیست."
command -v openssl >/dev/null 2>&1 || fail "openssl نصب نیست."
command -v curl >/dev/null 2>&1 || fail "curl نصب نیست."
if [[ ! -f .env ]]; then
  cp .env.example .env
  chmod 600 .env
  printf 'فایل .env ساخته شد. مقادیر محرمانه را تکمیل کنید و دوباره install.sh را اجرا کنید.\n'
  exit 2
fi
chmod 600 .env
set -a
# shellcheck disable=SC1091
source .env
set +a
required=(MYSQLHOST MYSQLUSER MYSQLPASSWORD MYSQLDATABASE MYSQL_ROOT_PASSWORD SESSION_SECRET CSRF_SECRET PII_ENCRYPTION_KEY ADMIN_USERNAME ADMIN_INITIAL_PASSWORD ALLOW_WEAK_INITIAL_PASSWORD BACKUP_ENCRYPTION_PASSPHRASE)
for key in "${required[@]}"; do
  [[ -n "${!key:-}" ]] || fail "متغیر $key در .env خالی است."
  [[ "${!key}" != *replace-with* ]] || fail "مقدار نمونه برای $key هنوز جایگزین نشده است."
done
[[ "$MYSQLPASSWORD" =~ ^[A-Za-z0-9._-]+$ ]] || fail "MYSQLPASSWORD باید فقط شامل حروف، اعداد، نقطه، زیرخط یا خط تیره باشد."
[[ "$MYSQL_ROOT_PASSWORD" =~ ^[A-Za-z0-9._-]+$ ]] || fail "MYSQL_ROOT_PASSWORD باید فقط شامل حروف، اعداد، نقطه، زیرخط یا خط تیره باشد."
[[ "$ADMIN_INITIAL_PASSWORD" =~ ^[A-Za-z0-9._-]+$ ]] || fail "ADMIN_INITIAL_PASSWORD باید از حروف، اعداد، نقطه، زیرخط یا خط تیره تشکیل شود؛ از یک مقدار تصادفی hex استفاده کنید."
[[ ${#SESSION_SECRET} -ge 32 ]] || fail "SESSION_SECRET باید حداقل ۳۲ نویسه باشد."
[[ ${#CSRF_SECRET} -ge 32 ]] || fail "CSRF_SECRET باید حداقل ۳۲ نویسه باشد."
[[ "$PII_ENCRYPTION_KEY" =~ ^[0-9a-fA-F]{64}$ ]] || fail "PII_ENCRYPTION_KEY باید دقیقاً ۶۴ رقم هگزادسیمال باشد."
if [[ "$ADMIN_USERNAME" == "1234" && "$ADMIN_INITIAL_PASSWORD" == "000000" && "$ALLOW_WEAK_INITIAL_PASSWORD" == "true" ]]; then
  read -r -p "رمز 000000 فقط برای ورود اول است و باید پیش از عمومی‌کردن سامانه تغییر کند. برای تأیید FIRST_LOGIN_ONLY را وارد کنید: " weak_confirm
  [[ "$weak_confirm" == "FIRST_LOGIN_ONLY" ]] || fail "استفاده از رمز اولیه ضعیف تأیید نشد."
else
  [[ ${#ADMIN_INITIAL_PASSWORD} -ge 12 && ${#ADMIN_INITIAL_PASSWORD} -le 256 ]] || fail "رمز اولیه مدیر باید بین ۱۲ تا ۲۵۶ نویسه باشد."
fi
[[ ${#BACKUP_ENCRYPTION_PASSPHRASE} -ge 32 ]] || fail "عبارت رمزگذاری پشتیبان باید حداقل ۳۲ نویسه باشد."
if [[ -n "${GOOGLE_CLIENT_ID:-}" || -n "${GOOGLE_CLIENT_SECRET:-}" ]]; then
  [[ -n "${GOOGLE_CLIENT_ID:-}" && -n "${GOOGLE_CLIENT_SECRET:-}" && "${GOOGLE_REDIRECT_URI:-}" == https://* ]] || fail "برای OAuth گوگل، Client ID، Client Secret و Redirect URI معتبر HTTPS را کامل کنید."
fi
printf '\nاین نصب، یک پایگاه داده جدید و مستقل Docker با Volume تازه می‌سازد.\n'
read -r -p "برای ادامه عبارت INSTALL را وارد کنید: " confirm
[[ "$confirm" == "INSTALL" ]] || fail "نصب لغو شد."
docker compose config --quiet
docker compose up -d --build
APP_PORT="${APP_PORT:-3000}"
for attempt in $(seq 1 60); do
  if curl --fail --silent --show-error "http://127.0.0.1:$APP_PORT/health" >/dev/null 2>&1; then
    printf '\nنصب انجام شد. سلامت API و اتصال دیتابیس تأیید شد.\n'
    printf 'نشانی محلی: http://127.0.0.1:%s\n' "$APP_PORT"
    printf 'برای دسترسی عمومی، Nginx و HTTPS را طبق INSTALL.md تنظیم کنید.\n'
    exit 0
  fi
  sleep 5
done
docker compose ps
docker compose logs --tail=100 app mysql
fail "سرویس در مهلت انتظار سالم نشد؛ گزارش بالا را بررسی کنید."
