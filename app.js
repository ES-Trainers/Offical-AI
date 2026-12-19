/* ES Trainers AI v0.4: page logic. Rendering, composer, viewport and keyboard code come from the original page; v0.4 adds Export Chat, voice typing and a toast,
   removes sign-in completely, and sends every data question to the separate Apps Script backend through firebase.js (no Firebase SDK, no direct Firestore read).
   Nothing is stored: not the chat, not the voice transcript, not a client id (it lives in memory for one page load). */
(()=>{
"use strict";
const LOGO="assets/logo.png";
const RT=window.ES_AI_CONFIG||{};
let ORG={name:"ES Trainers",website:"https://estrainers.in/",email:"",whatsapp:"",instagram:"",instagramHandle:""};
const state={busy:false,es:null,log:[]};
let engine=null,initPromise=null,dataMode="none";

/* ============ 7. Rendering (escape first, then a small allow-list of formatting) ============ */
const $=id=>document.getElementById(id);
const el={fab:$("fab"),win:$("win"),log:$("log"),input:$("input"),send:$("send"),form:$("form"),offline:$("offline"),demo:$("demo"),mic:$("mic"),voiceRow:$("voiceRow"),vlang:$("vlang"),voiceStatus:$("voiceStatus"),toast:$("toast")};
const esc=s=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LINK_HOSTS=new Set(["estrainers.in","www.estrainers.in","chat.whatsapp.com","instagram.com","www.instagram.com"]);
const okUrl=u=>{try{const x=new URL(u.replace(/&amp;/g,"&"));return x.protocol==="https:"&&LINK_HOSTS.has(x.hostname)}catch{return false}};
function inline(s){
 return s.replace(/(https?:\/\/[^\s<]+)|([\w.+-]+@[\w-]+\.[\w.-]+[\w])|\*\*(.+?)\*\*/g,(m,url,mail,bold)=>{
  if(bold)return`<b>${bold}</b>`;
  if(mail)return mail.toLowerCase()===ORG.email.toLowerCase()?`<a href="mailto:${mail}">${mail}</a>`:mail;
  const t=url.match(/[.,!?)]+$/)?.[0]||"",u=url.slice(0,url.length-t.length);
  return okUrl(u)?`<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>${t}`:u+t;   /* anything not allow-listed stays inert text */
 });
}
function md(text){
 const out=[];let list=null;const close=()=>{if(list){out.push(`</${list}>`);list=null}};
 for(const l of esc(text).split("\n")){
  let m;
  if(m=l.match(/^\s*[-•]\s+(.*)/)){if(list!=="ul"){close();out.push("<ul>");list="ul"}out.push(`<li>${inline(m[1])}</li>`)}
  else if(m=l.match(/^\s*\d+[.)]\s+(.*)/)){if(list!=="ol"){close();out.push("<ol>");list="ol"}out.push(`<li>${inline(m[1])}</li>`)}
  else{close();if(l.trim())out.push(`<p>${inline(l)}</p>`)}
 }
 close();return out.join("");
}
const clock=()=>new Date().toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
const scrollEnd=()=>{const t=el.log.scrollHeight;if(el.log.scrollTo&&!reduced.matches)el.log.scrollTo({top:t,behavior:"smooth"});else el.log.scrollTop=t};
const clearChips=()=>el.log.querySelectorAll(".qr").forEach(n=>n.remove());
const mailto=()=>`mailto:${ORG.email}?subject=${encodeURIComponent("ES Trainers support request")}&body=${encodeURIComponent("Team name:\nTournament:\nRegistration ID or payment ID:\nLeader email:\nWhat happened:\n")}`;
const BCP={en:"en",hinglish:"hi-Latn",hi:"hi",gu:"gu"};

