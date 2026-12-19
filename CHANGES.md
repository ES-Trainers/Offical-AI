# Change report: v0.3.1 -> v0.4

## Architecture
- **No direct database access from the page.** `firebase.js` is now a client for a separate Apps Script web app. The Firebase Web SDK, the Firestore path names, sign-in and every CDN script are gone from the page (tests scan for them).
- **New `aifiredata.gs`** (Firestore access layer) and rewritten **`ai-backend.gs`** (operations, validation, limits); minimal **`appsscript.json`**. Contract: `health`, `listTournaments`, `getTournament`, `checkTeamRegistration`, `getApprovedPublicContact`. The browser sends an operation name and a few validated parameters, never a path.
- **Conditional routing.** The engine decides per message whether live data is needed. FAQ, greetings, policies, off-topic, phone/private-data/payment-record/team-list/injection requests make no network call (tested by counting calls). Facts use one bounded list read; a follow-up about the tournament already in context refreshes **one** tournament only when its cached data is older than 15 s (availability facts) or 60 s (fee, prize, date, rules); simultaneous identical requests share one read; replies show the backend's own "checked at" time.
- **Visibility is decided by the backend** (`bgmi-test-*`, `HIDDEN_TOURNAMENT_IDS`, `isTest`, `aiVisible`, allowlist mode). The browser `TEST_MODE` flag no longer exists; test mode is a script property and test records arrive flagged `testOnly` (shown as `[TEST]`).
- **Fixed:** the v0.3 `CacheService` TTL of 90000 s (limit 21600 s). Limits are now 10 min / 1 h / 6 h windows, with stricter team-lookup limits, a per-session soft limit, fail-closed locking, and no pretend per-IP limiting.

## Conversation fixes (from your live screenshots)
- "Testing Match me kitne slots bache he" no longer asks "Kai tournaments...": matching priority is id > exact title > title without `[TEST]` > unique contained title > unique typo-tolerant match > ask. Genuine ambiguity (Weekend Cup 2/3, Testing Match 2/3) still asks, and the choice is remembered ("aur slots?", "Prize pool kitna hai?").
- "...jo team register he uska naam kya he" now gets a clear refusal (no lists or names of registered teams), with no data call.
- Short unrelated messages and general-knowledge questions no longer inherit the previous FAQ topic or trigger a data read ("What is the capital of France?" after a refund question is refused).
- A team question that names no tournament reuses the tournament already chosen in the chat (the reply names it); otherwise it asks.
- Team checks stop after the first backend refusal (no more spellings probed) and are capped at 6 per chat.

## UI/UX
Premium additive CSS layer: refined header, gradient bubbles with entrance animation, animated typing dots, chip/button press feedback, smooth scroll, floating-logo welcome, 44 px controls, focus rings, forced-colors support, safe areas, `prefers-reduced-motion` (animations, transitions and the page's artificial delays all off). Branding, logo, dark/blue colours, floating button and layout structure kept. **Removed:** Guest badge and all sign-in code. **Header:** logo, "ES Trainers AI", "Official Player Support", Export, New Chat, Close.
- **Export Chat:** browser-side `.txt` (UTF-8 with BOM), `ES-Trainers-AI-Chat-YYYY-MM-DD.txt`, chronological, `Player` / `ES Trainers AI` labels with date and time, Hindi/Gujarati preserved, bold markers removed, control characters stripped, no internals, conversation unchanged, toast, friendly empty-chat message.
- **Voice typing:** mic immediately left of Send; click-to-start only; interim text fills the box; never auto-sends; second click stops; permission/no-speech/network/unsupported handled; language selector (English `en-IN`, Hinglish `en-IN` with a documented limitation, Hindi `hi-IN`, Gujarati `gu-IN`) that follows the conversation language until the player chooses; stops on close, hidden tab, page leave, New Chat and Send; first-use privacy notice.

## Files
Added: `aifiredata.gs`, `appsscript.json`, `SETUP.md`, `tests/connectivity.html`, `tests/v04.test.mjs`. Rewritten: `index.html` (CSS layer, header, composer), `app.js`, `firebase.js`, `ai-backend.gs`, `config.js` (two settings left). Updated: `ai-engine.js`, `knowledge.json` (new templates `REG_CANNOT_CONFIRM`, `TEAM_LOOKUP_LIMIT`, fixed `TEAM_LIST_REFUSAL`; removed sign-in and "reserved but unverified" wording), all docs and tests.
Unchanged by design: FAQ knowledge and refusals, phone/email policy, four languages, folder rules (root `index.html`, `assets/`, `tests/` only), ₹0 budget, no Cloudflare, no paid service, no language model.
