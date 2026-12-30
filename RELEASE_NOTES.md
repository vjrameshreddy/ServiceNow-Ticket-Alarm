# Release Notes

## Versioning strategy

This project uses **Semantic Versioning**:

- **MAJOR**: breaking configuration, storage, browser-support, or user-workflow changes.
- **MINOR**: backward-compatible features or material improvements.
- **PATCH**: backward-compatible fixes, security hardening, and documentation/test-only corrections.

Both source browser manifest versions and the `package.json` version must always match.

## 1.10.3 — 2026-12-30

PATCH release: application security assessment with four confirmed low-impact weaknesses fixed, plus the privacy-policy refresh.

### Features added or modified

- **CSV export neutralises spreadsheet formulas** (SEC-01) — `csvCell` in `popup.js` now prefixes string cells that begin with `=`, `+`, `-`, `@`, tab, or carriage return with an apostrophe, so ticket text written by other ServiceNow users cannot run as a formula when the export is opened in Excel or similar.
- **Filter values cannot inject query conditions** (SEC-02) — company and group values containing `^` are dropped by `onlyStrings` (background and popup) and rejected with a message when added in the popup, so they cannot add conditions to the ServiceNow encoded query.
- **Encoded incident number in the "Open in ServiceNow" link** (SEC-03) — wrapped in `encodeURIComponent`.
- **Own-key handler lookup** (SEC-04) — the message router uses `Object.hasOwn(handlers, request.action)`.
- **Privacy policy refresh (documentation only)** — all three privacy-policy pages (`publishing/privacy-policy/index.html`, `privacy.html`, and its identical copy `publishing/privacy-policy/privacy.html`) now describe the current behaviour and cover version 1.10.3 and Microsoft Edge, Google Chrome, and Mozilla Firefox: access limited to `*.service-now.com`, several incident states, no preset company or group, local notifications, locally generated alarm sound, browser permissions, and the Firefox "no data collected" declaration. `index.html` remains a draft with the support-email placeholder; the short `privacy.html` remains the non-draft public page. A contract test keeps the two `privacy.html` copies identical.
- No permission, host-access, or storage-key change.

### Security findings, vulnerabilities, and fixes

Assessment method: manual source review of all runtime files (`background.js`, `popup.js`, `audio.js`, `offscreen.js`), both manifests, the build and packaging scripts, repository hygiene (secret search of the tree and git history), and package contents. No live ServiceNow instance, dynamic scanner, or dependency vulnerability database was used.

| ID | Finding | Class | Severity | CWE | Status |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | CSV export did not neutralise cells starting with `=`, `+`, `-`, `@`; ticket text is user-controlled. | Confirmed | Medium | CWE-1236 | Fixed; regression test fails on old code. |
| SEC-02 | Company/group value containing `^` could add conditions to the encoded query. | Confirmed | Low | CWE-943 / CWE-74 | Fixed; regression test. |
| SEC-03 | Incident number not URL-encoded in the "Open in ServiceNow" link. | Confirmed | Low | CWE-116 | Fixed; regression test. |
| SEC-04 | Message handler lookup accepted inherited property names. | Confirmed (hardening; already behind the `sender.id` check) | Informational | CWE-1321 | Fixed; regression test. |
| SEC-05 | `pageFetch` runs in the page's MAIN world (needed for `g_ck`); a compromised ServiceNow page could spoof or suppress results. | Potential, by design | Low | — | Open; accepted design risk. |
| SEC-06 | `tabs` permission may be removable now that optional host access covers the instance. | Potential, unverified | Low | — | Open; needs testing in all three browsers. |
| SEC-07 | Ticket data is unencrypted in the browser profile and appears in OS notifications and exports. | Potential, by design | Informational | CWE-312 | Open; disclosed in the privacy policy, clearable by the user. |
| SEC-08 | `tabs.onUpdated` triggers a poll on every completed ServiceNow page load, with no minimum interval. | Potential | Low | CWE-770 | Open. |
| SEC-09 | No CI/SAST pipeline, no lockfile; Python build tools not scanned. | Process | Informational | — | Open. |
| SEC-10 | History `title`, `company`, and `group` are unbounded per record (500-record cap applies). | Potential | Informational | CWE-770 | Open. |

No critical or high-severity vulnerabilities were found. Reviewed and found sound: no `innerHTML`/`eval` (all rendering uses `textContent`); `onMessage` checks `sender.id`; no `externally_connectable` or content scripts; storage restricted to trusted contexts; user URL restricted to an https `*.service-now.com` origin and matched by exact origin; no host permissions beyond the optional one; no secrets or real instance hostnames in the tree or git history; packages contain only runtime files.

### Database updates and migrations

- None. No storage key was added, removed, or changed. `onlyStrings` now ignores saved company/group entries containing `^` at read time; stored values are not rewritten, so no migration is needed and downgrading is safe.

### Tests and verification

- New "Version 1.10.3 security regressions" block in `tests/project-check.mjs` runs the real `csvCell` and `onlyStrings` (popup and background) in a vm sandbox and checks the link encoding, popup `^` messages, and `Object.hasOwn` lookup. Run against the previous source it failed at the SEC-01 check; it passes on the fixed source.
- Verified with `npm run verify`, `npm run package`, and `npx addons-linter dist/firefox` (results in the final report). The publishing guide DOCX/PDF and store assets were regenerated for 1.10.3.

