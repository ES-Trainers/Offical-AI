/**
 * ES Trainers AI: server-side Firestore access layer (file 1 of 2 for the SEPARATE AI Apps Script project; the other is ai-backend.gs).
 * LOCAL SOURCE COPY. Not part of the public website. Not deployed. Do not paste into the payment/registration script.
 *
 * READ-ONLY by construction: the only Firestore call is aiFsGet_() / aiFsList_(), both HTTP GET, both refusing any path that is not on the
 * allow-list, both sending a field mask so private fields (phones, emails, UIDs, payments, admin notes) are never even fetched.
 *
 * This script runs with the DEPLOYER's Google identity, which is not subject to Firestore Security Rules. The restrictions below are therefore
 * the only restrictions: path allow-list, field allow-list, visibility rules, bounded reads, minimal responses.
 * Deploy from a dedicated Google account that has ONLY the "Cloud Datastore Viewer" role on the Firebase project: the manifest scope
 * (datastore) is the narrowest Apps Script offers for Firestore and would allow writes for a privileged account; the IAM role is the real guarantee.
 *
 * Script Properties used (all values are plain strings; none is a secret except that you should not publish them):
 *   FIREBASE_PROJECT_ID          REQUIRED. The Firebase project id, e.g. the id shown in Project settings. Missing => every operation answers "not_configured".
 *   HIDDEN_TOURNAMENT_IDS        optional. Comma-separated tournament document ids that players must never see (case-insensitive).
 *   AI_VISIBILITY_MODE           optional. "legacy" (default) or "allowlist" (only tournaments with aiVisible === true are visible).
 *   AI_TEST_MODE                 optional. "true" returns hidden/test tournaments flagged testOnly:true. Default off. Never controllable from a request.
 *   AI_TEAM_LOOKUP_ENABLED       optional. "true" enables checkTeamRegistration. Default OFF (anonymous team probing is a privacy trade-off, see SECURITY.md).
 *   AI_PUBLIC_CONTACT_ENABLED    optional. "true" enables getApprovedPublicContact. Default OFF. Needs the proposed publicContactOptIn / publicContactEmail fields.
 * Not needed (no login, no Web SDK): FIREBASE_WEB_API_KEY, FIREBASE_APP_ID, FIREBASE_AUTH_DOMAIN. No AI-provider key exists: no language model is called.
 */
var AI_PUBLIC_FIELDS = ["title", "status", "match", "date", "entryFee", "entryFeeInr", "registrationFee", "prizePool", "prizePoolInr", "maxTeams", "registeredTeams", "registrationEnabled", "rules", "currency", "aiVisible", "isTest"];
var AI_REG_FIELDS = ["status", "paymentStatus", "removed", "purged", "normalizedTeamName", "publicContactOptIn", "publicContactEmail"];
var AI_TID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/;
var AI_LIMITS_DATA = { listPageSize: 50, maxTournaments: 25, maxRulesChars: 1500, maxTitleChars: 80, fetchTimeoutNote: "UrlFetchApp has no per-call timeout setting; Apps Script's own 30 s limit applies" };

/* ---------- configuration ---------- */
function aiProp_(k) { var v = PropertiesService.getScriptProperties().getProperty(k); return v == null ? "" : String(v); }
function aiConfig_() {
  var pid = aiProp_("FIREBASE_PROJECT_ID").trim();
  if (!/^[a-z0-9][a-z0-9-]{3,40}$/.test(pid)) throw new Error("not_configured");
  return {
    projectId: pid,
    hiddenIds: aiProp_("HIDDEN_TOURNAMENT_IDS").toLowerCase().split(",").map(function (x) { return x.trim(); }).filter(Boolean),
    mode: aiProp_("AI_VISIBILITY_MODE") === "allowlist" ? "allowlist" : "legacy",
    testMode: aiProp_("AI_TEST_MODE") === "true",
    teamLookup: aiProp_("AI_TEAM_LOOKUP_ENABLED") === "true",
    publicContact: aiProp_("AI_PUBLIC_CONTACT_ENABLED") === "true",
  };
}

