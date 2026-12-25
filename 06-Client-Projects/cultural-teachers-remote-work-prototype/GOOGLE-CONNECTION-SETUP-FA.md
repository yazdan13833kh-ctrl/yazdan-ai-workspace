# راهنمای آماده‌سازی اتصال حساب گوگل (محیط آزمایشی)

## آنچه در کد آماده شده است
- انتخاب حساب از صفحه رسمی Google با `prompt=select_account`.
- OAuth 2.0 Authorization Code Flow همراه با PKCE، state یک‌بارمصرف و OIDC nonce.
- اعتبارسنجی audience، issuer، زمان انقضا، nonce و تأییدشدن ایمیل.
- ذخیره حداقلی شناسه Google، ایمیل و نام نمایشی برای حساب رئیس دانشگاه.
- Scopeها فقط `openid email profile` هستند؛ هیچ دسترسی Gmail، Drive یا ارسال/خواندن نامه درخواست نمی‌شود.
- توکن دسترسی یا refresh token در پایگاه داده ذخیره نمی‌شود.

## موارد لازم در Google Cloud Console
1. یک پروژه Google Cloud متعلق به مالک سامانه انتخاب یا ایجاد شود.
2. Google Auth Platform / OAuth consent screen تنظیم و نوع کاربر مناسب انتخاب شود.
3. دامنه مجاز سامانه آزمایشی و صفحه حریم خصوصی/اطلاعات تماس مطابق سیاست دانشگاه ثبت شود.
4. یک OAuth Client از نوع Web application ایجاد شود.
5. Authorized redirect URI دقیقاً این مقدار باشد:

   `https://farhangian-remote-work-api-staging.up.railway.app/auth/google/callback`

6. مقدار Client ID و Client Secret فقط در متغیرهای محرمانه Railway برای محیط staging تنظیم شود. آن‌ها را در GitHub، فایل راهنما، مرورگر یا گفت‌وگو قرار ندهید.

## نام متغیرهای محیطی مورد نیاز
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` = `https://farhangian-remote-work-api-staging.up.railway.app/auth/google/callback`

پس از تنظیم امن این سه مقدار، سرویس باید با نسخه جدید deploy شود و اتصال با یک حساب آزمایشی و رضایت صریح مالک آزمایش شود.

## محدودیت فعلی
این اتصال فقط هویت حساب Google را برای نمایش و شناسایی حساب متصل می‌کند. صندوق Gmail، پیام‌ها، مخاطبان و Google Drive را نمی‌خواند یا تغییر نمی‌دهد. برای Gmail یا Drive باید هدف دقیق، scopeهای جداگانه، سیاست حریم خصوصی و رضایت کاربر مشخص شود. برای نمایش حساب‌های دیگر مانند Microsoft باید اتصال OAuth جداگانه و رسمی طراحی شود.

## بازگشت اتصال
رئیس دانشگاه می‌تواند از بخش «تنظیمات حساب» اتصال ثبت‌شده را قطع کند. قطع اتصال فقط رکورد پیوند حساب را حذف می‌کند؛ حساب اصلی سامانه یا پیام‌های Google را حذف نمی‌کند.
