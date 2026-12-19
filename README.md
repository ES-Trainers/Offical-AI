# ES Trainers AI v0.4 (local development copy, nothing deployed)

The official ES Trainers player-support assistant: ES Trainers-only answers in English, Hindi, Hinglish and Gujarati; live tournament facts through a separate read-only Google Apps Script backend; optional team-registration checks; Export Chat; voice typing; no login.

```
index.html       the only page (floating chatbot, upgraded design, ES Trainers branding kept)
app.js           UI logic: chat, Export Chat, voice typing, toast
ai-engine.js     conversation logic: intents, tournament matching, context, privacy screens, routing
firebase.js      data CLIENT for the Apps Script backend (historical file name: it contains NO Firebase SDK)
config.js        two public settings: AI_BACKEND_URL and DEMO_DATA
knowledge.json   single source of truth for every approved answer and template
-- separate Apps Script project (local source copies; never published with the website) --
aifiredata.gs    server-side Firestore access layer (read-only, allow-lists, sanitizing)
ai-backend.gs    request handler: operations, validation, rate limits
appsscript.json  manifest for that project (minimal scopes)
assets/logo.png  tests/  automated tests + tests/connectivity.html (manual browser check)
```
Docs: `SETUP.md` (step by step), `MANUAL-STEPS.md` (owner actions), `SECURITY.md`, `CHANGES.md`, `TEST-REPORT.md`, `KNOWN-LIMITATIONS.md`, `AUDIT.md` (schema findings).

## Flow
```
question -> intent classification in the browser
   |-- no live data needed (FAQ, greetings, policies, off-topic, phone/privacy refusals) -> answered locally from knowledge.json, NO network call
   '-- live data needed (tournament facts, team checks) -> firebase.js -> Apps Script web app -> allow-listed read-only Firestore GET -> sanitized JSON
```
The browser never reads Firestore, never holds a credential, and never names a database path.

## Run locally
```bash
npm install            # jsdom only, for the tests
npm test
python3 -m http.server 8080       # the page fetches knowledge.json, so serve it (not file://)
```
Open http://localhost:8080/. With the default config the page has no backend: FAQs work and live questions say data is not connected. For a synthetic demo set `DEMO_DATA: true` in `config.js` (try "Testing Match me kitni teams register he").

## Status
| Capability | Status |
|---|---|
| UI upgrade, Export Chat, voice typing, login removed | implemented, tested offline (jsdom, fake speech API); **not tested in a real browser or with a real microphone** |
| FAQ answers (4 languages), refusals, tournament matching and context | implemented, tested offline |
| Apps Script backend (`aifiredata.gs`, `ai-backend.gs`) | implemented, tested against strict fakes of Apps Script and Firestore; **not deployed, never run against real Firestore** |
| Browser -> Apps Script connectivity (readable CORS response) | **not verified**: needs `tests/connectivity.html` against a real deployment |
| Tournament data through the new backend | planned: needs your deployment (the v0.3.1 direct-SDK reads were verified by you, the new path was not) |
| Team registration check | implemented, **disabled by default** (`AI_TEAM_LOOKUP_ENABLED`) |
| Approved public contact email | implemented, **disabled by default**; needs the proposed opt-in fields, which do not exist |
| Phone numbers | never disclosed (refused before any lookup) |
| Language model | **off**; an adapter exists (`createEngine({model})`); no free provider was verified |
