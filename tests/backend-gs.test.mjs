/* Runs aifiredata.gs + ai-backend.gs (the real Apps Script source, loaded together like a real project) in a Node vm with STRICT fakes:
   CacheService rejects TTLs above 21600 s and values above 100 KB, UrlFetchApp is a fake Firestore REST API that honours field masks. */
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const SRC = ["aifiredata.gs", "ai-backend.gs"].map(f => readFileSync(new URL("../" + f, import.meta.url), "utf8"));
const MANIFEST = JSON.parse(readFileSync(new URL("../appsscript.json", import.meta.url), "utf8"));
const sha = s => createHash("sha256").update(s, "utf8").digest("hex");
const S = v => ({ stringValue: v }), B = v => ({ booleanValue: v }), I = v => ({ integerValue: String(v) }), TS = v => ({ timestampValue: v });
const REGID = "8c41683aaf0b39ae37f85ab9a361d930", FUTURE = "2026-12-30T00:00:00Z";
const tkey = n => "tournaments/es-04/teamNames/" + sha(n), rkey = id => "tournaments/es-04/registrations/" + id;
const reg = o => ({ status: S("confirmed"), paymentStatus: S("paid"), removed: B(false), purged: B(false), normalizedTeamName: S("xyz squad"), leaderEmail: S("leader@example.com"), leaderPhone: S("+910000000000"), paymentPayerPhone: S("+910000000000"), adminNote: S("secret"), ...o });
const t = (o = {}) => ({ title: S("ES Trainers BGMI Tournament #04"), status: S("registration_open"), match: S("Erangel (Ranked)"), date: TS(FUTURE), entryFee: S("₹300 / team"), entryFeeInr: I(300), prizePool: S("₹500"), maxTeams: I(20), registeredTeams: I(7), registrationEnabled: B(true), rules: S("Four players."), leaderPhone: S("NOPE"), adminNote: S("NOPE"), ...o });
function store() {
  return {
    "tournaments/es-04": t(), "tournaments/bgmi-rs-1": t({ title: S("test payment"), entryFeeInr: I(1) }), "tournaments/bgmi-test-1": t({ title: S("T") }),
    "tournaments/meta-test": t({ title: S("Flag Test"), isTest: B(true) }), "tournaments/meta-hide": t({ title: S("Flag Hide"), aiVisible: B(false) }), "tournaments/meta-str": t({ title: S("Flag Str"), aiVisible: S("true") }),
    "tournaments/meta-ok": t({ title: S("Flag OK"), isTest: B(false), aiVisible: B(true) }), "tournaments/Testing-1": t({ title: S("Testing Match"), registeredTeams: I(1), registrationEnabled: B(false), status: S("upcoming") }),
    [tkey("xyz squad")]: { registrationId: S(REGID), teamName: S("XYZ Squad") }, [rkey(REGID)]: reg({ publicContactOptIn: B(true), publicContactEmail: S("contact@example.org") }),
    [tkey("removed team")]: { registrationId: S("a".repeat(32)) }, [rkey("a".repeat(32))]: reg({ normalizedTeamName: S("removed team"), removed: B(true) }),
    [tkey("purged team")]: { registrationId: S("b".repeat(32)) }, [rkey("b".repeat(32))]: reg({ normalizedTeamName: S(""), purged: B(true) }),
    [tkey("pending team")]: { registrationId: S("c".repeat(32)) }, [rkey("c".repeat(32))]: reg({ normalizedTeamName: S("pending team"), status: S("pending"), paymentStatus: S("unpaid") }),
    [tkey("mismatch team")]: { registrationId: S("d".repeat(32)) }, [rkey("d".repeat(32))]: reg({ normalizedTeamName: S("someone else") }),
    [tkey("dangling team")]: { registrationId: S("e".repeat(32)) },
    [tkey("quiet team")]: { registrationId: S("f".repeat(32)) }, [rkey("f".repeat(32))]: reg({ normalizedTeamName: S("quiet team"), publicContactOptIn: B(false), publicContactEmail: S("hidden@example.org") }),
    [tkey("badmail team")]: { registrationId: S("1".repeat(32)) }, [rkey("1".repeat(32))]: reg({ normalizedTeamName: S("badmail team"), publicContactOptIn: B(true), publicContactEmail: S("not an email<script>") }),
    [tkey("nomail team")]: { registrationId: S("2".repeat(32)) }, [rkey("2".repeat(32))]: reg({ normalizedTeamName: S("nomail team") }),
  };
}
const GOOD = { FIREBASE_PROJECT_ID: "bgmi-firebase", HIDDEN_TOURNAMENT_IDS: "bgmi-rs-1", AI_TEAM_LOOKUP_ENABLED: "true", AI_PUBLIC_CONTACT_ENABLED: "true" };
function load({ props = GOOD, data = store(), status = 200, ignoreMask = false, nextPage = false, lockFails = false } = {}) {
  const log = [], cache = new Map(), puts = []; const ctx = vm.createContext({});
  ctx.CacheService = { getScriptCache: () => ({
    get: k => cache.get(k) ?? null, getAll: ks => Object.fromEntries(ks.filter(k => cache.has(k)).map(k => [k, cache.get(k)])),
    put: (k, v, ttl) => { if (ttl !== undefined && (!(ttl > 0) || ttl > 21600)) throw new Error("Invalid argument: expirationInSeconds " + ttl); if (String(v).length > 100000) throw new Error("value too large"); puts.push([k, ttl]); cache.set(k, String(v)); } }) };
  ctx.LockService = { getScriptLock: () => ({ waitLock() { if (lockFails) throw new Error("lock timeout"); }, releaseLock() {} }) };
  ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] ?? null }) };
  ctx.ScriptApp = { getOAuthToken: () => "oauth" };
  ctx.ContentService = { MimeType: { JSON: "json" }, createTextOutput: x => ({ t: x, setMimeType() { return this; } }) };
  ctx.Utilities = { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, computeDigest: (a, s) => [...createHash("sha256").update(s, "utf8").digest()].map(b => (b > 127 ? b - 256 : b)) };
  const resp = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === "string" ? body : JSON.stringify(body)) });
  ctx.UrlFetchApp = { fetch(url, p = {}) {
    log.push({ url, method: String(p.method || "get").toLowerCase(), headers: p.headers });
    const m = url.match(/^https:\/\/firestore\.googleapis\.com\/v1\/projects\/([a-z0-9-]+)\/databases\/\(default\)\/documents\/([^?]+)\?(.*)$/); if (!m) throw new Error("unexpected url " + url);
    if (status !== 200) return resp(status, status === 200 ? {} : "{}"); if (status === "garbage") return resp(200, "<html>");
    const mask = m[3].split("&").filter(x => x.startsWith("mask.fieldPaths=")).map(x => decodeURIComponent(x.slice(16)));
    const pick = d => ignoreMask ? d : Object.fromEntries(mask.filter(k => k in d).map(k => [k, d[k]]));
    if (m[2] === "tournaments") { const docs = Object.keys(data).filter(k => /^tournaments\/[^/]+$/.test(k)).map(k => ({ name: "projects/p/databases/(default)/documents/" + k, fields: pick(data[k]) })); return resp(200, { documents: docs, ...(nextPage ? { nextPageToken: "x" } : {}) }); }
    const d = data[m[2]]; return d ? resp(200, { fields: pick(d) }) : resp(404, {});
  } };
  vm.runInContext(SRC.join("\n"), ctx);
  const post = b => JSON.parse(ctx.doPost({ postData: { contents: typeof b === "string" ? b : JSON.stringify(b) } }).t);
  const get = q => JSON.parse(ctx.doGet({ parameter: q }).t);
  return { ctx, log, cache, puts, post, get, list: () => get({ op: "listTournaments" }), team: (team, o = {}) => post({ op: "checkTeamRegistration", tournamentId: "es-04", teamName: team, ...o }), contact: (team, o = {}) => post({ op: "getApprovedPublicContact", tournamentId: "es-04", teamName: team, ...o }) };
}
const fsLog = g => g.log.filter(l => l.url.includes("firestore.googleapis.com"));

