/* Regression tests for the three bugs found in live testing against the real bgmi-firebase data (v0.3 -> v0.3.1).
   Fixtures copy the SHAPE of the real documents the owner described; no real player data is used. */
import test from "node:test";
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
import assert from "node:assert/strict";
import { E, D, kb, NOW, DAY, mkDeps, say, T } from "./helpers.mjs";

const iso = d => new Date(NOW + d * DAY).toISOString();
const REAL = () => [
  { id: "bgmi-t-1", title: "Testing Match", status: "upcoming", registrationEnabled: false, match: "Erangle (Ranked)", date: iso(18), entryFee: "₹300 / team", entryFeeInr: 300, prizePool: "₹500", maxTeams: 20, registeredTeams: 1, rules: "Its is Testing Match" },
  { id: "bgmi-rs-1", title: "test payment", status: "registration_open", registrationEnabled: true, date: iso(30), entryFee: "₹1 / team", entryFeeInr: 1, maxTeams: 20, registeredTeams: 0, rules: "This is only a testing match for payments" },
  { id: "bgmi-04", title: "ES Trainers BGMI Tournament #04", status: "registration_open", registrationEnabled: true, match: "Erangel (Ranked)", date: iso(10), entryFeeInr: 300, prizePool: "₹500", maxTeams: 20, registeredTeams: 7, rules: "Four players per team." },
  { id: "bgmi-05", title: "ES Trainers BGMI Tournament #05", status: "registration_open", registrationEnabled: true, date: iso(12), entryFeeInr: 100, maxTeams: 10, registeredTeams: 10, rules: "r" },
  { id: "bgmi-01", title: "ES Trainers BGMI Tournament #01", status: "completed", registrationEnabled: false, date: iso(-30), entryFeeInr: 100, maxTeams: 10, registeredTeams: 10, rules: "r" },
  { id: "bgmi-draft", title: "Draft Cup", status: "registration_open", registrationEnabled: true, entryFeeInr: 100, maxTeams: 10, registeredTeams: 2, rules: "r" },
];
const HIDE = ["bgmi-rs-1"];
const mk = (tournaments = REAL(), extra = {}) => E.createEngine({ ...mkDeps({ tournaments }), hiddenIds: HIDE, ...extra });
const ask = async (q, eng = mk()) => (await say(eng, eng.newState(), q))[0];

