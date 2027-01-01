import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const htmlPath = path.join(root, "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
const worker = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const server = fs.readFileSync(path.join(root, "server.mjs"), "utf8");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const backupScript = fs.readFileSync(path.join(root, "backup.sh"), "utf8");
const restoreScript = fs.readFileSync(path.join(root, "restore.sh"), "utf8");

const required = [
  'lang="fa" dir="rtl"',
  'id="presidentDashboard"',
  'id="employeeDashboard"',
  'id="reqForm"',
  'id="employeeForm"',
  'id="messages"',
  'id="missions"',
  'id="messageBadge"',
  'id="changePasswordForm"',
  'data-jalali-date',
  'function jalaliToGregorian',
  'setInterval(pollRealtime,5000)',
  'navigator.serviceWorker.register("./sw.js")',
  'id="authGate"',
  'id="loginForm"',
  'id="bulkUsersFile"',
  'async function importEmployees()',
  'async function loadReports()',
  'async function loadDashboard()',
  'id="statReports"',
  'id="myPendingCount"',
  'function apiPost(url,data)',
  'class="auth-mark"',
  'id="attachmentForm"',
  'id="attachmentsRows"',
  'id="archive"',
  'id="archiveFilters"',
  'id="employeeArchiveList"',
  'id="googleAccountPanel"',
  'id="passwordResetRequestForm"',
  'id="passwordResetVerifyForm"',
  'id="presidentQuickSearchResults"',
  `new URLSearchParams(location.search).get('preview')==='1'`,
  'src="./archive.js"',
  'id="presidentOutputFilters"',
  'id="outputEmployee"',
  'id="outputMission"',
  'id="presidentOutputList"',
  'src="./outputs.js"',
  'async function loadAttachments()',
  'async function loadApiMissions()',
  'تعیین رمز موقت',
  'id="reports"',
  'id="presidentReportsList"'
];
for (const item of required) {
  if (!html.includes(item)) throw new Error(`Missing required UI feature: ${item}`);
}

const staticMarkupEnd = html.search(/<script\b/i);
const staticMarkup = staticMarkupEnd >= 0 ? html.slice(0, staticMarkupEnd) : html;
const staticIds = [...staticMarkup.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const duplicateIds = [...new Set(staticIds.filter((id, index) => staticIds.indexOf(id) !== index))];
if (duplicateIds.length) throw new Error("Duplicate static HTML IDs: " + duplicateIds.join(", "));

const controls = [...staticMarkup.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)];
for (const control of controls) {
  const attrs = control[2];
  const id = attrs.match(/\bid="([^"]+)"/)?.[1];
  if (!id || /\bhidden\b|type="hidden"/i.test(attrs)) continue;
  const hasAriaLabel = /\baria-label="[^"]+"/i.test(attrs);
  const hasForLabel = new RegExp('<label\\b[^>]*\\bfor="' + id + '"', "i").test(staticMarkup);
  const before = staticMarkup.slice(0, control.index);
  const isInsideLabel = before.lastIndexOf("<label") > before.lastIndexOf("</label>");
  if (!hasAriaLabel && !hasForLabel && !isInsideLabel) {
    throw new Error("Form control is missing an accessible label: " + id);
  }
}
const images = [...staticMarkup.matchAll(/<img\b([^>]*)>/gi)];
if (images.some((image) => !/\balt="[^"]*"/i.test(image[1]))) {
  throw new Error("Every static image must have an alt attribute.");
}

if (images.some((image) => !/\bwidth="\d+"/i.test(image[1]) || !/\bheight="\d+"/i.test(image[1]))) {
  throw new Error("Every static image must declare intrinsic width and height.");
}
if (!html.includes("-webkit-tap-highlight-color:rgba(36,87,166,.14)") ||
    !html.includes(".field input,.field select,.field textarea{font-size:16px!important}") ||
    !html.includes('aria-live="polite"') ||
    !html.includes("outline:3px solid #2457a6;outline-offset:3px") ||
    !html.includes('<link rel="preconnect" href="https://fonts.googleapis.com">')) {
  throw new Error("Mobile touch, focus, loading and async accessibility guidelines are incomplete.");
}
if (/transition\s*:\s*all\b|transition\s*:\s*\.2s\b/i.test(html)) {
  throw new Error("Avoid broad or implicit transition-all declarations.");
}
const buttons = [...staticMarkup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)];
if (buttons.some((button) => !button[2].replace(/<[^>]*>/g, "").trim() && !/\baria-label="[^"]+"/i.test(button[1]))) {
  throw new Error("Every static button must have an accessible name.");
}