function addMsg(role,text,o={}){
 const m=document.createElement("div");m.className=`msg ${role==="user"?"me":"bot"}${o.error?" err":""}`;
 if(o.key){m.dataset.intent=o.key;m.dataset.lang=o.lang}
 const line=document.createElement("div");line.className="line";
 if(role!=="user"){const a=document.createElement("img");a.src=LOGO;a.alt="";a.width=a.height=28;line.appendChild(a)}
 const b=document.createElement("div");b.className="bub";
 if(o.lang)b.lang=BCP[o.lang];
 b.innerHTML=`<span class="sr">${role==="user"?"You: ":"ES Trainers AI: "}</span>`+(role==="user"?`<p>${esc(text).replace(/\n/g,"<br>")}</p>`:md(text));
 if(o.actions&&(o.actions===true||o.actions.length)){
  const d=document.createElement("div");d.className="acts";
  const list=o.actions===true?["contact_support","whatsapp"]:o.actions;
  list.forEach((k,i)=>{
   const a=document.createElement("a");a.className="act"+(i===0?" primary":"");
   if(k==="contact_support"){a.href=mailto();a.textContent="Contact Support"}
   else if(k==="whatsapp"){a.href=ORG.whatsapp;a.target="_blank";a.rel="noopener noreferrer";a.textContent="WhatsApp community"}
   else return;
   d.appendChild(a);
  });
  if(d.children.length)b.appendChild(d);
 }
 if(o.meta){const mt=document.createElement("div");mt.className="meta";mt.textContent=o.meta;b.appendChild(mt)}
 if(o.retry){const r=document.createElement("button");r.type="button";r.className="retry";r.textContent="Try again";r.onclick=()=>{m.remove();respond(o.retry)};b.appendChild(r)}
 line.appendChild(b);m.appendChild(line);
 const t=document.createElement("div");t.className="time";t.textContent=clock();m.appendChild(t);
 if(o.chips){const q=document.createElement("div");q.className="qr";q.setAttribute("role","group");q.setAttribute("aria-label","Suggested replies");
  o.chips.forEach(c=>{const x=document.createElement("button");x.type="button";x.className="chip";x.textContent=c;x.onclick=()=>submit(c);q.appendChild(x)});m.appendChild(q)}
 state.log.push({role:role==="user"?"Player":"ES Trainers AI",text:String(text),ts:new Date()});   /* what Export Chat writes: visible text only */
 el.log.appendChild(m);scrollEnd();return m;
}
function typing(){
 const d=document.createElement("div");d.className="msg bot typing";d.setAttribute("role","status");
 d.innerHTML=`<div class="line"><img src="${LOGO}" alt="" width="28" height="28"><div class="bub"><span class="sr">ES Trainers AI is typing</span><i></i><i></i><i></i></div></div>`;
 el.log.appendChild(d);scrollEnd();return d;
}
const ICONS=["M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3","M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8","M2 6h20v12H2zM2 10h20","M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zM17 14h3v5h-3z","M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5","M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4zM4 16a4 4 0 0 1 4-4h12"];
const SUGGEST=["Which tournaments are open?","How do I register my team?","Money deducted but no confirmation","How can I contact support?","How do refunds work?","Show me tournament rules"];
function welcome(notice){
 el.log.innerHTML="";state.es=engine?engine.newState():null;state.log=[];
 const w=document.createElement("div");w.className="welcome";
 w.innerHTML=`<img src="${LOGO}" alt="" width="80" height="80"><h2>Welcome to ES Trainers AI</h2><p>Your official assistant for BGMI tournaments, registration, payments and refunds.</p><div class="langs" aria-label="Supported languages"><span>English</span><span>हिंदी</span><span>Hinglish</span><span>ગુજરાતી</span></div><div class="grid"></div>${notice?`<p class="signed" role="status">${esc(notice)}</p>`:""}`;
 const g=w.querySelector(".grid");
 SUGGEST.forEach((s,i)=>{const b=document.createElement("button");b.type="button";
  b.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[i]}"/></svg><span></span>`;
  b.lastChild.textContent=s;b.onclick=()=>submit(s);g.appendChild(b)});
 el.log.appendChild(w);
}

