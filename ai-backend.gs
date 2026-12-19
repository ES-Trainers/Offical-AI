/**
 * ES Trainers AI: request handler (file 2 of 2 for the SEPARATE AI Apps Script project; the other is aifiredata.gs).
 * LOCAL SOURCE COPY. Not part of the public website. Not deployed.
 *
 * API (all read-only; the browser can name an operation and its few validated parameters, never a Firestore path):
 *   GET  ?op=health                        -> { ok, service, version }
 *   GET  ?op=listTournaments               -> { ok, tournaments:[sanitized public tournament], truncated, asOf }
 *   POST {"op":"getTournament","tournamentId":"..."}                      (Content-Type text/plain keeps it a CORS "simple request")
 *   POST {"op":"checkTeamRegistration","tournamentId":"...","teamName":"..."}      -> { ok, active:boolean }          (disabled unless AI_TEAM_LOOKUP_ENABLED)
 *   POST {"op":"getApprovedPublicContact","tournamentId":"...","teamName":"..."}   -> { ok, active, available, email? } (disabled unless AI_PUBLIC_CONTACT_ENABLED)
 * Optional "cid": a random id the page generates per browser session. It is NOT authentication (anyone can forge it); it only lets the
 * limiter slow one noisy tab. Apps Script cannot see the caller's IP address, so there is no per-IP limit.
 * Errors: { ok:false, code } with code in bad_request, not_found, disabled, rate_limited, busy, unavailable, not_configured, error.
 */
var AI_BACKEND_VERSION = "0.4.0";
var AI_MAX_BODY = 1500;
var AI_CACHE_MAX_TTL = 21600;    // CacheService hard limit (6 hours). Longer values are rejected by Apps Script.
var AI_OPS_GET = { health: 1, listTournaments: 1 };
var AI_OPS_POST = { health: 1, listTournaments: 1, getTournament: 1, checkTeamRegistration: 1, getApprovedPublicContact: 1 };
/* Windows are bounded by CacheService (<= 6 h). "Per day" is therefore expressed as four 6-hour windows. */
var AI_RATE = {
  general: { w10: 120, w60: 600, w360: 2400 },          // all operations, whole script
  team:    { w10: 40,  w60: 200, w360: 600 },           // team / contact lookups, whole script (anti-enumeration)
  cid:     { w10: 30,  team10: 8 },                     // per browser session id (spoofable: a deterrent, not a guarantee)
};
var AI_LIST_CACHE_SECONDS = 15;

function doGet(e) {
  var p = (e && e.parameter) || {};
  return aiHandle_(String(p.op || "health"), {}, "get", String(p.cid || ""));
}
function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : "";
    if (!raw || raw.length > AI_MAX_BODY) return aiJson_({ ok: false, code: "bad_request" });
    var req; try { req = JSON.parse(raw); } catch (x) { return aiJson_({ ok: false, code: "bad_request" }); }
    if (!req || typeof req !== "object" || Array.isArray(req) || typeof req.op !== "string") return aiJson_({ ok: false, code: "bad_request" });
    return aiHandle_(req.op, req, "post", typeof req.cid === "string" ? req.cid : "");
  } catch (err) { return aiJson_({ ok: false, code: "error" }); }
}

