#!/usr/bin/env bash
set -Eeuo pipefail

BASE_URL="${STAGING_BASE_URL:-https://farhangian-remote-work-api-staging.up.railway.app}"
OUT_DIR="${PLAYWRIGHT_ARTIFACT_DIR:-/tmp/farhangian-playwright}"
EXPECTED_LOGO="https://cfu.ac.ir/images/www/fa/website/original/2025/1744016364-67f393ec5b150-logo2-1.png"
mkdir -p "$OUT_DIR"

cleanup() {
  playwright-cli close >/dev/null 2>&1 || true
}
trap cleanup EXIT

playwright-cli open "$BASE_URL"
playwright-cli resize 1366 900
playwright-cli snapshot --filename="$OUT_DIR/desktop.snapshot.txt"

playwright-cli eval "JSON.stringify((()=>{const img=document.querySelector('.auth-mark');const gate=document.querySelector('#authGate');return {title:document.title,authGateVisible:!!gate&&getComputedStyle(gate).display!=='none',loginFormVisible:!!document.querySelector('#loginForm')&&getComputedStyle(document.querySelector('#loginForm')).display!=='none',campusImagePresent:!!document.querySelector('.campus-photo-layer'),logoSrc:img?.getAttribute('src')||'',logoLoaded:!!img&&img.complete&&img.naturalWidth>=50&&img.naturalHeight>=60,logoNaturalWidth:img?.naturalWidth||0,logoNaturalHeight:img?.naturalHeight||0,logoWidth:img?Math.round(img.getBoundingClientRect().width):0,scrollWidth:document.documentElement.scrollWidth,viewportWidth:window.innerWidth}})())" --format=string --filename="$OUT_DIR/desktop.json"
playwright-cli screenshot --filename="$OUT_DIR/login-desktop.png"

node --input-type=module - "$OUT_DIR/desktop.json" "$EXPECTED_LOGO" <<'NODE'
import fs from "node:fs";
const data=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const expected=process.argv[3];
const failures=[];
if(!data.authGateVisible)failures.push("login gate is not visible");
if(!data.loginFormVisible)failures.push("login form is not visible");
if(data.campusImagePresent)failures.push("campus photo is still present");
if(data.logoSrc!==expected)failures.push("official university emblem URL is not used");
if(!data.logoLoaded)failures.push("official university emblem did not load");
if(data.logoWidth<150)failures.push("desktop emblem is too small: "+data.logoWidth+"px");
if(data.scrollWidth>data.viewportWidth)failures.push("desktop horizontal overflow: "+data.scrollWidth+" > "+data.viewportWidth);
if(failures.length){console.error("Desktop login visual test failed:",failures.join("; "));process.exit(1);}
console.log("PASS desktop login visual:",JSON.stringify(data));
NODE

playwright-cli resize 390 844
playwright-cli eval "JSON.stringify((()=>{const img=document.querySelector('.auth-mark');return {logoLoaded:!!img&&img.complete&&img.naturalWidth>=50&&img.naturalHeight>=60,logoNaturalWidth:img?.naturalWidth||0,logoNaturalHeight:img?.naturalHeight||0,logoWidth:img?Math.round(img.getBoundingClientRect().width):0,scrollWidth:document.documentElement.scrollWidth,viewportWidth:window.innerWidth,authGateVisible:getComputedStyle(document.querySelector('#authGate')).display!=='none'}})())" --format=string --filename="$OUT_DIR/mobile.json"
playwright-cli screenshot --filename="$OUT_DIR/login-mobile.png"

node --input-type=module - "$OUT_DIR/mobile.json" <<'NODE'
import fs from "node:fs";
const data=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const failures=[];
if(!data.authGateVisible)failures.push("mobile login gate is not visible");
if(!data.logoLoaded)failures.push("mobile university emblem did not load");
if(data.logoWidth<100)failures.push("mobile emblem is too small: "+data.logoWidth+"px");
if(data.scrollWidth>data.viewportWidth)failures.push("mobile horizontal overflow: "+data.scrollWidth+" > "+data.viewportWidth);
if(failures.length){console.error("Mobile login visual test failed:",failures.join("; "));process.exit(1);}
console.log("PASS mobile login visual:",JSON.stringify(data));
NODE