/* ============ 8. Start-up and conversation flow ============ */
function setBanner(m){
  const d=el.demo;
  if(m==="online"){d.hidden=true;return}
  d.hidden=false;d.className="banner "+(m==="unavailable"||m==="kbfail"?"off":"demo");
  d.textContent={
    connecting:"Starting up. Live tournament data is loading.",
    preview:"Preview mode: live tournament data is not connected. Only FAQ answers are available.",
    demo:"Demo mode: the tournaments and teams in this chat are synthetic test data.",
    unavailable:"Live tournament data can't be read right now. FAQ answers still work.",
    kbfail:"The assistant could not load its knowledge file. Please open this page through a web server (not file://) and reload.",
  }[m];
}
async function init(){
  let KB;
  try{const r=await fetch("knowledge.json",{cache:"no-store"});if(!r.ok)throw new Error("kb");KB=await r.json()}catch(e){setBanner("kbfail");return}
  ORG=Object.assign(ORG,KB.organization);
  const D=window.ESAIData,E=window.ESAIEngine;let data=null;
  if(RT.DEMO_DATA===true){data=D.createDemoData().data;dataMode="demo"}
  else if(RT.AI_BACKEND_URL){const c=D.createApiClient({url:RT.AI_BACKEND_URL});if(c.usable()){data=c;dataMode="backend"}}
  engine=E.createEngine({kb:KB,data,now:()=>Date.now()});
  state.es=engine.newState();
  if(dataMode==="demo")setBanner("demo");
  else if(dataMode==="none")setBanner("preview");
  else{const t=await engine.loadTournaments();setBanner(t.ok?"online":"unavailable")}
}
function submit(raw){
  const text=raw.trim();
  if(!text||state.busy)return;
  stopVoice();
  document.querySelector(".welcome")?.remove();clearChips();
  addMsg("user",text);
  el.input.value="";fit();respond(text);
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function respond(text){
  state.busy=true;el.send.disabled=true;
  const t=typing();
  try{
    await initPromise;
    if(!engine)throw new Error("not_ready");
    if(!state.es)state.es=engine.newState();
    const r=await engine.reply(text,state.es);
    t.remove();
    if(r.preface){addMsg("bot",r.preface,{lang:r.lang});const t2=typing();await sleep(reduced.matches?0:500);t2.remove()}
    addMsg("bot",r.text,{key:r.key,lang:r.lang,chips:r.chips,actions:r.actions,meta:r.live&&r.asOf?"Live data checked at "+new Date(r.asOf).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):null});
    if(r.live&&dataMode==="backend")setBanner("online");
    if(!voiceTouched&&el.vlang)el.vlang.value=r.lang||"en";
  }catch(e){
    t.remove();
    addMsg("bot",`ES Trainers AI is temporarily unavailable. Please try again shortly, or contact support: ${ORG.email}`,{error:true,retry:text});   /* a clear error, never a pretend answer */
  }finally{state.busy=false;el.send.disabled=!el.input.value.trim();if(!el.win.hidden)el.input.focus({preventScroll:true})}
}

/* ============ toast ============ */
let toastTimer=null;
function toast(msg){
  el.toast.textContent=msg;el.toast.hidden=false;void el.toast.offsetWidth;el.toast.classList.add("show");
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.toast.classList.remove("show");setTimeout(()=>{el.toast.hidden=true},260)},2800);
}