const loginVisual = html.match(/<aside\b[^>]*class="auth-visual"[^>]*>([\s\S]*?)<\/aside>/i)?.[1] || "";
if (!loginVisual) throw new Error("The login university emblem panel is missing.");
if (/campus-photo-layer|photo-credit|static\.neshanmap\.ir/i.test(loginVisual)) {
  throw new Error("The login panel must not contain the campus photograph or photo credit.");
}
const heroArt = "https://farafile.ir/content/productpic/5d7cb146-16ef-4f0c-ab67-455c574567cf.jpg";
const officialEmblem = "https://cfu.ac.ir/images/www/fa/website/original/2025/1744016364-67f393ec5b150-logo2-1.png";
if (!loginVisual.includes(heroArt) ||
    !html.includes('class="brand-mark" src="' + officialEmblem) ||
    !html.includes('class="top-logo" src="' + officialEmblem) ||
    !html.includes('const UNIVERSITY_LOGO_FALLBACK="' + officialEmblem)) {
  throw new Error("The login hero artwork must be separate from the official Farhangian emblem used by the app identity.");
}
if (html.includes("employeePasswordForm") || html.includes("settingsOldPassword")) {
  throw new Error("Obsolete password-settings event handler must be removed.");
}
const heroStyles = html.match(/#authGate \.visual-copy \.auth-mark\s*\{([^}]*)\}/)?.[1] || "";
const curveStyles = html.match(/#authGate \.auth-visual:before\s*\{([^}]*)\}/)?.[1] || "";
if (!heroStyles.includes("width:min(100%,440px)") || !heroStyles.includes("height:auto") ||
    !curveStyles.includes("border-radius:50%") || !curveStyles.includes("display:block!important")) {
  throw new Error("The 3D login hero artwork and curved divider must be visible and responsive.");
}
if (!html.includes("id=\"farhangian-final-visual-identity-2027\"")) {
  throw new Error("The approved cream/green login visual identity overrides are missing.");
}
if (!html.includes("function setRolePanelVisibility(id,visible)") ||
    !html.includes('setRolePanelVisibility("presidentDashboard",role==="president")') ||
    !html.includes('setRolePanelVisibility("employeeDashboard",role==="employee")') ||
    !html.includes('setRolePanelVisibility("presidentMissionArea",role==="president")') ||
    !html.includes('setRolePanelVisibility("employeeMissionArea",role==="employee")') ||
    !html.includes('id="employeePanelCard"') || !html.includes('id="presidentPanelCard"') ||
    !html.includes('setRolePanelVisibility("employeePanelCard",role==="employee")') ||
    !html.includes('setRolePanelVisibility("presidentPanelCard",role==="president")')) {
  throw new Error("President and employee panels must be explicitly isolated by authenticated role.");
}
if (!server.includes("const hash=await argon2.hash(nationalId") ||
    !server.includes("const initialHash=await argon2.hash(nationalId") ||
    !server.includes("must_change_password,created_by") ||
    !server.includes("شماره تماس و واحد سازمانی اختیاری هستند")) {
  throw new Error("Employee onboarding must use national ID only as a one-time initial password and force a private password change; phone and unit remain optional.");
}
if (server.includes('app.get("/icon.svg"')) {
  throw new Error("The server must not expose a missing icon.svg asset route.");
}

const sectionIds = new Set([...html.matchAll(/<section\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]));
const policyStart = html.indexOf("const PAGE_ROLE_ACCESS=Object.freeze({");
const policyEnd = html.indexOf("});", policyStart);
if (policyStart < 0 || policyEnd < 0) throw new Error("Role-specific page access policy is missing.");
const policyText = html.slice(policyStart, policyEnd);
const rolePolicies = new Map([...policyText.matchAll(/(?:^|[,\n])\s*"?([\w-]+)"?\s*:\s*\[([^\]]+)\]/g)].map((match) => [
  match[1],
  [...match[2].matchAll(/"(president|employee)"/g)].map((role) => role[1])
]));
for (const id of sectionIds) {
  if (!rolePolicies.has(id)) throw new Error(`Page "${id}" has no explicit role policy.`);
}
const navItems = [...html.matchAll(/<button\b[^>]*data-page="([^"]+)"[^>]*data-roles="([^"]+)"/g)];
for (const item of navItems) {
  const page = item[1];
  const declaredRoles = item[2].split(",").map((role) => role.trim());
  if (!sectionIds.has(page)) throw new Error(`Navigation item "${page}" points to a missing page.`);
  if (!rolePolicies.has(page) || declaredRoles.some((role) => !rolePolicies.get(page).includes(role))) {
    throw new Error(`Navigation item "${page}" does not match its page role policy.`);
  }
}
const onboardingPages = [...html.matchAll(/page:"([^"]+)"/g)].map((match) => match[1]);
for (const page of onboardingPages) {
  if (!sectionIds.has(page) || !rolePolicies.has(page)) throw new Error(`Onboarding points to missing or unauthorized page "${page}".`);
}
const backdropStyle = html.match(/\.tour-backdrop\{([^}]*)\}/)?.[1] || "";
const tourCardStyle = html.match(/\.tour-card\{([^}]*)\}/)?.[1] || "";
if (!backdropStyle.includes("pointer-events:none") || !tourCardStyle.includes("pointer-events:auto")) {
  throw new Error("The onboarding overlay must not block the main navigation.");
}

