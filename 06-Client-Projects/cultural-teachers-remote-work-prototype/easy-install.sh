#!/usr/bin/env bash
# نصب‌کننده آسان سامانه مدیریت دورکاری دانشگاه فرهنگیان
set -Eeuo pipefail
umask 077
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

fail() { printf '\nخطا: %s\n' "$*" >&2; exit 1; }
info() { printf '\n%s\n' "$*"; }
ask() { local prompt="$1" default="${2:-}" value; if [[ -n "$default" ]]; then read -r -p "$prompt [$default]: " value; printf '%s' "${value:-$default}"; else read -r -p "$prompt: " value; printf '%s' "$value"; fi; }

printf '\n====================================================\n'
printf ' دستیار نصب آسان سامانه مدیریت دورکاری دانشگاه فرهنگیان\n'
printf '====================================================\n'
printf 'این ابزار تنظیمات اولیه را می‌سازد و نصب Docker موجود را اجرا می‌کند.\n'
printf 'اطلاعات محرمانه فقط در فایل .env با دسترسی محدود ذخیره می‌شوند.\n'

[[ -f .env.example ]] || fail "فایل .env.example پیدا نشد."
[[ -f install.sh ]] || fail "فایل نصب اصلی install.sh پیدا نشد."
[[ ! -e .env ]] || fail "فایل .env از قبل وجود دارد؛ برای جلوگیری از بازنویسی تنظیمات یا اطلاعات قبلی، نصب متوقف شد."

if [[ "$(id -u)" -ne 0 ]]; then
  printf '\nتوجه: بهتر است این نصب‌کننده با حسابی اجرا شود که دسترسی Docker دارد. از sudo فقط در صورت تأیید مسئول سرور استفاده کنید.\n'
fi
command -v docker >/dev/null 2>&1 || fail "Docker نصب نیست. ابتدا از مسئول سرور بخواهید Docker Engine را نصب کند."
docker compose version >/dev/null 2>&1 || fail "افزونه Docker Compose در دسترس نیست."
command -v openssl >/dev/null 2>&1 || fail "OpenSSL نصب نیست."
command -v python3 >/dev/null 2>&1 || fail "Python 3 برای ساخت امن فایل تنظیمات لازم است."

if docker volume ls --format '{{.Name}}' | grep -E '(^|_)mysql_data$' >/dev/null 2>&1; then
  printf '\nهشدار: یک Volume با نام متداول mysql_data روی این میزبان وجود دارد.\n'
  printf 'اگر این Volume متعلق به نصب قبلی است، ادامه ندهید و ابتدا با مدیر سرور بررسی کنید.\n'
  read -r -p "اگر مطمئن هستید این نصب کاملاً جدید است، عبارت NEW-SERVER را وارد کنید: " volume_ok
  [[ "$volume_ok" == "NEW-SERVER" ]] || fail "برای جلوگیری از تداخل با داده‌های احتمالی، نصب متوقف شد."
fi

printf '\n--- اطلاعات اولیه سامانه ---\n'
UNIVERSITY_NAME="$(ask 'نام سازمان' 'دانشگاه فرهنگیان')"
DOMAIN="$(ask 'دامنه سامانه (اگر هنوز مشخص نیست خالی بگذارید)' '')"
APP_PORT="$(ask 'پورت داخلی برنامه' '3000')"
ADMIN_USERNAME="$(ask 'نام کاربری اولیه مدیر' 'admin')"

[[ "$APP_PORT" =~ ^[0-9]{2,5}$ ]] && (( APP_PORT >= 1024 && APP_PORT <= 65535 )) || fail "پورت باید عددی بین 1024 تا 65535 باشد."
[[ "$ADMIN_USERNAME" =~ ^[A-Za-z0-9._-]{3,64}$ ]] || fail "نام کاربری باید ۳ تا ۶۴ نویسه و فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد."
if [[ -n "$DOMAIN" ]]; then
  [[ "$DOMAIN" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$ ]] || fail "قالب دامنه معتبر نیست؛ دامنه را بدون https:// وارد کنید."
