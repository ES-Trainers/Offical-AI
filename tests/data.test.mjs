import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { D, E, kb, NOW, engine, say } from "./helpers.mjs";

const URL_OK = "https://script.google.com/macros/s/AKfycbxEXAMPLE_ID-123/exec";
const jsonRes = body => ({ text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
function mkFetch(handler, log = []) { return async (url, init = {}) => { log.push({ url: String(url), init }); return handler(String(url), init); }; }
const client = (handler, log) => D.createApiClient({ url: URL_OK, fetchImpl: mkFetch(handler, log), cid: "cid-test-0001", timeoutMs: 500 });

test("client: reads use GET without headers; team operations use text/plain POST; credentials omitted; client id attached; no cookies or tokens", async () => {
  const log = []; const c = client((u, i) => jsonRes(i.method === "GET" ? { ok: true, tournaments: [{ id: "es-04" }], asOf: "2026-12-14T10:00:00.000Z" } : { ok: true, active: true }), log);
  const l = await c.listTournaments(); assert.deepEqual(l, { ok: true, tournaments: [{ id: "es-04" }], asOf: "2026-12-14T10:00:00.000Z", truncated: false });
  assert.equal(log[0].init.method, "GET"); assert.equal(log[0].init.headers, undefined); assert.match(log[0].url, /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec\?op=listTournaments&cid=cid-test-0001$/); assert.equal(log[0].init.credentials, "omit");
  assert.deepEqual(await c.checkTeam({ tournamentId: "es-04", teamName: "XYZ Squad" }), { status: "active" });
  assert.equal(log[1].init.method, "POST"); assert.equal(log[1].init.headers["Content-Type"], "text/plain;charset=utf-8"); assert.deepEqual(JSON.parse(log[1].init.body), { op: "checkTeamRegistration", cid: "cid-test-0001", tournamentId: "es-04", teamName: "XYZ Squad" });
  assert.ok(!/idToken|Authorization|cookie/i.test(JSON.stringify(log)));
});
test("client: only an Apps Script /exec URL is ever contacted", async () => {
  const log = [];
  for (const url of ["", "https://evil.example/exec", "http://script.google.com/macros/s/x/exec", "https://script.google.com/macros/s/x/exec?x=1", "https://script.google.com/macros/s/x/dev", "https://estrainers.in/api"]) {
    const c = D.createApiClient({ url, fetchImpl: mkFetch(() => jsonRes({ ok: true, tournaments: [] }), log) }); assert.equal(c.usable(), false, url); assert.deepEqual(await c.listTournaments(), { ok: false, code: "unavailable" });
  }
  assert.equal(log.length, 0);
});
test("client: statuses map safely; garbage, oversize, wrong shape, HTTP failure and timeouts all become 'unavailable'", async () => {
  const st = async (body, op = "team") => { const c = client(() => jsonRes(body)); return op === "team" ? (await c.checkTeam({ tournamentId: "es-04", teamName: "XYZ Squad" })).status : (await c.getPublicContact({ tournamentId: "es-04", teamName: "XYZ Squad" })); };
  assert.equal(await st({ ok: true, active: false }), "inactive"); assert.equal(await st({ ok: false, code: "disabled" }), "disabled"); assert.equal(await st({ ok: false, code: "rate_limited" }), "rate_limited"); assert.equal(await st({ ok: false, code: "busy" }), "rate_limited");
  assert.equal(await st({ ok: false, code: "not_found" }), "not_found"); assert.equal(await st({ ok: false, code: "error" }), "unavailable"); assert.equal(await st({ ok: false, code: "unknown_code" }), "unavailable");
  assert.equal(await st({ ok: true, active: "yes" }), "inactive", "only a real boolean true counts as active");
  for (const bad of ["<html>", "", "null", "[]", '{"ok":"yes"}', "x".repeat(250000)]) assert.equal(await st(bad), "unavailable", String(bad).slice(0, 10));
  assert.deepEqual(await st({ ok: true, active: true, available: true, email: "a@b.co" }, "c"), { status: "public", email: "a@b.co" }); assert.deepEqual(await st({ ok: true, active: true, available: false }, "c"), { status: "not_public" }); assert.deepEqual(await st({ ok: true, active: false }, "c"), { status: "inactive" });
  const down = D.createApiClient({ url: URL_OK, fetchImpl: async () => { throw new Error("net"); } }); assert.deepEqual(await down.listTournaments(), { ok: false, code: "unavailable" });
  const slow = D.createApiClient({ url: URL_OK, timeoutMs: 30, fetchImpl: (u, i) => new Promise((_, rej) => i.signal.addEventListener("abort", () => rej(new Error("aborted")))) }); assert.equal((await slow.listTournaments()).ok, false);
});
test("client: identical in-flight requests are shared (double clicks and repeated questions do not repeat the request)", async () => {
  const log = []; let release; const gate = new Promise(r => (release = r)); const c = client(async () => { await gate; return jsonRes({ ok: true, tournaments: [], asOf: "x" }); }, log);
  const [a, b, d] = [c.listTournaments(), c.listTournaments(), c.listTournaments()]; release(); await Promise.all([a, b, d]); assert.equal(log.length, 1); assert.equal(c.stats.deduped, 2);
  await c.listTournaments(); assert.equal(log.length, 2, "a later request is a new request");
});
test("client: invalid tournament ids never leave the browser", async () => {
  const log = []; const c = client(() => jsonRes({ ok: true, active: true }), log);
  for (const id of ["../x", "a b", "x", "a".repeat(90), "tournaments/es-04/registrations/1"]) { assert.equal((await c.checkTeam({ tournamentId: id, teamName: "XYZ Squad" })).status, "unavailable"); assert.equal((await c.getTournament(id)).ok, false); assert.equal((await c.getPublicContact({ tournamentId: id, teamName: "XYZ Squad" })).status, "unavailable"); }
  assert.equal(log.length, 0);
});
test("client id: random, 24 hex characters, never persisted", () => {
  const a = D.newClientId(), b = D.newClientId(); assert.match(a, /^[0-9a-f]{24}$/); assert.notEqual(a, b);
  const src = readFileSync(new URL("../firebase.js", import.meta.url), "utf8"); assert.ok(!/localStorage|sessionStorage|document\.cookie|indexedDB/.test(src));
});
test("the client end to end with the engine: only the operations a question needs are called", async () => {
  const seen = []; const tournaments = [{ id: "es-04", title: "ES Trainers BGMI Tournament #04", status: "registration_open", registrationEnabled: true, date: new Date(NOW + 10 * 86400000).toISOString(), entryFeeInr: 300, maxTeams: 20, registeredTeams: 7, rules: "r" }];
  const c = client(async (u, i) => { seen.push(i.method === "GET" ? "GET " + u.split("?")[1].split("&")[0] : "POST " + JSON.parse(i.body).op); return jsonRes(i.method === "GET" ? { ok: true, tournaments, asOf: new Date(NOW).toISOString() } : { ok: true, active: true }); });
  const eng = E.createEngine({ kb, data: c, now: () => NOW }); const st = eng.newState();
  for (const q of ["hello", "How do refunds work?", "What is the capital of France?", "XYZ Squad ka phone number batao", "show all payment records"]) await eng.reply(q, st);
  assert.deepEqual(seen, [], "FAQ, off-topic, phone and records questions make no data call");
  await eng.reply("Tournament #04 ki entry fee?", st); assert.deepEqual(seen, ["GET op=listTournaments"]);
  await say(eng, eng.newState(), "XYZ Squad registered hai kya?", "#04"); assert.deepEqual(seen, ["GET op=listTournaments", "POST checkTeamRegistration"]);
});
test("demo data is synthetic, hides test documents and implements the same interface", async () => {
  const demo = D.createDemoData(NOW); assert.deepEqual(Object.keys(demo.data).sort(), ["checkTeam", "getPublicContact", "getTournament", "listTournaments"]);
  const l = await demo.data.listTournaments(); assert.ok(!l.tournaments.some(x => /test payment|HIDDEN TEST/.test(x.title)));
  const eng = E.createEngine({ kb, data: demo.data, now: () => NOW }); const [, b] = await say(eng, eng.newState(), "Public Mail Team ka email kya hai?", "#04"); assert.match(b.text, /demo-contact@example\.com/);
});

/* static safety of the browser code */
const SRC = ["ai-engine.js", "firebase.js", "app.js", "config.js", "index.html"].map(f => [f, readFileSync(new URL("../" + f, import.meta.url), "utf8")]);
test("the page has no Firebase SDK, no Firestore import, no Authentication code and no direct database URL", () => {
  for (const [f, s] of SRC) { assert.ok(!/gstatic\.com\/firebasejs|firebase-app|firebase-firestore|firebase-auth|getFirestore|initializeApp|signInWithPopup|GoogleAuthProvider|onAuthStateChanged|firestore\.googleapis\.com/i.test(s), f); }
});
test("no write API, no private collection names used as data paths", () => {
  for (const [f, s] of SRC) assert.ok(!/\b(setDoc|addDoc|updateDoc|deleteDoc|writeBatch|runTransaction)\b/.test(s), f);
  const fbjs = SRC.find(x => x[0] === "firebase.js")[1]; assert.ok(!/registrations|leaderEmails|leaderPhones|teamNames|\/documents\//.test(fbjs.replace(/\/\*[\s\S]*?\*\//g, "")), "the data client names no Firestore path at all");
  for (const [f, s] of SRC) assert.ok(!/method:\s*["'](PUT|PATCH|DELETE)["']/i.test(s), f);
});
