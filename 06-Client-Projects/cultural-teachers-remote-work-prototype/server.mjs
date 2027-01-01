import express from "express";
import helmet from "helmet";
import session from "express-session";
import MySQLStoreFactory from "express-mysql-session";
import mysql from "mysql2/promise";
import argon2 from "argon2";
import { rateLimit } from "express-rate-limit";
import crypto from "node:crypto";
import multer from "multer";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import sanitizeHtml from "sanitize-html";
import { deflateRawSync } from "node:zlib";
import net from "node:net";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Small UTF-8 ZIP writer for monthly employee archives.
function zipCrc32(buffer){let crc=0xffffffff;for(const byte of buffer){crc^=byte;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function makeZip(entries){
  const local=[],central=[];let offset=0;const now=new Date(),dosTime=(now.getHours()<<11)|(now.getMinutes()<<5)|(Math.floor(now.getSeconds()/2)),dosDate=((Math.max(1980,now.getFullYear())-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  for(const entry of entries){
    const name=Buffer.from(entry.name.replace(/\\/g,"/"),"utf8"),raw=Buffer.isBuffer(entry.data)?entry.data:Buffer.from(String(entry.data??""),"utf8"),compressed=deflateRawSync(raw),crc=zipCrc32(raw);
    if(name.length>65535||raw.length>0xffffffff||compressed.length>0xffffffff)throw new Error("یکی از فایل‌ها برای آرشیو بیش از حد بزرگ است.");
    const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(0x0800,6);lh.writeUInt16LE(8,8);lh.writeUInt16LE(dosTime,10);lh.writeUInt16LE(dosDate,12);lh.writeUInt32LE(crc,14);lh.writeUInt32LE(compressed.length,18);lh.writeUInt32LE(raw.length,22);lh.writeUInt16LE(name.length,26);lh.writeUInt16LE(0,28);
    local.push(lh,name,compressed);
    const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(0x0800,8);ch.writeUInt16LE(8,10);ch.writeUInt16LE(dosTime,12);ch.writeUInt16LE(dosDate,14);ch.writeUInt32LE(crc,16);ch.writeUInt32LE(compressed.length,20);ch.writeUInt32LE(raw.length,24);ch.writeUInt16LE(name.length,28);ch.writeUInt16LE(0,30);ch.writeUInt16LE(0,32);ch.writeUInt16LE(0,34);ch.writeUInt16LE(0,36);ch.writeUInt32LE(0,38);ch.writeUInt32LE(offset,42);
    central.push(ch,name);offset+=lh.length+name.length+compressed.length;
  }
  const centralSize=central.reduce((n,b)=>n+b.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(0,4);end.writeUInt16LE(0,6);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);end.writeUInt16LE(0,20);
  return Buffer.concat([...local,...central,end]);
}
function archiveSafeName(value){return String(value||"").replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").replace(/[. ]+$/g,"").trim().slice(0,120)||"بدون عنوان";}

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 }, fileFilter: (_req,file,cb) => cb(null, /\.xlsx$/i.test(file.originalname)) });
const attachmentUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (_req,file,cb) => cb(null, /\.(pdf|png|jpe?g|webp|xlsx|docx)$/i.test(file.originalname)) });
const port = Number(process.env.PORT || 3000);
const required = ["MYSQLHOST","MYSQLUSER","MYSQLPASSWORD","MYSQLDATABASE"];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
const isProduction = process.env.NODE_ENV === "production";
const configuredSessionSecret = String(process.env.SESSION_SECRET || "");
const configuredCsrfSecret = String(process.env.CSRF_SECRET || "");
if (isProduction && !configuredSessionSecret) throw new Error("SESSION_SECRET is required in production; do not use an ephemeral session secret.");
if (isProduction && !configuredCsrfSecret) throw new Error("CSRF_SECRET is required in production; do not use an ephemeral CSRF secret.");
if (isProduction && !/^[0-9a-f]{64}$/i.test(process.env.PII_ENCRYPTION_KEY || "")) throw new Error("PII_ENCRYPTION_KEY must be a 32-byte hex secret in production.");
const mysqlSsl = process.env.MYSQL_SSL === "false" ? undefined : {
  minVersion: "TLSv1.2",
  rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false",
  ...(process.env.MYSQL_SSL_CA ? { ca: await fs.readFile(process.env.MYSQL_SSL_CA) } : {})
};