fi

while true; do
  read -r -s -p "رمز اولیه مدیر (حداقل ۱۲ نویسه؛ حروف و اعداد انگلیسی): " ADMIN_PASSWORD
  printf '\n'
  read -r -s -p "تکرار رمز اولیه مدیر: " ADMIN_PASSWORD_CONFIRM
  printf '\n'
  [[ "$ADMIN_PASSWORD" == "$ADMIN_PASSWORD_CONFIRM" ]] || { printf 'رمزها یکسان نیستند. دوباره تلاش کنید.\n'; continue; }
  [[ "${#ADMIN_PASSWORD}" -ge 12 && "${#ADMIN_PASSWORD}" -le 128 ]] || { printf 'رمز باید بین ۱۲ تا ۱۲۸ نویسه باشد.\n'; continue; }
  [[ "$ADMIN_PASSWORD" =~ ^[A-Za-z0-9._-]+$ ]] || { printf 'برای سازگاری با اعتبارسنج نصب، فقط از حروف انگلیسی، عدد، نقطه، خط تیره و زیرخط استفاده کنید.\n'; continue; }
  break
done

GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
GOOGLE_REDIRECT_URI=""
read -r -p "آیا هم‌اکنون اطلاعات OAuth ایمیل سازمانی را دارید؟ (y/N): " oauth_choice
if [[ "$oauth_choice" =~ ^[Yy]$ ]]; then
  GOOGLE_CLIENT_ID="$(ask 'Google Client ID')"
  read -r -s -p "Google Client Secret: " GOOGLE_CLIENT_SECRET
  printf '\n'
  [[ -n "$GOOGLE_CLIENT_ID" && -n "$GOOGLE_CLIENT_SECRET" && -n "$DOMAIN" ]] || fail "برای OAuth، شناسه، رمز و دامنه لازم است."
  GOOGLE_REDIRECT_URI="https://$DOMAIN/auth/google/callback"
fi

printf '\n--- بررسی نهایی ---\n'
printf 'سازمان: %s\n' "$UNIVERSITY_NAME"
printf 'دامنه: %s\n' "${DOMAIN:-فعلاً تنظیم نشده}"
printf 'پورت داخلی: %s\n' "$APP_PORT"
printf 'نام کاربری مدیر: %s\n' "$ADMIN_USERNAME"
printf 'رمز مدیر و کلیدهای امنیتی: مخفی و تولید/ذخیره امن می‌شوند.\n'
read -r -p "برای ساخت تنظیمات و آغاز نصب، عبارت START-INSTALL را وارد کنید: " confirm
[[ "$confirm" == "START-INSTALL" ]] || fail "نصب به درخواست شما لغو شد."

export UNIVERSITY_NAME DOMAIN APP_PORT ADMIN_USERNAME ADMIN_PASSWORD
export GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_REDIRECT_URI
export MYSQLPASSWORD="$(openssl rand -hex 32)"
export MYSQL_ROOT_PASSWORD="$(openssl rand -hex 32)"
export SESSION_SECRET="$(openssl rand -hex 32)"
export CSRF_SECRET="$(openssl rand -hex 32)"
export PII_ENCRYPTION_KEY="$(openssl rand -hex 32)"
export BACKUP_ENCRYPTION_PASSPHRASE="$(openssl rand -hex 48)"
export MYSQL_LOCAL_PORT="$(ask 'پورت محلی دیتابیس برای پشتیبان‌گیری' '3306')"
[[ "$MYSQL_LOCAL_PORT" =~ ^[0-9]{2,5}$ ]] && (( MYSQL_LOCAL_PORT >= 1024 && MYSQL_LOCAL_PORT <= 65535 )) || fail "پورت محلی دیتابیس معتبر نیست."

