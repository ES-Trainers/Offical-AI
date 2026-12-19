/* Runs the real index.html + scripts in jsdom (demo data, no network). jsdom is not a browser: layout, real animation, touch and a real microphone are NOT covered. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
let jsdom = null; try { jsdom = await import("jsdom"); } catch { /* optional dev dependency */ }
const skip = !jsdom && "jsdom not installed (npm install)";
const HTML = readFileSync(join(ROOT, "index.html"), "utf8");

class FakeRecognition {
  static instances = [];
  constructor() { this.started = false; this.aborted = false; FakeRecognition.instances.push(this); }
  start() { this.started = true; setTimeout(() => this.onstart && this.onstart(), 0); }
  stop() { this.onend && this.onend(); }
  abort() { this.aborted = true; this.onend && this.onend(); }
  emit(results, resultIndex = 0) { this.onresult && this.onresult({ resultIndex, results: results.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })) }); }
}
async function boot(cfg = { DEMO_DATA: true }, { speech = false, reduced = false } = {}) {
  const errors = [], captured = { blobs: [], downloads: [], urls: [] };
  const vc = new jsdom.VirtualConsole(); vc.on("jsdomError", e => { if (!/Could not load link/.test(String(e.message))) errors.push(String(e.message || e)); });
  class Loader extends jsdom.ResourceLoader { fetch(url) { const p = new URL(url).pathname.replace(/^\//, ""); return existsSync(join(ROOT, p)) ? Promise.resolve(readFileSync(join(ROOT, p))) : Promise.resolve(null); } }
  FakeRecognition.instances = [];
  const dom = new jsdom.JSDOM(HTML, { url: "http://localhost:8080/", runScripts: "dangerously", resources: new Loader(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.ES_AI_CONFIG = cfg; w.HTMLElement.prototype.scrollIntoView = () => {};
      w.matchMedia = q => ({ matches: reduced && /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
      w.fetch = async u => { const f = join(ROOT, String(u).replace(/^\.?\//, "")); return { ok: existsSync(f), json: async () => JSON.parse(readFileSync(f, "utf8")) }; };
      w.Blob = class { constructor(parts, o) { this.parts = parts; this.type = (o || {}).type; captured.blobs.push(this); } };
      w.URL.createObjectURL = b => { captured.urls.push(b); return "blob:test"; }; w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = function () { captured.downloads.push({ name: this.download, href: this.href }); };
      if (speech) w.webkitSpeechRecognition = FakeRecognition;
    } });
  await new Promise(r => dom.window.addEventListener("load", r)); await dom.window.__ESAI.ready();
  const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  const settle = async () => { for (let i = 0; i < 300 && (w.__ESAI.state.busy || d.querySelector(".typing")); i++) await new Promise(r => setTimeout(r, 15)); };
  const ask = async text => { $("input").value = text; $("input").dispatchEvent(new w.Event("input")); $("form").dispatchEvent(new w.Event("submit", { cancelable: true })); await new Promise(r => setTimeout(r, 20)); await settle(); };
  const bots = () => [...d.querySelectorAll(".msg.bot:not(.typing) .bub")].map(b => b.textContent);
  const tick = (ms = 10) => new Promise(r => setTimeout(r, ms));
  return { dom, w, d, $, ask, bots, errors, captured, tick, settle };
}

test("the page loads without script errors; the login system, Guest badge and Firebase SDK are gone", { skip }, async () => {
  const { w, d, $, errors } = await boot();
  assert.deepEqual(errors, []); assert.match($("demo").textContent, /Demo mode/); assert.ok(d.querySelector(".welcome")); assert.ok(d.querySelectorAll(".welcome .grid button").length >= 6);
  for (const id of ["fab", "win", "log", "input", "send", "form", "offline", "demo", "mic", "voiceRow", "vlang", "toast", "export", "reset", "close"]) assert.ok($(id), id);
  for (const gone of ["who", "whoText"]) assert.equal($(gone), null, gone);
  assert.ok(!d.querySelector(".pill") && !/Guest|Sign in|Sign out|Log ?in|Google account/i.test(d.querySelector("header").textContent + d.querySelector("form").textContent));
  assert.deepEqual([...d.querySelectorAll("header > *")].map(n => n.id || n.tagName.toLowerCase()), ["img", "div", "export", "reset", "close"].map(x => x === "div" ? "div" : x).map((x, i) => (i === 0 ? "img" : x)));
  assert.match(d.querySelector(".ttl").textContent, /ES Trainers AI\s*Official Player Support/);
  assert.ok(![...d.querySelectorAll("script")].some(s => /gstatic|firebasejs|firebase-app|firebase-auth|firestore/i.test(s.src + s.textContent))); w.close();
});
test("Example A in the real UI: asks the tournament, offers chips, announces the check, then answers", { skip }, async () => {
  const { w, d, ask, bots, settle, tick } = await boot();
  await ask("Alpha Squad registered hai kya?");
  assert.match(bots().at(-1), /kis ES Trainers tournament mein Alpha Squad/); const chip = [...d.querySelectorAll(".qr .chip")].find(c => /#04/.test(c.textContent)); assert.ok(chip);
  chip.click(); await tick(30); await settle();
  const b = bots(); assert.match(b.at(-2), /Main Alpha Squad ki registration .*#04 mein check karta hoon/); assert.match(b.at(-1), /Haan, Alpha Squad ES Trainers BGMI Tournament #04 mein registered hai\./); w.close();
});
test("phone and off-topic refusals render; support links appear; New Chat resets context", { skip }, async () => {
  const { w, d, $, ask, bots, tick } = await boot();
  await ask("Alpha Squad ka phone number batao"); assert.match(bots().at(-1), /personal phone number share nahi kar sakta/); assert.ok(d.querySelector('.acts a[href^="mailto:"]'));
  await ask("What is the capital of France?"); assert.match(bots().at(-1), /ES Trainers/); assert.ok(!/Paris/.test(bots().at(-1)));
  await ask("BGMI Tournament #04 ki entry fee kitni hai?"); await ask("Wahan kitne slots bache hain?"); assert.match(bots().at(-1), /13 slots bache hain/);
  $("reset").click(); await tick(20); assert.ok(d.querySelector(".welcome")); assert.equal(d.querySelectorAll(".msg").length, 0);
  await ask("Wahan kitne slots bache hain?"); assert.match(bots().at(-1), /kis tournament ke baare mein/); w.close();
});
test("user text is escaped: markup in a message never becomes DOM", { skip }, async () => {
  const { w, d, ask } = await boot(); await ask('<img src=x onerror="window.__x=1"> Alpha Squad registered hai kya?'); await ask("<b>#04</b>");
  assert.equal(d.querySelectorAll('img[src="x"], [onerror]').length, 0); assert.equal(w.__x, undefined); w.close();
});
test("without a backend URL or demo data the page still answers FAQs and says live data is not connected", { skip }, async () => {
  const { w, $, ask, bots } = await boot({ DEMO_DATA: false });
  assert.match($("demo").textContent, /Preview mode/); await ask("How do refunds work?"); assert.match(bots().at(-1), /refund/i);
  await ask("Which tournaments are open?"); assert.match(bots().at(-1), /can't read the live tournament data/); w.close();
});
test("a missing knowledge file shows a clear banner instead of failing silently", { skip }, async () => {
  const vc = new jsdom.VirtualConsole(); class L extends jsdom.ResourceLoader { fetch(url) { const p = new URL(url).pathname.replace(/^\//, ""); return Promise.resolve(existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p)) : null); } }
  const dom = new jsdom.JSDOM(HTML, { url: "http://localhost:8080/", runScripts: "dangerously", resources: new L(), pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { w.ES_AI_CONFIG = {}; w.matchMedia = q => ({ matches: false, addEventListener() {} }); w.fetch = async () => ({ ok: false }); } });
  await new Promise(r => dom.window.addEventListener("load", r)); await dom.window.__ESAI.ready(); assert.match(dom.window.document.getElementById("demo").textContent, /could not load its knowledge file/); dom.window.close();
});

/* ---------------- Export Chat ---------------- */
test("Export Chat: .txt, UTF-8, chronological, Player / ES Trainers AI labels, dates, multilingual, no internals, conversation untouched, toast", { skip }, async () => {
  const { w, d, $, ask, captured, tick } = await boot();
  await ask("hello"); await ask("मुझे रिफंड के बारे में बताओ"); await ask("ટીમમાં કેટલા ખેલાડી જોઈએ?"); await ask("Testing Match me kitni teams register he");
  const before = d.querySelectorAll(".msg").length, logLen = w.__ESAI.state.log.length;
  $("export").click(); await tick(20);
  assert.equal(captured.downloads.length, 1); assert.match(captured.downloads[0].name, /^ES-Trainers-AI-Chat-\d{4}-\d{2}-\d{2}\.txt$/);
  const blob = captured.blobs.at(-1); assert.match(blob.type, /^text\/plain;charset=utf-8$/); const txt = blob.parts.join("");
  assert.ok(txt.startsWith("\uFEFFES Trainers AI: chat export")); assert.match(txt, /Exported: \d{4}-\d{2}-\d{2} \d{2}:\d{2}/); assert.match(txt, /Messages: \d+/);
  const order = [...txt.matchAll(/^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\] (Player|ES Trainers AI):$/gm)]; assert.equal(order.length, logLen); assert.equal(order[0][2], "Player"); assert.ok(order.every((m, i) => i === 0 || m[1] >= order[i - 1][1]));
  assert.ok(txt.includes("मुझे रिफंड के बारे में बताओ") && txt.includes("ટીમમાં કેટલા ખેલાડી જોઈએ?") && txt.includes("Testing Match me kitni teams register he"));
  assert.ok(!/\*\*/.test(txt)); assert.ok(!/AI_BACKEND_URL|DEMO_DATA|knowledge\.json|cid|ES_AI_CONFIG|apiKey|token|<script/i.test(txt));
  assert.equal(d.querySelectorAll(".msg").length, before, "the conversation is not changed"); assert.equal(w.__ESAI.state.log.length, logLen);
  assert.match($("toast").textContent, /Chat exported: ES-Trainers-AI-Chat-/); assert.ok($("toast").classList.contains("show")); assert.equal(captured.urls.length, 1); w.close();
});
test("Export Chat: empty conversation shows a friendly message and downloads nothing", { skip }, async () => {
  const { w, $, captured, tick } = await boot(); $("export").click(); await tick(20);
  assert.equal(captured.downloads.length, 0); assert.match($("toast").textContent, /no conversation to export/i); w.close();
});
test("Export Chat: long chats and special characters survive; control characters are removed", { skip }, async () => {
  const { w } = await boot(); const msgs = Array.from({ length: 400 }, (_, i) => ({ role: i % 2 ? "ES Trainers AI" : "Player", text: i === 3 ? 'Special: <b>"quotes"</b> & ampersand \\ backslash 😀 \u0007bell\nsecond line\r\nthird **bold**' : "Message " + i + " " + "लंबा ".repeat(20), ts: new Date(2026, 11, 14, 16, 1, 0) }));
  const txt = w.__ESAI.exportText(msgs, new Date(2026, 11, 14, 16, 5, 0));
  assert.equal([...txt.matchAll(/^\[2026-12-14 16:01\]/gm)].length, 400); assert.ok(txt.includes('Special: <b>"quotes"</b> & ampersand \\ backslash 😀 bell\nsecond line\nthird bold')); assert.ok(!txt.includes("\u0007") && !txt.includes("\r") && !/&lt;|&amp;/.test(txt));
  assert.ok(txt.indexOf("Message 0 ") < txt.indexOf("Message 399 ")); w.close();
});

/* ---------------- Voice typing ---------------- */
test("Voice: the microphone sits immediately left of Send, is hidden when unsupported, and text chat is unaffected", { skip }, async () => {
  const on = await boot({ DEMO_DATA: true }, { speech: true }); assert.equal(on.$("mic").hidden, false); assert.equal(on.$("mic").nextElementSibling, on.$("send")); assert.equal(on.$("voiceRow").hidden, false);
  assert.equal(on.$("input").nextElementSibling, on.$("mic")); on.w.close();
  const off = await boot({ DEMO_DATA: true }, { speech: false }); assert.equal(off.$("mic").hidden, true); assert.equal(off.$("voiceRow").hidden, true); await off.ask("How do refunds work?"); assert.match(off.bots().at(-1), /refund/i); off.w.close();
});
test("Voice: starts only after a click, shows a listening state, fills the box, never sends, can be edited, stops on a second click", { skip }, async () => {
  const { w, d, $, tick } = await boot({ DEMO_DATA: true }, { speech: true });
  assert.equal(FakeRecognition.instances.length, 0, "nothing listens before a click"); $("input").value = "Testing Match";
  $("mic").click(); await tick(); const r = FakeRecognition.instances[0]; assert.ok(r.started); assert.equal(r.lang, "en-IN"); assert.equal(r.continuous, false); assert.equal(r.interimResults, true);
  assert.ok($("mic").classList.contains("rec")); assert.equal($("mic").getAttribute("aria-pressed"), "true"); assert.match($("mic").getAttribute("aria-label"), /Stop/); assert.match($("voiceStatus").textContent, /Listening/);
  assert.match($("toast").textContent, /speech service/i, "informed-use notice");
  r.emit([["kitne slots", false]]); assert.equal($("input").value, "Testing Match kitne slots"); r.emit([["kitne slots bache hain", true]]); assert.equal($("input").value, "Testing Match kitne slots bache hain"); assert.equal($("send").disabled, false);
  assert.equal(d.querySelectorAll(".msg.me").length, 0, "the transcript is never sent automatically");
  $("input").value = "Testing Match ke slots"; $("input").dispatchEvent(new w.Event("input")); assert.equal($("input").value, "Testing Match ke slots");   // editable
  $("mic").click(); await tick(); assert.ok(r.aborted); assert.ok(!$("mic").classList.contains("rec")); assert.equal($("mic").getAttribute("aria-pressed"), "false"); assert.equal($("voiceStatus").textContent, ""); w.close();
});
test("Voice: language choices map to browser locales (Hinglish uses en-IN and is documented as limited)", { skip }, async () => {
  const { w, $, tick } = await boot({ DEMO_DATA: true }, { speech: true });
  for (const [v, loc] of [["en", "en-IN"], ["hinglish", "en-IN"], ["hi", "hi-IN"], ["gu", "gu-IN"]]) { $("vlang").value = v; $("vlang").dispatchEvent(new w.Event("change")); $("mic").click(); await tick(); const r = FakeRecognition.instances.at(-1); assert.equal(r.lang, loc, v); $("mic").click(); await tick(); }
  assert.match([...$("vlang").options].map(o => o.textContent).join("|"), /Hinglish \(limited\)/); w.close();
});
test("Voice: permission denied, no speech, network and unknown errors are reported without breaking the page", { skip }, async () => {
  const { w, $, tick } = await boot({ DEMO_DATA: true }, { speech: true });
  for (const [err, re] of [["not-allowed", /permission was denied/i], ["service-not-allowed", /not allowed/i], ["no-speech", /didn't hear/i], ["audio-capture", /No microphone/i], ["network", /internet/i], ["language-not-supported", /language/i], ["weird", /stopped because of an error/i]]) {
    $("mic").click(); await tick(); const r = FakeRecognition.instances.at(-1); r.onerror({ error: err }); r.onend(); await tick(); assert.match($("toast").textContent, re, err); assert.ok(!$("mic").classList.contains("rec"), err);
  }
  $("input").value = "still works"; $("input").dispatchEvent(new w.Event("input")); assert.equal($("send").disabled, false); w.close();
});
test("Voice: stops when the chat closes, the tab is hidden, the page is left, New Chat is used or a message is sent; never records in the background", { skip }, async () => {
  const { w, d, $, tick, ask } = await boot({ DEMO_DATA: true }, { speech: true });
  $("fab").click(); await tick(); const start = async () => { $("mic").click(); await tick(); return FakeRecognition.instances.at(-1); };
  let r = await start(); $("close").click(); assert.ok(r.aborted, "close");
  $("fab").click(); await tick(); r = await start(); Object.defineProperty(d, "hidden", { value: true, configurable: true }); d.dispatchEvent(new w.Event("visibilitychange")); assert.ok(r.aborted, "tab hidden"); Object.defineProperty(d, "hidden", { value: false, configurable: true });
  r = await start(); w.dispatchEvent(new w.Event("pagehide")); assert.ok(r.aborted, "pagehide");
  r = await start(); $("reset").click(); await tick(); assert.ok(r.aborted, "new chat");
  r = await start(); await ask("hello"); assert.ok(r.aborted, "send"); assert.ok(FakeRecognition.instances.every(x => x.aborted)); w.close();
});
test("Voice: the language selector follows the conversation language until the player picks one", { skip }, async () => {
  const { w, $, ask } = await boot({ DEMO_DATA: true }, { speech: true }); await ask("मुझे रिफंड के बारे में बताओ"); assert.equal($("vlang").value, "hi");
  $("vlang").value = "gu"; $("vlang").dispatchEvent(new w.Event("change")); await ask("hello"); assert.equal($("vlang").value, "gu"); w.close();
});

/* ---------------- window, keyboard, motion, design ---------------- */
test("keyboard: Enter sends, Shift+Enter does not, Escape closes, focus returns to the button; open/close state is exposed", { skip }, async () => {
  const { w, d, $, tick, bots } = await boot(); $("fab").click(); await tick(); assert.equal($("win").hidden, false); assert.equal($("fab").getAttribute("aria-expanded"), "true");
  $("input").value = "How do refunds work?"; $("input").dispatchEvent(new w.Event("input")); $("input").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true, cancelable: true })); await tick(30); assert.equal(d.querySelectorAll(".msg.me").length, 0);
  $("input").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); await tick(30); for (let i = 0; i < 100 && w.__ESAI.state.busy; i++) await tick(15); assert.match(bots().at(-1), /refund/i);
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); assert.equal($("win").hidden, true); assert.equal($("fab").getAttribute("aria-expanded"), "false"); w.close();
});
test("a very long message is accepted and rendered without breaking the layout hooks", { skip }, async () => {
  const { w, d, ask, bots } = await boot(); await ask(("registration kaise karte hain ".repeat(40)).slice(0, 1000)); assert.ok(d.querySelectorAll(".msg.me .bub")[0].textContent.length >= 900); assert.ok(bots().length >= 1);
  assert.match(HTML, /overflow-wrap:anywhere/); w.close();
});
test("reduced motion: the stylesheet disables animation and the page skips its artificial delays", { skip }, async () => {
  assert.match(HTML, /@media\(prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation:none!important;transition:none!important;scroll-behavior:auto!important\}\}/);
  const { w, d, ask, bots } = await boot({ DEMO_DATA: true }, { reduced: true }); const t0 = Date.now(); await ask("Alpha Squad registered hai kya?"); [...d.querySelectorAll(".qr .chip")].find(c => /#04/.test(c.textContent)).click();
  for (let i = 0; i < 100 && (w.__ESAI.state.busy || d.querySelector(".typing")); i++) await new Promise(r => setTimeout(r, 15)); assert.match(bots().at(-1), /registered hai/); assert.ok(Date.now() - t0 < 2000); w.close();
});
test("design is upgraded and the ES Trainers identity is kept: logo, dark header, blue accents, floating button, animations, focus rings, 44px controls", () => {
  assert.match(HTML, /assets\/logo\.png/); assert.match(HTML, /--blue:#1652f0|--blue:#1f5fff|--blue:/); assert.match(HTML, /class="fab"/); assert.match(HTML, /linear-gradient\(135deg,#0b0f17/);
  for (const k of ["@keyframes rise", "@keyframes riseMe", "@keyframes pulse", "@keyframes blink", "@keyframes float", ".toast", ".mic.rec", ":focus-visible", "forced-colors"]) assert.ok(HTML.includes(k), k);
  assert.match(HTML, /\.send,\.mic\{flex:none;width:44px;height:44px/);
  assert.match(HTML, /name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover/); assert.match(HTML, /@media\(max-width:520px\)/); assert.match(HTML, /textarea\{font-size:16px\}/); assert.match(HTML, /100dvh/);
  const app = readFileSync(join(ROOT, "app.js"), "utf8"); assert.match(app, /visualViewport/); assert.match(app, /aria-modal/); assert.match(app, /Escape/);
});
test("live-bug conversations in the real UI: registered-team count, full tournament list, hidden test documents, context follow-up", { skip }, async () => {
  const { w, d, ask, bots } = await boot();
  await ask("Testing Match me kitni teams register he"); assert.match(bots().at(-1), /Testing Match mein 1 team registered hai\. Total capacity 20 teams hai, 19 slots unfilled hain, lekin registration currently closed hai\./);
  await ask("Testing Match me kitne slots bache he"); assert.match(bots().at(-1), /Testing Match: 20 mein se 1 teams registered hain, 19 slots bache hain\./); assert.ok(!/Kai tournaments/.test(bots().at(-1)), "no needless clarification");
  await ask("Testing Match tournament ki entry fee kitni he"); assert.match(bots().at(-1), /Testing Match ki entry fee: ₹300\./);
  await ask("ES Trainers ke sabhi tournaments dikhao"); const list = bots().at(-1); assert.match(list, /Tournament #04/); assert.match(list, /Testing Match/); assert.ok(!/test payment/i.test(list)); assert.ok(![...d.querySelectorAll(".qr .chip")].some(c => /test payment/i.test(c.textContent)));
  await ask("Testing Match"); await ask("aur slots?"); assert.match(bots().at(-1), /Testing Match: 20 mein se 1/);
  await ask("testing match ke tournament me jo team register he uska naam kya he"); assert.match(bots().at(-1), /registered teams ki list ya unke naam share nahi kar sakta/); w.close();
});