### Security & Vulnerability Assessment — Summary

- **Scope:** all runtime source, manifests, build/package scripts, repository secrets hygiene, and dependency manifests. OWASP areas considered: injection (query and CSV), XSS (none found), broken access control for messaging (sender check present), sensitive data exposure, security misconfiguration, and vulnerable components.
- **Findings:** 4 confirmed and fixed (1 Medium, 2 Low, 1 Informational); 6 open potential/process items (SEC-05 to SEC-10).
- **Dependencies:** no runtime dependencies; no `package.json` dependencies, so `npm audit` is not applicable. Build-time Python tools (pillow, python-docx, lxml) were **not** scanned against a vulnerability database.
- **Authentication/authorisation:** the extension reuses the user's existing ServiceNow session; it stores no credentials. Access to the instance is limited to one user-approved `*.service-now.com` origin.
- **Database:** none; browser storage only (see above).
- **Residual risks:** SEC-05 to SEC-10 above; static and manual review only, no live-instance or dynamic testing.
- **Recommended follow-up:** add CI with SAST and secret scanning, add a lockfile if dependencies are introduced, run `pip-audit` on the build tools, test removal of the `tabs` permission, and add a minimum interval for page-load-triggered polls.


## 1.10.2 — 2026-12-30

PATCH release: fixes monitoring of more than one incident state (only the first state in the list ever alarmed).

### Features added or modified

- **All configured incident states now alarm** — with several states saved (for example New `1` and In Progress `2`), only tickets in the first state were ever returned, in Chrome, Edge, and Firefox alike. The query repeated a complete `state^company^group` block per state and joined the blocks with `^OR`. In ServiceNow encoded queries `^OR` joins only the single condition immediately before it, so the first block's state stayed ANDed with everything and later states could never match. `buildUrl` now builds one OR-chain per field and ANDs them: `incident_state=1^ORincident_state=2^companyLIKEa^ORcompanyLIKEb^assignment_groupLIKEx^ORassignment_groupLIKEy`. Company and group filters are still applied server-side, ordering and the 200-result cap are unchanged, and a single state behaves exactly as before.
- The new contract test builds the real query and evaluates it with ServiceNow's `^` / `^OR` semantics for several states, companies, and groups; it fails on the previous implementation ("Incident state 2 must match when several states are configured").
- No change to settings, storage, permissions, or the UI. Existing saved states start working after the extension updates and re-polls.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| F-1 | Incidents in every incident state except the first configured one were silently never alarmed, so tickets could go unnoticed. | Medium (missed alerts) | Corrected the encoded-query construction. | Behavioural contract test of the real query; fails on the old code and passes on the fix. |

No critical or high-severity vulnerabilities were found. No permission, host-access, or storage change was made.

### Database updates and migrations

- None. No storage key was added, removed, or changed, so no migration is needed.

### Tests and verification

- Verified with `npm run verify`, `npm run package`, and `npx addons-linter dist/firefox`. The query logic was verified against ServiceNow's documented encoded-query semantics; confirm on a live instance with two states configured. The publishing guide DOCX/PDF were regenerated for 1.10.2.


## 1.10.1 — 2026-12-30

PATCH release: fixes no alarm sound on Firefox.

### Features added or modified

- **Firefox alarm sound fixed** — `chrome.notifications.create` throws in Firefox when given Chromium-only options (`Property "buttons" is unsupported by Firefox`; `requireInteraction` and `silent` are also Chromium-only). The call ran just before `startSound()`, so on Firefox the alarm state and popup banner appeared (Test alarm, and real alarms) but the siren never started. `showAlarmNotification` now tries the full Chromium options, falls back to a basic notification (type, icon, title, message) if the browser rejects them, and only logs a warning if even that fails. A notification problem can no longer stop the sound. Chrome and Edge behaviour is unchanged.
- Found by loading the 1.10.0 Firefox package in Firefox 162 and clicking **Test alarm**: the background page never created its audio element, while a direct `play()` in the same page succeeded.
- On Firefox the alarm notification is a standard one without an Acknowledge button; acknowledge from the popup or by clicking or dismissing the notification.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| F-1 | A notification-API failure could prevent the audible alarm on Firefox, so a matching ticket could go unnoticed. | Medium (availability of the core alert) | Notification failures are caught and can no longer block the sound. | New contract test runs the real function against a mock that throws like Firefox; verified in Firefox 162. |

No critical or high-severity vulnerabilities were found. No permission, host-access, or storage change was made.

### Database updates and migrations

- None. No storage key was added, removed, or changed, so no migration is needed.

### Tests and verification

- Verified with `npm run verify`, `npm run package`, and `npx addons-linter dist/firefox`. The publishing guide DOCX/PDF were regenerated for 1.10.1.


## 1.10.0 — 2026-12-30

MINOR release: host access narrowed to ServiceNow instances, and no preset assignment group.

### Features added or modified