const localStorageCalls = [...html.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(([^)]*)\)/g)];
const allowedLocalStorageKeys = new Set(["key", '"onboarding_seen_"+currentUser.id']);
if (localStorageCalls.some((match) => !allowedLocalStorageKeys.has(match[1].split(",")[0].trim()))) {
  throw new Error("Chat, missions and personal records must not be stored only in the browser.");
}
if (html.includes("media.canva.com")) {
  throw new Error("Brand assets must be served from stable local files, not expiring Canva URLs.");
}
if (!server.includes('req.session.save(err=>') || !server.includes('ADMIN_INITIAL_PASSWORD') || !server.includes('crypto.randomBytes(48)') || !server.includes('app.get("/health/auth"') ||
    !server.includes('app.post("/api/attachments"') || !server.includes('app.get("/api/attachments/:id/preview"') || !server.includes('scanAttachmentWithClamAV') || !server.includes('INSTREAM\\0') ||
    !server.includes('mammoth.convertToHtml') || !server.includes('ExcelJS.Workbook') || !server.includes('excelCellStyle(cell)') ||
    !server.includes('Account self-check:') || !server.includes('50*1024*1024') || !server.includes('350*1024*1024') || !server.includes('app.get("/api/exports/"+kind+".xlsx"') ||
    !server.includes('app.get("/api/exports/"+kind+"/print"') || !server.includes('app.get("/api/dashboard/summary"') || !server.includes('app.get("/api/messages/unread-count"') || !server.includes('app.post("/api/missions/:id/submit"') ||
    !server.includes('app.get("/api/archive",auth,president') || !server.includes('app.get("/api/google/connect",auth') || !server.includes('app.post("/api/password-reset/request"') || !server.includes('app.post("/api/password-reset/confirm"') || !server.includes('app.get("/api/search",auth,president') || !server.includes('app.get("/auth/google/callback"') || !server.includes('app.get("/archive.js"') || !server.includes('app.get("/outputs.js"') || !server.includes('missionOutputs=rows') || !server.includes('a.mission_id=?') ||
    !server.includes('app.post("/api/users/:id/status"') || !server.includes('app.post("/api/users/:id/reset-password"') || !packageJson.dependencies.mammoth || !packageJson.dependencies["sanitize-html"]) {
  throw new Error("CSRF session persistence or secure account provisioning is missing.");
}
if (html.includes("نسخه اصلی") || html.includes("گفت‌وگوی نمونه") || html.includes("مریم احمدی") || html.includes("علی رضایی") || html.includes("سارا محمدی") || html.includes("رضا کریمی")) {
  throw new Error("Demo-only employee and chat sample data must not ship.");
}
if (html.includes("demoNationalIds") ||
    !html.includes('id="empNationalId"') ||
    !server.includes("national_id_ciphertext") ||
    !server.includes("national_id_hmac") ||
    !server.includes("encryptPii(nationalId)")) {
  throw new Error("Employee national IDs must be collected only for the approved onboarding flow and stored encrypted with a duplicate-detection HMAC.");
}
execFileSync("bash", ["-n", path.join(root, "backup.sh")]);
execFileSync("bash", ["-n", path.join(root, "restore.sh")]);
if (!backupScript.includes("openssl enc -aes-256-cbc") || !backupScript.includes("HMAC") && !backupScript.includes("hmac") || !restoreScript.includes("Backup HMAC verification failed")) {
  throw new Error("Encrypted backup/restore scripts are incomplete.");
}
if (manifest.display !== "standalone" || manifest.lang !== "fa" || manifest.dir !== "rtl") {
  throw new Error("PWA manifest metadata is incomplete.");
}
if (!worker.includes("CACHE_NAME") || !worker.includes("caches.match")) {
  throw new Error("Offline service worker behavior is missing.");
}
const script = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join("\n");
execFileSync(process.execPath, ["--check", path.join(root, "archive.js")], { stdio: "inherit" });
execFileSync(process.execPath, ["--check", path.join(root, "outputs.js")], { stdio: "inherit" });
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "farhangian-demo-"));
const tempFile = path.join(tempDir, "inline.js");
try {
  fs.writeFileSync(tempFile, script);
  execFileSync(process.execPath, ["--check", tempFile], { stdio: "inherit" });
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
console.log("Demo validation passed: RTL UI, two role views, privacy guard, PWA metadata, offline worker and JavaScript syntax.");