/* ============ Export Chat: browser-side .txt, nothing leaves the device ============ */
const pad2=n=>String(n).padStart(2,"0");
const stampOf=d=>`${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const exportName=d=>`ES-Trainers-AI-Chat-${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}.txt`;
function exportText(msgs,now){
  const clean=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,"").replace(/\r\n?/g,"\n").replace(/\*\*/g,"").trim();
  const out=["ES Trainers AI: chat export","Exported: "+stampOf(now),"Messages: "+msgs.length,"============================================",""];
  for(const m of msgs){out.push(`[${stampOf(m.ts)}] ${m.role}:`);out.push(clean(m.text));out.push("")}
  return "\uFEFF"+out.join("\n");   /* BOM keeps Hindi and Gujarati readable in older Windows editors; content is UTF-8 */
}
function exportChat(){
  if(!state.log.length){toast("There is no conversation to export yet.");return}
  const now=new Date(),blob=new Blob([exportText(state.log,now)],{type:"text/plain;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=exportName(now);a.rel="noopener";a.style.display="none";document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
  toast("Chat exported: "+a.download);
}

/* ============ Voice typing (browser speech recognition; starts only from a click; never sends by itself) ============ */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const VOICE_LOCALE={en:"en-IN",hinglish:"en-IN",hi:"hi-IN",gu:"gu-IN"};   /* Hinglish has no locale of its own: en-IN is the closest and is often poor for Roman Hindi */
let rec=null,listening=false,voiceTouched=false,voiceNoticeShown=false;
function setListening(on,statusText){
  listening=on;el.mic.classList.toggle("rec",on);el.mic.setAttribute("aria-pressed",String(on));
  el.mic.setAttribute("aria-label",on?"Stop voice typing":"Start voice typing");el.mic.title=on?"Stop listening":"Voice typing";
  el.voiceStatus.textContent=statusText||(on?"Listening…":"");
}
function stopVoice(){if(rec){try{rec.abort()}catch(e){}rec=null}if(listening)setListening(false)}
function startVoice(){
  if(!SR||state.busy)return;
  if(!voiceNoticeShown){voiceNoticeShown=true;toast("Voice typing uses your browser's speech service. Audio may be sent to it.")}
  const base=el.input.value,sep=base&&!/\s$/.test(base)?" ":"";let finalText="";
  const r=new SR();rec=r;
  r.lang=VOICE_LOCALE[el.vlang.value]||"en-IN";r.continuous=false;r.interimResults=true;r.maxAlternatives=1;
  r.onstart=()=>setListening(true);
  r.onresult=e=>{
    let interim="";
    for(let i=e.resultIndex;i<e.results.length;i++){const a=e.results[i];if(a.isFinal)finalText+=a[0].transcript;else interim+=a[0].transcript}
    el.input.value=(base+sep+finalText+interim).slice(0,1000);fit();      /* only fills the box: the player edits and presses Send */
  };
  r.onerror=e=>{
    const m={"not-allowed":"Microphone permission was denied. You can allow it in the browser's site settings.","service-not-allowed":"Voice typing is not allowed in this browser.","no-speech":"I didn't hear anything. Tap the microphone and try again.","audio-capture":"No microphone was found.","network":"Voice typing needs an internet connection.","language-not-supported":"This browser doesn't support voice typing in that language.","aborted":""}[e.error];
    if(m!=="")toast(m||"Voice typing stopped because of an error.");
  };
  r.onend=()=>{if(rec===r)rec=null;setListening(false);el.input.focus({preventScroll:true})};
  try{r.start()}catch(e){rec=null;setListening(false);toast("Voice typing could not start.")}
}
function toggleVoice(){listening?stopVoice():startVoice()}
if(SR){el.mic.hidden=false;el.voiceRow.hidden=false}      /* unsupported browsers: the buttons never appear, text chat is unaffected */
el.mic.onclick=toggleVoice;el.vlang.onchange=()=>{voiceTouched=true;if(listening)stopVoice()};
document.addEventListener("visibilitychange",()=>{if(document.hidden)stopVoice()});addEventListener("pagehide",stopVoice);

/* ============ 9. Composer, window, viewport (original behaviour) ============ */
function fit(){
  const i=el.input;i.style.height="auto";
  const max=120,h=i.scrollHeight+(i.offsetHeight-i.clientHeight);
  i.style.height=Math.max(44,Math.min(h,max))+"px";
  i.style.overflowY=h>max?"auto":"hidden";
  el.send.disabled=state.busy||!i.value.trim();
}
const mobile=matchMedia("(max-width:520px)");
function viewport(){   /* follows the visible area so the composer stays above the on-screen keyboard */
  const v=window.visualViewport,w=el.win;
  if(v&&mobile.matches&&!w.hidden){w.style.height=v.height+"px";w.style.top=v.offsetTop+"px";w.style.bottom="auto"}
  else{w.style.height=w.style.top=w.style.bottom=""}
  w.setAttribute("aria-modal",mobile.matches?"true":"false");
  if(!w.hidden)scrollEnd();
}
function openChat(){el.win.hidden=false;el.fab.setAttribute("aria-expanded","true");if(mobile.matches)document.body.classList.add("locked");viewport();scrollEnd();setTimeout(()=>el.input.focus({preventScroll:true}),220)}
function closeChat(){stopVoice();el.win.hidden=true;el.fab.setAttribute("aria-expanded","false");document.body.classList.remove("locked");viewport();el.fab.focus()}
function newChat(){if(state.busy)return;stopVoice();welcome();el.input.value="";fit();el.input.focus({preventScroll:true})}
function trap(e){   /* full-screen mobile chat behaves as a modal dialog: Tab stays inside */
  if(e.key!=="Tab"||el.win.hidden||!mobile.matches)return;
  const f=[...el.win.querySelectorAll("button:not(:disabled),a[href],textarea,select")].filter(n=>n.offsetParent!==null);
  if(!f.length)return;
  const a=f[0],z=f[f.length-1];
  if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}
  else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}
}
el.fab.onclick=openChat;$("close").onclick=closeChat;$("reset").onclick=newChat;$("export").onclick=exportChat;
el.form.onsubmit=e=>{e.preventDefault();submit(el.input.value)};
el.input.oninput=fit;
el.input.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit(el.input.value)}};
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!el.win.hidden)closeChat();trap(e)});
const net=()=>{el.offline.hidden=navigator.onLine};
addEventListener("online",net);addEventListener("offline",net);net();
window.visualViewport?.addEventListener("resize",viewport);
window.visualViewport?.addEventListener("scroll",viewport);
mobile.addEventListener("change",viewport);

setBanner("connecting");
welcome();fit();
initPromise=init();
window.__ESAI={ready:()=>initPromise,state,submit,exportText};   /* test hook: no secrets, no data access */
})();
