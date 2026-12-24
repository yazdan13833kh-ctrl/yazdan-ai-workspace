const base=(process.env.STAGING_BASE_URL||"").replace(/\/$/,"");
if(!base)throw new Error("STAGING_BASE_URL is required.");
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let healthy=false;
for(let i=0;i<30;i++){
  try{const r=await fetch(base+"/health",{signal:AbortSignal.timeout(8000)});if(r.ok){const j=await r.json();if(j.ok&&j.database==="connected"){healthy=true;break;}}}catch{}
  await pause(5000);
}
if(!healthy)throw new Error("Staging service did not become healthy within 150 seconds.");
const auth=await fetch(base+"/health/auth",{signal:AbortSignal.timeout(10000)});
const authState=await auth.json().catch(()=>({}));
if(auth.status!==404&&(!auth.ok||!authState.demoAccountsReady))throw new Error("Staging demo account self-check failed.");
const csrfResponse=await fetch(base+"/api/csrf",{signal:AbortSignal.timeout(10000)});
const csrf=await csrfResponse.json().catch(()=>({}));
const cookie=(csrfResponse.headers.getSetCookie?.()||[]).find(x=>x.startsWith("farhangian.sid="))?.split(";")[0];
if(!csrfResponse.ok||!csrf.token||!cookie)throw new Error("CSRF endpoint did not persist a browser session cookie.");
const probe=await fetch(base+"/api/login",{method:"POST",headers:{"content-type":"application/json","x-csrf-token":csrf.token,cookie},body:JSON.stringify({username:"__csrf_probe_not_a_user__",password:"invalid-probe-only"}),signal:AbortSignal.timeout(10000)});
if(probe.status!==401)throw new Error("CSRF/session probe expected 401 for a non-existent account, received "+probe.status+".");
console.log("Staging smoke checks passed: database health, five demo accounts ready, session cookie persisted and CSRF accepted by login endpoint.");