/* ================= BUG 1: how many teams are registered ================= */
test("BUG 1: the exact conversation from live testing now reads registeredTeams/maxTeams", async () => {
  const a = await ask("Testing Match me kitni teams register he");
  assert.equal(a.key, "FACT_teams"); assert.equal(a.lang, "hinglish"); assert.equal(a.live, true);
  assert.equal(a.text, "Testing Match mein 1 team registered hai. Total capacity 20 teams hai, 19 slots unfilled hain, lekin registration currently closed hai.");
});
const COUNT_PHRASES = ["Testing Match me kitni teams register he", "Testing Match mein kitni teams registered hain?", "kitne teams registered hain Testing Match mein", "how many teams are registered in Testing Match?", "Testing Match registered teams count", "Testing Match me kitne squads join hue hain", "Testing Match mein kitni team aayi hain", "total teams registered in Testing Match", "Testing Match में कितनी टीमें रजिस्टर्ड हैं?", "Testing Match માં કેટલી ટીમ રજીસ્ટર્ડ છે?"];
for (const q of COUNT_PHRASES) test(`BUG 1: registered-count question never falls to the registration how-to FAQ: ${q}`, async () => {
  const a = await ask(q); assert.equal(a.key, "FACT_teams", a.key + " :: " + a.text.slice(0, 60)); assert.match(a.text, /Testing Match/); assert.ok(!/BGMI page kholo|Open the BGMI page|Check Availability/.test(a.text));
});
test("BUG 1: wording in English / Hindi / Gujarati and every registration state", async () => {
  assert.equal((await ask("how many teams are registered in Testing Match?")).text, "Testing Match has 1 team registered. Total capacity is 20 teams, 19 slots are unfilled, but registration is currently closed.");
  assert.match((await ask("Testing Match में कितनी टीमें रजिस्टर्ड हैं?")).text, /^Testing Match में 1 टीम रजिस्टर्ड है।.*19 स्लॉट खाली.*अभी बंद है।$/);
  assert.match((await ask("Testing Match માં કેટલી ટીમ રજીસ્ટર્ડ છે?")).text, /^Testing Match માં 1 ટીમ રજીસ્ટર્ડ છે\..*19 સ્લોટ ખાલી.*બંધ છે\.$/);
  const open = await ask("ES Trainers BGMI Tournament #04 mein kitni teams registered hain?");
  assert.equal(open.key, "FACT_teams"); assert.match(open.text, /^ES Trainers BGMI Tournament #04 mein 7 teams registered hain\. Total capacity 20 teams hai, 13 slots unfilled hain, aur registration .* tak open hai\.$/);
  const full = await ask("ES Trainers BGMI Tournament #05 mein kitni teams registered hain?"); assert.match(full.text, /10 teams registered hain\. Total capacity 10 teams hai aur saare slots bhar chuke hain, isliye registration closed hai\./);
  const draft = await ask("Draft Cup mein kitni teams registered hain?"); assert.match(draft.text, /2 teams registered hain\..*confirm nahi kar sakta/);
  const bad = REAL(); bad[0].registeredTeams = 25; const b = await ask("Testing Match me kitni teams register he", mk(bad)); assert.match(b.text, /Testing Match/); assert.ok(!/25 teams/.test(b.text)); assert.equal(b.text, T("SLOTS_NA", "hinglish", { TOURNAMENT: "Testing Match" }));
  const zero = REAL(); zero[0].registeredTeams = 0; assert.match((await ask("Testing Match me kitni teams register he", mk(zero))).text, /^Testing Match mein 0 teams registered hain\./);
});
test("BUG 1: the registration how-to FAQ still works for real how-to questions", async () => {
  for (const q of ["How do I register my team?", "Registration kaise karein?", "team register karna hai", "Is registration open?"]) { const a = await ask(q); assert.notEqual(a.key, "FACT_teams", q); }
  assert.equal((await ask("How do I register my team?")).key, "REGISTRATION"); assert.equal((await ask("Registration kaise karein?")).key, "REGISTRATION");
});
test("BUG 1 multi-turn: count -> follow-ups on the same tournament -> off-topic -> another tournament -> pronoun follow-up", async () => {
  const eng = mk(), st = eng.newState();
  const o = await say(eng, st, "Testing Match me kitni teams register he", "aur slots kitne bache hain?", "Wahan entry fee kitni hai?", "What is the capital of France?", "ES Trainers BGMI Tournament #04 mein kitni teams registered hain?", "Wahan slots kitne bache hain?", "Prize pool kitna hai?");
  assert.equal(o[0].key, "FACT_teams"); assert.match(o[1].text, /Testing Match: 20 mein se 1 teams registered hain, 19 slots bache hain\./); assert.match(o[2].text, /Testing Match ki entry fee: ₹300\./);
  assert.equal(o[3].key, "OFFTOPIC"); assert.match(o[4].text, /#04 mein 7 teams/); assert.match(o[5].text, /#04: 20 mein se 7 teams registered hain, 13 slots bache hain\./); assert.match(o[6].text, /#04 ka prize pool: ₹500\./);
});
test("BUG 1 multi-turn: no tournament named -> asks which one -> answers the count", async () => {
  const eng = mk(), st = eng.newState(); const [q, a] = await say(eng, st, "kitni teams registered hain?", "Testing Match");
  assert.equal(q.key, "ASK_TOURNAMENT_FACT"); assert.ok(q.chips.includes("Testing Match")); assert.ok(!q.chips.includes("test payment")); assert.equal(a.key, "FACT_teams"); assert.match(a.text, /Testing Match mein 1 team registered hai\./);
  const eng2 = mk(), s2 = eng2.newState(); const [, b] = await say(eng2, s2, "how many teams registered?", "tournament #04"); assert.match(b.text, /#04 has 7 teams registered/);
});
test("BUG 1: when Firebase fails the answer is 'cannot read', never a made-up count", async () => {
  const eng = E.createEngine({ ...mkDeps({ fail: { list: "permission-denied" } }), hiddenIds: HIDE }); const a = await ask("Testing Match me kitni teams register he", eng); assert.equal(a.key, "DATA_UNAVAILABLE"); assert.ok(!/\d+ team/.test(a.text));
});

/* ================= BUG 2: listing tournaments ================= */
const LIST_PHRASES = [["ES Trainers ke sabhi tournaments dikhao", "hinglish"], ["Sabhi tournaments dikhao", "hinglish"], ["Kitne tournaments hain?", "hinglish"], ["Konsa tournament upcoming hai?", "hinglish"], ["konsa tournament upcoming he", "hinglish"], ["Show all tournaments", "en"], ["Which tournaments are open?", "en"], ["Which tournaments are available?", "en"], ["How many tournaments are there?", "en"], ["list of tournaments", "en"], ["upcoming tournaments", "en"], ["tournament info", "en"], ["કઈ ટુર્નામેન્ટ ઉપલબ્ધ છે?", "gu"], ["બધી ટુર્નામેન્ટ બતાવો", "gu"], ["सभी टूर्नामेंट दिखाओ", "hi"], ["कितने टूर्नामेंट हैं?", "hi"], ["कौन सा टूर्नामेंट उपलब्ध है?", "hi"], ["saare tournaments batao", "hinglish"], ["koi tournament chal raha hai?", "hinglish"]];
for (const [q, lang] of LIST_PHRASES) test(`BUG 2: listing request recognised: ${q}`, async () => {
  const a = await ask(q); assert.equal(a.key, "TOURNAMENT_LIST", a.key); assert.equal(a.lang, lang); assert.match(a.text, /ES Trainers BGMI Tournament #04/); assert.ok(!/test payment/i.test(a.text)); assert.ok(a.chips.length >= 1); assert.ok(!/can't read|nahi padh sakta/.test(a.text));
});
test("BUG 2: 'all' includes finished tournaments and says how many; the default list leaves them out", async () => {
  const all = await ask("ES Trainers ke sabhi tournaments dikhao"); assert.match(all.text, /^Abhi mujhe 5 tournaments dikh rahe hain:/); assert.match(all.text, /Tournament #01/); assert.match(all.text, /Testing Match/); assert.match(all.text, /Draft Cup/);
  assert.ok(all.text.indexOf("#01") > all.text.indexOf("#04"), "completed tournaments come last");
  const up = await ask("konsa tournament upcoming he"); assert.ok(!/Tournament #01/.test(up.text)); assert.match(up.text, /Testing Match/);
  assert.equal((await ask("Kitne tournaments hain?")).text.split("\n")[0], T("LIST_HEADER_COUNT", "hinglish", { N: 4 }));
  const open = await ask("Which tournaments are open?"); assert.match(open.text, /#04/); assert.ok(!/Testing Match/.test(open.text), "only open ones when some are open");
});
test("BUG 2: questions that merely contain the word 'tournament' are NOT turned into a list", async () => {
  const cases = [["Show me tournament rules", "TOURNAMENT_RULES"], ["How do tournaments work?", null], ["tournament refund policy", null], ["tournament registration kaise karein", "REGISTRATION"], ["ES Trainers BGMI Tournament #04 ki entry fee kitni hai?", "FACT_fee"], ["Tournament #04 prize pool kitna hai", "FACT_prize"], ["tournament ke rules kya hain", null]];
  for (const [q, key] of cases) { const a = await ask(q); assert.notEqual(a.key, "TOURNAMENT_LIST", q); if (key) assert.equal(a.key, key, q); }
});
test("BUG 2: list request while Firebase is unavailable says so honestly", async () => {
  const eng = E.createEngine({ ...mkDeps({ fail: { list: "unavailable" } }), hiddenIds: HIDE }); for (const q of ["ES Trainers ke sabhi tournaments dikhao", "konsa tournament upcoming he"]) assert.equal((await ask(q, eng)).key, "DATA_UNAVAILABLE");
  const none = await ask("sabhi tournaments dikhao", mk([])); assert.equal(none.key, "NO_TOURNAMENTS");
});
test("BUG 2 multi-turn: list -> pick by name -> follow-ups -> list again", async () => {
  const eng = mk(), st = eng.newState();
  const o = await say(eng, st, "ES Trainers ke sabhi tournaments dikhao", "Testing Match", "uski entry fee?", "wahan kitne slots bache hain", "konsa tournament upcoming he", "ES Trainers BGMI Tournament #04");
  assert.equal(o[0].key, "TOURNAMENT_LIST"); assert.equal(o[1].key, "TOURNAMENT_SUMMARY"); assert.match(o[1].text, /Testing Match/); assert.match(o[2].text, /Testing Match ki entry fee: ₹300/); assert.match(o[3].text, /Testing Match: 20 mein se 1/);
  assert.equal(o[4].key, "TOURNAMENT_LIST"); assert.equal(o[5].key, "TOURNAMENT_SUMMARY"); assert.match(o[5].text, /#04/);
});

/* ================= BUG 3: which tournaments players may see ================= */
const rawBase = { id: "x-1", title: "Some Cup", status: "upcoming", registrationEnabled: true, date: iso(5), entryFeeInr: 100, maxTeams: 10, registeredTeams: 1, rules: "r" };
const why = (o, opts = {}) => E.hiddenReason({ ...rawBase, ...o }, { hiddenIds: new Set(), mode: "legacy", ...opts });
test("BUG 3: visibility matrix (legacy mode keeps old documents visible; flags and malformed flags fail safe)", () => {
  assert.equal(why({}), null);                                                    // old documents without metadata: unchanged behaviour
  assert.equal(why({ id: "bgmi-test-9" }), "test-id"); assert.equal(why({ id: "BGMI-TEST-9" }), "test-id");
  assert.equal(why({ id: "bgmi-rs-1" }, { hiddenIds: new Set(["bgmi-rs-1"]) }), "owner-hidden"); assert.equal(why({ id: "BGMI-RS-1" }, { hiddenIds: new Set(["bgmi-rs-1"]) }), "owner-hidden");
  assert.equal(why({ isTest: true }), "isTest"); assert.equal(why({ isTest: false }), null);
  for (const bad of ["false", "true", 0, 1, "no", ""]) assert.equal(why({ isTest: bad }), "invalid-isTest", String(bad));
  assert.equal(why({ aiVisible: false }), "aiVisible-false"); assert.equal(why({ aiVisible: true }), null);
  for (const bad of ["true", "false", 1, 0, "yes"]) assert.equal(why({ aiVisible: bad }), "invalid-aiVisible", String(bad));
  assert.equal(why({ isTest: true, aiVisible: true }), "isTest", "isTest wins"); assert.equal(why({ isTest: false, aiVisible: false }), "aiVisible-false");
});
test("BUG 3: allowlist mode shows ONLY aiVisible === true", () => {
  const o = { mode: "allowlist" };
  assert.equal(why({}, o), "not-allow-listed"); assert.equal(why({ aiVisible: true }, o), null); assert.equal(why({ aiVisible: true, isTest: true }, o), "isTest"); assert.equal(why({ aiVisible: "true" }, o), "invalid-aiVisible"); assert.equal(why({ id: "bgmi-test-1", aiVisible: true }, o), "test-id");
});
test("BUG 3: the owner's config list hides bgmi-rs-1 without touching the database; without it the old behaviour is unchanged", async () => {
  const withCfg = mk(); const [l1] = await say(withCfg, withCfg.newState(), "ES Trainers ke sabhi tournaments dikhao"); assert.ok(!/test payment/i.test(l1.text) && !l1.chips.some(c => /test payment/i.test(c)));
  const noCfg = E.createEngine(mkDeps({ tournaments: REAL() })); const [l2] = await say(noCfg, noCfg.newState(), "ES Trainers ke sabhi tournaments dikhao"); assert.match(l2.text, /test payment/);   // documents the problem the config fixes
});
test("BUG 3: a hidden tournament is invisible everywhere: list, chips, facts by title or id, summary, team lookups (no Firestore read either)", async () => {
  const deps = mkDeps({ tournaments: REAL(), reservations: { "bgmi-rs-1": { "alpha squad": "r1" } }, verify: { "bgmi-rs-1|alpha squad": { status: "active" } } }); const eng = E.createEngine({ ...deps, hiddenIds: HIDE });
  const qs = ["test payment ki entry fee kitni hai?", "bgmi-rs-1 ki entry fee", "BGMI-RS-1 slots", "test payment tournament ke baare mein batao", "Alpha Squad registered hai kya test payment mein?", "kitni teams registered hain test payment mein", "test payment"];
  for (const q of qs) { const st = eng.newState(); const r = await eng.reply(q, st); const r2 = await eng.reply("bgmi-rs-1", st); for (const x of [r, r2]) { assert.ok(!/₹1\b|payment testing|only a testing match/i.test(x.text), q + " leaked: " + x.text); assert.ok(!(x.chips || []).some(c => /test payment/i.test(c)), q); } }
  assert.deepEqual(deps._calls.team.filter(k => k.startsWith("bgmi-rs-1")), [], "no team lookup for a hidden tournament"); assert.deepEqual(deps._calls.contact, []);
});
test("BUG 3: aiVisible / isTest metadata hides and allowlist mode fails safe, end to end", async () => {
  const docs = REAL(); docs[1].id = "bgmi-meta-1"; docs[1].isTest = true; docs.push({ ...docs[2], id: "bgmi-meta-2", title: "Hidden By Flag", aiVisible: false }, { ...docs[2], id: "bgmi-meta-3", title: "Shown By Flag", aiVisible: true }, { ...docs[2], id: "bgmi-meta-4", title: "Broken Flag", isTest: "false" });
  const legacy = E.createEngine({ ...mkDeps({ tournaments: docs }) }); const [a] = await say(legacy, legacy.newState(), "sabhi tournaments dikhao");
  for (const h of ["test payment", "Hidden By Flag", "Broken Flag"]) assert.ok(!a.text.includes(h), h); assert.match(a.text, /Shown By Flag/); assert.match(a.text, /Testing Match/);
  const strict = E.createEngine({ ...mkDeps({ tournaments: docs }), visibilityMode: "allowlist" }); const [b] = await say(strict, strict.newState(), "sabhi tournaments dikhao");
  assert.match(b.text, /Shown By Flag/); assert.ok(!/Testing Match|Tournament #04|Draft Cup/.test(b.text), "unmarked documents are hidden in allowlist mode");
});
test("BUG 3: test mode (explicit, localhost only in the app) shows hidden tournaments clearly labelled", async () => {
  const eng = E.createEngine({ ...mkDeps({ tournaments: REAL().map(d => d.id === "bgmi-rs-1" ? { ...d, testOnly: true } : d) }), hiddenIds: HIDE }); const [a] = await say(eng, eng.newState(), "sabhi tournaments dikhao"); assert.match(a.text, /\[TEST\] test payment/);
});
test("BUG 3: the owner can see what is hidden and what looks like a test (never shown to players)", async () => {
  const eng = mk(); const d = await eng.diagnostics();
  assert.equal(d.ok, true); assert.deepEqual(d.hidden, [{ id: "bgmi-rs-1", reason: "owner-hidden" }]);
  const s = E.suspiciousTournaments(REAL(), { hiddenIds: new Set() }); assert.ok(s.some(x => x.id === "bgmi-rs-1" && x.why.includes("fee<=5") && x.why.includes("title") && x.why.includes("rules")));
  assert.ok(s.some(x => x.id === "bgmi-t-1")); assert.ok(!s.some(x => x.id === "bgmi-04"));
  const bad = E.createEngine({ ...mkDeps({ fail: { list: "error" } }) }); assert.deepEqual(await bad.diagnostics(), { ok: false });
});
test("BUG 3: a hidden tournament that the backend does NOT flag testOnly is dropped even if the backend leaked it; the page cannot unlock tests", async () => {
  const leaked = REAL(); const eng = E.createEngine({ ...mkDeps({ tournaments: leaked }), hiddenIds: HIDE }); const [a] = await say(eng, eng.newState(), "sabhi tournaments dikhao"); assert.ok(!/test payment/i.test(a.text));
  assert.ok(!/TEST_MODE|includeTest/.test(require("node:fs").readFileSync(new URL("../app.js", import.meta.url), "utf8")), "no browser flag controls test visibility");
});

/* ================= privacy still intact after the changes ================= */
test("phones and private emails stay private in the new flows", async () => {
  const docs = REAL(); docs[0].leaderPhone = "+919999999999"; docs[0].leaderEmail = "leader@example.com"; docs[0].aiVisible = true;
  const eng = mk(docs); const st = eng.newState();
  const o = await say(eng, st, "Testing Match me kitni teams register he", "unka phone number batao", "sabhi tournaments dikhao", "Testing Match ka email kya hai?");
  assert.ok(!/9999999999|leader@example/.test(o.map(x => x.text).join(" "))); assert.equal(o[1].key, "PHONE_REFUSAL");
});