- **Host access limited to ServiceNow** — `optional_host_permissions` changed from `https://*/*` to `https://*.service-now.com/*` in both manifests. The extension can no longer request access to arbitrary sites. Access is still optional and granted only for the single instance the user approves.
- **URL validation matches the manifest** — `normalizeServiceNowBase` (background and popup) now also requires the host to end in `.service-now.com`, so the popup rejects other hosts with a clear message instead of a browser permission error, and look-alikes such as `service-now.com.evil.test` are refused.
- **No preset assignment group** — `DEFAULT_GROUPS` is now empty (it was a specific internal group). With no groups configured the extension matches all groups, as the "empty list = all groups" label already stated. The stored-data effect is described below.
- **Screenshots and guide** — the sample group in the setup screenshot is now `Example Group`; the submission guide mentions the `*.service-now.com` host limit. Store assets and PDF regenerated.
- Contract tests now assert the new host pattern, the empty default group list, and rejection of non-`service-now.com` hosts.

### Impact on existing installs

- Instances on custom or non-`service-now.com` domains (for example a self-hosted or government domain) are no longer supported; they are treated as unconfigured until a `*.service-now.com` URL is applied. Browsers also drop previously granted host access that falls outside the new optional permission pattern.
- Installs that never edited the assignment-group list previously monitored only the old default group; they now monitor all groups until a group is added. Installs that saved their own group list (even an empty one) are unaffected.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| F-1 | Optional host permission `https://*/*` allowed the extension to request access to any HTTPS site, wider than its purpose. | Low | Restricted to `https://*.service-now.com/*`; URL validation enforces the same host rule. | Manifest contract test; behavioural tests reject `example.com`, `service-now.com`, `evilservice-now.com`, and `example.service-now.com.evil.test`. |
| F-2 | A real internal assignment-group name was a built-in default and appeared in a store screenshot. | Low (privacy) | Default removed; screenshot uses `Example Group`. | Contract test requires `DEFAULT_GROUPS = []` in both scripts. |

No critical or high-severity vulnerabilities were found.

### Database updates and migrations

- No storage key was added, removed, or retyped and no stored data is rewritten, so no migration code is needed. Two read-time behaviour changes (the `groups` default and `serviceNowBase` host validation) are documented in `plan.md` under "Migration history to date".

### Tests and verification

- Verified with `npm run verify`, `npm run package`, and `npx addons-linter dist/firefox`. The publishing guide DOCX/PDF and store assets were regenerated for 1.10.0.


## 1.9.4 — 2026-12-29

PATCH release: clears the last two Firefox Add-ons (AMO) validation warnings.

### Features added or modified