python3 - <<'PY'
import os
from pathlib import Path
source = Path(".env.example").read_text(encoding="utf-8").splitlines()
values = {
    "NODE_ENV": "production", "PORT": "3000",
    "APP_PORT": os.environ["APP_PORT"],
    "MYSQLHOST": "mysql", "MYSQLPORT": "3306",
    "MYSQL_LOCAL_PORT": os.environ["MYSQL_LOCAL_PORT"],
    "MYSQL_SSL": "false", "MYSQL_SSL_REJECT_UNAUTHORIZED": "false",
    "MYSQLUSER": "farhangian_app", "MYSQLPASSWORD": os.environ["MYSQLPASSWORD"],
    "MYSQLDATABASE": "farhangian", "MYSQL_ROOT_PASSWORD": os.environ["MYSQL_ROOT_PASSWORD"],
    "SESSION_SECRET": os.environ["SESSION_SECRET"], "CSRF_SECRET": os.environ["CSRF_SECRET"],
    "PII_ENCRYPTION_KEY": os.environ["PII_ENCRYPTION_KEY"],
    "ADMIN_USERNAME": os.environ["ADMIN_USERNAME"],
    "ADMIN_INITIAL_PASSWORD": os.environ["ADMIN_PASSWORD"],
    "ALLOW_WEAK_INITIAL_PASSWORD": "false",
    "GOOGLE_CLIENT_ID": os.environ.get("GOOGLE_CLIENT_ID", ""),
    "GOOGLE_CLIENT_SECRET": os.environ.get("GOOGLE_CLIENT_SECRET", ""),
    "GOOGLE_REDIRECT_URI": os.environ.get("GOOGLE_REDIRECT_URI", ""),
    "CLAMAV_HOST": "clamav", "CLAMAV_PORT": "3310",
    "REQUIRE_ANTIVIRUS_SCAN": "true",
    "BACKUP_ENCRYPTION_PASSPHRASE": os.environ["BACKUP_ENCRYPTION_PASSPHRASE"],
    "MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL": "true",
}
out, seen = [], set()
for line in source:
    if "=" in line and not line.lstrip().startswith("#"):
        key = line.split("=", 1)[0]
        if key in values:
            out.append(f"{key}={values[key]}")
            seen.add(key)
            continue
    out.append(line)
for key, value in values.items():
    if key not in seen:
        out.append(f"{key}={value}")
Path(".env").write_text("\n".join(out) + "\n", encoding="utf-8")
os.chmod(".env", 0o600)
PY
unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM MYSQLPASSWORD MYSQL_ROOT_PASSWORD SESSION_SECRET CSRF_SECRET PII_ENCRYPTION_KEY BACKUP_ENCRYPTION_PASSPHRASE GOOGLE_CLIENT_SECRET

printf '\nفایل تنظیمات امن ساخته شد. اکنون نصب اصلی اجرا می‌شود.\n'
if ! bash install.sh; then
  printf '\nنصب کامل نشد. فایل .env حفظ شده است تا اطلاعات از بین نرود.\n'
  printf 'گزارش را بدون نمایش محتوای .env با مسئول سرور بررسی کنید.\n'
  exit 1
fi
printf '\n====================================================\n'
printf 'راه‌اندازی اولیه با موفقیت پایان یافت.\n'
printf 'نشانی محلی: http://127.0.0.1:%s\n' "$APP_PORT"
if [[ -n "$DOMAIN" ]]; then
  printf 'دامنه واردشده: %s (DNS و HTTPS هنوز باید جداگانه تأیید و پیکربندی شوند)\n' "$DOMAIN"
fi
printf 'پورت برنامه فقط روی loopback منتشر می‌شود؛ برای دسترسی عمومی، Nginx و HTTPS را طبق راهنمای نصب تنظیم کنید.\n'
printf 'رمز اولیه را در محل امن سازمانی نگهداری کنید و پس از ورود، تغییر دهید.\n'
printf '====================================================\n'