/* ---- configuration (Script Properties) ---- */
test("Script Properties: FIREBASE_PROJECT_ID is required; health works without it; nothing else is required", () => {
  const g = load({ props: {} });
  assert.equal(g.get({ op: "health" }).ok, true); assert.deepEqual(g.list(), { ok: false, code: "not_configured" }); assert.deepEqual(g.post({ op: "getTournament", tournamentId: "es-04" }), { ok: false, code: "not_configured" });
  for (const bad of ["", "BAD ID", "x", "a".repeat(60), "bgmi/../x"]) assert.equal(load({ props: { FIREBASE_PROJECT_ID: bad } }).list().code, "not_configured", bad);
  assert.equal(load({ props: { FIREBASE_PROJECT_ID: "bgmi-firebase" } }).list().ok, true);   // all other properties are optional
  assert.equal(g.log.length, 0, "no Firestore call without configuration");
});
test("optional features are OFF by default and only the script property can turn them on", () => {
  const g = load({ props: { FIREBASE_PROJECT_ID: "bgmi-firebase" } });
  assert.deepEqual(g.team("XYZ Squad"), { ok: false, code: "disabled" }); assert.deepEqual(g.contact("XYZ Squad"), { ok: false, code: "disabled" });
  assert.deepEqual(g.post({ op: "checkTeamRegistration", tournamentId: "es-04", teamName: "XYZ Squad", enabled: true, AI_TEAM_LOOKUP_ENABLED: "true" }), { ok: false, code: "disabled" });
  assert.equal(fsLog(g).length, 0);
});

