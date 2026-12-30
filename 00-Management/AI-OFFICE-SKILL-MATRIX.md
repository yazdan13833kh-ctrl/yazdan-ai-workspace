# ماتریس مهارت‌های موردنیاز دفتر هوشمند

این ماتریس، مهارت موردنیاز هر واحد و وضعیت فعلی شواهد را از هم جدا می‌کند. «راهنمای ثبت‌شده» به معنی مهارت نصب‌شده در تمام محیط‌ها نیست.

| واحد | مهارت‌های کلیدی موردنیاز | ابزار/منبع مناسب فعلی | شکاف یا اقدام بعدی |
|---|---|---|---|
| مدیریت ارشد و PMO | برنامه‌ریزی، مدیریت ریسک، تفویض، گزارش مدیریتی، مدیریت وابستگی | Asana، Notion، GitHub | ساخت داشبورد واحد و الزام ثبت مسئول/موعد/شاهد |
| تحلیل کسب‌وکار و محصول | کشف نیاز، مصاحبه، PRD، user story، معیار پذیرش، اولویت‌بندی | Notion، Linear، Product Design | تعریف الگوی PRD و پذیرش محصول |
| معماری و مهندسی نرم‌افزار | معماری، طراحی API، الگوها، بازبینی کد، مستندسازی تصمیم | GitHub، Context7، Vercel | مهارت معماری و ADR؛ ارزیابی با پروژه واقعی |
| فرانت‌اند و UI/UX | طراحی بصری، responsive، RTL، دسترس‌پذیری، design system، image-to-code | Figma، Product Design، MagicPath، مهارت‌های ۵گانه ثبت‌شده | آزمون عملی روی یک صفحه واقعی |
| بک‌اند و API | طراحی API، auth، validation، logging، rate limit، error handling | GitHub، Context7، Supabase/Vercel | مهارت backend/API و تست قرارداد |
| داده و پایگاه داده | مدل‌سازی، SQL، migration، backup/restore، کیفیت داده | Airtable، Supabase، GitHub | مهارت database/data migration؛ آزمون restore |
| QA و تست | test strategy، unit/integration/E2E، regression، accessibility، گزارش باگ | Playwright skill (راهنما)، Browser، Superpowers | نصب CLI در محیط مشخص و اجرای تست واقعی؛ تست موبایل |
| امنیت و حریم خصوصی | threat modeling، secure coding، secrets، RBAC، dependency audit، incident response | GitHub، Supabase، Vercel | مهارت AppSec/privacy؛ افزودن اسکن خودکار و چک‌لیست |
| DevOps و SRE | CI/CD، محیط‌ها، release، rollback، monitoring، backup، disaster recovery | GitHub، Railway، Vercel | runbook و پایش uptime/alert؛ اثبات restore |
| مستندسازی و بایگانی | SOP، changelog، release notes، مدیریت نسخه، دانش سازمانی | Notion، GitHub، Box/Dropbox | مهارت documentation و کنترل نسخه اسناد |
| مالی و حسابداری | بودجه، فاکتور، درآمد/هزینه، حقوق، جریان نقدی، تطبیق و کنترل | Airtable (فعلاً داده ساختاریافته) | مدل حسابداری رسمی و بازبینی حسابدار؛ اتصال بانکی/حسابداری جداگانه |
| فروش و CRM | lead qualification، pipeline، پیشنهاد، پیگیری، نرخ تبدیل | Airtable، ابزارهای ارتباطی؛ HubSpot در صورت اتصال | انتخاب یک CRM و ثبت چرخه فروش از سرنخ تا وصول |
| بازاریابی و رشد | تحقیق بازار، positioning، SEO، محتوا، کمپین، attribution | Canva، AdaptlyPost، Lovable SEO/Ads، PostHog | داشبورد قیف و ROI کمپین |
| توسعه کسب‌وکار | تحلیل بازار، قیمت‌گذاری، مشارکت، مدل درآمدی، ارزیابی فرصت | Firecrawl، Notion، Airtable | الگوی ارزیابی فرصت و تحلیل سودآوری |
| پشتیبانی مشتری | intake، دسته‌بندی، SLA، پاسخ‌گویی، دانش محصول، تحلیل علت ریشه‌ای | Notion، Airtable، Gmail | پایگاه دانش و ثبت SLA/رضایت مشتری |
| ارزیابی عملکرد و نظارت | scorecard، ممیزی شواهد، ارزیابی ابزار، ریسک و کیفیت | GitHub، Asana، Notion، PostHog | گزارش ماهانه امتیاز واحدها و ابزارها |

## اولویت اجرای مهارت‌های جدید
1. QA/E2E و امنیت نرم‌افزار؛ چون ریسک خرابی و نشت داده را کم می‌کنند.
2. معماری، API و مهاجرت داده؛ برای پروژه‌های سامانه‌ای و انتقال داده.
3. مدیریت پروژه و ارزیابی عملکرد؛ برای دیدن اینکه چه کسی چه کاری انجام داده است.
4. CRM و فروش؛ برای مدیریت سرنخ‌ها، پیشنهادها و پیگیری مشتری.
5. مالی، مستندسازی، پشتیبانی و رشد؛ برای تکمیل چرخه کسب‌وکار.

## معیار پذیرش هر مهارت
- منبع و مجوز مشخص؛
- trigger و محدوده استفاده روشن؛
- روش اجرایی قابل تکرار؛
- سناریوی آزمون مثبت و منفی؛
- عدم تعارض با سیاست امنیتی؛
- نتیجه تست و نسخه/commit ثبت‌شده؛
- مالک نگهداری و تاریخ بازبینی.