/* ---------- Firestore REST: GET only, allow-listed paths, field masks ---------- */
var AI_PATHS = [
  /^tournaments$/,
  /^tournaments\/[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/,
  /^tournaments\/[A-Za-z0-9][A-Za-z0-9_-]{2,79}\/teamNames\/[a-f0-9]{64}$/,
  /^tournaments\/[A-Za-z0-9][A-Za-z0-9_-]{2,79}\/registrations\/[a-f0-9]{16,64}$/,
];
var AI_MASKABLE = {};
AI_PUBLIC_FIELDS.concat(AI_REG_FIELDS, ["registrationId"]).forEach(function (f) { AI_MASKABLE[f] = 1; });   // phones, emails, uids, notes: not on this list, so never requested
function aiFsUrl_(cfg, path, fields, extra) {
  if (!AI_PATHS.some(function (re) { return re.test(path); })) throw new Error("path_not_allowed");
  if (!fields.length) throw new Error("mask_required");
  fields.forEach(function (f) { if (!AI_MASKABLE[f]) throw new Error("field_not_allowed"); });
  return "https://firestore.googleapis.com/v1/projects/" + cfg.projectId + "/databases/(default)/documents/" + path + "?" + (extra ? extra + "&" : "") +
    fields.map(function (f) { return "mask.fieldPaths=" + encodeURIComponent(f); }).join("&");
}
function aiFetch_(url) {
  var r = UrlFetchApp.fetch(url, { method: "get", headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  var code = r.getResponseCode();
  if (code === 404) return { exists: false };
  if (code !== 200) return { error: true };
  try { return { exists: true, body: JSON.parse(r.getContentText()) }; } catch (e) { return { error: true }; }
}
function aiFsGet_(cfg, path, fields) { var r = aiFetch_(aiFsUrl_(cfg, path, fields)); return r.error ? { error: true } : r.exists ? { exists: true, fields: r.body.fields || {} } : { exists: false }; }
function aiFsList_(cfg, fields) {
  var r = aiFetch_(aiFsUrl_(cfg, "tournaments", fields, "pageSize=" + AI_LIMITS_DATA.listPageSize));
  if (r.error || !r.exists) return { error: true };
  return { docs: (r.body.documents || []).slice(0, AI_LIMITS_DATA.listPageSize), truncated: !!r.body.nextPageToken };
}

/* ---------- typed Firestore values -> plain public values ---------- */
function aiPlain_(v) {
  if (!v || typeof v !== "object") return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if (v.arrayValue) { var a = (v.arrayValue.values || []).map(function (x) { return x && x.stringValue; }); return a.every(function (x) { return typeof x === "string"; }) ? a.slice(0, 50) : undefined; }
  return undefined;     // maps, references, geo points: never exposed
}
function aiStr_(v) { return v && typeof v.stringValue === "string" ? v.stringValue : ""; }
function aiBool_(v) { return v && typeof v.booleanValue === "boolean" ? v.booleanValue : undefined; }
var AI_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function aiFormatIst_(ms) {      // Asia/Kolkata, 12-hour, computed arithmetically (India has no DST)
  var d = new Date(ms + 19800000), h = d.getUTCHours(), h12 = h % 12 || 12, m = d.getUTCMinutes();
  return d.getUTCDate() + " " + AI_MON[d.getUTCMonth()] + " " + d.getUTCFullYear() + ", " + h12 + ":" + (m < 10 ? "0" : "") + m + " " + (h < 12 ? "AM" : "PM") + " IST";
}
function aiClip_(s, n) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/g, " ").trim().slice(0, n); }

/* ---------- visibility (same fail-safe rules as the page) ---------- */
function aiHiddenReason_(cfg, id, p) {
  if (/^bgmi-test-/i.test(id)) return "test-id";
  if (cfg.hiddenIds.indexOf(String(id).toLowerCase()) >= 0) return "owner-hidden";
  if ("isTest" in p && p.isTest !== false) return "isTest";                  // anything but an explicit false hides
  if ("aiVisible" in p && p.aiVisible !== true) return "aiVisible";          // anything but an explicit true hides
  if (cfg.mode === "allowlist" && p.aiVisible !== true) return "not-allow-listed";
  return null;
}
function aiPublicFromFields_(fields) { var p = {}; AI_PUBLIC_FIELDS.forEach(function (f) { var v = aiPlain_(fields[f]); if (v !== undefined) p[f] = v; }); return p; }
function aiSanitizeTournament_(cfg, id, fields) {
  var p = aiPublicFromFields_(fields), why = aiHiddenReason_(cfg, id, p);
  if (why && !cfg.testMode) return null;
  var out = { id: id };
  AI_PUBLIC_FIELDS.forEach(function (f) { if (f in p) out[f] = p[f]; });
  if (typeof out.title === "string") out.title = aiClip_(out.title, AI_LIMITS_DATA.maxTitleChars);
  if (typeof out.match === "string") out.match = aiClip_(out.match, 40);
  if (typeof out.entryFee === "string") out.entryFee = aiClip_(out.entryFee, 40);
  if (typeof out.prizePool === "string") out.prizePool = aiClip_(out.prizePool, 40);
  if (typeof out.rules === "string") out.rules = aiClip_(out.rules, AI_LIMITS_DATA.maxRulesChars);
  else if (Array.isArray(out.rules)) out.rules = aiClip_(out.rules.join("\n"), AI_LIMITS_DATA.maxRulesChars);
  if (typeof out.date === "string") { var ms = Date.parse(out.date); if (/^\d{4}-\d{2}-\d{2}T/.test(out.date) && isFinite(ms)) out.dateIst = aiFormatIst_(ms); }
  if (why) out.testOnly = true;      // only ever present when the SCRIPT PROPERTY AI_TEST_MODE is on
  return out;
}

/* ---------- operations backed by Firestore ---------- */
function aiListTournaments_(cfg) {
  var r = aiFsList_(cfg, AI_PUBLIC_FIELDS);
  if (r.error) return { ok: false, code: "unavailable" };
  var out = [];
  r.docs.forEach(function (d) {
    var id = String(d.name || "").split("/").pop();
    if (!AI_TID_RE.test(id)) return;
    var t = aiSanitizeTournament_(cfg, id, d.fields || {});
    if (t) out.push(t);
  });
  out = out.slice(0, AI_LIMITS_DATA.maxTournaments);
  return { ok: true, tournaments: out, truncated: !!r.truncated, asOf: new Date().toISOString() };
}
function aiGetTournament_(cfg, id) {
  if (!AI_TID_RE.test(id)) return { ok: false, code: "bad_request" };
  var r = aiFsGet_(cfg, "tournaments/" + id, AI_PUBLIC_FIELDS);
  if (r.error) return { ok: false, code: "unavailable" };
  if (!r.exists) return { ok: false, code: "not_found" };
  var t = aiSanitizeTournament_(cfg, id, r.fields);
  return t ? { ok: true, tournament: t, asOf: new Date().toISOString() } : { ok: false, code: "not_found" };   // hidden looks exactly like missing
}
function aiDigest_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function (b) { return ("0" + ((b + 256) % 256).toString(16)).slice(-2); }).join("");
}
/* ACTIVE registration = confirmed + paid + not removed + not purged + really this team name. A teamNames reservation alone proves nothing:
   soft-remove and purge leave it in place (Code.gs admin remove/purge). Only booleans leave this function, except the opt-in contact email. */