function aiHandle_(op, req, method, cid) {
  try {
    var allowed = method === "get" ? AI_OPS_GET : AI_OPS_POST;
    if (!Object.prototype.hasOwnProperty.call(allowed, op)) return aiJson_({ ok: false, code: "bad_request" });
    if (op === "health") return aiJson_({ ok: true, service: "es-trainers-ai-backend", version: AI_BACKEND_VERSION });
    cid = /^[A-Za-z0-9_-]{8,40}$/.test(cid) ? cid : "";
    var cfg = aiConfig_();      // throws "not_configured" if FIREBASE_PROJECT_ID is missing
    var isTeam = op === "checkTeamRegistration" || op === "getApprovedPublicContact";
    if (op === "checkTeamRegistration" && !cfg.teamLookup) return aiJson_({ ok: false, code: "disabled" });
    if (op === "getApprovedPublicContact" && !cfg.publicContact) return aiJson_({ ok: false, code: "disabled" });
    var gate = aiRateGate_(isTeam, cid);
    if (gate) return aiJson_({ ok: false, code: gate });
    if (op === "listTournaments") return aiJson_(aiCachedList_(cfg));
    if (op === "getTournament") return aiJson_(aiGetTournament_(cfg, String(req.tournamentId || "")));
    if (op === "checkTeamRegistration") { var r = aiTeamState_(cfg, String(req.tournamentId || ""), req.teamName, false); return aiJson_(r.ok ? { ok: true, active: r.active } : r); }
    var c = aiTeamState_(cfg, String(req.tournamentId || ""), req.teamName, true);
    return aiJson_(c.ok ? (c.available ? { ok: true, active: true, available: true, email: c.email } : { ok: true, active: c.active, available: false }) : c);
  } catch (err) {
    var m = String(err && err.message || "");
    return aiJson_({ ok: false, code: m === "not_configured" ? "not_configured" : "error" });     // never echo internals
  }
}

/* The list is cached for a few seconds so a burst of page loads costs one Firestore read. The cached copy carries its own asOf time. */
function aiCachedList_(cfg) {
  var cache = CacheService.getScriptCache(), key = "list:" + (cfg.testMode ? "t" : "p") + cfg.mode;
  var hit = cache.get(key);
  if (hit) { try { return JSON.parse(hit); } catch (e) { /* fall through */ } }
  var r = aiListTournaments_(cfg);
  if (r.ok) { var s = JSON.stringify(r); if (s.length < 90000) cache.put(key, s, Math.min(AI_LIST_CACHE_SECONDS, AI_CACHE_MAX_TTL)); }
  return r;
}

/* ---------- abuse limits: fixed windows in CacheService, never longer than 6 hours ---------- */
function aiRateGate_(isTeam, cid) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(3000); } catch (e) { return "busy"; }       // cannot count safely -> refuse
  try {
    var cache = CacheService.getScriptCache(), now = Date.now(), minute = Math.floor(now / 60000);
    var buckets = [["g10", Math.floor(minute / 10), 660, AI_RATE.general.w10], ["g60", Math.floor(minute / 60), 3900, AI_RATE.general.w60], ["g360", Math.floor(minute / 360), AI_CACHE_MAX_TTL, AI_RATE.general.w360]];
    if (isTeam) buckets.push(["t10", Math.floor(minute / 10), 660, AI_RATE.team.w10], ["t60", Math.floor(minute / 60), 3900, AI_RATE.team.w60], ["t360", Math.floor(minute / 360), AI_CACHE_MAX_TTL, AI_RATE.team.w360]);
    if (cid) { buckets.push(["c10:" + cid, Math.floor(minute / 10), 660, AI_RATE.cid.w10]); if (isTeam) buckets.push(["ct10:" + cid, Math.floor(minute / 10), 660, AI_RATE.cid.team10]); }
    var keys = buckets.map(function (b) { return b[0] + ":" + b[1]; });
    var vals = cache.getAll(keys);
    for (var i = 0; i < buckets.length; i++) if (Number(vals[keys[i]] || 0) >= buckets[i][3]) return "rate_limited";
    for (var j = 0; j < buckets.length; j++) cache.put(keys[j], String(Number(vals[keys[j]] || 0) + 1), Math.min(buckets[j][2], AI_CACHE_MAX_TTL));
    return null;
  } finally { lock.releaseLock(); }
}
function aiJson_(o) {
  var s = JSON.stringify(o);
  if (s.length > 80000) s = JSON.stringify({ ok: false, code: "error" });       // bounded responses
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
}
