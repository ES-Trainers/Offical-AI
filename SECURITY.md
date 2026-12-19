# Security and privacy review (v0.4)

## Architecture
The browser holds no credential and reads no database. Data questions go to a separate Apps Script web app that runs with the deployer's identity (which is **not** subject to Firestore Security Rules), so that script enforces every restriction itself.

| Layer | Controls |
|---|---|
| Page (`app.js`, `ai-engine.js`, `firebase.js`) | decides locally whether a question needs data; refuses phone, private-data, injection, payment-record, team-list and off-topic requests **before** any network call; sends only an operation name and validated parameters; strips/validates responses; sanitizes every reply (phone-like numbers and unapproved emails become `[hidden]`) |
| Backend (`ai-backend.gs`) | closed list of operations (`health`, `listTournaments`, `getTournament`, `checkTeamRegistration`, `getApprovedPublicContact`); GET only for two of them; 1.5 KB body cap; prototype-key tricks rejected; strict parameter validation; global, per-operation and per-session limits; uniform error codes; bounded responses (80 KB); no logging of data |
| Data layer (`aifiredata.gs`) | GET only; path allow-list (4 patterns); every request carries a field mask from an allow-list (phones, leader emails, uids, payment fields and admin notes are not on it, so they are never fetched); visibility rules; sanitizer copies public fields only and clips text; no raw documents leave |
| Google side | deploy from a dedicated account with only **Cloud Datastore Viewer**; minimal manifest scopes (`datastore`, `script.external_request`; no mail, no triggers) |

## Phone numbers
Requests (direct, indirect, partial digits, injected, in four languages, or naming `leaderPhone` / `paymentPayerPhone`) get a fixed refusal with **zero** backend calls. `leaderPhones` is not in the path allow-list, no phone field is in any mask, and the output sanitizer is a second barrier. Nothing phone-related is ever given to a language model (none is connected).

## Emails
`leaderEmail` and the `leaderEmails` collection are never read. Only `publicContactEmail`, only when `publicContactOptIn === true`, the registration is active, the address is well formed, and `AI_PUBLIC_CONTACT_ENABLED` is on. Those two fields are **proposals**: they do not exist today and nothing creates them. Without consent the answer is "not available for public sharing".

## Removing login: the consequence
Without sign-in the backend cannot know who is asking. So nothing owner-specific exists: no payment status, no personal registration details, no "my team" lookups, no emails by claim. Typed team names, emails or ids are never treated as proof of identity (a "my payment status" request gets a fixed explanation).

## Anonymous team checks: the trade-off
`checkTeamRegistration` answers one boolean ("active registration or not"). It is **off by default**. Residual risk when you turn it on: anyone can probe team names one by one. The Firestore Rules already let anyone test whether a name is *reserved* (`teamNames` get), so the new information is only "is that reservation currently an active confirmed registration". Mitigations: stricter global limits for team operations (40 / 10 min, 200 / hour, 600 / 6 hours), a per-session cap (8 / 10 min, spoofable), a per-chat cap of 6 lookups in the page (deterrent only), no list endpoint, identical answers for "no reservation" and "removed / purged", a hidden-tournament check before any team read. **Apps Script cannot see the caller's IP address**, so there is no per-IP limit and a determined attacker with many fake session ids is limited only by the global windows. If that is not acceptable, leave the switch off.

## Abuse limits and Apps Script constraints
CacheService allows at most 21600 s per entry (the v0.3 code used 90000 s and would have failed); all windows are 10 min, 1 h and 6 h ("daily" = four 6-hour windows). Counters take a script lock; if the lock cannot be taken the request is refused (`busy`). Cached tournament lists live 15 s. Apps Script quotas (URL fetch calls per day, execution time) are also a ceiling; the general limits (120 / 10 min, 600 / hour, 2400 / 6 h) are chosen so a flood is refused before it exhausts them, but a flood can still make the service unavailable. That is a denial of service, not a data leak; the page then says it cannot read live data.

## Test tournaments
Hidden by the backend (`bgmi-test-*`, `HIDDEN_TOURNAMENT_IDS`, `isTest`, `aiVisible`, allowlist mode). Test mode is a **script property only**: a request parameter or browser flag cannot unlock hidden records (tested). The page drops any record its own rules consider hidden unless the backend marked it `testOnly`.

## Prompt injection and the optional model
Local screens run first (injection patterns in four languages, probes, payment-record requests, OTP/card input). There is no language model. If one is approved later it must receive only `knowledge.json` text and public tournament lines, never team, phone or email data; its output must pass script, link, email, phone and number-grounding checks, and it must not override backend facts (an adapter with these checks exists and is tested with a mock).

## Voice typing privacy
Browser speech recognition (Chrome and others) usually sends audio to the browser vendor's cloud service. It starts only after a click, shows a notice on first use, never sends the message by itself, stops on close, hidden tab, page leave, New Chat and Send, and nothing is stored. Hinglish has no locale of its own and is poorly recognized.

## Export Chat
Built in the browser from the visible messages only; no network call; no configuration, tokens, URLs or hidden metadata.

## What is not guaranteed
Regex screens can miss unusual phrasing (structure, not patterns, protects phones and emails). The deployer-account guarantee is an IAM setting you must apply. The real Apps Script, Firestore and browser behaviour is unverified (TEST-REPORT.md). Public JavaScript can be read by anyone: assume the backend URL and the page logic are public.
