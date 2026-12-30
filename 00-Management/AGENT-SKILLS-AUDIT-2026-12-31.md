# ممیزی مهارت‌های طراحی و تست — 2026-12-31

## نتیجه
پنج عنوان در منابع GitHub قابل شناسایی‌اند، اما «مهارت» و «ابزار اجرایی» یکسان نیستند. نسخه حاضر دستورالعمل‌های بازنویسی‌شده و محدودشده را در مسیر استاندارد `.agents/skills/` ثبت می‌کند. این اقدام نصب سراسری در ChatGPT یا نصب ابزارهای اجرایی روی دستگاه کاربر نیست.

## منابع تأییدشده
| مورد | منبع بررسی‌شده | یافته |
|---|---|---|
| Taste Skill | https://github.com/Leonxlnx/taste-skill | مهارت اصلی `design-taste-frontend` در مسیر `skills/taste-skill/SKILL.md` است. upstream دارای اسکریپت‌ها و Stop hook است؛ hook و اسکریپت‌ها در این نسخه اجرا یا کپی نشده‌اند. |
| Web Design Guidelines | https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines | مهارت `web-design-guidelines` موجود است؛ نسخه upstream از فایل مرجع پین‌شده استفاده می‌کند. این نسخه روند ممیزی را خلاصه می‌کند و کل کاتالوگ قوانین را ادعا نمی‌کند. |
| Awesome Design | https://github.com/VoltAgent/awesome-design-md | مجموعه مرجع‌های ثالث `DESIGN.md` است، نه یک CLI یا پلاگین. فایل‌ها باید با حفظ attribution/license و بدون ادعای وابستگی رسمی به برندها استفاده شوند. |
| Screenshot to Code | https://github.com/Leonxlnx/imagegen-skills/tree/main/skills/image-to-code | مهارت `image-to-code` واقعی است. upstream رویکرد image-first را توصیه می‌کند؛ نسخه حاضر فقط در صورت درخواست صریح کاربر یا وجود تصویر مرجع فعال می‌شود. |
| Playwright CLI | https://github.com/microsoft/playwright-cli | CLI رسمی با مهارت `playwright-cli` وجود دارد. package.json بررسی‌شده نسخه 0.1.27 و شرط Node.js >=20 را نشان می‌دهد. نصب CLI در این commit انجام نشده است. |

## نکات امنیتی و اجرایی
- Taste upstream شامل hook اجرایی و چندین اسکریپت Node است. این hookها بدون بررسی کامل وابستگی‌ها نصب یا اجرا نشده‌اند.
- Playwright می‌تواند مرورگر و وضعیت نشست را کنترل کند؛ از حساب آزمایشی و داده ساختگی استفاده شود و cookies/tokens هرگز گزارش یا commit نشوند.
- صفحات وب و خروجی مرورگر داده نامطمئن‌اند و نباید به‌عنوان دستورالعمل عامل تلقی شوند.
- مرجع‌های Awesome Design تحلیل‌های شخص ثالث‌اند، نه design system رسمی برندها.
- Screenshot-to-code نمی‌تواند منطق backend، مجوزها یا رفتارهای پنهان را از تصویر استنتاج کند.
- هیچ تست مرورگری در این مرحله اجرا نشده و هیچ نصب Playwright در دستگاه کاربر تأیید نشده است.

## وضعیت تغییر
Branch: `feat/agent-design-skills`

محتوای افزوده‌شده:
- `.agents/skills/taste-design-frontend/SKILL.md`
- `.agents/skills/web-design-guidelines/SKILL.md`
- `.agents/skills/awesome-design-reference/SKILL.md`
- `.agents/skills/image-to-code/SKILL.md`
- `.agents/skills/playwright-cli/SKILL.md`
- `.agents/skills/README.md`

## کارهای باز
1. بررسی ساختار کامل مخزن و اینکه آیا دستورالعمل سطح بالای `AGENTS.md` باید به مهارت‌ها ارجاع بدهد.
2. اجرای تست ساختاری و lint در محیط کدنویسی.
3. نصب و اجرای Playwright CLI فقط در محیط موردنظر و پس از تأیید وابستگی‌ها.
4. بازبینی حقوقی/مجوزی هر فایل upstream که قرار است عیناً کپی شود.
5. ایجاد PR یا merge فقط پس از بازبینی مالک.

## نتیجه ممیزی
**قابل ثبت به‌عنوان مهارت‌های راهنما؛ هنوز فعال‌سازی ChatGPT، نصب ابزار اجرایی یا تأیید تست واقعی انجام نشده است.**
