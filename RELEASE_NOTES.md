# Release Notes

## Versioning strategy

This project uses **Semantic Versioning**:

- **MAJOR**: breaking configuration, storage, browser-support, or user-workflow changes.
- **MINOR**: backward-compatible features or material improvements.
- **PATCH**: backward-compatible fixes, security hardening, and documentation/test-only corrections.

Both source browser manifest versions and the `package.json` version must always match.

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

Assessed as of **version 1.8.3** (2026-11-27): static review of the Chromium and Firefox Manifest V3 configurations, shared background/popup/audio/offscreen source, storage behavior, build/package scripts, tests, and documentation, plus behavioural tests of URL/origin validation and list sanitising. No live penetration test, dynamic analysis, or authenticated ServiceNow API test was performed. No automated dependency scanner (for example Mend) was run because the project has no third-party dependencies; run it in CI if dependencies are ever added.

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
| Page refresh | Residual operational risk | Reload can discard unsaved work; dedicated monitoring tab and warning are required mitigations. |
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