function aiTeamState_(cfg, id, teamName, wantContact) {
  if (!AI_TID_RE.test(id)) return { ok: false, code: "bad_request" };
  if (typeof teamName !== "string") return { ok: false, code: "bad_request" };
  var name = teamName.replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 30) return { ok: false, code: "bad_request" };
  var normalized = name.toLowerCase().replace(/\s+/g, " ").trim();      // identical to Code.gs keysFor_
  var t = aiGetTournament_(cfg, id);
  if (!t.ok) return { ok: false, code: t.code };
  var res = aiFsGet_(cfg, "tournaments/" + id + "/teamNames/" + aiDigest_(normalized), ["registrationId"]);
  if (res.error) return { ok: false, code: "unavailable" };
  if (!res.exists) return { ok: true, active: false };
  var regId = aiStr_(res.fields.registrationId);
  if (!/^[a-f0-9]{16,64}$/.test(regId)) return { ok: true, active: false };
  var reg = aiFsGet_(cfg, "tournaments/" + id + "/registrations/" + regId, AI_REG_FIELDS);
  if (reg.error) return { ok: false, code: "unavailable" };
  if (!reg.exists) return { ok: true, active: false };
  var f = reg.fields;
  var active = aiStr_(f.status) === "confirmed" && aiStr_(f.paymentStatus) === "paid" && aiBool_(f.removed) !== true && aiBool_(f.purged) !== true && aiStr_(f.normalizedTeamName) === normalized;
  if (!active) return { ok: true, active: false };
  if (!wantContact) return { ok: true, active: true };
  var email = aiStr_(f.publicContactEmail);
  if (aiBool_(f.publicContactOptIn) === true && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email) && email.length <= 120) return { ok: true, active: true, available: true, email: email };   // explicit opt-in only
  return { ok: true, active: true, available: false };
}
