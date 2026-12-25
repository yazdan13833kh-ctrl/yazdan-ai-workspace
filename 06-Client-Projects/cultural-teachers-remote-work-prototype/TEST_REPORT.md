# گزارش آزمون — 2026-12-26

## خلاصه
آزمون‌های زیر روی نسخه مبنا و نسخه سخت‌سازی‌شده staging اجرا شده‌اند. این نتایج، تأیید کامل پذیرش یا نصب روی سرور دانشگاه نیستند.

## آزمون‌های اجراشده

| آزمون | روش و شواهد | نتیجه |
|---|---|---|
| بررسی نحو Backend و JS | GitHub Actions run 51857041645، job 160323022882؛ `node --check server.mjs`, `archive.js`, `outputs.js` | موفق |
| اعتبارسنجی ساختار UI | `node scripts/validate-demo.mjs` در همان run | موفق |
| سلامت API و دیتابیس | Railway verifier `e282a351-59a9-4981-9417-0e02283225e9`؛ GET /health، HTTP 200، 314ms، database connected | موفق |
| فرم ورود در مرورگر | Railway verifier `f9b63277-a6d9-42fa-b3c2-ac8334f9e81a`؛ عنوان فارسی و عناصر #loginForm، #loginUsername، #loginPassword | موفق |
| جلوگیری از دسترسی بدون ورود | Railway verifier `84976b7d-9220-4b74-bcc5-f201deb3a722`؛ GET /api/users، HTTP 401 | موفق |
| سلامت احراز هویت | GET /health/auth، HTTP 200 | موفق |
| نشست ناشناس | GET /api/me، خروجی user=null | موفق |
| صدور CSRF | GET /api/csrf، توکن صادر شد | موفق |
| آزمون زنده CSRF | GitHub Actions run 51858796798، smoke-test؛ توکن نامعتبر با HTTP 403 و code=CSRF_INVALID رد شد | موفق |
| پیکربندی Docker Compose | GitHub Actions run 51858880283، `docker compose config --quiet` | موفق |
| نحو نصب و پشتیبان‌گیری | GitHub Actions run 51858880283؛ `bash -n install.sh backup.sh restore.sh` | موفق |
| نسخه سخت‌سازی‌شده staging | Deployment `db33d648-af10-4673-b8d2-4686c3b0eb6e`، وضعیت SUCCESS | موفق |

## آزمون‌های اجرا‌نشده یا ناقص

| آزمون | وضعیت | توضیح |
|---|---|---|
| Unit Test جامع | اجرا نشده | تست‌های واحد مستقل برای منطق دامنه موجود نیست |
| Integration Test با دیتابیس آزمایشی مجزا | اجرا نشده | آزمون CRUD و تراکنش‌ها با داده کنترل‌شده انجام نشده |
| ورود موفق رئیس | اجرا نشده | به اعتبارنامه فعلی نیاز دارد؛ رمز حساب دستکاری نشده است |
| ذخیره فرم مشخصات رئیس | اجرا نشده | نیازمند نشست احراز‌شده رئیس و تأیید نتیجه ذخیره است |
| بازیابی Gmail end-to-end | اجرا نشده | نیازمند OAuth واقعی و ایمیل تأییدشده مالک حساب است |
| آزمون کامل کارمند | اجرا نشده | نیازمند حساب آزمایشی و نشست احراز‌شده |
| SQLi/XSS/CSRF جامع | اجرا نشده | فقط کنترل دسترسی unauthenticated و صدور CSRF بررسی شده است |
| آزمون آپلود با ClamAV | اجرا نشده | اسکنر staging تنظیم نشده است |
| Load Test | اجرا نشده | هیچ بار مصنوعی یا benchmark انجام نشده است |
| آزمون Chrome/Firefox/Edge/Android واقعی | ناقص | فقط Chromium headless در verifier ورود آزمایش شده است |
| آزمون نصب Clean Environment | اجرا نشده | سرور لینوکس تمیز در دسترس نبود |
| آزمون Backup/Restore واقعی | اجرا نشده | فقط syntax و ساختار اسکریپت‌ها در validator بررسی شده‌اند |
| CSP و اعتبارسنجی TLS MySQL | نیازمند اصلاح/آزمون | CSP خاموش و rejectUnauthorized=false در سورس فعلی ممیزی شده است |

## رخدادهای استقرار
- دو Deployment اولیه پس از فعال‌کردن اعتبارسنجی سخت‌گیرانه TLS به علت گواهی self-signed دیتابیس Railway staging شکست خوردند.
- متغیر `MYSQL_SSL_REJECT_UNAUTHORIZED=false` فقط در staging تنظیم شد؛ اعتبارسنجی TLS در بسته نصب production به‌صورت پیش‌فرض فعال است.
- پس از اصلاح، Deployment `db33d648-af10-4673-b8d2-4686c3b0eb6e` با وضعیت SUCCESS و verifierهای health، login UI و protected API موفق شد.

## نتیجه پذیرش
نسخه staging از آزمون‌های smoke، سلامت API/DB، صفحه ورود، دسترسی بدون ورود و CSRF عبور کرده است. این نتیجه به معنی تکمیل Unit/Integration/Security/Load یا آماده‌بودن برای بهره‌برداری رسمی نیست. آزمون‌های باقی‌مانده در جدول بالا مانع اعلام «تحویل قطعی» هستند.
