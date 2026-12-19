/* ES Trainers AI: data client. (The file keeps its historical name; it contains NO Firebase SDK and the page never reads Firestore directly.)
   Every data-dependent question goes through the SEPARATE ES Trainers AI Google Apps Script web app (ai-backend.gs + aifiredata.gs), which
   validates the operation, reads Firestore read-only with its own allow-lists and returns minimal, sanitized JSON.
   Browser rules used here: GET (no headers) for reads without personal input; POST with Content-Type text/plain (a CORS "simple request": no preflight,
   which Apps Script cannot answer) for operations that carry a team name; credentials "omit"; the response must be valid JSON of the expected shape.
   NOT verified: that a browser on localhost / GitHub Pages / estrainers.in can read the response of a real deployment. See tests/connectivity.html. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.ESAIData=factory()})(typeof self!=="undefined"?self:this,function(){
"use strict";
const BACKEND_RE=/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const MAX_BODY_CHARS=200000;
const TID_RE=/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/;
function newClientId(){
  try{const a=new Uint8Array(12);(globalThis.crypto||{}).getRandomValues(a);return Array.from(a).map(b=>b.toString(16).padStart(2,"0")).join("")}catch{return String(Math.random()).slice(2,14).padEnd(12,"0")}
}
async function readJson(res,limit){
  const t=await res.text();
  if(typeof t!=="string"||t.length>limit)throw new Error("too_big");
  const d=JSON.parse(t);
  if(!d||typeof d!=="object"||typeof d.ok!=="boolean")throw new Error("bad_shape");
  return d;
}
/* config: {url, fetchImpl?, timeoutMs?, cid?} */
function createApiClient(config){
  const url=config&&config.url,f=(config&&config.fetchImpl)||(typeof fetch!=="undefined"?fetch.bind(globalThis):null);
  const timeoutMs=(config&&config.timeoutMs)||15000,cid=(config&&config.cid)||newClientId();
  const inflight=new Map(),stats={requests:0,deduped:0};
  const usable=()=>!!(url&&BACKEND_RE.test(url)&&f);
  async function call(method,op,params){
    if(!usable())return{ok:false,code:"unavailable"};
    const key=method+"|"+op+"|"+JSON.stringify(params||{});
    if(inflight.has(key)){stats.deduped++;return inflight.get(key)}      // a double click or a repeated question shares one request
    const p=(async()=>{
      const ctl=typeof AbortController!=="undefined"?new AbortController():null,tm=ctl?setTimeout(()=>ctl.abort(),timeoutMs):null;
      stats.requests++;
      try{
        const res=method==="GET"
          ?await f(url+"?op="+encodeURIComponent(op)+"&cid="+encodeURIComponent(cid),{method:"GET",redirect:"follow",credentials:"omit",cache:"no-store",signal:ctl?ctl.signal:undefined})
          :await f(url,{method:"POST",redirect:"follow",credentials:"omit",cache:"no-store",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({op,cid,...params}),signal:ctl?ctl.signal:undefined});
        return await readJson(res,MAX_BODY_CHARS);
      }catch(e){return{ok:false,code:"unavailable"}}
      finally{if(tm)clearTimeout(tm);inflight.delete(key)}
    })();
    inflight.set(key,p);return p;
  }
  const teamStatus=d=>{
    if(d.ok)return null;
    return d.code==="disabled"?"disabled":d.code==="rate_limited"||d.code==="busy"?"rate_limited":d.code==="not_found"?"not_found":"unavailable";
  };
  return{
    stats,cid,usable,
    async listTournaments(){
      const d=await call("GET","listTournaments");
      return d.ok&&Array.isArray(d.tournaments)?{ok:true,tournaments:d.tournaments,asOf:typeof d.asOf==="string"?d.asOf:new Date().toISOString(),truncated:!!d.truncated}:{ok:false,code:d.code||"unavailable"};
    },
    async getTournament(tournamentId){
      if(!TID_RE.test(String(tournamentId)))return{ok:false,code:"bad_request"};
      const d=await call("POST","getTournament",{tournamentId});
      return d.ok&&d.tournament&&typeof d.tournament==="object"?{ok:true,tournament:d.tournament,asOf:typeof d.asOf==="string"?d.asOf:new Date().toISOString()}:{ok:false,code:d.code||"unavailable"};
    },
    /* -> {status:"active"|"inactive"|"disabled"|"rate_limited"|"not_found"|"unavailable"} */
    async checkTeam({tournamentId,teamName}){
      if(!TID_RE.test(String(tournamentId)))return{status:"unavailable"};
      const d=await call("POST","checkTeamRegistration",{tournamentId,teamName});
      return d.ok?{status:d.active===true?"active":"inactive"}:{status:teamStatus(d)};
    },
    /* -> {status:"public",email}|{status:"not_public"}|{status:"inactive"}|"disabled"|"rate_limited"|"not_found"|"unavailable" */
    async getPublicContact({tournamentId,teamName}){
      if(!TID_RE.test(String(tournamentId)))return{status:"unavailable"};
      const d=await call("POST","getApprovedPublicContact",{tournamentId,teamName});
      if(!d.ok)return{status:teamStatus(d)};
      if(d.active!==true)return{status:"inactive"};
      return d.available===true&&typeof d.email==="string"?{status:"public",email:d.email}:{status:"not_public"};
    },
  };
}

