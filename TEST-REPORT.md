# Test report (v0.4, 14 Dec 2026)

Separate categories. **Only category A and B were run. Category C was not.**

## A. Automated, offline, mocks and fakes: 165 tests, 165 passed, 0 failed, 0 skipped (`npm test`, Node 22)
| File | Tests | Covers |
|---|---|---|
| `backend-gs.test.mjs` | 23 | the real `aifiredata.gs` + `ai-backend.gs` in a Node vm: strict CacheService (rejects TTL > 21600 s and values > 100 KB), fake Firestore REST honouring field masks, lock failures |
| `data.test.mjs` | 10 | `firebase.js` client: request shapes, URL restriction, error mapping, in-flight sharing; static scans (no SDK, no write API, no paths) |
| `engine.test.mjs` | 40 | team and email flows, phone refusals, privacy, languages, FAQ regressions, optional model adapter |
| `live-regression.test.mjs` | 48 | the v0.3.1 live bugs (registered count, tournament list, test-tournament visibility) |
| `v04.test.mjs` | 15 | matching from the screenshots, context, conditional routing, freshness, enumeration, privacy |
| `ui.test.mjs` | 20 | the real `index.html` + scripts in jsdom: login removed, Export Chat, voice typing (fake speech API), keyboard, reduced motion, design markers, live conversations |
| `project.test.mjs` | 9 | folder rules, no Cloudflare / SDK / secrets / phones, config defaults, `knowledge.json` validity, connectivity prototype exists |

### Your 25 test areas
| Area | Result | Where |
|---|---|---|
| UI: open/close, New Chat, long messages, keyboard, animations markers, reduced motion, login removed | pass (jsdom) | ui |
| UI: Export Chat (multilingual, empty, long, special characters, no internals, chat untouched) | pass | ui |
| UI: voice input, fallback, errors, stops | pass with a **fake** SpeechRecognition | ui |
| UI: mobile layout | **markers only** (viewport meta, 520 px query, 16 px input, dvh, safe areas); not rendered | ui |
| Routing: FAQ / off-topic / phone / records / injection / team lists make no data call; tournament questions call only the needed operation | pass (call counting) | v04, data |
| Routing: no arbitrary path, no write, no private record | pass (path/field allow-lists, GET-only log, masks) | backend-gs, data |
| Conversation: exact and ambiguous matching, context reuse, New Chat reset, off-topic mid-flow, counts, slots, deadline, closed-with-free-slots, mixed languages | pass | engine, live-regression, v04 |
| Privacy: phone attempts (4 languages, indirect, injected), private emails, admin data, injection, unapproved registration access, enumeration, backend failure | pass | engine, v04, backend-gs |
| Apps Script: property loading and missing property, validation, read-only, allow-lists, rate limits under Apps Script constraints, HTTP/service failures | pass against fakes | backend-gs |
| Real-browser interoperability | **not run** (plan: `tests/connectivity.html`) | none |

## B. Local checks that are not tests of the product
`node --check` on every JavaScript and `.gs` file. The `.gs` files were also run as the real source in the vm harness above.

## C. NOT executed (do not read the results above as covering these)
- **A real Apps Script deployment** (authorization, quotas, the `getOAuthToken` scope question, Firestore API project linking, response time).
- **Real Firestore** through the new backend (field names and types as stored; the v0.3.1 direct-SDK reads were verified by you, the new path was not).
- **Browser -> Apps Script CORS readability** from localhost, GitHub Pages and estrainers.in.
- Real browsers and phones: layout, animation smoothness, keyboard overlap, iOS download behaviour; a **real microphone** and real speech recognition in English, Hindi, Gujarati (Hinglish expected to be poor).
- Screen-reader and contrast audit with real tools.
- Firebase emulator (not applicable: the page no longer touches Firebase).
- Any language model (none connected).
- Native-speaker review of Hindi and Gujarati text.

## Defects found and fixed while testing this version
An unrelated short question inherited the previous FAQ topic ("capital of France" after a refund question); every short message triggered a tournament read; a bare number matched a title without a clue; a non-string team name passed validation in the backend; the team probe tried more spellings after a rate-limit answer; the freshness rule re-read a tournament that had just been refreshed.
