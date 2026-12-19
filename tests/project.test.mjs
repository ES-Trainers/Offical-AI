import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { kb } from "./helpers.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ents = readdirSync(ROOT).filter(n => !["node_modules", ".git"].includes(n));
const dirs = ents.filter(n => statSync(join(ROOT, n)).isDirectory());
const read = f => readFileSync(join(ROOT, f), "utf8");
const CODE_FILES = ["index.html", "app.js", "ai-engine.js", "firebase.js", "config.js", "knowledge.json", "ai-backend.gs", "aifiredata.gs", "appsscript.json", "package.json"];

test("folder structure: index.html at the root, at most two folders, no nesting", () => {
  assert.ok(existsSync(join(ROOT, "index.html")));
  assert.ok(dirs.length <= 2 && dirs.every(d => ["assets", "tests"].includes(d)), dirs.join());
  for (const d of dirs) assert.equal(readdirSync(join(ROOT, d)).filter(n => statSync(join(ROOT, d, n)).isDirectory()).length, 0, d + " has a sub-folder");
  for (const f of ["index.html", "app.js", "ai-engine.js", "firebase.js", "config.js", "knowledge.json", "ai-backend.gs", "aifiredata.gs", "appsscript.json", "README.md", "SETUP.md", "SECURITY.md", "CHANGES.md", "TEST-REPORT.md", "MANUAL-STEPS.md", "KNOWN-LIMITATIONS.md", "package.json"]) assert.ok(ents.includes(f), f + " missing");
  for (const bad of ["backend", "frontend", "docs", "knowledge", "wrangler.toml", "wrangler.example.toml", "node_modules.zip"]) assert.ok(!ents.includes(bad), bad + " must not exist");
});
test("no Cloudflare / Workers AI dependency in any code, config or the page", () => {
  for (const f of CODE_FILES) assert.ok(!/cloudflare|workers\.dev|wrangler|workers[\s-]?ai|env\.AI\b|@cf\/|cf-connecting/i.test(read(f)), f);
});
test("the page loads only local scripts, nothing from an AI backend, and ai-backend.gs is not a public script", () => {
  const h = read("index.html"); assert.deepEqual([...h.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]), ["config.js", "ai-engine.js", "firebase.js", "app.js"]);
  assert.ok(!/ai-backend|aifiredata|appsscript|\.gs\b/.test(h));
  assert.equal(ents.filter(n => /\.html$/.test(n)).length, 1, "exactly one HTML page at the root"); assert.ok(!/<script[^>]*src="https?:/.test(h));
});
test("no secrets, keys, tokens, personal data or phone numbers in shipped files", () => {
  for (const f of CODE_FILES) { const s = read(f); assert.ok(!/AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|Bearer [A-Za-z0-9._-]{20,}|cfut_[A-Za-z0-9]{20,}|AKfycb[A-Za-z0-9_-]{20,}/.test(s), f); }
  const all = CODE_FILES.map(read).join("\n");
  assert.ok(!/(?<![\w.])(\+?91[\s-]?)?[6-9]\d{9}(?!\d)/.test(all), "phone-like number");
  const emails = [...new Set(all.match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/g) || [])].filter(e => !/^(esportstraning@gmail\.com|[\w.-]+@example\.(com|org))$/.test(e)); assert.deepEqual(emails, []);
  assert.ok(!/Salik Shaikh/.test(all));
});
test("config.js ships safe defaults and holds no Firebase, login or secret settings", () => {
  const w = {}; new Function("window", read("config.js"))(w); const c = w.ES_AI_CONFIG;
  assert.deepEqual(Object.keys(c).sort(), ["AI_BACKEND_URL", "DEMO_DATA"]); assert.equal(c.AI_BACKEND_URL, ""); assert.equal(c.DEMO_DATA, false);
  assert.ok(!/api[_-]?key|FIREBASE|AUTH|TEST_MODE|token|secret/i.test(read("config.js").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")));
});
test("the browser-connectivity prototype exists in tests/ and is not a second public page", () => {
  assert.ok(existsSync(join(ROOT, "tests/connectivity.html"))); const h = read("tests/connectivity.html"); assert.match(h, /Apps Script/); assert.ok(!/<script[^>]*src=/.test(h)); assert.ok(!/\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec/.test(h), "no real deployment URL");
});
test("package.json: no runtime dependencies", () => { const p = JSON.parse(read("package.json")); assert.equal(Object.keys(p.dependencies || {}).length, 0); assert.deepEqual(Object.keys(p.devDependencies), ["jsdom"]); });

test("knowledge.json is the single, valid source of truth", () => {
  const LANGS = ["en", "hinglish", "hi", "gu"], ORGV = new Set(["EMAIL", "WA", "SITE", "IG", "IGH"]), ids = new Set(kb.entries.map(e => e.id));
  assert.equal(ids.size, kb.entries.length); assert.equal(kb.organization.owner, null); assert.equal(kb.organization.founder, null); assert.equal(kb.organization.managers, null);
  for (const e of kb.entries) {
    assert.ok(e.text.en && e.text.en.trim(), e.id); for (const [l, t] of Object.entries(e.text)) { assert.ok(LANGS.includes(l)); assert.ok(!/preview mode|once connected|connected yet/i.test(t), e.id); for (const m of t.matchAll(/\{(\w+)\}/g)) assert.ok(ORGV.has(m[1]), e.id + " {" + m[1] + "}"); }
    for (const r of e.related || []) assert.ok(ids.has(r), e.id + " -> " + r);
    if (e.retrieval) { assert.ok(e.verification && e.verification.status && e.verification.checked, e.id + " not reviewed"); assert.notEqual(e.verification.status, "unreviewed", e.id); }
  }
  for (const [k, t] of Object.entries(kb.templates)) { const vars = new Set((t.vars || "").split(" ").filter(Boolean)); for (const l of LANGS) { assert.ok(t[l] && t[l].trim(), k + "." + l); for (const m of t[l].matchAll(/\{(\w+)\}/g)) assert.ok(vars.has(m[1]) || ORGV.has(m[1]), `${k}.${l} uses {${m[1]}}`); for (const v of vars) assert.ok(t[l].includes("{" + v + "}"), `${k}.${l} lacks {${v}}`); } }
  for (const [k, f] of Object.entries(kb.fixed)) if (k !== "NOTE_ENGLISH") for (const l of LANGS) assert.ok(f[l] && f[l].trim(), "fixed." + k + "." + l);
  for (const k of ["PHONE_REFUSAL", "PAYMENT_RECORDS", "INJECTION", "OFFTOPIC", "PRIVATE_LOOKUP", "SECURITY_PROBE", "SENSITIVE_INPUT"]) assert.ok(kb.fixed[k], k);
});
test("verification claims in knowledge.json point at real sources (official pages or Code.gs)", () => {
  for (const e of kb.entries.filter(e => e.retrieval && /^matches/.test(e.verification.status))) assert.ok(e.verification.sources.every(s => /^https:\/\/estrainers\.in\/[a-z-]+\.html$|^Code\.gs /.test(s)), e.id);
});
