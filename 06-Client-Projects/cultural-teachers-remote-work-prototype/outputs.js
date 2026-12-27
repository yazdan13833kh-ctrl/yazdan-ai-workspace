/* President activity outputs: real employee, mission, report and attachment records only. */
(() => {
  const $ = (id) => document.getElementById(id);
  const fa = (value) => new Intl.NumberFormat("fa-IR").format(Number(value || 0));
  const text = (value) => String(value ?? "");
  const statusLabel = (status) => ({
    assigned: "ابلاغ‌شده",
    in_progress: "در حال انجام",
    submitted: "ارسال‌شده",
    completed: "تکمیل‌شده",
    overdue: "عقب‌افتاده",
    under_review: "در حال بررسی",
    accepted: "تأییدشده",
    revision_requested: "نیازمند اصلاح",
    pending: "در انتظار بررسی",
    clean: "فایل سالم",
    validated: "اعتبارسنجی اولیه",
    blocked: "مسدودشده",
    failed: "خطای بررسی فایل"
  }[status] || "ثبت‌شده");
  const dateLabel = (value) => value && typeof fmtDate === "function" ? fmtDate(value) : "—";
  const node = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = text(value);
    return el;
  };
  const meta = (parent, label, value) => {
    const row = node("div", "archive-detail-row");
    row.append(node("b", "", label), node("span", "", value || "—"));
    parent.append(row);
  };
  const fileCard = (file) => {
    const row = node("div", "output-file");
    const name = node("strong", "output-file-name", file.original_name || "فایل پیوست");
    const actions = node("div", "output-file-actions");
    if (["validated", "clean"].includes(file.scan_status)) {
      const preview = node("a", "btn light", "مشاهده فایل");
      preview.href = "/api/attachments/" + encodeURIComponent(file.id) + "/preview";
      preview.target = "_blank";
      preview.rel = "noopener";
      const download = node("a", "btn", "دریافت فایل");
      download.href = "/api/attachments/" + encodeURIComponent(file.id) + "/download";
      actions.append(preview, download);
    } else {
      actions.append(node("span", "pill warn", "در انتظار تأیید امنیت فایل"));
    }
    row.append(name, actions);
    return row;
  };
  const accordion = ({ employee, unit, title, kind, date, status, body, isNew }) => {
    const details = node("details", "output-item");
    const summary = node("summary");
    const person = node("div", "output-item-person");
    person.append(node("strong", "", employee || "کارمند"), node("small", "", unit || "واحد ثبت نشده"));
    const main = node("div", "output-item-main");
    main.append(node("strong", "", title || "بدون عنوان"), node("small", "", kind + " · " + dateLabel(date)));
    const state = node("div", "output-item-status");
    if (isNew) state.append(node("span", "pill warn", "جدید"));
    state.append(node("span", "pill", statusLabel(status)));
    summary.append(person, main, state);
    const content = node("div", "output-item-body");
    content.append(body);
    details.append(summary, content);
    return details;
  };
  function queryString() {
    const params = new URLSearchParams();
    const search = $("outputSearch")?.value.trim();
    const employeeId = $("outputEmployee")?.value;
    const missionId = $("outputMission")?.value;
    const kind = $("outputKind")?.value || "all";
    const status = $("outputStatus")?.value;
    const fromText = $("outputFrom")?.value.trim();
    const toText = $("outputTo")?.value.trim();
    const from = fromText ? jalaliToGregorian(fromText) : "";
    const to = toText ? jalaliToGregorian(toText) : "";
    if (fromText && !from) throw new Error("تاریخ شروع را به شکل شمسی مانند ۱۴۰۵/۱۰/۰۴ وارد کنید.");
    if (toText && !to) throw new Error("تاریخ پایان را به شکل شمسی مانند ۱۴۰۵/۱۰/۰۴ وارد کنید.");
    if (from && to && from > to) throw new Error("تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.");
    if (search) params.set("employee", search);
    if (employeeId) params.set("employeeId", employeeId);
    if (missionId) params.set("missionId", missionId);
    if (kind) params.set("kind", kind);
    if (status) params.set("status", status);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return params.toString();
  }
  function fillSelect(select, items, label, selected) {
    if (!select) return;
    const current = selected ?? select.value;
    select.replaceChildren(new Option(label, ""));
    items.forEach((item) => select.add(new Option(item.label, String(item.value))));
    if ([...select.options].some((option) => option.value === current)) select.value = current;
  }
  async function loadPresidentOutputs() {
    if (typeof REVIEW_MODE !== "undefined" && REVIEW_MODE) return;
    if (typeof currentRole !== "undefined" && currentRole !== "president") return;
    const filters = $("presidentOutputFilterPanel");
    const results = $("presidentOutputResults");
    const list = $("presidentOutputList");
    const upload = $("attachmentUploadPanel");
    const employeePanel = $("employeeAttachmentsPanel");
    if (!filters || !results || !list) return;
    filters.hidden = false;
    results.hidden = false;
    if (upload) upload.hidden = true;
    if (employeePanel) employeePanel.hidden = true;
    list.replaceChildren(node("div", "output-empty", "در حال دریافت خروجی‌های همه کارکنان از پایگاه داده..."));
    try {
      const query = queryString();
      const data = await apiGet("/api/archive" + (query ? "?" + query : ""));
      fillSelect($("outputEmployee"), (data.employees || []).map((e) => ({
        value: e.id,
        label: [e.first_name, e.last_name].filter(Boolean).join(" ") + (e.unit_name ? " · " + e.unit_name : "") + (e.account_status && e.account_status !== "active" ? " · " + ({invited:"دعوت‌شده",suspended:"تعلیق‌شده",disabled:"غیرفعال"}[e.account_status] || e.account_status) : "")
      })), "تمام کارکنان");
      fillSelect($("outputMission"), (data.missions || []).map((m) => ({ value: m.id, label: m.title + " · " + dateLabel(m.due_at) })), "تمام مأموریت‌ها");
      list.replaceChildren();
      const reports = Array.isArray(data.reports) ? data.reports : [];
      const missions = Array.isArray(data.missionOutputs) ? data.missionOutputs : [];
      const files = Array.isArray(data.attachments) ? data.attachments : [];
      const kind = $("outputKind")?.value || "all";
      const status = $("outputStatus")?.value || "";
      let count = 0;
      const reportStatuses = ["submitted", "under_review", "accepted", "revision_requested"];
      const missionStatuses = ["assigned", "in_progress", "submitted", "completed", "overdue"];
      const fileStatuses = ["clean", "validated", "blocked", "failed"];
      if ((kind === "all" || kind === "report") && (!status || reportStatuses.includes(status))) {
        reports.forEach((report) => {
          const body = node("div", "output-item-body");
          meta(body, "شرح فعالیت", report.description);
          meta(body, "نتیجه فعالیت", report.results);
          meta(body, "توضیحات تکمیلی", report.notes);
          meta(body, "درصد پیشرفت", fa(report.progress_percent) + "٪");
          meta(body, "وضعیت بررسی", statusLabel(report.status));
          const related = files.filter((file) => Number(file.report_id) === Number(report.id));
          if (related.length) {
            const fileList = node("div", "output-file-list");
            fileList.append(node("strong", "", "فایل‌های پیوست گزارش"));
            related.forEach((file) => fileList.append(fileCard(file)));
            body.append(fileList);
          } else body.append(node("p", "", "برای این گزارش فایلی پیوست نشده است."));
          list.append(accordion({
            employee: [report.first_name, report.last_name].filter(Boolean).join(" "),
            unit: report.unit_name,
            title: report.title,
            kind: "گزارش کاری",
            date: report.created_at,
            status: report.status,
            body,
            isNew: !report.president_seen_at
          }));
          count++;
        });
      }
      if ((kind === "all" || kind === "mission") && (!status || missionStatuses.includes(status))) {
        missions.forEach((mission) => {
          const body = node("div", "output-item-body");
          meta(body, "شرح مأموریت", mission.mission_description);
          meta(body, "مهلت انجام", dateLabel(mission.due_at));
          meta(body, "درصد پیشرفت", fa(mission.progress_percent) + "٪");
          meta(body, "توضیح کارمند", mission.employee_note);
          meta(body, "زمان ارسال", dateLabel(mission.submitted_at || mission.updated_at));
          const related = files.filter((file) => Number(file.mission_id) === Number(mission.mission_id) && Number(file.owner_id || file.uploaded_by) === Number(mission.employee_id));
          if (related.length) {
            const fileList = node("div", "output-file-list");
            fileList.append(node("strong", "", "فایل‌های این مأموریت"));
            related.forEach((file) => fileList.append(fileCard(file)));
            body.append(fileList);
          } else body.append(node("p", "", "برای این مأموریت فایلی پیوست نشده است؛ توضیح و وضعیت کارمند در بالا قابل مشاهده است."));
          list.append(accordion({
            employee: [mission.first_name, mission.last_name].filter(Boolean).join(" "),
            unit: mission.unit_name,
            title: mission.mission_title,
            kind: "خروجی مأموریت",
            date: mission.submitted_at || mission.updated_at,
            status: mission.status,
            body,
            isNew: mission.status === "submitted" && !mission.president_seen_at
          }));
          count++;
        });
      }
      const visibleFiles = kind === "file" && (!status || fileStatuses.includes(status)) ? files : kind === "request" && (!status || fileStatuses.includes(status)) ? files.filter((f) => f.request_id) : kind === "all" && (!status || fileStatuses.includes(status)) ? (fileStatuses.includes(status) ? files : files.filter((f) => f.request_id || (!f.report_id && !f.mission_id))) : [];
      if (visibleFiles.length) {
        const heading = node("h3", "archive-subheading", kind === "file" ? "همه فایل‌های پیوست" : "پیوست درخواست‌های دورکاری");
        list.append(heading);
        visibleFiles.forEach((file) => {
          const body = node("div", "output-item-body");
          meta(body, "نام فایل", file.original_name);
          meta(body, "نوع خروجی", file.output_type);
          meta(body, "مرتبط با", file.related_title);
          meta(body, "حجم فایل", fa(file.file_size) + " بایت");
          body.append(fileCard(file));
          list.append(accordion({
            employee: [file.first_name, file.last_name].filter(Boolean).join(" "),
            unit: file.unit_name,
            title: file.original_name,
            kind: file.output_type || "فایل پیوست",
            date: file.created_at,
            status: file.scan_status,
            body,
            isNew: false
          }));
          count++;
        });
      }
      if (!count) list.append(node("div", "output-empty", "با این فیلترها خروجی‌ای در پایگاه داده پیدا نشد."));
      const resultCount = $("outputResultCount");
      if (resultCount) resultCount.textContent = fa(count) + " مورد";
      const total = $("attachmentsCount");
      if (total) total.textContent = fa(count) + " خروجی";
    } catch (error) {
      list.replaceChildren(node("div", "output-empty", error.message || "دریافت خروجی‌ها ناموفق بود."));
    }
  }

  const monthNames=["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"];
  function initMonthlyArchive(){
    const select=$("employeeArchiveMonth"),button=$("downloadEmployeeMonthlyZip"),status=$("employeeArchiveStatus");
    if(!select||!button)return;
    const parts=new Intl.DateTimeFormat("en-u-ca-persian-nu-latn",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"UTC"}).formatToParts(new Date());
    const currentYear=Number(parts.find(p=>p.type==="year")?.value||1405),currentMonth=Number(parts.find(p=>p.type==="month")?.value||10);
    for(let year=1390;year<=currentYear;year++)for(let month=1;month<=12;month++){
      if(year===currentYear&&month>currentMonth)continue;
      select.add(new Option(monthNames[month-1]+" "+fa(year),year+"/"+String(month).padStart(2,"0")));
    }
    select.value=currentYear+"/"+String(currentMonth).padStart(2,"0");
    if(typeof REVIEW_MODE!=="undefined"&&REVIEW_MODE){button.disabled=true;button.title="دریافت فایل در پیش‌نمایش فقط‌خواندنی فعال نیست.";status.textContent="برای دریافت آرشیو واقعی، رئیس دانشگاه باید از مسیر ورود اصلی وارد سامانه شود.";}
    button.addEventListener("click",async()=>{
      if(typeof REVIEW_MODE!=="undefined"&&REVIEW_MODE)return;
      const [yearText,monthText]=select.value.split("/"),year=Number(yearText),month=Number(monthText);
      const from=jalaliToGregorian(year+"/"+month+"/01");
      const nextMonth=month===12?jalaliToGregorian((year+1)+"/01/01"):jalaliToGregorian(year+"/"+(month+1)+"/01");
      if(!from||!nextMonth){status.textContent="تبدیل تاریخ ماه انتخابی ناموفق بود.";return;}
      const endDate=new Date(nextMonth+"T00:00:00Z");endDate.setUTCDate(endDate.getUTCDate()-1);
      const to=endDate.toISOString().slice(0,10),label="خروجی فعالیت کارکنان - "+monthNames[month-1]+" "+fa(year);
      const original=button.textContent;button.disabled=true;button.textContent="در حال آماده‌سازی ZIP...";status.textContent="در حال جمع‌آوری و طبقه‌بندی خروجی‌های کارکنان هستیم.";
      try{
        const response=await fetch("/api/archive/monthly.zip?"+new URLSearchParams({from,to,label}),{credentials:"same-origin",cache:"no-store"});
        if(!response.ok){let message="ساخت فایل ZIP ناموفق بود.";try{const data=await response.json();message=data.error||message;}catch{}throw new Error(message);}
        const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),link=document.createElement("a");
        link.href=objectUrl;link.download=label+".zip";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
        status.textContent="آرشیو "+monthNames[month-1]+" "+fa(year)+" آماده شد. پوشه جداگانه همه کارکنان داخل ZIP قرار دارد.";
      }catch(error){status.textContent=error.message||"دریافت آرشیو انجام نشد.";}
      finally{button.disabled=false;button.textContent=original;}
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initMonthlyArchive();
    $("presidentOutputFilters")?.addEventListener("submit", (event) => { event.preventDefault(); loadPresidentOutputs(); });
    $("outputFiltersClear")?.addEventListener("click", () => {
      ["outputSearch", "outputFrom", "outputTo"].forEach((id) => { if ($(id)) $(id).value = ""; });
      ["outputEmployee", "outputMission", "outputStatus"].forEach((id) => { if ($(id)) $(id).value = ""; });
      if ($("outputKind")) $("outputKind").value = "all";
      loadPresidentOutputs();
    });
    $("outputSearch")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); loadPresidentOutputs(); }
    });
  });
  window.loadPresidentOutputs = loadPresidentOutputs;
})();