const db = mysql.createPool({
  host: process.env.MYSQLHOST, port: Number(process.env.MYSQLPORT || 3306),
  user: process.env.MYSQLUSER, password: process.env.MYSQLPASSWORD,
  database: process.env.MYSQLDATABASE, waitForConnections: true,
  connectionLimit: 10, queueLimit: 0, charset: "utf8mb4", ssl: mysqlSsl,
  allowPublicKeyRetrieval: process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL === "true"
});
const MySQLStore = MySQLStoreFactory(session);
const sessionStore = new MySQLStore({
  host: process.env.MYSQLHOST, port: Number(process.env.MYSQLPORT || 3306),
  user: process.env.MYSQLUSER, password: process.env.MYSQLPASSWORD,
  database: process.env.MYSQLDATABASE, ssl: mysqlSsl,
  allowPublicKeyRetrieval: process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL === "true", clearExpired: true,
  checkExpirationInterval: 15 * 60 * 1000, expiration: 8 * 60 * 60 * 1000
});
const cookieSecure = process.env.COOKIE_SECURE === "true" || (process.env.COOKIE_SECURE !== "false" && process.env.NODE_ENV === "production");
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: "256kb" }));
app.use(session({
  name: "farhangian.sid", secret: configuredSessionSecret || crypto.randomBytes(48).toString("hex"),
  store: sessionStore, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, secure: cookieSecure, sameSite: "lax", maxAge: 8 * 60 * 60 * 1000 }
}));
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const passwordResetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 4, standardHeaders: true, legacyHeaders: false });
const csrfSecret = configuredCsrfSecret || crypto.randomBytes(32).toString("hex");
function csrfToken(sid) { return crypto.createHmac("sha256", csrfSecret).update(sid).digest("hex"); }
function encryptPii(value) {
  const keyHex=process.env.PII_ENCRYPTION_KEY||"";
  if(!/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error("PII_ENCRYPTION_KEY must be a 32-byte hex secret.");
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",Buffer.from(keyHex,"hex"),iv);
  const encrypted=Buffer.concat([cipher.update(String(value),"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
}
function decryptPii(value) {
  if(!value)return null;
  const keyHex=process.env.PII_ENCRYPTION_KEY||"";
  if(!/^[0-9a-f]{64}$/i.test(keyHex)) return null;
  const data=Buffer.from(value);if(data.length<29)return null;
  const iv=data.subarray(0,12),tag=data.subarray(12,28),body=data.subarray(28);
  const decipher=crypto.createDecipheriv("aes-256-gcm",Buffer.from(keyHex,"hex"),iv);decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body),decipher.final()]).toString("utf8");
}
function requireCsrf(req,res,next) {
  const supplied = req.get("x-csrf-token") || "";
  const expected = csrfToken(req.sessionID);
  const a = Buffer.from(supplied), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return res.status(403).json({error:"نشست امنیتی منقضی شده است؛ درخواست را دوباره ارسال کنید.",code:"CSRF_INVALID"});
  next();
}
function auth(req,res,next) { if (!req.session.user) return res.status(401).json({error:"ابتدا وارد سامانه شوید."}); if(req.session.user.mustChangePassword && !["/api/change-password","/api/logout"].includes(req.path)) return res.status(403).json({error:"برای ادامه، ابتدا رمز موقت خود را تغییر دهید."}); next(); }
function president(req,res,next) { if (req.session.user?.role !== "president") return res.status(403).json({error:"این عملیات فقط برای رئیس دانشگاه مجاز است."}); next(); }
function safeUser(u) { return {id:u.id,username:u.username,role:u.role,firstName:u.first_name,lastName:u.last_name,unitId:u.unit_id,jobTitle:u.job_title,mustChangePassword:!!u.must_change_password}; }
async function audit(actor,action,type,id,details={}) {
  await db.execute("INSERT INTO audit_logs (actor_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?)",[actor||null,action,type,id||null,JSON.stringify(details)]);
}
async function migrate() {
  const schema = await fs.readFile(path.join(__dirname,"database","schema.mysql.sql"),"utf8");
  const conn = await db.getConnection();
  try {
    // Strip comment lines before splitting: SQL comments may themselves contain semicolons.
    const schemaSql = schema.split(/\r?\n/).filter(line => !line.trim().startsWith("--")).join("\n");
    const statements = schemaSql.split(";").map(sql => sql.trim()).filter(Boolean);
    for (const sql of statements) await conn.query(sql);
    const [blobColumn]=await conn.query("SHOW COLUMNS FROM file_attachments LIKE 'file_data'");
    if(!blobColumn.length) await conn.query("ALTER TABLE file_attachments ADD COLUMN file_data LONGBLOB NULL");
    await conn.query("ALTER TABLE file_attachments MODIFY scan_status ENUM('pending','validated','clean','blocked','failed') NOT NULL DEFAULT 'pending'");
    const [dobColumn]=await conn.query("SHOW COLUMNS FROM users LIKE 'date_of_birth_ciphertext'");
    if(!dobColumn.length) await conn.query("ALTER TABLE users ADD COLUMN date_of_birth_ciphertext VARBINARY(512) NULL");
    const [missionFileColumn]=await conn.query("SHOW COLUMNS FROM file_attachments LIKE 'mission_id'");
    if(!missionFileColumn.length) await conn.query("ALTER TABLE file_attachments ADD COLUMN mission_id BIGINT UNSIGNED NULL, ADD KEY ix_attachments_mission (mission_id), ADD CONSTRAINT fk_attachments_mission FOREIGN KEY (mission_id) REFERENCES work_missions(id) ON DELETE CASCADE");
    const [employeeSeenColumn]=await conn.query("SHOW COLUMNS FROM mission_assignments LIKE 'employee_seen_at'");
    if(!employeeSeenColumn.length) await conn.query("ALTER TABLE mission_assignments ADD COLUMN employee_seen_at DATETIME NULL");
    const [presidentSeenColumn]=await conn.query("SHOW COLUMNS FROM mission_assignments LIKE 'president_seen_at'");
    if(!presidentSeenColumn.length) await conn.query("ALTER TABLE mission_assignments ADD COLUMN president_seen_at DATETIME NULL");
    const [requestSeenColumn]=await conn.query("SHOW COLUMNS FROM remote_work_requests LIKE 'president_seen_at'");
    if(!requestSeenColumn.length) await conn.query("ALTER TABLE remote_work_requests ADD COLUMN president_seen_at DATETIME NULL");
    await conn.query("ALTER TABLE work_reports MODIFY status ENUM('submitted','under_review','accepted','rejected','revision_requested') NOT NULL DEFAULT 'submitted'");
    const [marvaridConfirmedColumn]=await conn.query("SHOW COLUMNS FROM remote_work_requests LIKE 'marvarid_confirmed_at'");
    if(!marvaridConfirmedColumn.length) await conn.query("ALTER TABLE remote_work_requests ADD COLUMN marvarid_confirmed_at DATETIME NULL, ADD COLUMN marvarid_reference VARCHAR(120) NULL");
    const [googleRefreshColumn]=await conn.query("SHOW COLUMNS FROM user_google_accounts LIKE 'refresh_token_ciphertext'");
    if(!googleRefreshColumn.length) await conn.query("ALTER TABLE user_google_accounts ADD COLUMN refresh_token_ciphertext VARBINARY(2048) NULL, ADD COLUMN granted_scopes VARCHAR(1000) NULL");
    await conn.query("CREATE TABLE IF NOT EXISTS password_reset_codes (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,user_id BIGINT UNSIGNED NOT NULL,code_hash BINARY(32) NOT NULL,expires_at DATETIME NOT NULL,attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY (id),KEY ix_password_reset_user_expiry (user_id,expires_at),CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    const [presidents]=await conn.execute("SELECT id FROM users WHERE role='president' ORDER BY id LIMIT 1");
    if(!presidents.length){
      const adminUsername=String(process.env.ADMIN_USERNAME||"president-admin").trim();
      const adminPassword=String(process.env.ADMIN_INITIAL_PASSWORD||"");
      const weakFirstLoginAllowed=process.env.ALLOW_WEAK_INITIAL_PASSWORD==="true"&&adminUsername==="1234"&&adminPassword==="000000";
      if(!/^[A-Za-z0-9_-]{4,80}$/.test(adminUsername)||(!weakFirstLoginAllowed&&(adminPassword.length<12||adminPassword.length>256)))throw new Error("Set a strong ADMIN_INITIAL_PASSWORD (at least 12 characters), or explicitly allow the agreed one-time 1234/000000 first login.");
      const passwordHash=await argon2.hash(adminPassword,{type:argon2.argon2id});
      await conn.execute("INSERT INTO users (username,password_hash,role,first_name,last_name,account_status,must_change_password) VALUES (?,?, 'president',?,?, 'active',1)",[adminUsername,passwordHash,"رئیس","دانشگاه"]);
    }
    await conn.query("CREATE TABLE IF NOT EXISTS app_settings (setting_key VARCHAR(120) NOT NULL PRIMARY KEY, setting_value VARCHAR(255) NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    // One-time staging president bootstrap. The temporary password is supplied only
    // through Railway variables, hashed immediately, and the migration marker prevents
    // it from ever being reapplied on later restarts or deployments.
    const bootstrapVersion=String(process.env.PRESIDENT_BOOTSTRAP_VERSION||"").trim();
    const bootstrapUsername=String(process.env.PRESIDENT_BOOTSTRAP_USERNAME||"").trim();
    const bootstrapPassword=String(process.env.PRESIDENT_BOOTSTRAP_PASSWORD||"");
    if(bootstrapVersion){
      const [bootstrapMarkers]=await conn.execute("SELECT setting_value FROM app_settings WHERE setting_key='president_bootstrap_version' LIMIT 1");
      if(!bootstrapMarkers.length||bootstrapMarkers[0].setting_value!==bootstrapVersion){
        const weakPresidentBootstrapAllowed=process.env.ALLOW_WEAK_PRESIDENT_BOOTSTRAP==="true"&&bootstrapUsername==="yazdan"&&bootstrapPassword==="0000";
        if(!/^[A-Za-z0-9_-]{4,80}$/.test(bootstrapUsername)||(!weakPresidentBootstrapAllowed&&(bootstrapPassword.length<16||bootstrapPassword.length>256)))throw new Error("Invalid one-time president bootstrap configuration; use a strong temporary password.");
        const [targetPresidents]=await conn.execute("SELECT id FROM users WHERE role='president' ORDER BY id LIMIT 1");
        if(!targetPresidents.length)throw new Error("Cannot bootstrap: president account is missing.");
        const [usernameConflicts]=await conn.execute("SELECT id FROM users WHERE username=? AND id<>? LIMIT 1",[bootstrapUsername,targetPresidents[0].id]);
        if(usernameConflicts.length)throw new Error("Cannot bootstrap: requested president username is already in use.");
        const bootstrapHash=await argon2.hash(bootstrapPassword,{type:argon2.argon2id});
        await conn.execute("UPDATE users SET username=?,password_hash=?,must_change_password=1,account_status='active',failed_login_count=0,locked_until=NULL WHERE id=?",[bootstrapUsername,bootstrapHash,targetPresidents[0].id]);
        await conn.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('president_bootstrap_version',?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)",[bootstrapVersion]);
        console.log("One-time president bootstrap completed; password change is required.");
      }
    }
    const hardeningVersion="no-default-demo-passwords-v1";
    const [hardeningMarkers]=await conn.execute("SELECT setting_value FROM app_settings WHERE setting_key='demo_password_hardening' LIMIT 1");
    if(!hardeningMarkers.length||hardeningMarkers[0].setting_value!==hardeningVersion){
      const [legacyDemoUsers]=await conn.execute("SELECT id FROM users WHERE username IN ('EMP1001','EMP1002','EMP1003','EMP1004') AND created_by IS NULL");
      for(const employee of legacyDemoUsers){
        const oneTimeRandomPassword=crypto.randomBytes(48).toString("base64url");
        const passwordHash=await argon2.hash(oneTimeRandomPassword,{type:argon2.argon2id});
        await conn.execute("UPDATE users SET password_hash=?,must_change_password=1,failed_login_count=0,locked_until=NULL WHERE id=?",[passwordHash,employee.id]);
      }
      await conn.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('demo_password_hardening',?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)",[hardeningVersion]);
    }
    // Explicit one-time cleanup of disposable staging data only.
    // The president login and schema are retained; all employee/demo content is removed.
    if(process.env.STAGING_PURGE_TEST_DATA_ONCE==="true"){
      if(process.env.RAILWAY_ENVIRONMENT_NAME!=="staging")throw new Error("Staging data purge is blocked outside the staging environment.");
      const purgeVersion="staging-test-data-purged-v1";
      const [purgeMarkers]=await conn.execute("SELECT setting_value FROM app_settings WHERE setting_key='staging_test_data_purged' LIMIT 1");
      if(!purgeMarkers.length||purgeMarkers[0].setting_value!==purgeVersion){
        const [presidentCount]=await conn.execute("SELECT COUNT(*) AS n FROM users WHERE role='president'");
        if(Number(presidentCount[0]?.n||0)!==1)throw new Error("Staging purge stopped: exactly one president account must exist.");
        await conn.beginTransaction();
        try{
          await conn.execute("DELETE FROM file_attachments");
          await conn.execute("DELETE FROM work_reports");
          await conn.execute("DELETE FROM remote_work_requests");
          await conn.execute("DELETE FROM mission_assignments");
          await conn.execute("DELETE FROM work_missions");
          await conn.execute("DELETE FROM private_messages");
          await conn.execute("DELETE FROM auth_sessions");
          await conn.execute("DELETE FROM password_reset_codes");
          await conn.execute("DELETE FROM user_google_accounts");
          await conn.execute("DELETE FROM audit_logs");
          await conn.execute("DELETE FROM users WHERE role='employee'");
          await conn.execute("UPDATE users SET unit_id=NULL");
          await conn.execute("DELETE FROM organizational_units");
          await conn.execute("DELETE FROM sessions");
          await conn.execute("DELETE FROM app_settings WHERE setting_key NOT IN ('president_bootstrap_version','demo_password_hardening')");
          await conn.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('staging_test_data_purged',?)",[purgeVersion]);
          await conn.commit();
        }catch(error){await conn.rollback();throw error;}
        console.log("One-time staging cleanup completed: employee accounts, missions, requests, reports, files, messages and test logs removed; president retained.");
      }
    }
    const [presidentRows]=await conn.execute("SELECT password_hash,account_status,locked_until FROM users WHERE role='president' ORDER BY id LIMIT 1");
    const [employeeCountRows]=await conn.execute("SELECT COUNT(*) AS n FROM users WHERE role='employee' AND account_status='active'");
    const presidentReady=presidentRows.length===1&&!!presidentRows[0].password_hash&&presidentRows[0].account_status==="active"&&(!presidentRows[0].locked_until||new Date(presidentRows[0].locked_until)<=new Date());
    console.log("Account self-check:",JSON.stringify({presidentReady,activeEmployeeCount:Number(employeeCountRows[0].n)}));
    } finally { conn.release(); }
}
app.get("/health",async(_req,res)=>{try{await db.query("SELECT 1");res.json({ok:true,service:"farhangian-remote-work",database:"connected"});}catch{res.status(503).json({ok:false,database:"unavailable"});}});
app.get("/health/auth",async(_req,res)=>{try{await db.query("SELECT 1");res.set("Cache-Control","no-store").json({ok:true});}catch{res.status(503).json({ok:false});}}); app.get("/api/csrf",(req,res,next)=>{
  // saveUninitialized=false requires a real session write before issuing a token;
  // otherwise the browser receives a token for a session ID it never stores.
  req.session.csrfReady=true;
  req.session.save(err=>{
    if(err)return next(err);
    res.set("Cache-Control","no-store");
    res.json({token:csrfToken(req.sessionID)});
  });
});
app.get("/api/me",(req,res)=>res.json({user:req.session.user||null}));
async function sendGmailMessage(userId,to,subject,plainText){
  const [rows]=await db.execute("SELECT email,refresh_token_ciphertext,status FROM user_google_accounts WHERE user_id=? AND status='connected' LIMIT 1",[userId]);
  const account=rows[0];
  if(!account?.refresh_token_ciphertext)throw Object.assign(new Error("حساب Gmail برای بازیابی رمز متصل نشده است."),{status:409});
  const refreshToken=decryptPii(account.refresh_token_ciphertext);
  if(!refreshToken)throw Object.assign(new Error("کلید رمزنگاری اتصال Gmail روی سرور تنظیم نشده است."),{status:503});
  const clientId=process.env.GOOGLE_CLIENT_ID||"",clientSecret=process.env.GOOGLE_CLIENT_SECRET||"";
  const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:"refresh_token"})});
  const tokenData=await tokenResponse.json();
  if(!tokenResponse.ok||!tokenData.access_token)throw Object.assign(new Error("تمدید مجوز Gmail ناموفق بود؛ اتصال گوگل را دوباره برقرار کنید."),{status:503});
  const encodedSubject=Buffer.from(subject,"utf8").toString("base64");
  const rawMessage=["To: "+String(to).replace(/[\r\n]/g,""),"From: "+String(account.email).replace(/[\r\n]/g,""),"Subject: =?UTF-8?B?"+encodedSubject+"?=","MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",Buffer.from(plainText,"utf8").toString("base64")].join("\r\n");
  const raw=Buffer.from(rawMessage,"utf8").toString("base64url");
  const response=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{method:"POST",headers:{Authorization:"Bearer "+tokenData.access_token,"Content-Type":"application/json"},body:JSON.stringify({raw})});
  if(!response.ok){const details=await response.text();console.error("Gmail API send failed:",response.status,details.slice(0,400));throw Object.assign(new Error("ارسال ایمیل از Gmail انجام نشد؛ مجوز ارسال ایمیل را دوباره تأیید کنید."),{status:503});}
}
function passwordResetHash(userId,code){const key=Buffer.from(process.env.PII_ENCRYPTION_KEY||"","hex");if(key.length!==32)throw new Error("PII_ENCRYPTION_KEY must be configured.");return crypto.createHmac("sha256",key).update("farhangian-password-reset:"+userId+":"+code).digest();}
app.get("/api/google/status",auth,async(req,res)=>{
  if(req.session.user.role!=="president")return res.status(403).json({error:"اتصال ایمیل بازیابی فقط برای رئیس دانشگاه فعال است."});
  const configured=!!(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_REDIRECT_URI&&/^[0-9a-f]{64}$/i.test(process.env.PII_ENCRYPTION_KEY||""));
  const [rows]=await db.execute("SELECT email,display_name,connected_at,granted_scopes,refresh_token_ciphertext FROM user_google_accounts WHERE user_id=? AND status='connected' LIMIT 1",[req.session.user.id]);
  const account=rows[0]?{email:rows[0].email,displayName:rows[0].display_name,connectedAt:rows[0].connected_at,readyForPasswordReset:!!rows[0].refresh_token_ciphertext&&String(rows[0].granted_scopes||"").includes("https://www.googleapis.com/auth/gmail.send")}:null;
  res.set("Cache-Control","no-store").json({configured,account,scopes:["openid","email","profile","https://www.googleapis.com/auth/gmail.send"]});
});
app.get("/api/google/connect",auth,async(req,res,next)=>{
  if(req.session.user.role!=="president")return res.status(403).json({error:"اتصال ایمیل بازیابی فقط برای رئیس دانشگاه فعال است."});
  const clientId=process.env.GOOGLE_CLIENT_ID||"",clientSecret=process.env.GOOGLE_CLIENT_SECRET||"",redirectUri=process.env.GOOGLE_REDIRECT_URI||"";
  if(!clientId||!clientSecret||!redirectUri||!/^[0-9a-f]{64}$/i.test(process.env.PII_ENCRYPTION_KEY||""))return res.status(503).json({error:"اتصال Gmail آماده نیست؛ تنظیمات OAuth و کلید رمزنگاری باید در متغیرهای امن سرور ثبت شوند."});
  let redirect;try{redirect=new URL(redirectUri);}catch{return res.status(503).json({error:"آدرس بازگشت گوگل در سرور معتبر نیست."});}
  if(redirect.protocol!=="https:"&&redirect.hostname!=="localhost")return res.status(503).json({error:"آدرس بازگشت گوگل باید HTTPS باشد."});
  const state=crypto.randomBytes(32).toString("base64url"),verifier=crypto.randomBytes(48).toString("base64url"),nonce=crypto.randomBytes(32).toString("base64url");
  const challenge=crypto.createHash("sha256").update(verifier).digest("base64url");
  req.session.googleOAuthState=state;req.session.googleOAuthNonce=nonce;req.session.googleCodeVerifier=verifier;req.session.googleOAuthStartedAt=Date.now();
  req.session.save(err=>{if(err)return next(err);const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id",clientId);url.searchParams.set("redirect_uri",redirectUri);url.searchParams.set("response_type","code");
    url.searchParams.set("scope","openid email profile https://www.googleapis.com/auth/gmail.send");
    url.searchParams.set("state",state);url.searchParams.set("nonce",nonce);url.searchParams.set("code_challenge",challenge);url.searchParams.set("code_challenge_method","S256");
    url.searchParams.set("prompt","consent select_account");url.searchParams.set("include_granted_scopes","true");url.searchParams.set("access_type","offline");res.redirect(302,url.toString());});
});
app.get("/auth/google/callback",async(req,res)=>{
  const fail=()=>res.redirect(303,"/?google=error");if(req.query.error)return fail();
  const expected=String(req.session?.googleOAuthState||""),supplied=String(req.query.state||""),verifier=String(req.session?.googleCodeVerifier||""),expectedNonce=String(req.session?.googleOAuthNonce||""),started=Number(req.session?.googleOAuthStartedAt||0);
  delete req.session.googleOAuthState;delete req.session.googleOAuthNonce;delete req.session.googleCodeVerifier;delete req.session.googleOAuthStartedAt;
  if(!req.session?.user||req.session.user.role!=="president"||!expected||!supplied||expected.length!==supplied.length||!crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(supplied))||!expectedNonce||!verifier||!started||Date.now()-started>10*60*1000)return fail();
  const code=String(req.query.code||"");if(!code)return fail();
  const clientId=process.env.GOOGLE_CLIENT_ID||"",clientSecret=process.env.GOOGLE_CLIENT_SECRET||"",redirectUri=process.env.GOOGLE_REDIRECT_URI||"";
  try{
    const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,grant_type:"authorization_code",code_verifier:verifier})});
    const tokenData=await tokenResponse.json(),requiredScope="https://www.googleapis.com/auth/gmail.send";
    if(!tokenResponse.ok||!tokenData.id_token||!tokenData.refresh_token||!String(tokenData.scope||"").split(" ").includes(requiredScope))throw new Error("Gmail send permission or offline refresh token was not granted.");
    const verifyUrl=new URL("https://oauth2.googleapis.com/tokeninfo");verifyUrl.searchParams.set("id_token",tokenData.id_token);const verifyResponse=await fetch(verifyUrl),identity=await verifyResponse.json();
    if(!verifyResponse.ok||identity.aud!==clientId||!["accounts.google.com","https://accounts.google.com"].includes(identity.iss)||Number(identity.exp)*1000<=Date.now()||identity.nonce!==expectedNonce||identity.email_verified!=="true"||!identity.sub||!identity.email)throw new Error("Google identity validation failed");
    const refreshCipher=encryptPii(tokenData.refresh_token);
    await db.execute("INSERT INTO user_google_accounts (user_id,google_sub,email,display_name,status,connected_at,refresh_token_ciphertext,granted_scopes) VALUES (?,?,?,?, 'connected',NOW(),?,?) ON DUPLICATE KEY UPDATE google_sub=VALUES(google_sub),email=VALUES(email),display_name=VALUES(display_name),status='connected',connected_at=NOW(),refresh_token_ciphertext=VALUES(refresh_token_ciphertext),granted_scopes=VALUES(granted_scopes)",[req.session.user.id,String(identity.sub),String(identity.email).toLowerCase(),String(identity.name||"").slice(0,200)||null,refreshCipher,String(tokenData.scope||"")]);
    await audit(req.session.user.id,"google_gmail_connected","google_account",req.session.user.id,{email:String(identity.email).toLowerCase(),scopes:"openid email profile gmail.send"});res.redirect(303,"/?google=connected");
  }catch(error){console.error("Google OAuth callback failed:",error.message);return fail();}
});
app.post("/api/google/disconnect",auth,requireCsrf,async(req,res)=>{await db.execute("DELETE FROM user_google_accounts WHERE user_id=?",[req.session.user.id]);await audit(req.session.user.id,"google_account_disconnected","google_account",req.session.user.id);res.set("Cache-Control","no-store").json({ok:true});});
app.post("/api/password-reset/request",passwordResetLimiter,requireCsrf,async(req,res)=>{
  const email=String(req.body?.email||"").trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return res.status(400).json({error:"نشانی ایمیل معتبر وارد کنید."});
  const generic={ok:true,message:"اگر این ایمیل قبلاً در حساب کاربری تأیید و به Gmail متصل شده باشد، کد بازیابی ارسال می‌شود."};
  const [rows]=await db.execute("SELECT u.id,g.email,g.refresh_token_ciphertext,g.granted_scopes FROM users u JOIN user_google_accounts g ON g.user_id=u.id WHERE LOWER(g.email)=? AND g.status='connected' AND u.role='president' AND u.account_status='active' LIMIT 1",[email]);
  if(!rows.length||!rows[0].refresh_token_ciphertext||!String(rows[0].granted_scopes||"").includes("https://www.googleapis.com/auth/gmail.send"))return res.set("Cache-Control","no-store").json(generic);
  const userId=rows[0].id,code=crypto.randomInt(0,1000000).toString().padStart(6,"0");await db.execute("DELETE FROM password_reset_codes WHERE user_id=?",[userId]);
  await db.execute("INSERT INTO password_reset_codes (user_id,code_hash,expires_at,attempts) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE),0)",[userId,passwordResetHash(userId,code)]);
  try{await sendGmailMessage(userId,email,"کد بازیابی رمز عبور سامانه دورکاری","کد یک‌بارمصرف بازیابی رمز عبور شما: "+code+"\n\nاین کد تا ۱۰ دقیقه معتبر است. اگر شما درخواست نداده‌اید، این پیام را نادیده بگیرید.");}
  catch(error){await db.execute("DELETE FROM password_reset_codes WHERE user_id=?",[userId]);return res.status(error.status||503).json({error:error.message||"ارسال کد بازیابی انجام نشد."});}
  res.set("Cache-Control","no-store").json(generic);
});
app.post("/api/password-reset/confirm",passwordResetLimiter,requireCsrf,async(req,res)=>{
  const email=String(req.body?.email||"").trim().toLowerCase(),code=String(req.body?.code||"").trim(),newPassword=String(req.body?.newPassword||"");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^[0-9]{6}$/.test(code)||newPassword.length<12||newPassword.length>256)return res.status(400).json({error:"ایمیل، کد شش‌رقمی یا رمز جدید معتبر نیست."});
  const [rows]=await db.execute("SELECT u.id,r.code_hash,r.expires_at,r.attempts FROM users u JOIN user_google_accounts g ON g.user_id=u.id JOIN password_reset_codes r ON r.user_id=u.id WHERE LOWER(g.email)=? AND g.status='connected' AND u.role='president' AND u.account_status='active' LIMIT 1",[email]);
  if(!rows.length)return res.status(400).json({error:"کد بازیابی معتبر نیست یا منقضی شده است."});const row=rows[0];
  if(Number(row.attempts)>=5||new Date(row.expires_at)<=new Date())return res.status(400).json({error:"کد بازیابی معتبر نیست یا منقضی شده است."});
  const supplied=passwordResetHash(row.id,code),stored=Buffer.from(row.code_hash);if(supplied.length!==stored.length||!crypto.timingSafeEqual(supplied,stored)){await db.execute("UPDATE password_reset_codes SET attempts=attempts+1 WHERE user_id=?",[row.id]);return res.status(400).json({error:"کد بازیابی صحیح نیست."});}
  const passwordHash=await argon2.hash(newPassword,{type:argon2.argon2id}),conn=await db.getConnection();
  try{await conn.beginTransaction();await conn.execute("UPDATE users SET password_hash=?,must_change_password=0,failed_login_count=0,locked_until=NULL WHERE id=?",[passwordHash,row.id]);await conn.execute("DELETE FROM password_reset_codes WHERE user_id=?",[row.id]);await conn.execute("DELETE FROM auth_sessions WHERE user_id=?",[row.id]);await conn.commit();}catch(error){await conn.rollback();throw error;}finally{conn.release();}
  try{await new Promise((resolve,reject)=>sessionStore.all((error,sessions)=>error?reject(error):resolve(sessions||{}))).then(async sessions=>{for(const [sid,data] of Object.entries(sessions)){if(Number(data?.user?.id)===Number(row.id))await new Promise((resolve,reject)=>sessionStore.destroy(sid,error=>error?reject(error):resolve()));}});}catch(error){console.error("Password reset session cleanup failed:",error.message);}
  await audit(row.id,"password_reset_completed","user",row.id,{method:"verified_gmail_otp"});res.set("Cache-Control","no-store").json({ok:true,message:"رمز عبور با موفقیت تغییر کرد. اکنون می‌توانید وارد شوید."});
});
function normalizeLoginUsername(value){return String(value||"").trim().replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).toLowerCase();}
app.post("/api/login",loginLimiter,requireCsrf,async(req,res)=>{
  const username=normalizeLoginUsername(req.body?.username); const password=String(req.body?.password||"");
  if(!username||!password||username.length>80||password.length>256) return res.status(400).json({error:"نام کاربری یا رمز عبور نامعتبر است."});
  const [rows]=await db.execute("SELECT * FROM users WHERE LOWER(username)=? AND account_status='active' LIMIT 1",[username]);
  const user=rows[0];
  if(!user || (user.locked_until && new Date(user.locked_until)>new Date()) || !(await argon2.verify(user.password_hash,password).catch(()=>false))) {
    if(user) await db.execute("UPDATE users SET failed_login_count=failed_login_count+1, locked_until=IF(failed_login_count+1>=8,DATE_ADD(NOW(),INTERVAL 15 MINUTE),locked_until) WHERE id=?",[user.id]);
    return res.status(401).json({error:"نام کاربری یا رمز عبور اشتباه است."});
  }
  await db.execute("UPDATE users SET failed_login_count=0,locked_until=NULL,last_login_at=NOW() WHERE id=?",[user.id]);
  await new Promise((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()));
  req.session.user=safeUser(user);
  await audit(user.id,"login","user",user.id);
  await new Promise((resolve,reject)=>req.session.save(err=>err?reject(err):resolve()));
  res.set("Cache-Control","no-store").json({user:req.session.user,csrfToken:csrfToken(req.sessionID)});
});
app.post("/api/logout",auth,requireCsrf,async(req,res)=>{await new Promise(resolve=>req.session.destroy(()=>resolve()));res.clearCookie("farhangian.sid");res.json({ok:true});});
app.post("/api/change-password",auth,requireCsrf,async(req,res)=>{
  const oldPassword=String(req.body?.oldPassword||""),newPassword=String(req.body?.newPassword||"");
  const newUsername=String(req.body?.newUsername||"").trim();
  if(newPassword.length<12 || newPassword.length>256) return res.status(400).json({error:"رمز جدید باید حداقل ۱۲ نویسه داشته باشد."});
  if(newUsername && (req.session.user.role!=="president" || !/^[A-Za-z0-9_-]{4,80}$/.test(newUsername))) return res.status(400).json({error:"نام کاربری جدید معتبر نیست."});
  const [rows]=await db.execute("SELECT password_hash FROM users WHERE id=?",[req.session.user.id]);
  if(!rows[0] || !(await argon2.verify(rows[0].password_hash,oldPassword).catch(()=>false))) return res.status(400).json({error:"رمز فعلی صحیح نیست."});
  const hash=await argon2.hash(newPassword,{type:argon2.argon2id});
  try {
    if(newUsername) await db.execute("UPDATE users SET username=?,password_hash=?,must_change_password=0,failed_login_count=0,locked_until=NULL WHERE id=?",[newUsername,hash,req.session.user.id]);
    else await db.execute("UPDATE users SET password_hash=?,must_change_password=0 WHERE id=?",[hash,req.session.user.id]);
  } catch(e) { if(e.code==="ER_DUP_ENTRY") return res.status(409).json({error:"این نام کاربری قبلاً استفاده شده است."}); throw e; }
  if(newUsername) req.session.user.username=newUsername;
  req.session.user.mustChangePassword=false;
  await audit(req.session.user.id,"password_changed","user",req.session.user.id,{usernameChanged:!!newUsername});
  res.json({ok:true,user:req.session.user});
});
app.post("/api/president/account",auth,president,requireCsrf,async(req,res)=>{
  const currentPassword=String(req.body?.currentPassword||"");
  const newUsername=String(req.body?.newUsername||"").trim();
  const newPassword=String(req.body?.newPassword||"");
  if(!currentPassword)return res.status(400).json({error:"برای تغییر اطلاعات حساب، رمز فعلی الزامی است."});
  if(!/^[A-Za-z0-9_-]{4,80}$/.test(newUsername))return res.status(400).json({error:"نام کاربری باید ۴ تا ۸۰ نویسه و شامل حروف انگلیسی، عدد، خط تیره یا زیرخط باشد."});
  if(newPassword && (newPassword.length<12||newPassword.length>256))return res.status(400).json({error:"رمز جدید باید حداقل ۱۲ نویسه داشته باشد."});
  const [rows]=await db.execute("SELECT id,username,password_hash FROM users WHERE id=? AND role='president' LIMIT 1",[req.session.user.id]);
  const account=rows[0];
  if(!account||!(await argon2.verify(account.password_hash,currentPassword).catch(()=>false)))return res.status(400).json({error:"رمز فعلی صحیح نیست."});
  try{
    if(newPassword){
      const hash=await argon2.hash(newPassword,{type:argon2.argon2id});
      await db.execute("UPDATE users SET username=?,password_hash=?,must_change_password=0,failed_login_count=0,locked_until=NULL WHERE id=?",[newUsername,hash,account.id]);
    }else{
      await db.execute("UPDATE users SET username=? WHERE id=?",[newUsername,account.id]);
    }
  }catch(e){if(e.code==="ER_DUP_ENTRY")return res.status(409).json({error:"این نام کاربری قبلاً استفاده شده است."});throw e;}
  req.session.user.username=newUsername;
  req.session.user.mustChangePassword=false;
  await audit(account.id,"president_account_updated","user",account.id,{usernameChanged:account.username!==newUsername,passwordChanged:!!newPassword});
  res.json({ok:true,username:newUsername,passwordChanged:!!newPassword});
});
app.post("/api/president/profile",auth,president,requireCsrf,async(req,res)=>{
  const firstName=String(req.body?.firstName||"").trim();
  const lastName=String(req.body?.lastName||"").trim();
  const jobTitle=String(req.body?.jobTitle||"").trim();
  if(!firstName||!lastName||!jobTitle)return res.status(400).json({error:"نام، نام خانوادگی و سمت را کامل وارد کنید."});
  if(firstName.length>100||lastName.length>100||jobTitle.length>120)return res.status(400).json({error:"طول یکی از فیلدها بیش از حد مجاز است."});
  const [result]=await db.execute("UPDATE users SET first_name=?,last_name=?,job_title=? WHERE id=? AND role='president'",[firstName,lastName,jobTitle,req.session.user.id]);
  if(!result.affectedRows)return res.status(404).json({error:"حساب رئیس دانشگاه پیدا نشد."});
  req.session.user.firstName=firstName;
  req.session.user.lastName=lastName;
  req.session.user.jobTitle=jobTitle;
  await audit(req.session.user.id,"president_profile_updated","user",req.session.user.id,{firstName,lastName,jobTitle});
  res.set("Cache-Control","no-store").json({ok:true,user:req.session.user});
});
app.get("/api/dashboard/summary",auth,async(req,res)=>{
  const isPresident=req.session.user.role==="president",id=req.session.user.id;
  if(isPresident){
    const [[employees],[pending],[approved],[reports],[totalRequests],[totalReports],[latest],[latestWorkReports]]=await Promise.all([
      db.execute("SELECT COUNT(*) AS n FROM users WHERE role='employee' AND account_status='active'"),
      db.execute("SELECT COUNT(*) AS n FROM remote_work_requests WHERE status='pending'"),
      db.execute("SELECT COUNT(*) AS n FROM remote_work_requests WHERE status='approved'"),
      db.execute("SELECT COUNT(*) AS n FROM work_reports WHERE status IN ('submitted','under_review')"),
      db.execute("SELECT COUNT(*) AS n FROM remote_work_requests"),
      db.execute("SELECT COUNT(*) AS n FROM work_reports"),
      db.execute("SELECT r.id,u.first_name,u.last_name,ou.name AS unit_name,r.reason_category,r.start_date,r.end_date,r.status FROM remote_work_requests r JOIN users u ON u.id=r.employee_id LEFT JOIN organizational_units ou ON ou.id=u.unit_id ORDER BY r.submitted_at DESC LIMIT 5"),
      db.execute("SELECT w.id,w.title,w.report_date,w.status,w.created_at,u.first_name,u.last_name FROM work_reports w JOIN users u ON u.id=w.employee_id WHERE w.status IN ('submitted','under_review') ORDER BY w.created_at DESC LIMIT 5")
    ]);
    return res.json({role:"president",stats:{employees:employees[0].n,pending:pending[0].n,approved:approved[0].n,reports:reports[0].n,totalRequests:totalRequests[0].n,totalReports:totalReports[0].n},latest,latestWorkReports});
  }
  const [[total],[pending],[approved],[reports],[latest]]=await Promise.all([
    db.execute("SELECT COUNT(*) AS n FROM remote_work_requests WHERE employee_id=?",[id]),
    db.execute("SELECT COUNT(*) AS n FROM remote_work_requests WHERE employee_id=? AND status='pending'",[id]),
    db.execute("SELECT COUNT(*) AS n FROM remote_work_requests WHERE employee_id=? AND status='approved'",[id]),
    db.execute("SELECT COUNT(*) AS n FROM work_reports WHERE employee_id=?",[id]),
    db.execute("SELECT id,reason_category,start_date,end_date,status,review_comment FROM remote_work_requests WHERE employee_id=? ORDER BY submitted_at DESC LIMIT 5",[id])
  ]);
  res.json({role:"employee",stats:{requests:total[0].n,pending:pending[0].n,approved:approved[0].n,reports:reports[0].n},latest});
});
app.get("/api/dashboard/activity",auth,president,async(req,res)=>{
  const requestedMonths=Number(req.query.months||6);
  const months=[3,6,12].includes(requestedMonths)?requestedMonths:6;
  const rawUnit=String(req.query.unitId||"all");
  const unitId=rawUnit==="all"?null:Number(rawUnit);
  if(unitId!==null&&(!Number.isSafeInteger(unitId)||unitId<1))return res.status(400).json({error:"فیلتر واحد سازمانی نامعتبر است."});
  const fromSql="DATE_SUB(DATE_FORMAT(CURRENT_DATE,'%Y-%m-01'), INTERVAL "+(months-1)+" MONTH)";
  const unitClause=unitId===null?"":" AND u.unit_id=?";
  const params=unitId===null?[]:[unitId];
  const [[requestRows],[reportRows],[units]]=await Promise.all([
    db.execute("SELECT DATE_FORMAT(r.submitted_at,'%Y-%m') AS period,COUNT(*) AS total FROM remote_work_requests r JOIN users u ON u.id=r.employee_id WHERE r.submitted_at >= "+fromSql+unitClause+" GROUP BY period ORDER BY period",params),
    db.execute("SELECT DATE_FORMAT(w.created_at,'%Y-%m') AS period,COUNT(*) AS total FROM work_reports w JOIN users u ON u.id=w.employee_id WHERE w.created_at >= "+fromSql+unitClause+" GROUP BY period ORDER BY period",params),
    db.execute("SELECT id,name FROM organizational_units ORDER BY name")
  ]);
  const [[clock]]=await db.execute("SELECT DATE_FORMAT(CURRENT_DATE,'%Y-%m') AS currentPeriod");
  res.set("Cache-Control","no-store").json({
    months,unitId,currentPeriod:clock.currentPeriod,
    requests:requestRows.map(x=>({period:x.period,total:Number(x.total)})),
    reports:reportRows.map(x=>({period:x.period,total:Number(x.total)})),
    units
  });
});
app.get("/api/users",auth,president,async(req,res)=>{
  const [rows]=await db.execute("SELECT u.id,u.username,u.role,u.first_name,u.last_name,u.unit_id,ou.name AS unit_name,u.job_title,u.phone_ciphertext,u.date_of_birth_ciphertext,u.account_status,u.must_change_password FROM users u LEFT JOIN organizational_units ou ON ou.id=u.unit_id ORDER BY u.id DESC");
  res.json({users:rows.map(({phone_ciphertext,date_of_birth_ciphertext,...u})=>({...u,phone:decryptPii(phone_ciphertext),date_of_birth:decryptPii(date_of_birth_ciphertext)}))});
});
app.post("/api/users",auth,president,requireCsrf,async(req,res)=>{
  const b=req.body||{}, first=String(b.firstName||"").trim(), last=String(b.lastName||"").trim(), nationalId=String(b.nationalId||"").replace(/[\s-]/g,"");
  if(!first||!last||!["employee"].includes(b.role||"employee")||!/^[0-9]{10}$/.test(nationalId)) return res.status(400).json({error:"نام، نام خانوادگی و کد ملی ده‌رقمی معتبر الزامی است."});
  const keyHex=process.env.PII_ENCRYPTION_KEY||"";
  if(!/^[0-9a-f]{64}$/i.test(keyHex))return res.status(503).json({error:"کلید رمزنگاری اطلاعات هویتی روی سرور تنظیم نشده است."});
  const nationalHash=crypto.createHmac("sha256",Buffer.from(keyHex,"hex")).update(nationalId).digest();
  const [duplicate]=await db.execute("SELECT id FROM users WHERE national_id_hmac=? LIMIT 1",[nationalHash]);
  if(duplicate.length)return res.status(409).json({error:"این کد ملی قبلاً در سامانه ثبت شده است."});
  let username;for(let attempt=0;attempt<5;attempt++){username="EMP"+crypto.randomBytes(5).toString("hex").toUpperCase();const [exists]=await db.execute("SELECT id FROM users WHERE username=? LIMIT 1",[username]);if(!exists.length)break;username=null;}
  if(!username)return res.status(503).json({error:"ساخت شناسه کاربری یکتا ممکن نشد."});
  const hash=await argon2.hash(nationalId,{type:argon2.argon2id});
  let unitId=b.unitId||null;
  if(!unitId && b.unitName){const [units]=await db.execute("SELECT id FROM organizational_units WHERE name=? LIMIT 1",[String(b.unitName).trim()]);if(units.length)unitId=units[0].id;else{const [unit]=await db.execute("INSERT INTO organizational_units(name) VALUES (?)",[String(b.unitName).trim()]);unitId=unit.insertId;}}
  const phoneCipher=b.phone?encryptPii(String(b.phone)):null;
  const dobCipher=b.dateOfBirth?encryptPii(String(b.dateOfBirth)):null;
  try {
    const [r]=await db.execute("INSERT INTO users (unit_id,username,password_hash,role,first_name,last_name,national_id_ciphertext,national_id_hmac,job_title,phone_ciphertext,date_of_birth_ciphertext,account_status,must_change_password,created_by) VALUES (?,?,?,'employee',?,?,?,?,?,?,?,'active',1,?)",[unitId,username,hash,first,last,encryptPii(nationalId),nationalHash,String(b.jobTitle||""),phoneCipher,dobCipher,req.session.user.id]);
    await audit(req.session.user.id,"employee_created","user",r.insertId,{username});
    res.status(201).json({id:r.insertId,username,mustChangePassword:true});
  } catch(e) { if(e.code==="ER_DUP_ENTRY")return res.status(409).json({error:"این نام کاربری قبلاً ثبت شده است."}); throw e; }
});
app.post("/api/users/:id/delete",auth,president,requireCsrf,async(req,res)=>{
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:"شناسه کارمند نامعتبر است."});
  const conn=await db.getConnection();
  let target;
  try{
    await conn.beginTransaction();
    const [rows]=await conn.execute("SELECT id,role,username,first_name,last_name FROM users WHERE id=? FOR UPDATE",[id]);
    target=rows[0];
    if(!target||target.role!=="employee"){await conn.rollback();return res.status(404).json({error:"حساب کارمند پیدا نشد."});}
    const [created]=await conn.execute("SELECT COUNT(*) AS n FROM work_missions WHERE created_by=?",[id]);
    if(Number(created[0]?.n||0)>0)await conn.execute("UPDATE work_missions SET created_by=? WHERE created_by=?",[req.session.user.id,id]);
    await conn.execute("DELETE FROM file_attachments WHERE uploaded_by=?",[id]);
    await conn.execute("DELETE FROM work_reports WHERE employee_id=?",[id]);
    await conn.execute("DELETE FROM remote_work_requests WHERE employee_id=?",[id]);
    await conn.execute("DELETE FROM mission_assignments WHERE employee_id=?",[id]);
    await conn.execute("DELETE FROM private_messages WHERE sender_id=? OR recipient_id=?",[id,id]);
    await conn.execute("DELETE FROM auth_sessions WHERE user_id=?",[id]);
    await conn.execute("DELETE FROM user_google_accounts WHERE user_id=?",[id]);
    await conn.execute("UPDATE users SET created_by=NULL WHERE created_by=?",[id]);
    await conn.execute("UPDATE remote_work_requests SET reviewer_id=NULL WHERE reviewer_id=?",[id]);
    await conn.execute("UPDATE work_reports SET reviewer_id=NULL WHERE reviewer_id=?",[id]);
    await conn.execute("DELETE FROM users WHERE id=? AND role='employee'",[id]);
    await conn.commit();
  }catch(error){await conn.rollback();throw error;}finally{conn.release();}
  try{
    await new Promise((resolve,reject)=>sessionStore.all((error,sessions)=>error?reject(error):resolve(sessions||{}))).then(async sessions=>{
      for(const [sid,data] of Object.entries(sessions)){if(Number(data?.user?.id)===id)await new Promise((resolve,reject)=>sessionStore.destroy(sid,error=>error?reject(error):resolve()));}
    });
  }catch(error){console.error("Employee session cleanup failed:",error.message);}
  await audit(req.session.user.id,"employee_permanently_deleted","user",null,{deletedRelatedData:true});
  res.json({ok:true,permanentlyDeleted:true});
});
app.post("/api/users/:id/status",auth,president,requireCsrf,async(req,res)=>{
  const id=Number(req.params.id),status=String(req.body?.status||"");
  if(!["active","suspended","disabled"].includes(status))return res.status(400).json({error:"وضعیت حساب معتبر نیست."});
  const [target]=await db.execute("SELECT id,role FROM users WHERE id=?",[id]);
  if(!target.length||target[0].role!=="employee")return res.status(404).json({error:"حساب کارمند پیدا نشد."});
  await db.execute("UPDATE users SET account_status=? WHERE id=?",[status,id]);
  await audit(req.session.user.id,"employee_status_changed","user",id,{status});
  res.json({ok:true});
});
app.post("/api/users/:id/reset-password",auth,president,requireCsrf,async(req,res)=>{
  const id=Number(req.params.id),initialPassword=String(req.body?.initialPassword||"");
  if(initialPassword.length<4||initialPassword.length>128)return res.status(400).json({error:"رمز موقت باید بین ۴ تا ۱۲۸ نویسه باشد."});
  const [target]=await db.execute("SELECT id,role FROM users WHERE id=?",[id]);
  if(!target.length||target[0].role!=="employee")return res.status(404).json({error:"حساب کارمند پیدا نشد."});
  const hash=await argon2.hash(initialPassword,{type:argon2.argon2id});
  await db.execute("UPDATE users SET password_hash=?,must_change_password=1,failed_login_count=0,locked_until=NULL WHERE id=?",[hash,id]);
  await audit(req.session.user.id,"employee_password_reset","user",id);
  res.json({ok:true,mustChangePassword:true});
});
app.post("/api/users/import",auth,president,requireCsrf,upload.single("file"),async(req,res)=>{
  if(!req.file) return res.status(400).json({error:"فایل Excel با پسوند .xlsx انتخاب کنید."});
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(req.file.buffer);
  const sheet=workbook.worksheets[0];if(!sheet||sheet.rowCount<2)return res.status(400).json({error:"فایل خالی است یا ردیف داده ندارد."});
  const norm=v=>String(v||"").trim().toLowerCase().replace(/[\u200c\s_\-]+/g,"").replace(/[ي]/g,"ی").replace(/[ك]/g,"ک");
  const aliases={
    firstname:["firstname","نام","نامکارمند","نامکارمند"],lastname:["lastname","نامخانوادگی","نام خانوادگی","نامخانوادگي"],
    phone:["phone","mobile","phonenumber","شمارهتماس","شمارهتلفن","موبایل","تلفن همراه"],
    nationalid:["nationalid","nationalcode","کدملی","کد ملی","شمارهملی"],
    jobtitle:["jobtitle","position","title","سمت","سمتسازمانی","عنوانشغلی"],
    unit:["unit","department","واحد","اداره"]
  };
  const headers={};sheet.getRow(1).eachCell((cell,col)=>{headers[norm(cell.text||cell.value)]=col;});
  const findHeader=key=>aliases[key].map(norm).map(k=>headers[k]).find(Boolean);
  const cols={};for(const key of Object.keys(aliases))cols[key]=findHeader(key);
  const missing=["firstname","lastname","nationalid","jobtitle"].filter(k=>!cols[k]);
  if(missing.length)return res.status(400).json({error:"ستون‌های اجباری: نام، نام خانوادگی، کد ملی و سمت؛ شماره تماس و واحد سازمانی اختیاری هستند."});
  const keyHex=process.env.PII_ENCRYPTION_KEY||"";
  if(!/^[0-9a-f]{64}$/i.test(keyHex))return res.status(503).json({error:"کلید رمزنگاری اطلاعات هویتی روی سرور تنظیم نشده است؛ ورود گروهی متوقف شد."});
  const conn=await db.getConnection();let created=0,skipped=0;const errors=[];
  try{
    await conn.beginTransaction();
    for(let n=2;n<=sheet.rowCount;n++){
      const row=sheet.getRow(n),value=k=>cols[k]?String(row.getCell(cols[k]).text||"").trim():"";
      const firstName=value("firstname"),lastName=value("lastname"),phone=value("phone").replace(/[\s-]/g,""),nationalId=value("nationalid").replace(/[\s-]/g,""),jobTitle=value("jobtitle"),unitName=value("unit");
      if(!firstName&&!lastName&&!phone&&!nationalId&&!jobTitle)continue;
      if(!firstName||!lastName||!jobTitle||!/^[0-9]{10}$/.test(nationalId)||(phone&&!/^\+?[0-9]{10,15}$/.test(phone))){skipped++;errors.push("ردیف "+n+": یکی از اطلاعات نام، نام خانوادگی، شماره تماس، کد ملی یا سمت ناقص/نامعتبر است.");continue;}
      const nationalHash=crypto.createHmac("sha256",Buffer.from(keyHex,"hex")).update(nationalId).digest();
      const [duplicate]=await conn.execute("SELECT id FROM users WHERE national_id_hmac=? LIMIT 1",[nationalHash]);
      if(duplicate.length){skipped++;errors.push("ردیف "+n+": این کد ملی قبلاً در سامانه ثبت شده است.");continue;}
      let unitId=null;if(unitName){const [units]=await conn.execute("SELECT id FROM organizational_units WHERE name=? LIMIT 1",[unitName]);if(units.length)unitId=units[0].id;else{const [u]=await conn.execute("INSERT INTO organizational_units(name) VALUES (?)",[unitName]);unitId=u.insertId;}}
      try{
        let username;for(let attempt=0;attempt<5;attempt++){username="EMP"+crypto.randomBytes(5).toString("hex").toUpperCase();const [exists]=await conn.execute("SELECT id FROM users WHERE username=? LIMIT 1",[username]);if(!exists.length)break;username=null;}
        if(!username)throw new Error("ساخت شناسه کاربری یکتا ممکن نشد.");
        const initialHash=await argon2.hash(nationalId,{type:argon2.argon2id});
        await conn.execute("INSERT INTO users (unit_id,username,password_hash,role,first_name,last_name,national_id_ciphertext,national_id_hmac,job_title,phone_ciphertext,account_status,must_change_password,created_by) VALUES (?,?,?,'employee',?,?,?,?,?,?, 'active',1,?)",[unitId,username,initialHash,firstName,lastName,encryptPii(nationalId),nationalHash,jobTitle,encryptPii(phone),req.session.user.id]);
        created++;
      }catch(e){if(e.code==="ER_DUP_ENTRY"){skipped++;errors.push("ردیف "+n+": کد ملی یا شناسه تکراری است.");}else throw e;}
    }
    await conn.commit();
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
  await audit(req.session.user.id,"employees_bulk_imported","user",null,{created,skipped});
  res.json({created,skipped,errors:errors.slice(0,30),mustChangePassword:true});
});
app.get("/api/requests",auth,async(req,res)=>{
  const isPresident=req.session.user.role==="president";
  const [rows]=await db.execute(`SELECT r.*,u.first_name,u.last_name,u.username,ou.name AS unit_name FROM remote_work_requests r JOIN users u ON u.id=r.employee_id LEFT JOIN organizational_units ou ON ou.id=u.unit_id ${isPresident?"":"WHERE r.employee_id=?"} ORDER BY r.submitted_at DESC LIMIT 200`,isPresident?[]:[req.session.user.id]);
  res.json({requests:rows});
});
app.post("/api/requests",auth,requireCsrf,async(req,res)=>{
  if(req.session.user.role!=="employee") return res.status(403).json({error:"ثبت درخواست دورکاری فقط برای حساب کارمند مجاز است."});
  const b=req.body||{},start=b.startDate,end=b.endDate;
  if(b.marvaridConfirmed!==true)return res.status(400).json({error:"ابتدا ثبت درخواست رسمی در سامانه مروارید را تأیید کنید."});
  if(!start||!end||start>end||!b.reasonCategory||!b.plannedTasks||!b.expectedOutputs)return res.status(400).json({error:"تاریخ‌ها، علت، فعالیت‌ها و خروجی مورد انتظار الزامی است."});
  const marvaridReference=String(b.marvaridReference||"").trim().slice(0,120);
  const [r]=await db.execute("INSERT INTO remote_work_requests (employee_id,start_date,end_date,reason_category,reason_detail,planned_tasks,expected_outputs,marvarid_confirmed_at,marvarid_reference) VALUES (?,?,?,?,?,?,?,?,?)",[req.session.user.id,start,end,String(b.reasonCategory),String(b.reasonDetail||""),String(b.plannedTasks),String(b.expectedOutputs),new Date(),marvaridReference||null]);
  await audit(req.session.user.id,"request_submitted","remote_work_request",r.insertId);
  res.status(201).json({id:r.insertId,status:"pending"});
});
app.post("/api/requests/:id/review",auth,president,requireCsrf,async(req,res)=>{
  const status=req.body?.status,comment=String(req.body?.comment||"");
  if(!["approved","rejected","revision_requested"].includes(status))return res.status(400).json({error:"وضعیت تصمیم نامعتبر است."});
  const [r]=await db.execute("UPDATE remote_work_requests SET status=?,reviewer_id=?,review_comment=?,reviewed_at=NOW() WHERE id=?",[status,req.session.user.id,comment,Number(req.params.id)]);
  if(!r.affectedRows)return res.status(404).json({error:"درخواست پیدا نشد."});
  await audit(req.session.user.id,"request_reviewed","remote_work_request",Number(req.params.id),{status});
  res.json({ok:true});
});

app.get("/api/search",auth,president,async(req,res)=>{
  const query=String(req.query.q||"").trim().slice(0,100);if(query.length<2)return res.json({employees:[],missions:[],reports:[],requests:[],attachments:[]});
  const like="%"+query.replace(/[\\%_]/g," ")+"%";
  const [employees]=await db.execute("SELECT u.id,u.first_name,u.last_name,u.username,u.job_title,u.account_status,ou.name AS unit_name FROM users u LEFT JOIN organizational_units ou ON ou.id=u.unit_id WHERE u.role='employee' AND (u.first_name LIKE ? OR u.last_name LIKE ? OR CONCAT(u.first_name,' ',u.last_name) LIKE ? OR u.username LIKE ? OR u.job_title LIKE ? OR ou.name LIKE ?) ORDER BY u.first_name,u.last_name LIMIT 12",[like,like,like,like,like,like]);
  const [missions]=await db.execute("SELECT m.id,m.title,m.description,m.due_at,m.created_at,COUNT(DISTINCT a.id) AS assigned_count FROM work_missions m LEFT JOIN mission_assignments a ON a.mission_id=m.id LEFT JOIN users u ON u.id=a.employee_id WHERE m.title LIKE ? OR m.description LIKE ? OR a.employee_note LIKE ? OR CONCAT(u.first_name,' ',u.last_name) LIKE ? GROUP BY m.id ORDER BY m.created_at DESC LIMIT 12",[like,like,like,like]);
  const [reports]=await db.execute("SELECT w.id,w.title,w.description,w.results,w.report_date,w.status,u.id AS employee_id,u.first_name,u.last_name FROM work_reports w JOIN users u ON u.id=w.employee_id WHERE w.title LIKE ? OR w.description LIKE ? OR w.results LIKE ? OR w.notes LIKE ? OR CONCAT(u.first_name,' ',u.last_name) LIKE ? ORDER BY w.created_at DESC LIMIT 12",[like,like,like,like,like]);
  const [requests]=await db.execute("SELECT r.id,r.reason_category,r.reason_detail,r.planned_tasks,r.expected_outputs,r.start_date,r.end_date,r.status,u.id AS employee_id,u.first_name,u.last_name FROM remote_work_requests r JOIN users u ON u.id=r.employee_id WHERE r.reason_category LIKE ? OR r.reason_detail LIKE ? OR r.planned_tasks LIKE ? OR r.expected_outputs LIKE ? OR CONCAT(u.first_name,' ',u.last_name) LIKE ? ORDER BY r.submitted_at DESC LIMIT 12",[like,like,like,like,like]);
  const [attachments]=await db.execute("SELECT f.id,f.original_name,f.mime_type,f.created_at,u.id AS employee_id,u.first_name,u.last_name FROM file_attachments f JOIN users u ON u.id=f.uploaded_by WHERE f.original_name LIKE ? OR CONCAT(u.first_name,' ',u.last_name) LIKE ? ORDER BY f.created_at DESC LIMIT 12",[like,like]);
  res.set("Cache-Control","no-store").json({employees,missions,reports,requests,attachments});
});
app.get("/api/archive",auth,president,async(req,res)=>{
  const employee=String(req.query.employee||"").trim().slice(0,100);
  const unitRaw=String(req.query.unit||"").trim();
  const unitId=unitRaw?Number(unitRaw):null;
  const kind=String(req.query.kind||"all");
  const employeeIdRaw=String(req.query.employeeId||"").trim();
  const missionIdRaw=String(req.query.missionId||"").trim();
  const status=String(req.query.status||"").trim();
  const employeeId=employeeIdRaw?Number(employeeIdRaw):null;
  const missionId=missionIdRaw?Number(missionIdRaw):null;
  const allowedStatuses=new Set(["assigned","in_progress","submitted","completed","overdue","under_review","accepted","rejected","revision_requested","clean","validated","blocked","failed"]);
  if(employeeIdRaw&&(!/^\d+$/.test(employeeIdRaw)||!Number.isSafeInteger(employeeId)||employeeId<1))return res.status(400).json({error:"کارمند انتخاب‌شده معتبر نیست."});
  if(missionIdRaw&&(!/^\d+$/.test(missionIdRaw)||!Number.isSafeInteger(missionId)||missionId<1))return res.status(400).json({error:"مأموریت انتخاب‌شده معتبر نیست."});
  if(status&&!allowedStatuses.has(status))return res.status(400).json({error:"وضعیت انتخاب‌شده معتبر نیست."});
  const allowedKinds=new Set(["all","report","file","mission","request"]);
  const from=String(req.query.from||"");
  const to=String(req.query.to||"");
  if(!allowedKinds.has(kind))return res.status(400).json({error:"نوع خروجی انتخاب‌شده معتبر نیست."});
  if(unitRaw&&(!/^\d+$/.test(unitRaw)||!Number.isSafeInteger(unitId)||unitId<1))return res.status(400).json({error:"واحد انتخاب‌شده معتبر نیست."});
  if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to)))return res.status(400).json({error:"بازه تاریخ معتبر نیست."});
  if(from&&to&&from>to)return res.status(400).json({error:"تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد."});
  const like="%"+employee.replace(/[\\%_]/g," ")+"%";
  const reportWhere=[],reportParams=[];
  if(employee){reportWhere.push("(u.first_name LIKE ? OR u.last_name LIKE ? OR CONCAT(u.first_name,' ',u.last_name) LIKE ? OR w.title LIKE ?)");reportParams.push(like,like,like,like);}
  if(unitId){reportWhere.push("u.unit_id=?");reportParams.push(unitId);}
  if(employeeId){reportWhere.push("u.id=?");reportParams.push(employeeId);}
  if(["submitted","under_review","accepted","rejected","revision_requested"].includes(status)){reportWhere.push("w.status=?");reportParams.push(status);}
  if(from){reportWhere.push("DATE(w.created_at)>=?");reportParams.push(from);}
  if(to){reportWhere.push("DATE(w.created_at)<=?");reportParams.push(to);}
  let reports=[];
  if((kind==="all"||kind==="report")&&(!status||["submitted","under_review","accepted","rejected","revision_requested"].includes(status))){
    const [rows]=await db.execute(`SELECT w.id,w.employee_id,w.title,w.report_date,w.description,w.progress_percent,w.results,w.notes,w.status,w.review_comment,w.created_at,u.first_name,u.last_name,u.username,ou.name AS unit_name,(SELECT MAX(v.created_at) FROM audit_logs v WHERE v.actor_id=? AND v.action='president_viewed' AND v.entity_type='work_report' AND v.entity_id=w.id) AS president_seen_at,(SELECT COUNT(*) FROM file_attachments f WHERE f.report_id=w.id) AS attachment_count FROM work_reports w JOIN users u ON u.id=w.employee_id LEFT JOIN organizational_units ou ON ou.id=u.unit_id ${reportWhere.length?"WHERE "+reportWhere.join(" AND "):""} ORDER BY w.created_at DESC LIMIT 250`,[req.session.user.id,...reportParams]);
    reports=rows;
  }
  const fileWhere=[],fileParams=[];
  if(employee){fileWhere.push("(owner.first_name LIKE ? OR owner.last_name LIKE ? OR CONCAT(owner.first_name,' ',owner.last_name) LIKE ? OR f.original_name LIKE ?)");fileParams.push(like,like,like,like);}
  if(unitId){fileWhere.push("owner.unit_id=?");fileParams.push(unitId);}
  if(employeeId){fileWhere.push("owner.id=?");fileParams.push(employeeId);}
  if(missionId){fileWhere.push("f.mission_id=?");fileParams.push(missionId);}
  if(["clean","validated","blocked","failed"].includes(status)){fileWhere.push("f.scan_status=?");fileParams.push(status);}
  if(from){fileWhere.push("DATE(f.created_at)>=?");fileParams.push(from);}
  if(to){fileWhere.push("DATE(f.created_at)<=?");fileParams.push(to);}
  if(kind==="report")fileWhere.push("f.report_id IS NOT NULL");
  if(kind==="mission")fileWhere.push("f.mission_id IS NOT NULL");
  if(kind==="request")fileWhere.push("f.request_id IS NOT NULL");
  const attachments=[];
  const [attachmentRows]=await db.execute(`SELECT f.id,f.uploaded_by,owner.id AS owner_id,f.report_id,f.request_id,f.mission_id,f.original_name,f.mime_type,f.file_size,f.scan_status,f.created_at,owner.first_name,owner.last_name,owner.unit_id,ou.name AS unit_name,CASE WHEN f.mission_id IS NOT NULL THEN 'خروجی مأموریت' WHEN f.request_id IS NOT NULL THEN 'پیوست درخواست دورکاری' WHEN f.report_id IS NOT NULL THEN 'فایل پیوست گزارش' ELSE 'خروجی مستقل کارمند' END AS output_type,COALESCE(w.title,m.title,CONCAT('درخواست دورکاری شماره ',r.id),'ارسال مستقل بدون درخواست یا گزارش') AS related_title FROM file_attachments f LEFT JOIN work_reports w ON w.id=f.report_id LEFT JOIN remote_work_requests r ON r.id=f.request_id LEFT JOIN mission_assignments ma ON ma.mission_id=f.mission_id AND ma.employee_id=f.uploaded_by LEFT JOIN work_missions m ON m.id=f.mission_id JOIN users owner ON owner.id=COALESCE(w.employee_id,r.employee_id,ma.employee_id,f.uploaded_by) LEFT JOIN organizational_units ou ON ou.id=owner.unit_id ${fileWhere.length?"WHERE "+fileWhere.join(" AND "):""} ORDER BY f.created_at DESC LIMIT 300`,fileParams);
  attachments.push(...attachmentRows);

  let missionOutputs=[];
  if((kind==="all"||kind==="mission")&&(!status||["assigned","in_progress","submitted","completed","overdue"].includes(status))){
    const missionWhere=[],missionParams=[];
    if(employeeId){missionWhere.push("a.employee_id=?");missionParams.push(employeeId);}
    if(missionId){missionWhere.push("a.mission_id=?");missionParams.push(missionId);}
    if(["assigned","in_progress","submitted","completed","overdue"].includes(status)){missionWhere.push("a.status=?");missionParams.push(status);}
    if(from){missionWhere.push("DATE(COALESCE(a.submitted_at,a.updated_at))>=?");missionParams.push(from);}
    if(to){missionWhere.push("DATE(COALESCE(a.submitted_at,a.updated_at))<=?");missionParams.push(to);}
    if(employee){missionWhere.push("(u.first_name LIKE ? OR u.last_name LIKE ? OR CONCAT(u.first_name,' ',u.last_name) LIKE ? OR m.title LIKE ? OR a.employee_note LIKE ?)");missionParams.push(like,like,like,like,like);}
    const [rows]=await db.execute(`SELECT a.id AS assignment_id,a.mission_id,a.employee_id,a.status,a.progress_percent,a.employee_note,a.submitted_at,a.president_seen_at,a.updated_at,m.title AS mission_title,m.description AS mission_description,m.due_at,u.first_name,u.last_name,u.username,ou.name AS unit_name,(SELECT COUNT(*) FROM file_attachments f WHERE f.mission_id=a.mission_id AND f.uploaded_by=a.employee_id) AS attachment_count FROM mission_assignments a JOIN work_missions m ON m.id=a.mission_id JOIN users u ON u.id=a.employee_id LEFT JOIN organizational_units ou ON ou.id=u.unit_id ${missionWhere.length?"WHERE "+missionWhere.join(" AND "):""} ORDER BY COALESCE(a.submitted_at,a.updated_at) DESC LIMIT 500`,missionParams);
    missionOutputs=rows;
  }
  const [employees]=await db.execute("SELECT u.id,u.first_name,u.last_name,u.username,u.account_status,ou.name AS unit_name FROM users u LEFT JOIN organizational_units ou ON ou.id=u.unit_id WHERE u.role='employee' ORDER BY u.first_name,u.last_name,u.id");
  const [missions]=await db.execute("SELECT id,title,due_at FROM work_missions ORDER BY created_at DESC LIMIT 500");
  const [units]=await db.execute("SELECT id,name FROM organizational_units WHERE is_active=1 ORDER BY name");
  let unreadCount=0;
  if(kind==="all"||kind==="report"){
    const [unread]=await db.execute(`SELECT COUNT(*) AS n FROM work_reports w JOIN users u ON u.id=w.employee_id ${reportWhere.length?"WHERE "+reportWhere.join(" AND ")+" AND ":"WHERE "}NOT EXISTS (SELECT 1 FROM audit_logs v WHERE v.actor_id=? AND v.action='president_viewed' AND v.entity_type='work_report' AND v.entity_id=w.id)`,[...reportParams,req.session.user.id]);
    unreadCount=Number(unread[0]?.n||0);
  }
  res.set("Cache-Control","no-store").json({reports,attachments,missionOutputs,employees,missions,units,unreadCount});
});

