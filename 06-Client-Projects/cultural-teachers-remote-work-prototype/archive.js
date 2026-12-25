/* President archive and Google account controls. Uses only authenticated API data. */
(() => {
  const $ = (id) => document.getElementById(id);
  const faNumber = (n) => new Intl.NumberFormat("fa-IR").format(Number(n || 0));
  const sizeText = (bytes) => {
    const value = Number(bytes || 0);
    if (value < 1024) return faNumber(value) + " بایت";
    if (value < 1024 * 1024) return (value / 1024).toLocaleString("fa-IR", { maximumFractionDigits: 1 }) + " کیلوبایت";
    return (value / (1024 * 1024)).toLocaleString("fa-IR", { maximumFractionDigits: 1 }) + " مگابایت";
  };
  const statusText = (value) => ({
    submitted: "ارسال‌شده؛ بررسی‌نشده",
    under_review: "در حال بررسی",
    accepted: "بررسی و تأییدشده",
    approved: "تأییدشده",
    revision_requested: "نیازمند اصلاح",
    rejected: "ردشده",
    pending: "در انتظار بررسی",
    clean: "فایل سالم",
    validated: "اعتبارسنجی اولیه",
    blocked: "مسدودشده",
    failed: "خطای بررسی فایل"
  }[value] || "ثبت‌شده");
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const fileLink = (file) => {
    const link = make("a", "btn light archive-download", "دریافت امن فایل");
    link.href = "/api/attachments/" + encodeURIComponent(file.id) + "/download";
    link.setAttribute("aria-label", "دریافت فایل " + (file.original_name || ""));
    return link;
  };
  function addMeta(container, label, value) {
    const row = make("div", "archive-detail-row");
    row.append(make("b", "", label), make("span", "", value || "—"));
    container.append(row);
  }
  function addFile(container, file) {
    const row = make("div", "archive-file-row");
    const info = make("div", "archive-file-info");
    info.append(make("strong", "archive-file-name", file.original_name || "فایل پیوست"));
    info.append(make("small", "", sizeText(file.file_size) + " · " + statusText(file.scan_status)));
    row.append(info, fileLink(file));
    container.append(row);
  }
  function archiveCard({ employee, unit, date, title, kind, status, isNew, details }) {
    const item = make("details", "archive-accordion");
    const summary = make("summary", "archive-summary");
    const person = make("div", "archive-person");
    person.append(make("strong", "", employee || "کارمند"), make("small", "", unit || "واحد ثبت نشده"));
    const main = make("div", "archive-summary-main");
    main.append(make("strong", "", title || "خروجی بدون عنوان"), make("small", "", kind + " · " + (date || "بدون تاریخ")));
    const state = make("div", "archive-summary-state");
    if (isNew) state.append(make("span", "pill warn", "جدید"));
    state.append(make("span", "pill", statusText(status)));
    summary.append(person, main, state);
    const body = make("div", "archive-details");
    body.append(details);
    item.append(summary, body);
    return item;
  }
  function buildArchiveQuery() {
    const params = new URLSearchParams();
    const employee = $("archiveEmployee")?.value.trim();
    const unit = $("archiveUnit")?.value;
    const kind = $("archiveKind")?.value || "all";
    const fromText = $("archiveFrom")?.value.trim();
    const toText = $("archiveTo")?.value.trim();
    const from = fromText ? jalaliToGregorian(fromText) : "";
    const to = toText ? jalaliToGregorian(toText) : "";
    if (fromText && !from) throw new Error("تاریخ شروع را به شکل شمسی مانند ۱۴۰۵/۱۰/۰۴ وارد کنید.");
    if (toText && !to) throw new Error("تاریخ پایان را به شکل شمسی مانند ۱۴۰۵/۱۰/۰۴ وارد کنید.");
    if (from && to && from > to) throw new Error("تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.");
    if (employee) params.set("employee", employee);
    if (unit) params.set("unit", unit);
    if (kind) params.set("kind", kind);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return params.toString();
  }
  async function loadEmployeeArchive() {
    if (typeof REVIEW_MODE !== "undefined" && REVIEW_MODE) return;
    if (typeof currentRole !== "undefined" && currentRole !== "president") return;
    const list = $("employeeArchiveList");
    if (!list) return;
    list.replaceChildren(make("p", "hint", "در حال دریافت بایگانی از پایگاه داده..."));
    try {
      const query = buildArchiveQuery();
      const data = await apiGet("/api/archive" + (query ? "?" + query : ""));
      const units = $("archiveUnit");
      if (units && Array.isArray(data.units)) {
        const selected = units.value;
        units.replaceChildren(new Option("همه واحدها", ""));
        data.units.forEach((unit) => units.add(new Option(unit.name, String(unit.id))));
        units.value = selected;
      }
      const newCount = $("archiveNewCount");
      if (newCount) newCount.textContent = faNumber(data.unreadCount || 0) + " خروجی جدید";
      const navBadge = $("archiveBadge");
      if (navBadge) { navBadge.textContent = faNumber(data.unreadCount || 0); navBadge.hidden = !(Number(data.unreadCount || 0) > 0); }
      list.replaceChildren();
      const reports = Array.isArray(data.reports) ? data.reports : [];
      const files = Array.isArray(data.attachments) ? data.attachments : [];
      const kind = $("archiveKind")?.value || "all";
      if (kind === "all" || kind === "report") {
        reports.forEach((report) => {
          const attachments = files.filter((file) => Number(file.report_id) === Number(report.id));
          const details = make("div", "archive-expanded-content");
          addMeta(details, "شرح گزارش", report.description);
          addMeta(details, "نتیجه فعالیت", report.results);
          addMeta(details, "توضیحات تکمیلی", report.notes);
          addMeta(details, "درصد پیشرفت", faNumber(report.progress_percent) + "٪");
          addMeta(details, "وضعیت بررسی", statusText(report.status));
          addMeta(details, "تاریخ گزارش", fmtDate(report.report_date));
          const attachmentBox = make("div", "archive-nested-files");
          attachmentBox.append(make("h4", "", "فایل‌های پیوست این گزارش"));
          if (attachments.length) attachments.forEach((file) => addFile(attachmentBox, file));
          else attachmentBox.append(make("p", "hint", "برای این گزارش فایلی پیوست نشده است."));
          details.append(attachmentBox);
          const card = archiveCard({
            employee: [report.first_name, report.last_name].filter(Boolean).join(" "),
            unit: report.unit_name,
            date: fmtDate(report.created_at),
            title: report.title,
            kind: "گزارش کاری",
            status: report.status,
            isNew: !report.president_seen_at,
            details
          });
          card.addEventListener("toggle", async () => {
            if (!card.open || card.dataset.seen === "1" || !report.id) return;
            card.dataset.seen = "1";
            if (!report.president_seen_at) {
              try {
                await apiPost("/api/archive/reports/" + encodeURIComponent(report.id) + "/viewed", {});
                report.president_seen_at = new Date().toISOString();
                const badge = card.querySelector(".archive-summary-state .pill.warn");
                if (badge) badge.remove();
                const count = $("archiveNewCount");
                if (count) count.textContent = faNumber(Math.max(0, Number(data.unreadCount || 0) - 1)) + " خروجی جدید";
                const navBadge = $("archiveBadge");
                if (navBadge) { navBadge.textContent = faNumber(data.unreadCount); navBadge.hidden = data.unreadCount === 0; }
                data.unreadCount = Math.max(0, Number(data.unreadCount || 0) - 1);
              } catch (error) { if (typeof toast === "function") toast(error.message); }
            }
          });
          list.append(card);
        });
      }
      const showFiles = kind === "all" || kind === "file" || kind === "mission" || kind === "request";
      const standaloneFiles = files.filter((file) => showFiles && (kind === "file" || !file.report_id));
      if (standaloneFiles.length) {
        const heading = make("h3", "archive-subheading", "خروجی‌های فایل‌محور و پیوست مأموریت‌ها");
        list.append(heading);
        standaloneFiles.forEach((file) => {
          const details = make("div", "archive-expanded-content");
          addMeta(details, "نام فایل", file.original_name);
          addMeta(details, "حجم فایل", sizeText(file.file_size));
          addMeta(details, "نوع خروجی", file.output_type);
          addMeta(details, "مرتبط با", file.related_title || "—");
          addMeta(details, "وضعیت امنیت فایل", statusText(file.scan_status));
          details.append(fileLink(file));
          list.append(archiveCard({
            employee: [file.first_name, file.last_name].filter(Boolean).join(" "),
            unit: file.unit_name,
            date: fmtDate(file.created_at),
            title: file.original_name,
            kind: file.output_type || "فایل پیوست",
            status: file.scan_status,
            isNew: false,
            details
          }));
        });
      }
      if (!list.children.length) list.append(make("div", "archive-empty", "با فیلترهای انتخاب‌شده خروجی‌ای در پایگاه داده پیدا نشد."));
      const count = $("archiveResultCount");
      if (count) count.textContent = faNumber(reports.length + standaloneFiles.length) + " مورد";
    } catch (error) {
      list.replaceChildren(make("p", "archive-error", error.message || "دریافت بایگانی ناموفق بود."));
    }
  }
  async function loadGoogleAccountStatus() {
    const panel = $("googleAccountPanel");
    if (!panel || (typeof REVIEW_MODE !== "undefined" && REVIEW_MODE)) return;
    if (typeof currentRole !== "undefined" && currentRole !== "president") {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const state = $("googleAccountState");
    const connect = $("googleConnectButton");
    const disconnect = $("googleDisconnectButton");
    try {
      const data = await apiGet("/api/google/status");
      if (!data.configured) {
        state.textContent = "اتصال رسمی آماده فعال‌سازی نیست؛ تنظیمات Google Cloud و Redirect URI باید روی سرور ثبت شوند.";
        connect.disabled = true;
        connect.textContent = "اتصال پس از تنظیم Google Cloud فعال می‌شود";
        disconnect.hidden = true;
        return;
      }
      if (data.account?.email) {
        state.textContent = "متصل: " + data.account.email + (data.account.display_name ? " · " + data.account.display_name : "");
        connect.disabled = false;
        connect.textContent = "اتصال مجدد یا انتخاب حساب دیگر";
        disconnect.hidden = false;
      } else {
        state.textContent = "هیچ حساب گوگلی متصل نیست. با ادامه، صفحه رسمی انتخاب حساب گوگل باز می‌شود.";
        connect.disabled = false;
        connect.textContent = "انتخاب حساب گوگل و اتصال";
        disconnect.hidden = true;
      }
    } catch (error) {
      state.textContent = error.message || "وضعیت اتصال حساب گوگل دریافت نشد.";
      connect.disabled = true;
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    $("archiveFilters")?.addEventListener("submit", (event) => { event.preventDefault(); loadEmployeeArchive(); });
    $("archiveClear")?.addEventListener("click", () => {
      ["archiveEmployee", "archiveFrom", "archiveTo"].forEach((id) => { if ($(id)) $(id).value = ""; });
      if ($("archiveUnit")) $("archiveUnit").value = "";
      if ($("archiveKind")) $("archiveKind").value = "all";
      loadEmployeeArchive();
    });
    $("googleConnectButton")?.addEventListener("click", () => { window.location.assign("/api/google/connect"); });
    $("googleDisconnectButton")?.addEventListener("click", async () => {
      if (!window.confirm("اتصال حساب گوگل از این سامانه قطع شود؟")) return;
      try { await apiPost("/api/google/disconnect", {}); await loadGoogleAccountStatus(); if (typeof toast === "function") toast("اتصال حساب گوگل قطع شد."); }
      catch (error) { if (typeof toast === "function") toast(error.message); }
    });
    const params = new URLSearchParams(window.location.search);
    if (params.has("google")) {
      if (typeof toast === "function") toast(params.get("google") === "connected" ? "حساب گوگل با موفقیت متصل شد." : "اتصال حساب گوگل تکمیل نشد.");
      window.history.replaceState({}, "", window.location.pathname);
    }
    $("archiveFilterFrom")?.addEventListener("change", loadEmployeeArchive);
    loadGoogleAccountStatus();
  });
  window.loadEmployeeArchive = loadEmployeeArchive;
  window.loadGoogleAccountStatus = loadGoogleAccountStatus;
})();