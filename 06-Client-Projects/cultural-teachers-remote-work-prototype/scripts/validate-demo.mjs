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
  'id="employeePasswordForm"',
  'data-jalali-date',
  'function jalaliToGregorian',
  'setInterval(pollRealtime,5000)',
  'navigator.serviceWorker.register("./sw.js")',
  'id="authGate"',
  'id="loginForm"',
  'id="reportForm"',
  'id="bulkUsersFile"',
  'async function importEmployees()',
  'async function loadReports()',
  'async function loadDashboard()',
  'id="reportTotalRequests"',
  'id="myPendingCount"',
  'function apiPost(url,data)',
  'src="./icon.svg"',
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
  'async function loadAttachmentReports()',
  'async function loadApiMissions()',
  'تعیین رمز موقت',
  '/api/exports/reports.xlsx',
  '/api/exports/requests.xlsx'
];
for (const item of required) {
  if (!html.includes(item)) throw new Error(`Missing required UI feature: ${item}`);
}
const localStorageCalls = [...html.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(([^)]*)\)/g)];
const allowedLocalStorageKeys = new Set(["key", '"onboarding_seen_"+currentUser.id']);
if (localStorageCalls.some((match) => !allowedLocalStorageKeys.has(match[1].split(",")[0].trim()))) {
  throw new Error("Chat, missions and personal records must not be stored only in the browser.");
}
if (html.includes("media.canva.com")) {
  throw new Error("Brand assets must be served from stable local files, not expiring Canva URLs.");
}
if (!server.includes('req.session.save(err=>') || !server.includes('ADMIN_INITIAL_PASSWORD') || !server.includes('crypto.randomBytes(18)') || !server.includes('app.get("/health/auth"') ||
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
if (html.includes("empNational") || html.includes("demoNationalIds")) {
  throw new Error("Demo must not collect or retain national ID values.");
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