app.get("/api/archive/monthly.zip",auth,president,async(req,res)=>{
  const from=String(req.query.from||""),to=String(req.query.to||""),label=archiveSafeName(req.query.label||"آرشیو ماهانه");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)return res.status(400).json({error:"ماه انتخاب‌شده یا بازه تاریخ معتبر نیست."});
  const [employees]=await db.execute("SELECT u.id,u.first_name,u.last_name,u.job_title,ou.name AS unit_name FROM users u LEFT JOIN organizational_units ou ON ou.id=u.unit_id WHERE u.role='employee' ORDER BY u.first_name,u.last_name,u.id");
  const [files]=await db.execute("SELECT f.id,f.uploaded_by,f.original_name,f.mime_type,f.file_size,f.scan_status,f.created_at,f.file_data,owner.id AS owner_id,owner.first_name,owner.last_name,owner.job_title,ou.name AS unit_name FROM file_attachments f LEFT JOIN work_reports w ON w.id=f.report_id LEFT JOIN remote_work_requests r ON r.id=f.request_id LEFT JOIN mission_assignments ma ON ma.mission_id=f.mission_id AND ma.employee_id=f.uploaded_by JOIN users owner ON owner.id=COALESCE(w.employee_id,r.employee_id,ma.employee_id,f.uploaded_by) LEFT JOIN organizational_units ou ON ou.id=owner.unit_id WHERE DATE(f.created_at)>=? AND DATE(f.created_at)<=? AND f.scan_status IN ('validated','clean') AND f.file_data IS NOT NULL ORDER BY owner.first_name,owner.last_name,f.created_at,f.id",[from,to]);
  const [reports]=await db.execute("SELECT w.id,w.employee_id,w.title,w.report_date,w.description,w.progress_percent,w.results,w.notes,w.status,w.created_at,u.first_name,u.last_name FROM work_reports w JOIN users u ON u.id=w.employee_id WHERE DATE(w.created_at)>=? AND DATE(w.created_at)<=? ORDER BY u.first_name,u.last_name,w.created_at,w.id",[from,to]);
  const [missions]=await db.execute("SELECT a.id,a.employee_id,a.status,a.progress_percent,a.employee_note,a.submitted_at,a.updated_at,m.title AS mission_title,m.description AS mission_description,u.first_name,u.last_name FROM mission_assignments a JOIN work_missions m ON m.id=a.mission_id JOIN users u ON u.id=a.employee_id WHERE DATE(COALESCE(a.submitted_at,a.updated_at))>=? AND DATE(COALESCE(a.submitted_at,a.updated_at))<=? AND a.status IN ('submitted','completed') ORDER BY u.first_name,u.last_name,COALESCE(a.submitted_at,a.updated_at),a.id",[from,to]);
  const employeeMap=new Map(),entries=[];
  for(const employee of employees){
    const full=[employee.first_name,employee.last_name].filter(Boolean).join(" ")||"کارمند",job=employee.job_title||employee.unit_name||"سمت ثبت نشده";
    let folder=archiveSafeName(full+" - "+job);if([...employeeMap.values()].some(x=>x.folder===folder))folder+="-"+employee.id;
    employeeMap.set(Number(employee.id),{folder,full,job});
    entries.push({name:folder+"/راهنمای پوشه.txt",data:"نام کارمند: "+full+"\nسمت: "+job+"\nبازه آرشیو: "+from+" تا "+to+"\nخروجی‌های ثبت‌شده در بازه انتخابی در همین پوشه قرار دارند."});
  }
  const usedNames=new Map();
  function addFile(employeeId,name,data){
    const person=employeeMap.get(Number(employeeId));if(!person)return;
    const safe=archiveSafeName(name),key=person.folder+"/"+safe,count=(usedNames.get(key)||0)+1;usedNames.set(key,count);
    const dot=safe.lastIndexOf("."),unique=count>1?(dot>0?safe.slice(0,dot)+" ("+count+")"+safe.slice(dot):safe+" ("+count+")"):safe;
    entries.push({name:person.folder+"/"+unique,data});
  }
  for(const file of files)addFile(file.owner_id,file.original_name||("خروجی-"+file.id),Buffer.from(file.file_data));
  for(const report of reports){
    const content=["گزارش فعالیت کارمند","نام: "+[report.first_name,report.last_name].filter(Boolean).join(" "),"عنوان: "+(report.title||"بدون عنوان"),"تاریخ گزارش: "+(report.report_date||report.created_at||""),"وضعیت: "+(report.status||""),"درصد پیشرفت: "+(report.progress_percent??0)+"٪","","شرح فعالیت:",report.description||"—","","نتیجه فعالیت:",report.results||"—","","توضیحات تکمیلی:",report.notes||"—"].join("\n");
    addFile(report.employee_id,"گزارش فعالیت - "+archiveSafeName(report.title||("شماره "+report.id))+".txt",content);
  }
  for(const mission of missions){
    const content=["خروجی مأموریت","نام: "+[mission.first_name,mission.last_name].filter(Boolean).join(" "),"عنوان مأموریت: "+(mission.mission_title||"بدون عنوان"),"وضعیت: "+mission.status,"درصد پیشرفت: "+(mission.progress_percent??0)+"٪","تاریخ ارسال: "+(mission.submitted_at||mission.updated_at||""),"شرح مأموریت:",mission.mission_description||"—","","گزارش کارمند:",mission.employee_note||"—"].join("\n");
    addFile(mission.employee_id,"گزارش مأموریت - "+archiveSafeName(mission.mission_title||("شماره "+mission.id))+".txt",content);
  }
  const totalBytes=entries.reduce((sum,e)=>sum+(Buffer.isBuffer(e.data)?e.data.length:Buffer.byteLength(String(e.data))),0);
  if(totalBytes>200*1024*1024)return res.status(413).json({error:"حجم خروجی این ماه بیش از سقف ۲۰۰ مگابایت برای ساخت یک فایل ZIP است. بازه را محدودتر کنید."});
  const zip=makeZip(entries),filename=label+".zip";
  res.set("Cache-Control","private, no-store").set("X-Content-Type-Options","nosniff").set("Content-Type","application/zip").set("Content-Length",String(zip.length)).set("Content-Disposition","attachment; filename*=UTF-8''"+encodeURIComponent(filename)).send(zip);
});