/* Synthetic data for development (config DEMO_DATA). Clearly fake; never enable on the production site. Same interface as the client. */
function createDemoData(nowMs){
  const now=nowMs||Date.now(),day=86400000;
  const docs=[
    {id:"demo-04",title:"ES Trainers BGMI Tournament #04",status:"registration_open",registrationEnabled:true,match:"Erangel (Ranked)",date:new Date(now+10*day).toISOString(),entryFee:"₹300 / team",entryFeeInr:300,prizePool:"₹500",maxTeams:20,registeredTeams:7,rules:"Demo rules: four players per team."},
    {id:"demo-05",title:"ES Trainers BGMI Tournament #05",status:"upcoming",registrationEnabled:false,match:"Miramar",date:new Date(now+20*day).toISOString(),entryFee:"₹200 / team",entryFeeInr:200,prizePool:"₹300",maxTeams:20,registeredTeams:0,rules:"Demo rules."},
    {id:"demo-06",title:"ES Trainers BGMI Weekend Cup",status:"registration_open",registrationEnabled:true,match:"Sanhok",date:new Date(now+30*day).toISOString(),entryFeeInr:150,prizePool:"₹250",maxTeams:16,registeredTeams:16,rules:"Demo rules."},
    {id:"demo-testing",title:"Testing Match",status:"upcoming",registrationEnabled:false,match:"Erangel (Ranked)",date:new Date(now+3*day).toISOString(),entryFee:"₹300 / team",entryFeeInr:300,prizePool:"₹500",maxTeams:20,registeredTeams:1,rules:"Demo: this is a testing match."},
    {id:"demo-pay-test",title:"test payment",status:"registration_open",registrationEnabled:true,isTest:true,date:new Date(now+40*day).toISOString(),entryFeeInr:1,maxTeams:20,registeredTeams:0,rules:"Demo: payment test, hidden by isTest."},
    {id:"bgmi-test-1",title:"HIDDEN TEST TOURNAMENT",status:"upcoming",registrationEnabled:false,date:new Date(now+5*day).toISOString(),entryFeeInr:300,maxTeams:20,registeredTeams:1,rules:"x"},
  ];
  const teams={"demo-04":{"alpha squad":{active:true,email:null},"public mail team":{active:true,email:"demo-contact@example.com"},"ghost team":{active:false}},"demo-06":{"full house":{active:true,email:null}}};
  const norm=n=>String(n).toLowerCase().replace(/\s+/g," ").trim();
  const visible=()=>docs.filter(d=>!/^bgmi-test-/i.test(d.id)&&d.isTest!==true).map(d=>({...d}));
  return{docs,data:{
    async listTournaments(){return{ok:true,tournaments:visible(),asOf:new Date(now).toISOString()}},
    async getTournament(id){const t=visible().find(x=>x.id===id);return t?{ok:true,tournament:t,asOf:new Date(now).toISOString()}:{ok:false,code:"not_found"}},
    async checkTeam({tournamentId,teamName}){const r=(teams[tournamentId]||{})[norm(teamName)];return{status:r&&r.active?"active":"inactive"}},
    async getPublicContact({tournamentId,teamName}){const r=(teams[tournamentId]||{})[norm(teamName)];if(!r||!r.active)return{status:"inactive"};return r.email?{status:"public",email:r.email}:{status:"not_public"}},
  }};
}
return{createApiClient,createDemoData,newClientId,BACKEND_RE,TID_RE};
});
