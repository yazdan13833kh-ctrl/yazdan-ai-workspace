#!/usr/bin/env bash
set -Eeuo pipefail

BASE_URL="${STAGING_BASE_URL:-https://farhangian-remote-work-api-staging.up.railway.app}"
OUT_DIR="${PLAYWRIGHT_ARTIFACT_DIR:-/tmp/farhangian-playwright}"
EXPECTED_LOGO="https://farafile.ir/content/productpic/5d7cb146-16ef-4f0c-ab67-455c574567cf.jpg"
EXPECTED_OFFICIAL="https://cfu.ac.ir/images/www/fa/website/original/2025/1744016364-67f393ec5b150-logo2-1.png"
mkdir -p "$OUT_DIR"

cleanup() {
  playwright-cli close >/dev/null 2>&1 || true
}
trap cleanup EXIT

playwright-cli open "$BASE_URL"
playwright-cli resize 1366 900
playwright-cli snapshot --filename="$OUT_DIR/desktop.snapshot.txt"

playwright-cli eval "JSON.stringify((()=>{const img=document.querySelector('.auth-mark');const gate=document.querySelector('#authGate');const brand=document.querySelector('.brand-mark');const topLogo=document.querySelector('.top-logo');const divider=getComputedStyle(document.querySelector('.auth-visual'),'::before');return {title:document.title,officialBrandSrc:brand?.getAttribute('src')||'',topLogoSrc:topLogo?.getAttribute('src')||'',dividerVisible:divider.display!=="none"&&divider.content!=="none",authGateVisible:!!gate&&getComputedStyle(gate).display!=='none',loginFormVisible:!!document.querySelector('#loginForm')&&getComputedStyle(document.querySelector('#loginForm')).display!=='none',campusImagePresent:!!document.querySelector('.campus-photo-layer'),logoSrc:img?.getAttribute('src')||'',logoLoaded:!!img&&img.complete&&img.naturalWidth>=50&&img.naturalHeight>=60,logoNaturalWidth:img?.naturalWidth||0,logoNaturalHeight:img?.naturalHeight||0,logoWidth:img?Math.round(img.getBoundingClientRect().width):0,authBackground:getComputedStyle(gate).backgroundImage,scrollWidth:document.documentElement.scrollWidth,viewportWidth:window.innerWidth}})())" --format=string --filename="$OUT_DIR/desktop.json"
playwright-cli screenshot --filename="$OUT_DIR/login-desktop.png"

node --input-type=module - "$OUT_DIR/desktop.json" "$EXPECTED_LOGO" "$EXPECTED_OFFICIAL" <<'NODE'
import fs from "node:fs";
const data=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const expected=process.argv[3];
const official=process.argv[4];
const failures=[];
if(!data.authGateVisible)failures.push("login gate is not visible");
if(!data.loginFormVisible)failures.push("login form is not visible");
if(data.campusImagePresent)failures.push("campus photo is still present");
if(data.logoSrc!==expected)failures.push("3D login hero artwork URL is not used");
if(!data.officialBrandSrc.startsWith(official)||!data.topLogoSrc.startsWith(official))failures.push("official Farhangian emblem is not used for the app brand/header");
if(!data.dividerVisible)failures.push("curved login divider is not visible");
if(!data.logoLoaded)failures.push("3D login hero artwork did not load");
if(data.logoWidth<150)failures.push("desktop hero artwork is too small: "+data.logoWidth+"px");
if(!data.authBackground.includes("rgb(245, 240, 228)")||!data.authBackground.includes("rgb(229, 234, 220)"))failures.push("login background does not use the cream/soft-green institutional palette: "+data.authBackground);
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
if(!data.logoLoaded)failures.push("mobile 3D login hero artwork did not load");
if(data.logoWidth<100)failures.push("mobile hero artwork is too small: "+data.logoWidth+"px");
if(data.scrollWidth>data.viewportWidth)failures.push("mobile horizontal overflow: "+data.scrollWidth+" > "+data.viewportWidth);
if(failures.length){console.error("Mobile login visual test failed:",failures.join("; "));process.exit(1);}
console.log("PASS mobile login visual:",JSON.stringify(data));
NODE