/* ---- request validation ---- */
test("only the documented operations exist; arbitrary paths and prototype tricks are rejected", () => {
  const g = load();
  for (const b of ["", "{bad", "null", "[]", '"x"', JSON.stringify({}), JSON.stringify({ op: 5 }), JSON.stringify({ op: "dump" }), JSON.stringify({ op: "readPath", path: "tournaments/x/registrations/y" }), JSON.stringify({ op: "__proto__" }), JSON.stringify({ op: "constructor" }), JSON.stringify({ op: "toString" }), JSON.stringify({ op: "health", pad: "x".repeat(1600) })]) assert.deepEqual(g.post(b), { ok: false, code: "bad_request" }, String(b).slice(0, 40));
  for (const q of [{ op: "checkTeamRegistration" }, { op: "getTournament" }, { op: "getApprovedPublicContact" }, { op: "__proto__" }, { op: "hasOwnProperty" }]) assert.deepEqual(g.get(q), { ok: false, code: "bad_request" });
  assert.equal(fsLog(g).length, 0);
  for (const id of ["../x", "a b", "x", "a".repeat(90), "tournaments/es-04/registrations/x", ""]) assert.equal(g.post({ op: "getTournament", tournamentId: id }).code, "bad_request", id);
  for (const n of ["ab", "x".repeat(31), "", null, 5, {}]) assert.equal(g.team(n).code, "bad_request", String(n));
});

