# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Commands
- Plain JS: no bundler, no dependencies, no TypeScript, no ESLint/Prettier. `npm run verify` = lint + build + test; run it before finishing.
- `npm run lint` is only `node --check` on the 4 files in `src/extension/common/`.
- `npm test` runs one script, `tests/project-check.mjs` (no framework, so no single-test flag). Run just it with `node tests/project-check.mjs`. **It reads `dist/*/manifest.json`, so run `npm run build` first.** It uses top-level `await`, so it must stay an ES module.
- `npm run package` needs PowerShell (`scripts/package.ps1`) and writes to `release/`. Never use `Compress-Archive` there (it rejects `.xpi`; the test forbids the string, even in comments).
- `npm run generate-publishing-guide` needs Python + python-docx; it regenerates the DOCX and screenshots in `publishing/`. The PDF is re-exported manually.
- PowerShell 5.1 gotcha: `Get-Content`/`Set-Content` without `-Encoding UTF8` corrupt the non-ASCII text (em dashes) in the docs. Use `[IO.File]::ReadAllText/WriteAllText` with UTF-8 no BOM.

## Source layout / build
- Edit only `src/extension/common/` (shared by both browsers) and `src/extension/manifests/{chromium,firefox}.json`. `dist/` and `release/` are generated **and committed**; never hand-edit `dist/`, rebuild it.
- Chromium: MV3 service worker + offscreen document (`offscreen.html/js`) for looping audio. Firefox: background scripts `["audio.js","background.js"]` with the `fallbackAudio` path. `background.js` must work in both, so feature-detect `chrome.offscreen` (`supportsOffscreenAudio`).
- The Chromium worker restarts about once a minute (the poll alarm wakes it), so all top-level startup code re-runs constantly. Startup code must be idempotent: `ensureRefreshAlarm()` must not clear/recreate an unchanged alarm, or the refresh is postponed forever.

## Versioning (enforced by the test)
Bump the version in **both manifests and `package.json` together** (SemVer; `scripts/build.mjs` fails on a mismatch). The test also fails unless `README.md` and `plan.md` show the same "Current version", README package file names use it, and `RELEASE_NOTES.md` has a `## <version> — ` section. A release also needs: `npm run package`, `npm run generate-publishing-guide`, and `RELEASE_NOTES.md` (features, security findings table, "Database updates and migrations", tests), `plan.md` (storage + "Migration history to date") and `README.md` updated. There is no database; storage-key changes count as the "database" and must be documented even when no migration is needed.

## Contract-test gotchas (`tests/project-check.mjs`)
- It asserts, via regex on source text, that these remain, so a harmless-looking edit can fail it: `MAX_HISTORY_ITEMS = 500`, `MAX_HISTORY_DESCRIPTION_CHARS = 4000`, the `could not save triggered-ticket history` warning, `setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })`, `REFRESH_ALARM`, `normalizeServiceNowBase`, `isServiceNowUrl(tab.url, serviceNowBase)`, `iconUrl: 'icons/light/icon128.png'`, `withTimeout(chrome.scripting.executeScript`, `reloadTabAndWait(tab.id)`, popup `chrome.permissions.request` / `chrome.alarms.get(REFRESH_ALARM)`, and popup.html ids `serviceNowUrlInput` / `refreshCountdown`.
- It forbids `innerHTML`, `eval(`, `new Function`, `insertAdjacentHTML` and similar **anywhere in popup.js/background.js, including comments**, plus `tab.url.startsWith(serviceNowBase)`, `tabs.find(t => !t.discarded)`, and a hardcoded ServiceNow host.
- Manifests must have no `host_permissions` (only `optional_host_permissions: ["https://*.service-now.com/*"]`), no `content_scripts`, `externally_connectable`, or `content_security_policy`. `normalizeServiceNowBase` (background.js and popup.js) must keep rejecting hosts outside `.service-now.com` so the saved URL can always be granted.
- No assignment group may be preset: `DEFAULT_GROUPS` is `[]` in both background.js and popup.js (tested).
- Some checks run real functions from `background.js` in a `vm` sandbox via `extractFunction()`, so those functions must stay top-level `function name(` declarations with no dependencies beyond what the test injects (e.g. `URL`). If you intentionally change a contract, update the test in the same change.
- `extractFunction()` locates functions by scanning for the literal text `function name(`. Arrow functions, `const name = function(`, or `async` placed anywhere other than immediately before `function name(` (one space) all break the sandbox. The `async` prefix is handled only as `async function name(`.
- The test asserts that these files **physically exist** (moving or renaming any fails the test with no hint): `publishing/PUBLISHING_ASSETS.md`, `publishing/ServiceNow-Ticket-Alarm-Store-Submission-Package.docx`, `publishing/ServiceNow-Ticket-Alarm-Store-Submission-Package.pdf`, `publishing/assets/01-configure-instance.png`, `publishing/assets/02-monitoring-status.png`, `publishing/assets/03-alert-history.png`, and `publishing/privacy-policy/index.html`.
- `publishing/privacy-policy/index.html` is a **draft** (`policy-status` meta = `draft`, placeholder support email). The test requires it to stay marked draft and keep specific disclosure phrases; do not mark it final or invent a contact address.
- `scripts/build.mjs` deletes and recreates the entire `dist/` tree on every build. Any file placed in `dist/` by hand is silently lost on the next `npm run build`.