playwright-cli open "$BASE_URL/?preview=1"
playwright-cli eval "JSON.stringify((()=>{const visible=e=>!!e&&!e.hidden&&getComputedStyle(e).display!=='none';document.querySelector('[data-preview-role=employee]')?.click();return {dashboardVisible:visible(document.querySelector('#dashboard')),employeeDashboardVisible:visible(document.querySelector('#employeeDashboard')),presidentDashboardVisible:visible(document.querySelector('#presidentDashboard')),employeePanelCardVisible:visible(document.querySelector('#employeePanelCard')),presidentPanelCardVisible:visible(document.querySelector('#presidentPanelCard')),presidentOnlyNavVisible:[...document.querySelectorAll('#sideMenu .nav button[data-roles]')].some(b=>!b.hidden&&b.dataset.roles.split(',').includes('president')&&!b.dataset.roles.split(',').includes('employee')),employeeNavVisible:[...document.querySelectorAll('#sideMenu .nav button[data-roles]')].some(b=>!b.hidden&&b.dataset.roles.split(',').includes('employee'))}})())" --format=string --filename="$OUT_DIR/employee-role.json"
node --input-type=module - "$OUT_DIR/employee-role.json" <<'NODE'
import fs from "node:fs";
const data=JSON.parse(fs.readFileSync(process.argv[2],"utf8")),failures=[];
if(!data.dashboardVisible)failures.push("dashboard hidden for employee");
if(!data.employeeDashboardVisible)failures.push("employee dashboard hidden");
if(data.presidentDashboardVisible)failures.push("president dashboard visible to employee");
if(!data.employeePanelCardVisible||data.presidentPanelCardVisible)failures.push("role overview cards are not isolated");
if(!data.employeeNavVisible)failures.push("employee navigation missing");
if(data.presidentOnlyNavVisible)failures.push("president-only navigation visible to employee");
if(failures.length){console.error("Employee role isolation failed:",failures.join("; "));process.exit(1);}
console.log("PASS employee role isolation:",JSON.stringify(data));
NODE

playwright-cli eval "JSON.stringify((()=>{const visible=e=>!!e&&!e.hidden&&getComputedStyle(e).display!=='none';document.querySelector('[data-preview-role=president]')?.click();return {dashboardVisible:visible(document.querySelector('#dashboard')),employeeDashboardVisible:visible(document.querySelector('#employeeDashboard')),presidentDashboardVisible:visible(document.querySelector('#presidentDashboard')),employeePanelCardVisible:visible(document.querySelector('#employeePanelCard')),presidentPanelCardVisible:visible(document.querySelector('#presidentPanelCard')),employeeOnlyNavVisible:[...document.querySelectorAll('#sideMenu .nav button[data-roles]')].some(b=>!b.hidden&&b.dataset.roles.split(',').includes('employee')&&!b.dataset.roles.split(',').includes('president')),presidentNavVisible:[...document.querySelectorAll('#sideMenu .nav button[data-roles]')].some(b=>!b.hidden&&b.dataset.roles.split(',').includes('president'))}})())" --format=string --filename="$OUT_DIR/president-role.json"
node --input-type=module - "$OUT_DIR/president-role.json" <<'NODE'
import fs from "node:fs";
const data=JSON.parse(fs.readFileSync(process.argv[2],"utf8")),failures=[];
if(!data.dashboardVisible)failures.push("dashboard hidden for president");
if(!data.presidentDashboardVisible)failures.push("president dashboard hidden");
if(data.employeeDashboardVisible)failures.push("employee dashboard visible to president");
if(!data.presidentPanelCardVisible||data.employeePanelCardVisible)failures.push("role overview cards are not isolated");
if(!data.presidentNavVisible)failures.push("president navigation missing");
if(data.employeeOnlyNavVisible)failures.push("employee-only navigation visible to president");
if(failures.length){console.error("President role isolation failed:",failures.join("; "));process.exit(1);}
console.log("PASS president role isolation:",JSON.stringify(data));
NODE
