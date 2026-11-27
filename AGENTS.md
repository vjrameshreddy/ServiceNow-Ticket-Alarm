# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Commands
- Plain JS (no bundler, no deps, no TypeScript). `npm run verify` = lint + build + test; use it before finishing.
- `npm run lint` is only `node --check` (syntax) on the 4 files in `src/extension/common/` — there is no ESLint/Prettier.
- `npm test` runs a single script, `tests/project-check.mjs` (no framework, so no single-test flag). It is a "contract" test of string/regex asserts against source, docs and `dist/`. **It reads `dist/*/manifest.json`, so run `npm run build` first.** To iterate on one check, edit/run that file directly: `node tests/project-check.mjs`.
- `npm run package` needs PowerShell (`scripts/package.ps1`) and writes to `release/`; do not reintroduce `Compress-Archive` (it rejects `.xpi`; the test forbids it).

## Source layout / build
- Edit only `src/extension/common/` (shared by both browsers) and `src/extension/manifests/{chromium,firefox}.json`. `dist/` and `release/` are generated and committed — never hand-edit `dist/`; rebuild.
- `scripts/build.mjs` copies `common/` into `dist/chromium` and `dist/firefox` and fails if either manifest `version` differs from `package.json`. Bump the version in **both manifests and `package.json` together**; the test also fails unless `README.md` and `plan.md` show the same "Current version", README package file names use it, and `RELEASE_NOTES.md` has a `## <version> — ` section.
- Chromium uses an MV3 service worker + offscreen document (`offscreen.html/js`) for looping audio; Firefox uses background scripts `["audio.js","background.js"]` and `createAlarmAudio()` fallback. `background.js` must keep working in both (feature-detect `chrome.offscreen`, don't assume it).

## Contract-test gotchas (`tests/project-check.mjs`)
Edits that look harmless can break the test. It asserts, via regex on source text, that these remain: `MAX_HISTORY_ITEMS = 500`, `MAX_HISTORY_DESCRIPTION_CHARS = 4000`, the `could not save triggered-ticket history` warning, `setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })`, `supportsOffscreenAudio`, `fallbackAudio`, `REFRESH_ALARM`, `normalizeServiceNowBase`, `chrome.permissions.request` and `chrome.alarms.get(REFRESH_ALARM)` in popup, and specific `popup.html` ids (`serviceNowUrlInput`, `refreshCountdown`). Manifests must have no `host_permissions` (only `optional_host_permissions: ["https://*/*"]`), and no hardcoded ServiceNow URL anywhere in `background.js`. If you intentionally change one of these, update the test in the same change.

## Code conventions
- Uses the `chrome.*` namespace in both browsers (no `browser.*`, no polyfill). 2-space indent, single quotes, semicolons, `const`/`async`-`await`; ES modules only in `.mjs` scripts/tests, plain classic scripts in the extension.
- All state-changing background work (poll / ack / test / refresh) must go through `serial(fn)` in `background.js` so it never interleaves.
- Ticket data is never persisted except the bounded `alarmHistory` in `chrome.storage.local`; alarm/ack/status state lives in `chrome.storage.session`. Both areas are restricted to trusted contexts.
- ServiceNow requests are made by injecting `pageFetch` into the ServiceNow tab (`chrome.scripting.executeScript`, `world: 'MAIN'`) to reuse the user's session and `g_ck` token. `pageFetch` is serialized, so it must stay self-contained (no closure variables/outer helpers).
- Validate any persisted setting before using it in a query (see `getIncidentState`, `getPageRefreshMinutes`: numeric regex, fall back to default). User-supplied URL must pass `normalizeServiceNowBase` (https origin only).
- Log with the `[SN Alarm]` prefix and `console.warn` for non-fatal failures; never let history/notification failures block the audible alarm.
- Error messages thrown from `requestJson` are shown to the user in the popup/notification — keep them actionable and free of ticket data.

## Documentation is part of the change
Per `plan.md` and `publishing/PUBLISHING_ASSETS.md`, any user-visible feature, data-schema, permission, or security change must update `README.md`, `plan.md` (incl. storage/migration history), and `RELEASE_NOTES.md` (the test asserts specific headings in these files — keep them). Releases also require `npm run generate-publishing-guide` (Python; regenerates DOCX + screenshots; PDF is re-exported manually). Never put a real ServiceNow URL, ticket, or company in screenshots/docs.