- `startSound()` / `stopSound()` now call the Chromium-only offscreen API through a local variable (`const offscreenApi = chrome.offscreen;`) instead of `chrome.offscreen.createDocument(...)` / `.closeDocument()`. The calls were already guarded by `supportsOffscreenAudio()` and never ran on Firefox; the change only stops AMO's linter flagging them as "not implemented by Firefox". Behavior on Chrome/Edge and Firefox is unchanged.
- `addons-linter` (Mozilla's validator) on `dist/firefox`: 0 errors, 0 warnings, 0 notices.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| — | No new security issues found in this release. No permission, host-access, or data-flow change. | — | — | — |

No critical or high-severity vulnerabilities were found. No permission, host-access, or storage-access change was made.

### Database updates and migrations

- None. No storage key was added, removed, or changed, so no migration is needed.

### Tests and verification

- Verified with `npm run verify`, `npm run package`, and `npx addons-linter dist/firefox`. The publishing guide DOCX/PDF were regenerated for 1.9.4.


## 1.9.3 — 2026-12-29

PATCH release: Firefox Add-ons (AMO) validation fixes. Firefox manifest only; the Chrome/Edge package differs only by its version number.

### Features added or modified

- **Firefox data-collection declaration** — added `browser_specific_settings.gecko.data_collection_permissions` with `"required": ["none"]`. AMO requires this key for new extensions. It is accurate: the extension talks only to the user's own signed-in ServiceNow instance and keeps ticket history locally; nothing is sent to the developer or any third party.
- **Minimum Firefox version raised** — `gecko.strict_min_version` 121.0 → 140.0 and new `gecko_android.strict_min_version` 142.0, the versions that support the data-consent key. This also clears AMO warnings that `optional_host_permissions` needs Firefox 128 and `runtime.getContexts` needs 127.
- Contract test now asserts the `data_collection_permissions` declaration.
- Known, accepted AMO warnings: `offscreen.createDocument` / `offscreen.closeDocument` "not implemented by Firefox". They are feature-detected (`supportsOffscreenAudio()`) and never run on Firefox, which uses the background-page audio fallback.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| — | No new security issues found in this release. Manifest metadata only; no code, permission, or host-access change. | — | — | — |

No critical or high-severity vulnerabilities were found. No permission, host-access, or storage-access change was made.

### Database updates and migrations

- None. No storage key was added, removed, or changed, so no migration is needed.

### Tests and verification

- Verified with `npm run verify` and `npm run package`. The publishing guide DOCX/PDF were regenerated for 1.9.3.


## 1.9.2 — 2026-12-29

PATCH release: fixes the popup footer showing a stale hardcoded version (`v1.8.4`).

### Features added or modified

- The Settings-tab footer now shows the installed version, read at runtime from the extension manifest (`chrome.runtime.getManifest().version`) and set with `textContent`. The version is no longer hardcoded in `popup.html`, so it cannot go stale again.
- No other behavior, permission, or host-access change.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| — | No new security issues found in this release. The only code change reads the manifest version and writes it with `textContent`; no HTML sink, permission, or data flow was added. | — | — | — |

No critical or high-severity vulnerabilities were found. No permission, host-access, or storage-access change was made.

### Database updates and migrations

- None. No storage key was added, removed, or changed, so no migration is needed.

### Tests and verification

- Verified with `npm run verify` and `npm run package`; the existing contract tests (including the `innerHTML`/`eval` sink ban) still pass.
- The publishing guide DOCX/PDF were regenerated for 1.9.2.


## 1.9.1 — 2026-12-29

PATCH release: new branding. The extension icons and marketplace listing assets now use the Snow Alerts bell logo.

### Features added or modified

- **New extension icons** — `icons/light` and `icons/dark` (16, 32, 48, 128, 256 px) regenerated from `publishing/brand/snow-alerts-logo.png`. The logo is a colour mark, so both folders hold identical files. Manifest and notification icon paths are unchanged (`icons/light/...`).
- **Per-store listing assets** — `publishing/store-assets/{chrome,edge,firefox}/` hold store icons (Chrome 128, Edge 300, Firefox 128/64), small and large promo tiles, and the three 1280x800 screenshots. Generated by `npm run generate-store-assets` (`scripts/create_store_assets.py`).
- No behavior, permission, host-access, or UI-layout change.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| — | No new security issues found in this release. Only image files, docs, and a build-time asset script changed; no extension code or permission changed. | — | — | — |

No critical or high-severity vulnerabilities were found. No permission, host-access, or storage-access change was made.

### Database updates and migrations

- None. No storage key was added, removed, or changed (`serviceNowBase`, `companies`, `groups`, `incidentStates`, `pageRefreshMinutes`, `refreshActive`, `alarmHistory` are unchanged), so no migration is needed.

### Tests and verification

- Existing contract tests remain passing, including the checks that the notification icon (`icons/light/icon128.png`) and every manifest icon file exist in the package.
- Verified with `npm run verify` and `npm run package`. Reviewed the generated icons, promo tiles, and screenshots visually; they contain only generic example data.
- The publishing guide DOCX was regenerated for 1.9.1 and the PDF re-exported from it.
- Store listings are not submitted; the privacy policy is still a draft pending a public support email.


## 1.9.0 — 2026-12-18

MINOR release: multi-state monitoring, Start/Stop refresh toggle, tabbed popup UI with History tab, CSV/JSON export, client-side search, expandable history cards with external links, and server-side company/group filtering.

### Features added or modified

- **Multi-state monitoring** — incident states field now accepts any number of numeric values (chip UI). The ServiceNow query uses `^OR`-joined equality blocks so each state is matched exactly; server-side `companyLIKE` and `assignment_groupLIKE` conditions are repeated per state to prevent the 200-item cap from being split unevenly.
- **Start/Stop toggle** — polling and alarms are now gated on a `refreshActive` boolean. Users can stop monitoring without clearing configuration. Legacy installs infer active state from `pageRefreshMinutes > 0`.
- **Tabbed popup** — Settings and History panels via a pill tab bar.
- **History tab** — expandable cards with priority badge, company, group, state, and trigger time; inline external link opens the ticket in the ServiceNow tab. Client-side text search filters cards live. Count badge on tab button.
- **CSV / JSON export** — history can be exported from the History tab toolbar.
- **Info bar** — monitoring pill shows current state and last-checked time above the tab bar.
- **Visual redesign** — IBM Carbon design tokens, iOS-style toggle, chip tags for state/company/group lists.
- Server-side `LIKE` filtering for company and assignment group pushed into each state block of the query to avoid the global 200-item limit swallowing results before client-side filtering.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| — | No new security issues found in this release. All existing controls remain unchanged. | — | — | — |

No critical or high-severity vulnerabilities were found. No permission, host-access, or storage-access change was made.

### Database updates and migrations

- `incidentState` (single numeric string) is superseded by `incidentStates` (`string[]`). On first read by `getIncidentStates()` the old key is read, validated, written to the new key, and the new key is used going forward. The old key remains in storage but is never written again. No data is lost; existing state monitoring is preserved.
- `refreshActive` (boolean) is a new local storage key controlling the on/off state of polling. Absent on existing installs; legacy behavior (infer from `pageRefreshMinutes > 0`) is preserved automatically.
- No other schema changes. `alarmHistory`, `companies`, `groups`, `serviceNowBase`, `pageRefreshMinutes` are unchanged.

### Tests and verification

- Contract test updated: `incident_state=${encodeURIComponent(s)}` and `for (const s of incidentStates)` assert multi-state query pattern.
- Existing behavioral tests for `normalizeServiceNowBase`, `isServiceNowUrl`, `onlyStrings`, `ensureRefreshAlarm`, `isDiscardedTab`, and `withTimeout` remain passing.
- Verified with `npm run verify` and `npm run package`.

## 1.8.4 publishing-preparation update — 2026-11-27

### Marketplace preparation

- Prepared `publishing/privacy-policy/index.html` describing ServiceNow access, ticket fields, local/session storage, retention, sharing, and user controls.
- The policy remains an unpublished draft until the public support email is confirmed. GitHub Pages deployment and live URL verification are also pending because this environment is not authenticated to GitHub. On GitHub Free, Pages requires a public repository; use a separate policy-only repository to avoid making extension source public.
- The draft discloses that if GitHub Pages is selected, GitHub may process visitor IP addresses for site security under its own privacy statement; this is distinct from extension ticket data.
- Target distribution is publicly searchable free Edge Add-ons and Firefox Add-ons listings. Chrome Web Store remains out of scope. No store submission was made.

### Data, version, and security status

- No extension source, permissions, package, or storage schema changed; app version remains 1.8.4 and no database migration was made.
- Refreshed the publishing-guide DOCX/PDF and generic marketplace screenshots; reviewed rendered pages and screenshots for layout and private-data leakage.
- The public document is marked draft to prevent publication with an unresolved contact placeholder.

## 1.8.4 — 2026-11-27

PATCH release: fixes monitoring and page refresh stopping while the user works in a different browser tab.

### Features added or modified

- No user-visible features were added or removed.
- Page refresh now keeps its schedule while the browser keeps stopping and restarting the extension's background worker.
- If the browser unloads an idle ServiceNow tab (for example Chrome/Edge Memory Saver), the extension reloads it and continues monitoring instead of stopping.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| F-10 | `ensureRefreshAlarm()` ran every time the Chromium service worker started (about once a minute, because the poll alarm wakes it) and always cleared and recreated the refresh alarm. Each restart pushed the next refresh a full interval into the future, so with a 30-minute interval the refresh effectively never fired while the browser was running normally. | High (availability; reported as "refresh is not working") | The schedule is now only recreated when it is missing or the interval changed, and removed only when refresh is disabled. | Behavioural test runs the real function against a simulated alarm store across repeated restarts. |
| F-11 | A ServiceNow tab discarded or unloaded by the browser while the user was in another tab has no page to run the request in. Only `tab.discarded` was checked, so an unloaded tab was selected and the poll failed, and after two failures monitoring was reported as stopped until the user reloaded the tab by hand. | High (availability) | `isDiscardedTab()` also checks `status === 'unloaded'`. A usable tab is preferred; if only a discarded one exists, it is reloaded (bounded wait of 30 seconds) before polling. It holds no live page, so no unsaved work is lost. | Behavioural test of `isDiscardedTab`; source contracts. |
| F-12 | Script injection into the tab had no time limit. All polls share one serial queue, so a request that never settled (for example a frozen background tab) would block every later poll. | Medium (availability) | `withTimeout()` bounds the injection to 30 seconds so it fails, reports a health warning, and the next poll can run. | Behavioural test that a never-settling promise is rejected. |

No critical vulnerabilities were found. No permission, host-access, or data-handling change was made.

### Operating guidance

- Browser features that freeze or discard background tabs can still delay checks. For the most reliable monitoring, keep the ServiceNow monitoring tab pinned, or exempt your ServiceNow site from Memory Saver / tab-sleeping (Chrome: Settings > Performance; Edge: Settings > System and performance > Optimize performance > Sleeping tabs).
- Not verified in a real browser here: the fixes are covered by behavioural tests of the real functions with simulated browser APIs, not by an end-to-end run. Please confirm with a refresh interval and a second active tab.

### Database updates and migrations

- No database exists and no database migrations were performed or are required.
- No storage-schema change. The `sn_refresh` alarm is browser-managed scheduling state, not stored data; an existing alarm with an unchanged interval is now kept as-is.

### Tests and verification

- Added behavioural tests for `ensureRefreshAlarm` (create once, keep across restarts, reschedule on change, remove when disabled), `isDiscardedTab`, and `withTimeout`, plus contracts that injection is time-bounded and discarded tabs are restored.
- Verified with `npm run verify` and `npm run package`.
## 1.8.3 — 2026-11-27

Project-wide functional, security, and vulnerability assessment (static review of all shared source, both manifests, build/package scripts, tests, and documentation). PATCH release: backward-compatible fixes, hardening, tests, and documentation corrections.

### Features added or modified

- No user-visible features were added or removed.
- Notifications (alarm and health) now display the packaged extension icon.
- The popup no longer overwrites the ServiceNow URL, incident-state, or refresh fields while the user is typing in them, and the URL field locks again after **Apply URL** even when the URL did not change.
- No permission changes: both manifests keep the same permission sets; only their `version` changed.

### Security findings, vulnerabilities, and fixes

| ID | Finding | Severity | Fix | Verification |
| --- | --- | --- | --- | --- |
| F-1 | Post-refresh polling matched a tab with `tab.url.startsWith(serviceNowBase)`. A look-alike host such as `https://instance.service-now.com.evil.test/` shares that prefix and could trigger polls from an unrelated page (the poll itself still targets only the exact configured origin, so no data left the instance). | Low | Replaced with `isServiceNowUrl()`, which compares `new URL(url).origin` exactly. | Behavioural tests run the real function against look-alike-host and userinfo-trick URLs. |
| F-2 | A corrupted or externally edited `companies`/`groups` value containing non-strings made every poll throw (`toLowerCase` on a non-string), silently stopping monitoring (availability). | Medium (availability) | `onlyStrings()` drops non-string/blank entries in the background worker and in the popup. | Behavioural test of `onlyStrings`; source contract test. |
| F-3 | Notifications referenced `icon128.png`, which is not packaged (icons live under `icons/light/`). Notification creation can fail on some browsers, which could suppress the alarm/health notification. | Medium (availability) | Both notifications now use `icons/light/icon128.png`; tests verify the file exists in source. | Source contract and file-existence tests. |
| F-4 | Popup re-rendered on every storage change (including each poll's status update), overwriting a URL being edited and leaving the URL field unlocked after an unchanged **Apply URL**. | Low (usability/integrity of input) | The URL, state, and refresh inputs are no longer overwritten while editing/focused; the popup re-renders explicitly after applying a URL. | Source contract test. |
| F-5 | The refresh countdown could start two interval timers when renders overlapped, leaking timers and flickering text. | Low | Timer is cleared again after the awaited alarm lookup. | Code review; no timer leak path remains. |
| F-6 | A non-object entry in stored `alarmHistory` would make the popup render throw. | Low | Popup filters history entries to objects. | Code review. |
| F-7 | Security contracts were not guarded against regression (HTML sinks, dynamic code, content scripts, `externally_connectable`, custom CSP, cleartext HTTP, missing icons). | Info | Added contract tests for each. | `tests/project-check.mjs`. |
| F-8 | README listed 1.6.0 package file names and this file had no entries for 1.8.1 and 1.8.2 (documentation drift). | Info | Documentation synchronised; tests now fail if README/plan/release-notes versions drift from `package.json`. | Documentation contract tests. |
| F-9 | `scripts/package.ps1` used `Compress-Archive`, which refuses the `.xpi` extension, so `npm run package` failed with `NotSupportedArchiveFileExtension` and no 1.8.3 packages could be produced. (`Compress-Archive` in Windows PowerShell 5.1 is also known to write backslash entry names on some .NET versions; this was not observed here - the existing 1.8.1/1.8.2 archives contain none.) | Medium (release availability) | Archives are now written with .NET `ZipFile` using explicit forward-slash entry names, independent of the PowerShell version. The 1.8.3 packages were inspected: 17 entries, no backslashes, `manifest.json` at the archive root. | Contract test asserts the script no longer uses `Compress-Archive`; archive entries inspected after packaging. |


No critical or high-severity vulnerabilities were found. No dependency vulnerabilities exist because there are no third-party dependencies.

### Database updates and migrations

- No database exists and no database migrations were performed or are required.
- No storage-schema change. All keys, types, and defaults are unchanged; existing user data (including `alarmHistory`) is preserved. Invalid list entries are ignored at read time and are not rewritten.

### Tests and verification

- Added behavioural tests that execute the real `normalizeServiceNowBase`, `isServiceNowUrl`, and `onlyStrings` functions (valid/invalid URLs, look-alike hosts, mixed-type lists).
- Added contracts: no HTML/dynamic-code sinks in popup or background, no content scripts, no `externally_connectable`, no custom CSP, no cleartext HTTP in manifests, manifest/notification icons exist, README/plan/release-notes version synchronisation, and migration documentation presence.
- Added a contract that `scripts/package.ps1` does not use `Compress-Archive`.
- Verified with `npm run verify` and `npm run package`; inspected both archives (forward-slash entry names, `manifest.json` at the root).

## 1.8.2 — 2026-11-27

- Release packages `ServiceNow-Ticket-Alarm-1.8.2-chrome-edge.zip` and `-firefox.xpi` exist, but detailed change notes were not recorded when this version was released.
- Database updates and migrations: none. No storage-schema change is known; the 1.8.3 review found the storage keys unchanged.

## 1.8.1 — 2026-11-27

- Release packages `ServiceNow-Ticket-Alarm-1.8.1-chrome-edge.zip` and `-firefox.xpi` exist, but detailed change notes were not recorded when this version was released.
- Database updates and migrations: none. No storage-schema change is known.

## 1.8.0 — 2026-11-27

### Features added or modified

- Removed the preset ServiceNow instance from source, manifests, generated builds, and current release packages.
- ServiceNow monitoring now begins only after the user chooses **Edit URL**, enters an HTTPS instance origin, and selects **Apply URL**.
- Replaced the direct URL save action with an edit-then-apply workflow to reduce accidental changes.

### Security findings, vulnerabilities, and fixes

| Finding | Severity | Fix | Verification |
| --- | --- | --- | --- |
| A bundled default ServiceNow URL could disclose a private environment in source or public marketplace packages. | Medium (privacy) | Removed all required static host permissions and the preset URL. The extension now has no usable ServiceNow endpoint until the user explicitly configures one. | Contract test rejects the prior URL and any required `host_permissions`; generated packages inspected after build. |
| A single Save action allowed an accidental URL change. | Low | URL field is locked by default and requires **Edit URL** followed by **Apply URL** and browser permission approval. | Popup contract test verifies the edit control and configuration gate. |

### Database updates and migrations

- No database exists and no database migrations were performed.
- `serviceNowBase` remains optional local configuration. Existing stored values are preserved, but new installations start unconfigured.

### Tests and verification

- Updated manifest, source, and documentation tests to prevent a bundled instance URL from being reintroduced.

## 1.7.0 — 2026-11-27

### Features added or modified

- Replaced the fixed ServiceNow instance behavior with a configurable **ServiceNow base URL** field in the popup.
- Added an explicit runtime browser-permission request whenever the user saves a new HTTPS ServiceNow origin.
- Polling, page refresh, health-tab opening, status display, and immediate post-refresh polling now use the saved instance.

### Security findings, vulnerabilities, and fixes

| Finding | Severity | Fix | Verification |
| --- | --- | --- | --- |
| The fixed ServiceNow host prevented use with other authorized instances. Broad static host access would solve this but unnecessarily expand permissions. | Medium | Added a strictly validated HTTPS base URL and an explicit user-approved optional-host permission request. No ServiceNow host is preset. | Contract tests verify URL validation, permission request, optional-host declaration, and configured-origin targeting. |

### Database updates and migrations

- No database exists and no database migrations were performed.
- Added optional local storage key `serviceNowBase`. Missing or invalid values fell back to the original ServiceNow instance in this version (superseded in 1.8.0, where the preset instance was removed), so no destructive migration was needed.

### Tests and verification

- Updated contract tests for the configurable ServiceNow URL, runtime permission request, and optional HTTPS host permission.

## 1.6.0 — 2026-11-27

### Features added or modified

- Restructured the extension into a standard source/build/package layout under `src/`, `scripts/`, `tests/`, `dist/`, and `release/`.
- Added separate Manifest V3 build targets for Chromium browsers (Chrome and Edge) and Firefox.
- Added a shared synthesized-audio module and Firefox background-page audio fallback; Chrome/Edge retain the offscreen-document audio approach.
- Added `npm run build` and `npm run package` to build unpacked targets and create browser packages.

### Browser compatibility

| Target | Status | Package |
| --- | --- | --- |
| Chrome | Supported | Chrome/Edge ZIP |
| Edge | Supported | Chrome/Edge ZIP |
| Firefox | Supported with included MV3 compatibility target | Unsigned Firefox XPI for temporary/developer installation; signing is required for normal persistent distribution. |

### Security findings, vulnerabilities, and fixes

| Finding | Severity | Fix | Verification |
| --- | --- | --- | --- |
| Chrome-specific offscreen audio API would prevent alarm playback on Firefox. | Medium (compatibility/availability) | Added feature detection and Firefox background-page audio fallback; removed the Chromium-only permission from the Firefox manifest. | Browser manifest and audio-fallback contracts in `tests/project-check.mjs`. |
| A shared package could accidentally gain broader site access while adding browser targets. | Low | Both manifests preserve the single approved ServiceNow host permission and tests enforce it. | Manifest contract tests. |

### Database updates and migrations

- No database exists and no database migrations were performed.
- No storage-schema change in 1.6.0. Existing local and session storage keys remain compatible.

### Tests and verification

- Updated linting and contract tests to validate both manifests, package layout, Firefox audio fallback, output builds, version synchronization, and browser-specific permissions.
- Built Chrome/Edge and Firefox release packages.

## 1.5.0 — 2026-11-27

### Features added or modified

- Added project-wide development verification through `npm run verify`.
- Added a visible page-refresh countdown that reads the scheduled Chrome alarm only while the popup is open.
- Retained configurable incident state, local triggered-ticket history, ticket Description display, configurable ServiceNow page refresh, and refresh best-practice guidance introduced in earlier 1.x updates.

### Security findings, vulnerabilities, and fixes

| Finding | Severity | Fix | Verification |
| --- | --- | --- | --- |
| Unbounded ticket descriptions and a failed local-history write could exhaust storage or prevent later alarm-start steps. | Medium | Limited each stored description to 4,000 characters, kept history at 500 entries, and isolated history failures so alarm playback continues. | `tests/project-check.mjs`; script syntax checks. |
| Persistent ticket data used default local storage accessibility. While this extension has no content scripts, future content-script additions could otherwise expose it. | Low | Restricted local and session storage to `TRUSTED_CONTEXTS`. | Source contract test verifies storage access hardening. |
| Page-refresh setting could be corrupted outside the popup and be partially parsed. | Low | Strictly validate stored refresh values as whole numbers from 0 to 1440. | Source contract test and popup validation. |
| Automatic reload may discard unsaved ServiceNow edits. | Medium (operational) | Added dedicated-tab/30-minute guidance in UI and documentation. Risk remains if operators disregard it. | Manual verification required in Chrome. |

### Database updates and migrations

- No database exists and no database migrations were performed.
- Chrome storage schema change: `alarmHistory` records can now contain `descriptionTruncated`.
- This is backward-compatible: old records render without the optional field, and new records default safely.

### Tests and verification

- Added dependency-free `tests/project-check.mjs`.
- Added `package.json` scripts: `lint`, `test`, and `verify`.
- Verified JavaScript syntax, manifest JSON, version synchronization, required permissions, host restriction, storage hardening, bounded history, configurable refresh, and documentation contracts.

## 1.4.0 — 2026-11-27

### Features added or modified

- Added configurable ServiceNow page refresh from 1 to 1,440 minutes; `0` disables it.
- Added a recommended 30-minute monitoring-tab practice and warning about unsaved edits.

### Database updates and migrations

- No database or migrations.
- Added optional local storage key `pageRefreshMinutes`; missing or invalid values default to `0`.

### Security & vulnerability notes

- Identified operational data-loss risk from automatic reloads; added warnings and documentation. No credential storage or host-permission expansion was introduced.

## 1.3.0 — 2026-11-27

### Features added or modified

- Added persistent local triggered-ticket history with ticket number, short description, Description, priority, company, assignment group, state, and trigger time.
- Added history display and Clear history action in the popup.

### Database updates and migrations

- No database or migrations.
- Added optional local storage key `alarmHistory`; missing values default to an empty list.

### Security & vulnerability notes

- Introduced persistence of ticket data by user request. This is sensitive operational data and must be cleared according to company policy.

## 1.2.0 — 2026-11-27

### Features added or modified

- Added configurable numeric ServiceNow incident-state monitoring; default state remains `1` (normally New).

### Database updates and migrations

- No database or migrations.
- Added optional local storage key `incidentState`; missing or invalid values default to `1`.

## 1.1.0 — baseline

### Features

- Initial ServiceNow New-ticket monitoring, minute polling, company/group filters, persistent alarm, acknowledgement, health notification, and session-based alarm state.

### Database updates and migrations

- No database or migrations.

## Security & Vulnerability Assessment — Summary

### Scope

Assessed as of **version 1.8.4** (2026-11-27; the full static review was performed for 1.8.3 and 1.8.4 added targeted availability fixes): static review of the Chromium and Firefox Manifest V3 configurations, shared background/popup/audio/offscreen source, storage behavior, build/package scripts, tests, and documentation, plus behavioural tests of URL/origin validation and list sanitising. No live penetration test, dynamic analysis, or authenticated ServiceNow API test was performed. No automated dependency scanner (for example Mend) was run because the project has no third-party dependencies; run it in CI if dependencies are ever added.

### Current assessment

| Area | Status | Notes |
| --- | --- | --- |
| Permissions and network scope | Pass | No required host permissions. `optional_host_permissions` is `https://*/*` but is granted only per user-approved origin at runtime (one origin at a time; the previous origin's grant is removed when the URL changes). The `tabs` permission is needed to find and reload the ServiceNow tab. |
| Origin matching | Fixed in 1.8.3 | Tab matching now uses exact origin comparison (F-1). |
| Credentials and authentication | Pass | Uses the existing ServiceNow session and page CSRF token; no password/token persistence. |
| Injection / UI rendering | Pass | Popup uses `textContent`; tests forbid `innerHTML`, `eval`, and similar sinks. Incident state and refresh values are numeric-validated before use in queries; the query string is URL-encoded. |
| Remote/dynamic code | Pass | No remote scripts, `eval`, content scripts, or custom CSP; tests enforce this. |
| Messaging | Pass | `runtime.onMessage` rejects any sender other than this extension; no `externally_connectable`. |
| Local data exposure | Mitigated | History is local and restricted to `TRUSTED_CONTEXTS`, but remains sensitive data in the browser profile. |
| Storage integrity/availability | Mitigated | Lists and history are sanitised on read (F-2, F-6); history is bounded and cannot stop the alarm when a write fails. |
| Notifications | Fixed in 1.8.3 | Valid packaged icon path (F-3). |
| Transport | Pass | HTTPS-only origin; request timeout of 20 seconds; no certificate-validation bypass. |
| Page refresh | Residual operational risk | Reload can discard unsaved work; dedicated monitoring tab and warning are required mitigations. Schedule persistence across worker restarts fixed in 1.8.4 (F-10). |
| Monitoring availability | Mitigated | Discarded/unloaded tabs are restored (F-11) and tab requests are time-bounded (F-12). Browser tab-freezing can still delay checks; see operating guidance. |
| Dependency risk | Pass | No third-party package or runtime dependency is used; no lock file is needed. |
| Email/webhook exfiltration | Not present | No outbound integration beyond the user-approved ServiceNow origin. |
| Logging | Pass | Only generic warning messages with the `[SN Alarm]` prefix; no ticket data or credentials are logged. |

### Residual risks

1. The local browser profile may be accessible to other users or malware on the same device; history should be treated as sensitive.
2. ServiceNow session expiry, API authorization, computer sleep, or browser scheduling delays can interrupt monitoring.
3. Only the 200 newest incidents in the selected state are retrieved per poll.
4. The poll request runs in the ServiceNow page's own JavaScript world (needed for its session token), so scripts already running on that trusted page could observe it. This is inherent to the design and limited to the user's own configured instance.
5. The Firefox package uses a placeholder add-on id (`@local.invalid`); a real id and Mozilla signing are required before public distribution.
6. A future email/webhook implementation must use a reviewed authentication model, narrowly scoped permissions, explicit data-minimization rules, and updated security documentation before release.

### Documentation history note

Release notes for 1.8.1 and 1.8.2 were not written when those versions were released; they are recorded as stubs above. From 1.8.3 onward every release must have a complete section.