app.post("/api/archive/reports/:id/viewed",auth,president,requireCsrf,async(req,res)=>{
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:"شناسه گزارش معتبر نیست."});
  const [rows]=await db.execute("SELECT id FROM work_reports WHERE id=? LIMIT 1",[id]);
  if(!rows.length)return res.status(404).json({error:"گزارش پیدا نشد."});
  const [seen]=await db.execute("SELECT id FROM audit_logs WHERE actor_id=? AND action='president_viewed' AND entity_type='work_report' AND entity_id=? LIMIT 1",[req.session.user.id,id]);
  if(!seen.length)await audit(req.session.user.id,"president_viewed","work_report",id);
  res.json({ok:true});
});
app.get("/api/reports",auth,async(req,res)=>{
  const isPresident=req.session.user.role==="president";
  const history=isPresident&&String(req.query.view||"")==="history";
  const where=isPresident?(history?"WHERE w.status IN ('accepted','rejected')":"WHERE w.status IN ('submitted','under_review')"):"WHERE w.employee_id=?";
  const [rows]=await db.execute(`SELECT w.*,u.first_name,u.last_name,ou.name AS unit_name FROM work_reports w JOIN users u ON u.id=w.employee_id LEFT JOIN organizational_units ou ON ou.id=u.unit_id ${where} ORDER BY COALESCE(w.reviewed_at,w.created_at) DESC LIMIT 300`,isPresident?[]:[req.session.user.id]);
  res.set("Cache-Control","no-store").json({reports:rows});
});
app.post("/api/reports/:id/review",auth,president,requireCsrf,async(req,res)=>{
  const id=Number(req.params.id),status=String(req.body?.status||""),comment=String(req.body?.comment||"").trim().slice(0,3000);
  if(!Number.isSafeInteger(id)||id<1||!["accepted","rejected"].includes(status))return res.status(400).json({error:"تصمیم یا شناسه گزارش معتبر نیست."});
  const [result]=await db.execute("UPDATE work_reports SET status=?,reviewer_id=?,review_comment=?,reviewed_at=NOW() WHERE id=? AND status IN ('submitted','under_review')",[status,req.session.user.id,comment||null,id]);
  if(!result.affectedRows)return res.status(409).json({error:"این گزارش قبلاً بررسی شده یا دیگر در صف بررسی نیست."});
  await audit(req.session.user.id,status==="accepted"?"work_report_approved":"work_report_rejected","work_report",id,{hasComment:!!comment});
  res.json({ok:true,status});
});
app.post("/api/reports",auth,requireCsrf,async(req,res)=>{
  const b=req.body||{};if(!b.title||!b.description||!b.reportDate)return res.status(400).json({error:"عنوان، تاریخ و شرح گزارش الزامی است."});
  const [r]=await db.execute("INSERT INTO work_reports (employee_id,request_id,title,report_date,description,progress_percent,results,notes) VALUES (?,?,?,?,?,?,?,?)",[req.session.user.id,b.requestId||null,String(b.title),b.reportDate,String(b.description),Math.max(0,Math.min(100,Number(b.progressPercent||0))),String(b.results||""),String(b.notes||"")]);
  await audit(req.session.user.id,"report_submitted","work_report",r.insertId);
  res.status(201).json({id:r.insertId});
});
async function scanAttachmentWithClamAV(buffer){
  const host=process.env.CLAMAV_HOST;
  if(!host){
    if(process.env.REQUIRE_ANTIVIRUS_SCAN==="true")throw Object.assign(new Error("اسکنر ضدبدافزار در محیط سرور تنظیم نشده است."),{status:503});
    return "validated";
  }
  return new Promise((resolve,reject)=>{
    const socket=net.createConnection({host,port:Number(process.env.CLAMAV_PORT||3310)});
    let response="",settled=false;
    const finish=(err,status)=>{if(settled)return;settled=true;socket.destroy();err?reject(err):resolve(status);};
    socket.setTimeout(15000,()=>finish(Object.assign(new Error("مهلت پاسخ اسکنر ضدبدافزار تمام شد."),{status:503})));
    socket.on("error",err=>finish(Object.assign(new Error("اتصال به اسکنر ضدبدافزار برقرار نشد."),{status:503})));
    socket.on("data",chunk=>{
      response+=chunk.toString("utf8");
      if(response.includes("FOUND"))finish(null,"blocked");
      else if(response.includes("OK"))finish(null,"clean");
      else if(response.includes("ERROR"))finish(Object.assign(new Error("اسکنر ضدبدافزار خطا برگرداند."),{status:503}));
    });
    socket.on("connect",()=>{
      socket.write(Buffer.from("INSTREAM\0","binary"));
      for(let offset=0;offset<buffer.length;offset+=64*1024){
        const part=buffer.subarray(offset,Math.min(offset+64*1024,buffer.length));
        const size=Buffer.alloc(4);size.writeUInt32BE(part.length,0);socket.write(size);socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}
function safeFileName(name){return String(name||"attachment").replace(/[\\/\r\n\\0]/g,"_").slice(0,180);}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));}
function safeArgb(value){const hex=String(value||"").replace(/^FF/i,"");return /^[0-9a-f]{6}$/i.test(hex)?"#"+hex:null;}
function excelCellStyle(cell){
  const css=[],font=cell.font||{},alignment=cell.alignment||{},fill=cell.fill||{};
  if(font.bold)css.push("font-weight:700");
  if(font.italic)css.push("font-style:italic");
  if(font.underline)css.push("text-decoration:underline");
  if(Number(font.size)>=8&&Number(font.size)<=24)css.push("font-size:"+Number(font.size)+"px");
  const fc=safeArgb(font.color?.argb);if(fc)css.push("color:"+fc);
  const bg=fill.type==="pattern"&&fill.pattern==="solid"?safeArgb(fill.fgColor?.argb):null;if(bg)css.push("background-color:"+bg);
  if(["left","center","right","justify"].includes(alignment.horizontal))css.push("text-align:"+alignment.horizontal);
  if(["top","middle","bottom"].includes(alignment.vertical))css.push("vertical-align:"+(alignment.vertical==="middle"?"middle":alignment.vertical));
  if(alignment.wrapText)css.push("white-space:pre-wrap");
  if(alignment.textRotation===90)css.push("writing-mode:vertical-rl");
  for(const edge of ["top","right","bottom","left"]){const border=cell.border?.[edge];if(border?.style){const color=safeArgb(border.color?.argb)||"#cbd5e1";css.push("border-"+edge+":1px solid "+color);}}
  return css.length?' style="'+css.join(";")+'"':"";
}
async function makeExportRows(kind){
  if(kind==="requests"){
    const [rows]=await db.execute("SELECT r.id,u.first_name,u.last_name,ou.name AS unit_name,r.start_date,r.end_date,r.reason_category,r.reason_detail,r.planned_tasks,r.expected_outputs,r.status,r.review_comment,r.submitted_at FROM remote_work_requests r JOIN users u ON u.id=r.employee_id LEFT JOIN organizational_units ou ON ou.id=u.unit_id ORDER BY r.submitted_at DESC");
    return {headers:["شماره","نام کارمند","واحد","از تاریخ","تا تاریخ","علت","توضیحات","فعالیت‌ها","خروجی مورد انتظار","وضعیت","نظر رئیس","تاریخ ثبت"],rows:rows.map(r=>[r.id,r.first_name+" "+r.last_name,r.unit_name||"",r.start_date,r.end_date,r.reason_category,r.reason_detail||"",r.planned_tasks,r.expected_outputs,r.status,r.review_comment||"",r.submitted_at])};
  }
  const [rows]=await db.execute("SELECT w.id,u.first_name,u.last_name,ou.name AS unit_name,w.title,w.report_date,w.description,w.progress_percent,w.results,w.notes,w.status,w.review_comment,w.created_at FROM work_reports w JOIN users u ON u.id=w.employee_id LEFT JOIN organizational_units ou ON ou.id=u.unit_id ORDER BY w.report_date DESC");
  return {headers:["شماره","نام کارمند","واحد","عنوان گزارش","تاریخ گزارش","شرح فعالیت","درصد پیشرفت","نتایج","توضیحات","وضعیت","بازخورد رئیس","تاریخ ثبت"],rows:rows.map(r=>[r.id,r.first_name+" "+r.last_name,r.unit_name||"",r.title,r.report_date,r.description,r.progress_percent,r.results||"",r.notes||"",r.status,r.review_comment||"",r.created_at])};
}
function printExportHtml(title,headers,rows){
  const table="<table><thead><tr>"+headers.map(x=>"<th>"+escapeHtml(x)+"</th>").join("")+"</tr></thead><tbody>"+rows.map(row=>"<tr>"+row.map(x=>"<td>"+escapeHtml(x instanceof Date?x.toLocaleString("fa-IR"):x)+"</td>").join("")+"</tr>").join("")+"</tbody></table>";
  return "<!doctype html><html lang='fa' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+escapeHtml(title)+"</title><style>body{font-family:Tahoma,sans-serif;color:#172b3a;padding:24px}h1{font-size:20px}p{color:#65788a;font-size:12px}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #ccd8df;padding:7px;text-align:right;vertical-align:top}th{background:#edf4f7}@media print{body{padding:0}.no-print{display:none}table{font-size:9px}}</style><button class='no-print' onclick='window.print()'>چاپ / ذخیره PDF</button><h1>"+escapeHtml(title)+"</h1><p>سامانه مدیریت دورکاری دانشگاه فرهنگیان · گزارش استخراج‌شده از پایگاه داده</p>"+table+"</html>";
}
for(const kind of ["requests","reports"]){
  app.get("/api/exports/"+kind+".xlsx",auth,president,async(_req,res)=>{
    const data=await makeExportRows(kind),wb=new ExcelJS.Workbook(),ws=wb.addWorksheet(kind==="requests"?"درخواست‌ها":"گزارش‌ها");
    ws.addRow(data.headers);data.rows.forEach(row=>ws.addRow(row));
    ws.views=[{state:"frozen",ySplit:1}];ws.getRow(1).font={bold:true};ws.columns.forEach(col=>{col.width=Math.min(36,Math.max(14,...Array.from({length:Math.min(ws.rowCount,30)},(_,i)=>String(ws.getRow(i+1).getCell(col.number).text||"").length+2)));});
    const buffer=await wb.xlsx.writeBuffer();res.set("Cache-Control","private, no-store").set("Content-Disposition","attachment; filename="+kind+"-farhangian.xlsx").type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(Buffer.from(buffer));
  });
  app.get("/api/exports/"+kind+"/print",auth,president,async(_req,res)=>{
    const data=await makeExportRows(kind);res.set("Cache-Control","private, no-store").type("html").send(printExportHtml(kind==="requests"?"گزارش درخواست‌های دورکاری":"گزارش فعالیت کارکنان",data.headers,data.rows));
  });
}
app.get("/api/attachments",auth,async(req,res)=>{
  const [rows]=await db.execute(`SELECT f.id,f.original_name,f.mime_type,f.file_size,f.created_at,f.report_id,f.request_id,f.mission_id,u.first_name,u.last_name,COALESCE(w.employee_id,r.employee_id,a.employee_id,f.uploaded_by) AS owner_id FROM file_attachments f JOIN users u ON u.id=f.uploaded_by LEFT JOIN work_reports w ON w.id=f.report_id LEFT JOIN remote_work_requests r ON r.id=f.request_id LEFT JOIN mission_assignments a ON a.mission_id=f.mission_id AND a.employee_id=f.uploaded_by ${req.session.user.role==="president"?"":"WHERE COALESCE(w.employee_id,r.employee_id,a.employee_id,f.uploaded_by)=?"} ORDER BY f.created_at DESC LIMIT 200`,req.session.user.role==="president"?[]:[req.session.user.id]);
  res.json({attachments:rows});
});
app.post("/api/attachments",auth,requireCsrf,attachmentUpload.single("file"),async(req,res)=>{
  if(!req.file)return res.status(400).json({error:"یک فایل PDF، Word، Excel یا تصویر معتبر انتخاب کنید."});
  const reportId=req.body?.reportId?Number(req.body.reportId):null,requestId=req.body?.requestId?Number(req.body.requestId):null,missionId=req.body?.missionId?Number(req.body.missionId):null;
  if([reportId,requestId,missionId].filter(Boolean).length>1)return res.status(400).json({error:"فایل را فقط می‌توان به یک گزارش، درخواست یا مأموریت متصل کرد."});
  if(reportId){const [rows]=await db.execute("SELECT employee_id FROM work_reports WHERE id=?",[reportId]);if(!rows.length)return res.status(404).json({error:"گزارش پیدا نشد."});if(req.session.user.role!=="president"&&rows[0].employee_id!==req.session.user.id)return res.status(403).json({error:"فقط می‌توانید به گزارش خود فایل پیوست کنید."});}
  if(req.session.user.role==="employee"&&!requestId&&!missionId)return res.status(403).json({error:"ارسال فایل فقط برای درخواست دورکاری تأییدشده یا مأموریت ابلاغ‌شده مجاز است."});
  if(requestId){const [rows]=await db.execute("SELECT employee_id,status FROM remote_work_requests WHERE id=?",[requestId]);if(!rows.length)return res.status(404).json({error:"درخواست پیدا نشد."});if(req.session.user.role!=="president"&&rows[0].employee_id!==req.session.user.id)return res.status(403).json({error:"فقط می‌توانید به درخواست خود فایل پیوست کنید."});if(req.session.user.role==="employee"&&rows[0].status!=="approved")return res.status(403).json({error:"ارسال خروجی فقط پس از تأیید درخواست دورکاری امکان‌پذیر است."});}
  if(missionId){const [rows]=await db.execute("SELECT employee_id,status FROM mission_assignments WHERE mission_id=? AND employee_id=?",[missionId,req.session.user.id]);if(req.session.user.role!=="employee"||!rows.length)return res.status(403).json({error:"این مأموریت برای حساب شما ثبت نشده است."});if(!["assigned","in_progress"].includes(rows[0].status))return res.status(403).json({error:"ارسال خروجی این مأموریت قبلاً نهایی شده است."});}
  const ext=path.extname(req.file.originalname).toLowerCase(),buf=req.file.buffer;
  const signatures={".pdf":buf.subarray(0,5).toString()==="%PDF-", ".png":buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])), ".jpg":buf[0]===255&&buf[1]===216&&buf[2]===255, ".jpeg":buf[0]===255&&buf[1]===216&&buf[2]===255, ".webp":buf.subarray(0,4).toString()==="RIFF"&&buf.subarray(8,12).toString()==="WEBP", ".xlsx":buf.subarray(0,4).toString()==="PK\x03\x04", ".docx":buf.subarray(0,4).toString()==="PK\x03\x04"};
  if(!signatures[ext])return res.status(400).json({error:"محتوای فایل با پسوند آن مطابقت ندارد."});
  if(ext===".xlsx"){const wb=new ExcelJS.Workbook();await wb.xlsx.load(buf);if(!wb.worksheets.length)return res.status(400).json({error:"فایل Excel معتبر نیست."});}
  if(ext===".docx"){const doc=await mammoth.extractRawText({buffer:buf});if(!doc.value.trim())return res.status(400).json({error:"فایل Word معتبر یا دارای متن قابل‌خواندن نیست."});}
  let scanStatus;
  try{scanStatus=await scanAttachmentWithClamAV(buf);}catch(e){return res.status(e.status||503).json({error:e.message||"اسکن فایل انجام نشد."});}
  if(scanStatus==="blocked")return res.status(422).json({error:"فایل به‌عنوان محتوای مشکوک شناسایی شد و ذخیره نشد."});
  const [[userUsage],[allUsage]]=await Promise.all([
    db.execute("SELECT COALESCE(SUM(file_size),0) AS used FROM file_attachments WHERE uploaded_by=?",[req.session.user.id]),
    db.execute("SELECT COALESCE(SUM(file_size),0) AS used FROM file_attachments")
  ]);
  if(Number(userUsage[0].used)+buf.length>50*1024*1024)return res.status(413).json({error:"سقف ذخیره فایل هر حساب در نسخه آزمایشی ۵۰ مگابایت است."});
  if(Number(allUsage[0].used)+buf.length>350*1024*1024)return res.status(507).json({error:"ظرفیت ذخیره‌سازی آزمایشی تکمیل شده است."});
  const mime={".pdf":"application/pdf",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".xlsx":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",".docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}[ext];
  const key=crypto.randomUUID(),hash=crypto.createHash("sha256").update(buf).digest();
  const [r]=await db.execute("INSERT INTO file_attachments (uploaded_by,request_id,report_id,mission_id,original_name,storage_key,mime_type,file_size,sha256,scan_status,file_data) VALUES (?,?,?,?,?,?,?,?,?,?,?)",[req.session.user.id,requestId,reportId,missionId,safeFileName(req.file.originalname),key,mime,buf.length,hash,scanStatus,buf]);
  await audit(req.session.user.id,"attachment_uploaded","file_attachment",r.insertId,{mimeType:mime,size:buf.length});
  res.status(201).json({id:r.insertId,name:safeFileName(req.file.originalname),size:buf.length});
});
app.get("/api/attachments/:id/download",auth,async(req,res)=>{const [rows]=await db.execute("SELECT f.*,COALESCE(w.employee_id,r.employee_id,a.employee_id,f.uploaded_by) AS owner_id FROM file_attachments f LEFT JOIN work_reports w ON w.id=f.report_id LEFT JOIN remote_work_requests r ON r.id=f.request_id LEFT JOIN mission_assignments a ON a.mission_id=f.mission_id AND a.employee_id=f.uploaded_by WHERE f.id=? LIMIT 1",[Number(req.params.id)]);const f=rows[0];if(!f)return res.status(404).send("فایل پیدا نشد.");if(req.session.user.role!=="president"&&f.owner_id!==req.session.user.id)return res.status(403).send("دسترسی مجاز نیست.");if(!["validated","clean"].includes(f.scan_status)||!f.file_data)return res.status(423).send("فایل هنوز برای دریافت آماده نیست.");const name=String(f.original_name||"download").replace(/[\r\n"]/g,"_");res.set("Cache-Control","private, no-store").set("X-Content-Type-Options","nosniff").set("Content-Disposition","attachment; filename*=UTF-8''"+encodeURIComponent(name)).type(f.mime_type||"application/octet-stream").send(Buffer.from(f.file_data));});
app.get("/api/attachments/:id/preview",auth,async(req,res)=>{
  const [rows]=await db.execute("SELECT f.*,COALESCE(w.employee_id,r.employee_id,a.employee_id,f.uploaded_by) AS owner_id FROM file_attachments f LEFT JOIN work_reports w ON w.id=f.report_id LEFT JOIN remote_work_requests r ON r.id=f.request_id LEFT JOIN mission_assignments a ON a.mission_id=f.mission_id AND a.employee_id=f.uploaded_by WHERE f.id=? LIMIT 1",[Number(req.params.id)]);
  const f=rows[0];if(!f)return res.status(404).send("فایل پیدا نشد.");
  if(req.session.user.role!=="president"&&f.owner_id!==req.session.user.id)return res.status(403).send("دسترسی مجاز نیست.");
  if(!["validated","clean"].includes(f.scan_status)||!f.file_data)return res.status(423).send("فایل هنوز برای پیش‌نمایش آماده نیست.");
  const buf=Buffer.from(f.file_data),ext=path.extname(f.original_name).toLowerCase();
  res.set("Cache-Control","private, no-store").set("X-Content-Type-Options","nosniff");
  if([".pdf",".png",".jpg",".jpeg",".webp"].includes(ext)){res.set("Content-Disposition","inline; filename=\"preview\"").type(f.mime_type).send(buf);return;}
  if(ext===".xlsx"){
    const wb=new ExcelJS.Workbook();await wb.xlsx.load(buf);const ws=wb.worksheets[0];let body="";
    const maxRow=Math.min(ws.rowCount,100),maxCol=Math.min(ws.columnCount,20);
    for(let r=1;r<=maxRow;r++){body+="<tr>";for(let c=1;c<=maxCol;c++){const cell=ws.getRow(r).getCell(c);body+="<td"+excelCellStyle(cell)+">"+escapeHtml(cell.text)+"</td>";}body+="</tr>";}
    res.type("html").send("<!doctype html><html lang='fa' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>پیش‌نمایش Excel</title><style>body{font-family:Tahoma,sans-serif;padding:16px;background:#f4f7f9}table{border-collapse:collapse;background:white;width:max-content;min-width:100%;font-size:13px}td{border:1px solid #dce5eb;padding:8px;min-width:80px;white-space:pre-wrap}</style><h3>"+escapeHtml(f.original_name)+"</h3><p>نمایش حداکثر ۱۰۰ ردیف و ۲۰ ستون نخست</p><table>"+body+"</table></html>");return;
  }
  if(ext===".docx"){
    const result=await mammoth.convertToHtml({buffer:buf});
    const clean=sanitizeHtml(result.value,{allowedTags:["p","h1","h2","h3","h4","strong","em","u","ol","ul","li","table","thead","tbody","tr","td","th","br","blockquote"],allowedAttributes:{},disallowedTagsMode:"discard"});
    res.type("html").send("<!doctype html><html lang='fa' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>پیش‌نمایش Word</title><style>body{font-family:Tahoma,sans-serif;line-height:2;padding:24px;max-width:1000px;margin:auto;color:#172b3a}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccd8df;padding:8px}</style><h3>"+escapeHtml(f.original_name)+"</h3>"+clean+"</html>");return;
  }
  res.status(415).send("پیش‌نمایش این نوع فایل پشتیبانی نمی‌شود.");
});
app.get("/api/missions",auth,async(req,res)=>{
  const [rows]=await db.execute(req.session.user.role==="president"
    ? "SELECT m.*,COUNT(a.id) AS assigned_count,SUM(a.status='submitted') AS submitted_count FROM work_missions m LEFT JOIN mission_assignments a ON a.mission_id=m.id GROUP BY m.id ORDER BY m.created_at DESC"
    : "SELECT m.*,a.status AS my_status,a.employee_note,(SELECT COUNT(*) FROM file_attachments f WHERE f.mission_id=m.id AND f.uploaded_by=a.employee_id) AS output_count,(SELECT MAX(f.created_at) FROM file_attachments f WHERE f.mission_id=m.id AND f.uploaded_by=a.employee_id) AS output_sent_at FROM mission_assignments a JOIN work_missions m ON m.id=a.mission_id WHERE a.employee_id=? ORDER BY m.created_at DESC",[...(req.session.user.role==="president"?[]:[req.session.user.id])]);
  res.json({missions:rows});
});
app.post("/api/missions",auth,president,requireCsrf,async(req,res)=>{
  const b=req.body||{};if(!b.title||!b.description||!b.dueAt)return res.status(400).json({error:"عنوان، شرح و مهلت الزامی است."});
  const recipients=b.audience==="all_employees"?(await db.execute("SELECT id FROM users WHERE role='employee' AND account_status='active'"))[0].map(x=>x.id):Array.isArray(b.employeeIds)?b.employeeIds.map(Number):[];
  if(!recipients.length)return res.status(400).json({error:"حداقل یک کارمند باید انتخاب شود."});
  const conn=await db.getConnection();try{await conn.beginTransaction();const [r]=await conn.execute("INSERT INTO work_missions (created_by,title,description,due_at,audience) VALUES (?,?,?,?,?)",[req.session.user.id,String(b.title),String(b.description),b.dueAt,b.audience==="all_employees"?"all_employees":"selected_employees"]);for(const id of recipients)await conn.execute("INSERT INTO mission_assignments (mission_id,employee_id) VALUES (?,?)",[r.insertId,id]);await conn.commit();await audit(req.session.user.id,"mission_created","work_mission",r.insertId,{recipients:recipients.length});res.status(201).json({id:r.insertId,assigned:recipients.length});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
});
app.post("/api/missions/:id/submit",auth,requireCsrf,async(req,res)=>{
  if(req.session.user.role!=="employee")return res.status(403).json({error:"فقط کارمند می‌تواند خروجی مأموریت خود را ارسال کند."});
  const note=String(req.body?.note||"").slice(0,2000),missionId=Number(req.params.id);
  const [r]=await db.execute("UPDATE mission_assignments SET status='submitted',employee_note=?,submitted_at=NOW() WHERE mission_id=? AND employee_id=?",[note,missionId,req.session.user.id]);
  if(!r.affectedRows)return res.status(404).json({error:"این مأموریت برای حساب شما ثبت نشده است."});
  await audit(req.session.user.id,"mission_output_submitted","mission_assignment",missionId,{hasNote:!!note});
  res.json({ok:true,status:"submitted"});
});
app.get("/api/notifications",auth,async(req,res)=>{
  const id=req.session.user.id;
  const [rows]=await db.execute(req.session.user.role==="president"
    ? "SELECT * FROM (SELECT 'message' AS kind,pm.id,CONCAT('پیام از طرف ',su.first_name,' ',su.last_name) AS title,LEFT(pm.body,180) AS body,pm.created_at,'messages' AS target FROM private_messages pm JOIN users su ON su.id=pm.sender_id WHERE pm.recipient_id=? AND pm.read_at IS NULL UNION ALL SELECT 'mission_submission' AS kind,a.id,CONCAT('خروجی مأموریت: ',m.title) AS title,CONCAT(u.first_name,' ',u.last_name,' · فایل یا توضیح مأموریت را ارسال کرده است') AS body,a.submitted_at AS created_at,'outputs' AS target FROM mission_assignments a JOIN work_missions m ON m.id=a.mission_id JOIN users u ON u.id=a.employee_id WHERE a.status='submitted' AND a.president_seen_at IS NULL) notices ORDER BY created_at DESC LIMIT 50"
    : "SELECT * FROM (SELECT 'message' AS kind,pm.id,CONCAT('پیام از طرف ',su.first_name,' ',su.last_name) AS title,LEFT(pm.body,180) AS body,pm.created_at,'messages' AS target FROM private_messages pm JOIN users su ON su.id=pm.sender_id WHERE pm.recipient_id=? AND pm.read_at IS NULL UNION ALL SELECT 'mission' AS kind,m.id,CONCAT('مأموریت جدید: ',m.title) AS title,CONCAT('مهلت انجام: ',DATE_FORMAT(m.due_at,'%Y-%m-%d'),' · این مأموریت برای شما ابلاغ شده است') AS body,m.created_at,'missions' AS target FROM mission_assignments a JOIN work_missions m ON m.id=a.mission_id WHERE a.employee_id=? AND a.status IN ('assigned','in_progress') AND a.employee_seen_at IS NULL) notices ORDER BY created_at DESC LIMIT 50",req.session.user.role==="president"?[id]:[id,id]);
  res.set("Cache-Control","no-store").json({notifications:rows});
});
app.get("/api/notifications/counts",auth,async(req,res)=>{
  const id=req.session.user.id;
  const [[msg]]=await db.execute("SELECT COUNT(*) AS n FROM private_messages WHERE recipient_id=? AND read_at IS NULL",[id]);
  if(req.session.user.role==="president"){
    const [[out]]=await db.execute("SELECT COUNT(*) AS n FROM mission_assignments WHERE status='submitted' AND president_seen_at IS NULL");
    const [[reqs]]=await db.execute("SELECT COUNT(*) AS n FROM remote_work_requests WHERE status IN ('pending','revision_requested') AND president_seen_at IS NULL");
    const outputs=Number(out.n||0),messages=Number(msg.n||0),requests=Number(reqs.n||0);
    return res.set("Cache-Control","no-store").json({messages,outputs,missions:outputs,requests,total:messages+outputs+requests});
  }
  const [[missions]]=await db.execute("SELECT COUNT(*) AS n FROM mission_assignments WHERE employee_id=? AND status IN ('assigned','in_progress') AND employee_seen_at IS NULL",[id]);
  const m=Number(msg.n||0),ms=Number(missions.n||0);
  res.set("Cache-Control","no-store").json({messages:m,missions:ms,outputs:0,requests:0,total:m+ms});
});
app.post("/api/requests/seen",auth,president,requireCsrf,async(_req,res)=>{await db.execute("UPDATE remote_work_requests SET president_seen_at=NOW() WHERE status IN ('pending','revision_requested') AND president_seen_at IS NULL");res.json({ok:true});});
app.post("/api/missions/seen",auth,requireCsrf,async(req,res)=>{if(req.session.user.role!=="employee")return res.status(403).json({error:"دسترسی مجاز نیست."});await db.execute("UPDATE mission_assignments SET employee_seen_at=NOW() WHERE employee_id=? AND status IN ('assigned','in_progress') AND employee_seen_at IS NULL",[req.session.user.id]);res.json({ok:true});});
app.post("/api/missions/outputs/seen",auth,president,requireCsrf,async(_req,res)=>{await db.execute("UPDATE mission_assignments SET president_seen_at=NOW() WHERE status='submitted' AND president_seen_at IS NULL");res.json({ok:true});});
app.get("/api/messages/unread-count",auth,async(req,res)=>{
  const [rows]=await db.execute("SELECT COUNT(*) AS n FROM private_messages WHERE recipient_id=? AND read_at IS NULL",[req.session.user.id]);
  res.set("Cache-Control","no-store").json({unreadCount:Number(rows[0]?.n||0)});
});
app.get("/api/messages/:userId",auth,async(req,res)=>{
  const other=Number(req.params.userId);if(req.session.user.role!=="president" && other!==1)return res.status(403).json({error:"دسترسی به این گفت‌وگو مجاز نیست."});
  await db.execute("UPDATE private_messages SET read_at=NOW() WHERE sender_id=? AND recipient_id=? AND read_at IS NULL",[other,req.session.user.id]);
  const [rows]=await db.execute("SELECT id,sender_id,recipient_id,body,read_at,created_at FROM private_messages WHERE (sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?) ORDER BY created_at ASC LIMIT 300",[req.session.user.id,other,other,req.session.user.id]);
  res.json({messages:rows});
});
app.post("/api/messages",auth,requireCsrf,async(req,res)=>{
  const to=Number(req.body?.recipientId),body=String(req.body?.body||"").trim();if(!to||!body||body.length>5000)return res.status(400).json({error:"گیرنده و پیام معتبر الزامی است."});
  const [users]=await db.execute("SELECT id,role FROM users WHERE id=? AND account_status='active'",[to]);if(!users.length)return res.status(404).json({error:"گیرنده پیدا نشد."});
  if(req.session.user.role==="employee" && users[0].role!=="president")return res.status(403).json({error:"کارمند فقط می‌تواند به رئیس دانشگاه پیام دهد."});
  if(req.session.user.role==="president" && users[0].role!=="employee")return res.status(400).json({error:"گیرنده باید کارمند باشد."});
  const [r]=await db.execute("INSERT INTO private_messages (sender_id,recipient_id,body) VALUES (?,?,?)",[req.session.user.id,to,body]);
  res.status(201).json({id:r.insertId});
});
// Serve only the public app shell; never expose source code, SQL migrations, or environment examples.
app.get(["/","/index.html"],(_req,res)=>res.sendFile(path.join(__dirname,"index.html")));
app.get("/campus-bg-base64.txt",(_req,res)=>res.type("text/plain").sendFile(path.join(__dirname,"campus-bg-base64.txt")));
app.get("/archive.js",(_req,res)=>res.type("application/javascript").sendFile(path.join(__dirname,"archive.js")));
app.get("/outputs.js",(_req,res)=>res.type("application/javascript").sendFile(path.join(__dirname,"outputs.js")));
app.get("/manifest.webmanifest",(_req,res)=>res.type("application/manifest+json").sendFile(path.join(__dirname,"manifest.webmanifest")));
app.get("/sw.js",(_req,res)=>res.type("application/javascript").sendFile(path.join(__dirname,"sw.js")));
app.get("/farhangian-portal-hero.webp",(_req,res)=>res.type("image/webp").sendFile(path.join(__dirname,"farhangian-portal-hero.webp")));
app.get("/cfu-khorasan-blue.png",(_req,res)=>res.type("image/png").sendFile(path.join(__dirname,"cfu-khorasan-blue.png")));
app.get("/cfu-khorasan-blue.svg",(_req,res)=>res.type("image/svg+xml").sendFile(path.join(__dirname,"cfu-khorasan-blue.svg")));
app.get("/circular-cover.jpg",(_req,res)=>res.type("image/jpeg").sendFile(path.join(__dirname,"circular-cover.jpg")));
app.use((err,_req,res,_next)=>{
  if(err instanceof multer.MulterError){
    const tooLarge=err.code==="LIMIT_FILE_SIZE";
    return res.status(tooLarge?413:400).json({error:tooLarge?"حجم فایل بیش از ۵ مگابایت است.":"بارگذاری فایل ناموفق بود."});
  }
  console.error(err);
  res.status(500).json({error:"خطای داخلی سامانه؛ شناسه پیگیری در گزارش سرور ثبت شد."});
});

await migrate();
app.listen(port,"0.0.0.0",()=>console.log(`Farhangian remote-work demo listening on ${port}`));