## Code conventions
- Uses `chrome.*` in both browsers (no `browser.*`, no polyfill). 2-space indent, single quotes, semicolons. Classic scripts in the extension; ES modules only for `.mjs` tooling.
- State-changing background work (poll / ack / test / refresh) goes through `serial(fn)` in `background.js`. Because it is one queue, any awaited step that can hang must be time-bounded (`withTimeout`), or all later polls stall.
- ServiceNow requests run by injecting `pageFetch` into the ServiceNow tab (`chrome.scripting.executeScript`, `world: 'MAIN'`) to reuse the user's session and `g_ck` token. `pageFetch` is serialized, so it must stay self-contained (no outer variables/helpers).
- A background/unloaded tab is normal: use `isDiscardedTab()` (checks `status === 'unloaded'`, not only `discarded`) and restore the tab before injecting.
- Validate any persisted value before use (`getIncidentState`, `getPageRefreshMinutes`: numeric regex, fall back to default; `onlyStrings` for lists). The user-supplied URL must pass `normalizeServiceNowBase` (https origin only); compare tab URLs by exact origin.
- Ticket data is persisted only as the bounded `alarmHistory` in `chrome.storage.local`; alarm/ack/status state is in `chrome.storage.session`.
- Log with the `[SN Alarm]` prefix and `console.warn` for non-fatal failures. History/notification failures must never block the audible alarm. Errors thrown from `requestJson` are shown to users, so keep them actionable and free of ticket data.
- Never put a real ServiceNow URL, ticket, or company in code, docs, or screenshots.
- Ticket text comes from other ServiceNow users, so treat it as untrusted: render with `textContent` only, and pass every exported CSV cell through `csvCell` (it neutralises leading `= + - @ \t \r`). Company/group filter values must not contain `^` (`onlyStrings` drops them). Encode any value placed in a URL. Look up message actions with `Object.hasOwn`. All covered by the SEC-0x tests in `tests/project-check.mjs`.

## ServiceNow query conventions (`background.js buildUrl`)
- `^OR` joins **only the single condition right before it** (`a^b=1^ORb=2` = a AND (b=1 OR b=2)); there are no parentheses. Build one OR-chain per field and AND the chains: `incident_state=1^ORincident_state=2^companyLIKEa^ORcompanyLIKEb^assignment_groupLIKEx`. Never repeat whole AND blocks joined by `^OR` (the first block's state stays ANDed with everything, so only the first incident state ever matched — fixed in 1.10.2). The `IN` operator is unreliable for integer/choice fields.
- `sysparm_query` operators (`^`, `^OR`, `=`, `LIKE`) must be **literal** in the URL — do not `encodeURIComponent` the whole query string; only encode individual values.
- Company and group conditions are pushed server-side (not only filtered client-side) so the 200-item `sysparm_limit` is not consumed globally before client-side filtering.
- `tests/project-check.mjs` evaluates the real `buildUrl` output with these semantics; keep `buildUrl` a top-level `function buildUrl(` using only `MAX_NEW_TICKETS` and built-ins.

## Popup CSS gotchas (`popup.html`)
- The `* { margin:0; padding:0 }` reset has higher cascade precedence than bare class selectors for inherited properties. Use child-selector specificity (e.g. `.h-card .h-expand-btn`) for button padding, not `.h-expand-btn` alone.
- Never use `overflow:hidden` on a card element that contains buttons — it clips buttons at the card boundary. Apply `border-radius` directly to the last child instead.
- Chrome extension popups: `height:100%` on `html`/`body` resolves to 0 (no parent height). Use `body { max-height:600px; overflow:hidden }` to cap the popup and suppress the outer browser scrollbar.
- `refreshActive` (bool) and `pageRefreshMinutes` (int) are **separate** storage keys by design: stopping refresh writes `refreshActive:false` only; `pageRefreshMinutes` is never zeroed so the interval is preserved across stop/start cycles. `getPageRefreshMinutes()` returns 0 when `refreshActive===false`.
