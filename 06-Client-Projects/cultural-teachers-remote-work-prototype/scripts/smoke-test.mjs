const base = (process.env.SMOKE_BASE_URL || "https://farhangian-remote-work-api-staging.up.railway.app").replace(/\/$/, "");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function request(path, options) {
  return fetch(base + path, { redirect: "manual", ...options });
}
let health;
for (let attempt = 1; attempt <= 30; attempt++) {
  try {
    health = await request("/health");
    if (health.status === 200) break;
  } catch {}
  if (attempt === 30) throw new Error("Staging health endpoint did not become ready.");
  await sleep(5000);
}
const healthBody = await health.json();
if (healthBody.ok !== true || healthBody.database !== "connected") throw new Error("Health endpoint did not confirm database connectivity.");
console.log("PASS health + database");

const authHealth = await request("/health/auth");
if (authHealth.status !== 200 || (await authHealth.json()).ok !== true) throw new Error("Auth health check failed.");
console.log("PASS auth health");

const me = await request("/api/me");
const meBody = await me.json();
if (me.status !== 200 || meBody.user !== null) throw new Error("Anonymous session boundary check failed.");
console.log("PASS anonymous session");

const users = await request("/api/users");
if (users.status !== 401) throw new Error("Employee API was not denied to anonymous visitor.");
console.log("PASS protected employee API");

const csrfResponse = await request("/api/csrf");
const csrfBody = await csrfResponse.json();
const setCookies = typeof csrfResponse.headers.getSetCookie === "function"
  ? csrfResponse.headers.getSetCookie()
  : [csrfResponse.headers.get("set-cookie") || ""];
const cookie = setCookies.map(value => value.split(";")[0]).filter(Boolean).join("; ");
if (csrfResponse.status !== 200 || !csrfBody.token || !cookie) throw new Error("CSRF session token was not issued.");
const csrfRejected = await request("/api/password-reset/request", {
  method: "POST",
  headers: { "Content-Type": "application/json", "Cookie": cookie, "X-CSRF-Token": "invalid-token" },
  body: JSON.stringify({ email: "smoke-test-invalid@example.invalid" })
});
const csrfBodyRejected = await csrfRejected.json();
if (csrfRejected.status !== 403 || csrfBodyRejected.code !== "CSRF_INVALID") throw new Error("Invalid CSRF token was not rejected.");
console.log("PASS CSRF rejection");

console.log("Staging smoke test passed.");
