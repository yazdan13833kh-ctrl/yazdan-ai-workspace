# گزارش ممیزی پروژه — 2026-12-26

## دامنه بررسی
- مخزن: `yazdan13833kh-ctrl/yazdan-ai-workspace`
- شاخه: `release/farhangian-final-hardening`
- مسیر: `06-Client-Projects/cultural-teachers-remote-work-prototype/`
- Commit مبنای ممیزی اولیه: `a054d63f786b36a3f0fc2949f7d18a7c1e6e5f43`
- سرویس آزمایشی: `https://farhangian-remote-work-api-staging.up.railway.app/`

## وضعیت زیرساخت هنگام ممیزی
- Railway environment: `staging`
- سرویس API: آنلاین، یک replica در حال اجرا، بدون هشدار/خطای فعال
- سرویس MySQL: آنلاین، یک replica در حال اجرا، دارای Volume
- Deployment مبنا: `cae4903b-4016-47ed-a658-c96074582756` با وضعیت SUCCESS
- `/health`: پاسخ 200 و `database=connected`
- هیچ pending work در محیط staging مشاهده نشد.

## معماری و ماژول‌های شناسایی‌شده
Backend با Express 5 و Node.js، دیتابیس MySQL، نشست‌های ذخیره‌شده در MySQL، Argon2id، Helmet، CSRF، محدودسازی نرخ و ثبت رویدادهای ممیزی استفاده می‌کند.

جداول اصلی شناسایی‌شده:
`organizational_units`, `users`, `auth_sessions`, `remote_work_requests`, `work_reports`, `file_attachments`, `work_missions`, `mission_assignments`, `private_messages`, `audit_logs`, `app_settings`, `user_google_accounts`, `password_reset_codes`.

نقش‌های تعریف‌شده: رئیس دانشگاه و کارمند.

مسیرهای API شناسایی‌شده شامل:
- سلامت سرویس، نشست، CSRF و احراز هویت
- تغییر رمز و مدیریت حساب رئیس
- ثبت مشخصات رئیس
- مدیریت کارکنان، وضعیت و رمز موقت
- ورود گروهی Excel
- درخواست‌های دورکاری و بررسی رئیس
- جست‌وجو و بایگانی
- گزارش کار و خروجی Excel/چاپ
- آپلود، پیش‌نمایش و دریافت فایل
- مأموریت‌ها و ثبت پیشرفت
- اعلان‌ها و پیام خصوصی
- اتصال Google OAuth و بازیابی رمز با ایمیل

رابط کاربری فارسی و RTL، داشبوردهای دو نقش، PWA، Service Worker، نمایش تاریخ شمسی و فایل‌های JS مجزای archive.js و outputs.js وجود دارند.

## یافته‌های مهم
1. README پروژه نسخه آزمایشی را برای داده واقعی و پذیرش عملیاتی نامناسب معرفی می‌کرد.
2. فایل‌های نصب مستقل، Dockerfile، Compose، INSTALL.md، CONNECTION_GUIDE.html و SECURITY_NOTES.md در ابتدای ممیزی وجود نداشتند.
3. فایل package-lock.json وجود نداشت؛ نصب وابستگی‌ها کاملاً lock‌شده نبود.
4. تنها آزمون خودکار موجود، بررسی نحو JavaScript و اعتبارسنجی ساختاری UI بود؛ آزمون‌های Unit، Integration، Security و Load جامع وجود نداشتند.
5. اسکنر ClamAV در staging پیکربندی نشده بود؛ README استفاده از داده ساختگی را توصیه می‌کرد.
6. آزمون واقعی ورود موفق، ذخیره فرم مشخصات رئیس، بازیابی Gmail و سناریوهای کارمند در نشست احراز‌شده انجام نشده بود.
7. اتصال MySQL در کد از `rejectUnauthorized: false` استفاده می‌کرد؛ این مورد پیش از استقرار حساس باید با CA معتبر اصلاح و در مقصد آزموده شود.
8. Helmet با Content Security Policy غیرفعال پیکربندی شده است؛ فعال‌سازی CSP نیازمند nonce/hash برای اسکریپت‌های inline است.
9. تنظیمات `.env.example` اولیه برخی متغیرهای لازم برای PII، OAuth، اسکن بدافزار و پشتیبان‌گیری را کامل مستند نمی‌کرد.
10. اسکریپت‌های backup/restore پورت MySQL را به‌صورت ثابت 3306 تنظیم می‌کردند.

## اصلاحات انجام‌شده در مرحله سخت‌سازی
- اجرای production بدون SESSION_SECRET یا CSRF_SECRET پایدار متوقف می‌شود؛ در production نبود PII_ENCRYPTION_KEY معتبر نیز باعث توقف راه‌اندازی می‌شود.
- متغیرهای محیطی نمونه کامل‌تر شدند.
- backup.sh و restore.sh اکنون MYSQLPORT محیط را رعایت می‌کنند.
- بسته Docker، Compose، نصب‌کننده محافظت‌شده، پیکربندی Nginx، راهنمای نصب، راهنمای HTML اتصال و یادداشت‌های امنیتی اضافه شدند.

## محدودیت ممیزی
این ممیزی مبتنی بر سورس، تنظیمات قابل مشاهده Railway، وضعیت Deployment و آزمون‌های زنده محدود است. دسترسی به داده‌های محرمانه دیتابیس و نشست رئیس انجام نشده است. این گزارش جایگزین بازبینی مستقل امنیتی یا پذیرش رسمی دانشگاه نیست.
