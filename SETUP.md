# Setup (nothing here has been done for you; each step is yours)

## A. Run the page locally (no accounts needed)
1. `npm install && npm test`
2. `python3 -m http.server 8080` in this folder, open http://localhost:8080/
3. Optional demo data: `DEMO_DATA: true` in `config.js`. Never leave it on in production.

## B. Create the separate Apps Script project (the data backend)
Do NOT use the payment/registration script and do NOT edit it.
1. **Deployer account.** Create a dedicated Google account (for example a new Gmail used only for this). In Google Cloud IAM for your Firebase project, grant it only the role **Cloud Datastore Viewer**. Reason: the Apps Script scope `datastore` could write for a privileged account; the Viewer role makes writes impossible whatever the code does.
2. Signed in as that account, open https://script.google.com , **New project**, name it `ES Trainers AI Backend`.
3. Add two script files and paste the contents: `aifiredata.gs` and `ai-backend.gs` (the default `Code.gs` can be deleted).
4. **Project Settings (gear) -> "Show appsscript.json manifest file in editor"**, then replace its contents with this folder's `appsscript.json` (two scopes only: Datastore and external requests).
5. If a Firestore call later fails with "API has not been used / disabled", link the script to the Google Cloud project of your Firebase app (Project Settings -> Google Cloud Platform (GCP) Project -> Change project) in the same way your existing script is configured. I could not verify which setup your payment script uses.
6. **Script Properties** (Project Settings -> Script Properties -> Add script property). Type the values yourself in the editor; do not paste them into chat.

| Property | Required | Value (a plain string) | Default |
|---|---|---|---|
| `FIREBASE_PROJECT_ID` | **yes** | your Firebase project id (shown in Firebase console -> Project settings) | missing: every data operation answers `not_configured` |
| `HIDDEN_TOURNAMENT_IDS` | recommended | comma-separated tournament document ids players must never see, e.g. test tournaments | none (`bgmi-test-*` ids are always hidden) |
| `AI_VISIBILITY_MODE` | optional | `allowlist` = only tournaments with `aiVisible: true` are visible | `legacy` |
| `AI_TEST_MODE` | optional | `true` returns hidden tournaments flagged test-only (for your own testing, then remove) | off |
| `AI_TEAM_LOOKUP_ENABLED` | optional | `true` enables "is team X registered?" | **off** |
| `AI_PUBLIC_CONTACT_ENABLED` | optional | `true` enables approved public contact emails (needs the opt-in fields, see SECURITY.md) | **off** |

Not needed: `FIREBASE_WEB_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_AUTH_DOMAIN` (there is no login and no Web SDK), any AI-provider key (no model is called). If a language model is ever approved, its key belongs in Script Properties too, never in `config.js`.
7. **Deploy -> New deployment -> Web app**: Execute as **Me** (the deployer), Who has access **Anyone**. Copy the URL ending in `/exec`. (An Apps Script URL is not a secret, but the code behind it enforces everything.) After any code change you must create a **new version** of the deployment.
8. Quick check in the browser: `<URL>?op=health` should show `{"ok":true,"service":"es-trainers-ai-backend",...}`, and `<URL>?op=listTournaments` should list only the tournaments players may see.

## C. Prove browser connectivity (required before trusting it)
Serve this folder, open http://localhost:8080/tests/connectivity.html , paste the `/exec` URL and press the four buttons. "readable JSON: YES" for all four (step 4 may answer `disabled`: that is fine) means a browser on that origin can read answers. If you see a CORS error, stop and read KNOWN-LIMITATIONS.md. Repeat from every origin you plan to use (localhost, your GitHub Pages address, estrainers.in).

## D. Connect the page
Put the `/exec` URL into `AI_BACKEND_URL` in `config.js`. The banner disappears after the first successful live read. Embedding the page in the live website is a separate step that needs your explicit approval.

## E. Optional: turn on team lookup / public contact
Only after reading the privacy notes in SECURITY.md. Set `AI_TEAM_LOOKUP_ENABLED=true`. For public contact emails you must first add a consent step to registration and the two fields on registration documents (`publicContactOptIn` boolean, `publicContactEmail` string): nothing creates them today.