/* ---- tournaments ---- */
test("listTournaments returns minimal sanitized public fields; private fields never appear, even if Firestore ignored the mask", () => {
  for (const ignoreMask of [false, true]) {
    const g = load({ ignoreMask }); const r = g.list(); assert.equal(r.ok, true); const t4 = r.tournaments.find(x => x.id === "es-04");
    assert.deepEqual(Object.keys(t4).sort(), ["date", "dateIst", "entryFee", "entryFeeInr", "id", "match", "maxTeams", "prizePool", "registeredTeams", "registrationEnabled", "rules", "status", "title"]);
    assert.equal(t4.dateIst, "30 Dec 2026, 5:30 AM IST"); assert.ok(!JSON.stringify(r).match(/NOPE|leader|adminNote|secret/)); assert.match(r.asOf, /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(fsLog(g).every(l => l.method === "get" && /mask\.fieldPaths=title/.test(l.url)));
  }
});
test("visibility is decided by the backend: test ids, owner list, isTest, aiVisible, allowlist mode", () => {
  const ids = props => load({ props: { ...GOOD, ...props } }).list().tournaments.map(x => x.id).sort();
  assert.deepEqual(ids({}), ["Testing-1", "es-04", "meta-ok"]);
  assert.deepEqual(ids({ HIDDEN_TOURNAMENT_IDS: " ES-04 , BGMI-RS-1" }), ["Testing-1", "meta-ok"]);
  assert.deepEqual(ids({ HIDDEN_TOURNAMENT_IDS: "" }), ["Testing-1", "bgmi-rs-1", "es-04", "meta-ok"], "without the owner list an ordinary id stays visible");
  assert.deepEqual(ids({ AI_VISIBILITY_MODE: "allowlist" }), ["meta-ok"]);
  assert.deepEqual(ids({ AI_VISIBILITY_MODE: "whatever" }), ["Testing-1", "es-04", "meta-ok"]);
});
test("test mode is a script property only: requests cannot switch it on; when on, hidden tournaments are flagged testOnly", () => {
  const g = load(); for (const body of [{ op: "listTournaments", testMode: true, AI_TEST_MODE: "true", test: true }]) assert.ok(!g.post(body).tournaments.some(x => x.id === "bgmi-rs-1"));
  assert.ok(!g.get({ op: "listTournaments", testMode: "true", AI_TEST_MODE: "true" }).tournaments.some(x => x.id === "bgmi-test-1"));
  const t = load({ props: { ...GOOD, AI_TEST_MODE: "true" } }).list().tournaments; const rs = t.find(x => x.id === "bgmi-rs-1"); assert.equal(rs.testOnly, true); assert.ok(!t.find(x => x.id === "es-04").testOnly);
});
test("getTournament: hidden looks exactly like missing; bounded and clipped output", () => {
  const g = load(); assert.equal(g.post({ op: "getTournament", tournamentId: "es-04" }).tournament.title, "ES Trainers BGMI Tournament #04");
  const miss = g.post({ op: "getTournament", tournamentId: "no-such" }), hid = g.post({ op: "getTournament", tournamentId: "bgmi-rs-1" }); assert.deepEqual(miss, { ok: false, code: "not_found" }); assert.deepEqual(hid, miss);
  const d = store(); d["tournaments/big"] = t({ title: S("T".repeat(200)), rules: S("R".repeat(5000)) }); const big = load({ data: d }).post({ op: "getTournament", tournamentId: "big" }).tournament; assert.equal(big.title.length, 80); assert.equal(big.rules.length, 1500);
  const many = store(); for (let i = 0; i < 40; i++) many["tournaments/many-" + i] = t({ title: S("M" + i) }); const l = load({ data: many }).list(); assert.equal(l.tournaments.length, 25);
  assert.equal(load({ nextPage: true }).list().truncated, true);
});
test("rules arrays and odd field types are handled without leaking maps or crashing", () => {
  const d = store(); d["tournaments/odd-1"] = t({ rules: { arrayValue: { values: [S("a"), S("b")] } }, maxTeams: { mapValue: { fields: {} } }, title: S("Odd <b>Cup</b>") });
  const r = load({ data: d }).post({ op: "getTournament", tournamentId: "odd-1" }).tournament; assert.equal(r.rules, "a\nb"); assert.ok(!("maxTeams" in r)); assert.ok(!/[<>]/.test(r.title));
});

/* ---- team lookups ---- */
test("checkTeamRegistration: active only when confirmed + paid + not removed + not purged + same name; answer is a single boolean", () => {
  const g = load(); assert.deepEqual(g.team("  XYZ   SQUAD "), { ok: true, active: true });
  for (const n of ["removed team", "purged team", "pending team", "mismatch team", "dangling team", "no such team", "quiet team"].slice(0, 6)) assert.deepEqual(g.team(n), { ok: true, active: false }, n);
  assert.deepEqual(g.team("quiet team"), { ok: true, active: true });
  assert.deepEqual(Object.keys(g.team("xyz squad")).sort(), ["active", "ok"]);
});
test("team lookups never reach hidden tournaments and never read phones, emails or private fields", () => {
  const g = load(); for (const id of ["bgmi-rs-1", "bgmi-test-1", "meta-test", "meta-hide", "meta-str", "no-such"]) assert.deepEqual(g.team("XYZ Squad", { tournamentId: id }), { ok: false, code: "not_found" }, id);
  assert.ok(!g.log.some(l => /(bgmi-rs-1|bgmi-test-1|meta-test|meta-hide|meta-str)\/(teamNames|registrations)/.test(l.url)));
  g.team("XYZ Squad"); g.team("removed team"); g.contact("XYZ Squad");
  for (const l of fsLog(g)) assert.ok(!/leaderEmail|leaderPhone|paymentPayerPhone|adminNote|leaderEmails|leaderPhones/.test(l.url), l.url);
});
test("getApprovedPublicContact: opt-in, valid address and an active registration are ALL required", () => {
  const g = load(); assert.deepEqual(g.contact("XYZ Squad"), { ok: true, active: true, available: true, email: "contact@example.org" });
  for (const n of ["quiet team", "badmail team", "nomail team"]) assert.deepEqual(g.contact(n), { ok: true, active: true, available: false }, n);
  assert.deepEqual(g.contact("removed team"), { ok: true, active: false, available: false }); assert.deepEqual(g.contact("no such team"), { ok: true, active: false, available: false });
  assert.ok(!JSON.stringify([g.contact("quiet team"), g.contact("nomail team")]).match(/hidden@|leader@|\+91/));
});
test("a Firestore failure is 'unavailable', never a false positive or negative", () => {
  for (const status of [500, 403, 503]) { const g = load({ status }); assert.equal(g.list().code, "unavailable"); assert.equal(g.team("XYZ Squad").code, "unavailable"); assert.equal(g.post({ op: "getTournament", tournamentId: "es-04" }).code, "unavailable"); }
});

/* ---- read-only and allow-lists ---- */
test("every Firestore request is a GET on an allow-listed path with a mask of allow-listed fields", () => {
  const g = load(); g.list(); g.team("XYZ Squad"); g.team("removed team"); g.contact("quiet team"); g.post({ op: "getTournament", tournamentId: "es-04" });
  const allowed = new Set(["title", "status", "match", "date", "entryFee", "entryFeeInr", "registrationFee", "prizePool", "prizePoolInr", "maxTeams", "registeredTeams", "registrationEnabled", "rules", "currency", "aiVisible", "isTest", "registrationId", "paymentStatus", "removed", "purged", "normalizedTeamName", "publicContactOptIn", "publicContactEmail"]);
  const fs = fsLog(g); assert.ok(fs.length >= 10);
  for (const l of fs) { assert.equal(l.method, "get"); assert.match(l.url, /\/documents\/tournaments(\/[A-Za-z0-9_-]+(\/teamNames\/[0-9a-f]{64}|\/registrations\/[0-9a-f]{16,64})?)?\?/); const masks = [...l.url.matchAll(/mask\.fieldPaths=([^&]+)/g)].map(m => m[1]); assert.ok(masks.length && masks.every(m => allowed.has(m)), masks.join()); assert.equal(l.headers.Authorization, "Bearer oauth"); }
  assert.equal(g.log.length, fs.length, "no other host is contacted (no token verification, no login)");
});
test("the Firestore helpers refuse any other path or field", () => {
  const g = load(), cfg = g.ctx.aiConfig_();
  for (const p of ["tournaments/es-04/leaderPhones/" + "a".repeat(64), "tournaments/es-04/leaderEmails/" + "a".repeat(64), "tournaments/es-04/registrations", "pendingPayments/x", "Roles/uid", "tournaments/es-04/teamNames/short", "tournaments/es-04/registrations/NOTHEX", "EntryFees/200", "tournamentWinners/x", "tournaments/es-04/other/abc"]) assert.throws(() => g.ctx.aiFsGet_(cfg, p, ["status"]), /path_not_allowed/, p);
  for (const f of ["leaderPhone", "leaderEmail", "paymentPayerPhone", "adminNote", "uid", "paymentId"]) assert.throws(() => g.ctx.aiFsGet_(cfg, "tournaments/es-04", [f]), /field_not_allowed/, f);
  assert.throws(() => g.ctx.aiFsGet_(cfg, "tournaments/es-04", []), /mask_required/);
});

/* ---- abuse limits under real Apps Script constraints ---- */
test("CacheService limits are respected: no TTL above 21600 s anywhere (the v0.3 bug), values stay small", () => {
  const g = load(); g.list(); g.team("XYZ Squad", { cid: "client-abc-12345" }); g.contact("XYZ Squad", { cid: "client-abc-12345" });
  assert.ok(g.puts.length > 10); assert.ok(g.puts.every(([, ttl]) => ttl > 0 && ttl <= 21600), JSON.stringify(g.puts.filter(([, t]) => !(t <= 21600))));
  assert.equal(g.ctx.AI_CACHE_MAX_TTL, 21600); assert.ok(Math.max(...g.puts.map(p => p[1])) === 21600, "the 6-hour window is used at its exact maximum");
});
test("general limits per 10 min / 1 h / 6 h windows; counters never exceed the cache TTL ceiling", () => {
  const g = load(); g.ctx.AI_RATE.general.w10 = 3; for (let i = 0; i < 3; i++) assert.equal(g.list().ok, true); assert.deepEqual(g.list(), { ok: false, code: "rate_limited" });
  assert.equal(g.get({ op: "health" }).ok, true, "health is not rate limited and does no work");
  const h = load(); h.ctx.AI_RATE.general.w360 = 2; h.list(); h.list(); assert.equal(h.list().code, "rate_limited");
});
test("team lookups have stricter global and per-session limits (anti-enumeration); a forged session id only helps the attacker slow themselves", () => {
  const g = load(); g.ctx.AI_RATE.team.w10 = 4; for (let i = 0; i < 4; i++) assert.equal(g.team("XYZ Squad", { cid: "cid-" + String(i).padStart(8, "0") }).ok, true); assert.equal(g.team("XYZ Squad", { cid: "cid-newnewnew" }).code, "rate_limited");
  assert.equal(g.list().code === "rate_limited" ? "x" : "ok", "ok", "the team window does not block ordinary tournament questions");
  const h = load(); for (let i = 0; i < 8; i++) assert.equal(h.team("XYZ Squad", { cid: "same-session-1" }).ok, true); assert.equal(h.team("XYZ Squad", { cid: "same-session-1" }).code, "rate_limited");
  assert.equal(h.team("XYZ Squad", { cid: "other-session-2" }).ok, true, "per-session counters are separate");
  const k = load(); for (let i = 0; i < 12; i++) k.team("XYZ Squad", { cid: "bad cid!" }); assert.ok(!k.puts.some(([key]) => key.includes("bad cid")), "an invalid cid is ignored, not stored");
});
test("if the script lock cannot be taken the request is refused (fail closed) and no read happens", () => {
  const g = load({ lockFails: true }); assert.deepEqual(g.list(), { ok: false, code: "busy" }); assert.deepEqual(g.team("XYZ Squad"), { ok: false, code: "busy" }); assert.equal(fsLog(g).length, 0);
});
test("the list is cached for seconds: a burst costs one Firestore read and keeps the original asOf", () => {
  const g = load(); const a = g.list(), b = g.list(), c = g.list(); assert.equal(fsLog(g).length, 1); assert.deepEqual(a, b); assert.deepEqual(b, c);
});
test("responses are bounded and errors never echo internals", () => {
  const g = load(); assert.deepEqual(JSON.parse(g.ctx.aiJson_({ x: "y".repeat(90000) }).t), { ok: false, code: "error" });
  g.ctx.UrlFetchApp.fetch = () => { throw new Error("secret stack /home/x token=abc"); };
  for (const r of [g.list(), g.team("XYZ Squad"), g.post({ op: "getTournament", tournamentId: "es-04" })]) { assert.equal(r.code, "error"); assert.ok(!JSON.stringify(r).match(/secret|token|home/)); }
});
test("helpers: team-name digest equals the website's teamNames id; IST formatting", () => {
  const g = load(); assert.equal(g.ctx.aiDigest_("xyz squad"), sha("xyz squad")); assert.ok(g.ctx.aiDigest_("esportstraning@gmail.com").startsWith("e80b38248e5061b234a1"));
  assert.equal(g.ctx.aiFormatIst_(Date.parse("2026-12-14T14:00:00Z")), "14 Dec 2026, 7:30 PM IST"); assert.equal(g.ctx.aiFormatIst_(Date.parse("2026-12-14T18:30:00Z")), "15 Dec 2026, 12:00 AM IST");
});

/* ---- source review ---- */
test("source review: no write verbs, no mail/sheets/drive, no login, no embedded secrets, no logging of data", () => {
  const code = SRC.join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.ok(!/\b(patch|commit|batchWrite|:runQuery|MailApp|GmailApp|SpreadsheetApp|DriveApp|sendEmail|setProperty|deleteProperty|Logger\.log|console\.log)\b/i.test(code));
  assert.deepEqual([...code.matchAll(/method:\s*"(\w+)"/g)].map(m => m[1]), ["get"]);
  assert.ok(!/identitytoolkit|idToken|accounts:lookup|FIREBASE_WEB_API_KEY/.test(code), "no sign-in / token verification");
  assert.ok(!/AIza[0-9A-Za-z_-]{30,}|-----BEGIN|sk-[A-Za-z0-9]{20,}|Bearer [A-Za-z0-9._-]{20,}/.test(SRC.join("\n")));
  assert.ok(!/UrlFetchApp\.fetch\([^)]*leaderPhones/.test(code));
});
test("manifest: minimal scopes, web app runs as the deployer for anonymous callers", () => {
  assert.deepEqual(MANIFEST.oauthScopes, ["https://www.googleapis.com/auth/datastore", "https://www.googleapis.com/auth/script.external_request"]);
  assert.deepEqual(MANIFEST.webapp, { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" }); assert.equal(MANIFEST.runtimeVersion, "V8"); assert.equal(MANIFEST.timeZone, "Asia/Kolkata");
  assert.ok(!MANIFEST.oauthScopes.some(s => /send_mail|scriptapp|spreadsheets|drive/.test(s)));
});
