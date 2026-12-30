# ServiceNow Ticket Alarm — Maintenance Plan

**Current version:** 1.10.3
**Versioning:** Semantic Versioning (SemVer)

## Purpose

Monitor a configured ServiceNow instance from Chrome and draw the operator's attention to matching incidents using a persistent alarm, notification, badge, and local alarm history.

## Architecture

| Component | Responsibility |
| --- | --- |
| `src/extension/common/` | Shared popup, background, alarm audio, offscreen document, and icon source. |
| `src/extension/manifests/chromium.json` | Chrome/Edge Manifest V3 service-worker package definition. |
| `src/extension/manifests/firefox.json` | Firefox Manifest V3 background-page package definition. |
| `scripts/build.mjs` | Copies shared source and the selected manifest into `dist/chromium` and `dist/firefox`. |
| `scripts/package.ps1` | Produces Chrome/Edge ZIP and Firefox XPI packages from generated builds using .NET `ZipFile` with forward-slash entry names (not `Compress-Archive`). |
| `scripts/create_publishing_guide.py` | Generates store-submission DOCX material and generic screenshots under `publishing/`. |
| `publishing/PUBLISHING_ASSETS.md` | Canonical marketplace asset inventory and mandatory update process. |
| `tests/project-check.mjs` | Dependency-free structural/security regression checks, documentation/version synchronisation checks, and behavioural tests of URL/origin validation and list sanitising. |

## Functional flow

1. A browser extension alarm invokes a poll every minute.
2. The extension validates and uses the configured HTTPS ServiceNow base URL, then injects a short-lived fetch into an open matching tab so ServiceNow cookies and the page token are used without exposing or storing credentials.
3. It reads the most recent 200 incidents in the selected numeric state, filters matching company and assignment-group values, and compares them to acknowledgement state.
4. Newly eligible tickets start an audible alarm and are added to local history.
5. Acknowledgement stops sound and suppresses those incident numbers until they leave the monitored state.
6. If a configurable page-refresh interval is set, a second browser alarm reloads one open ServiceNow tab; completion triggers a poll.

## Marketplace privacy-policy readiness

- Canonical policy draft: `publishing/privacy-policy/index.html`. It is written against the current implementation (covers 1.10.3): user-approved access limited to `*.service-now.com`, requested incident fields, local config/history, notifications, browser permissions, session state, bounded history retention, no developer-side or third-party transmission (Firefox data-collection permission `none`), and user deletion controls.
- Short public page: `privacy.html` at the repository root, with an identical copy at `publishing/privacy-policy/privacy.html`. It covers Edge, Chrome and Firefox. Review all three files whenever data handling, permissions, supported browsers, or stored data change, and update the covered version and date.
- The policy is intentionally marked **draft** and is not to be deployed or submitted until the designated support email is supplied and reviewed.
- GitHub Pages is available at no cost on GitHub Free when the hosting repository is public. Use a separate public repository containing only the policy page so the extension source is not exposed. The current task environment has no GitHub CLI authentication, so public deployment and verification of a URL remain pending. If hosted there, disclose that GitHub may process visitor IP addresses for site security under its own privacy statement. Do not claim a live URL until it has been fetched and verified.
- Marketplace submissions remain blocked until support contact and verified policy URL are final. Edge and Firefox are the selected free public-search targets; Chrome Web Store is excluded due to the user's no-payment constraint.

## Data storage and migrations

There is **no database** and no database migration framework. The application uses Chrome-managed key/value storage only.

| Key | Storage | Schema / use | Compatibility or migration |
| --- | --- | --- | --- |
| `serviceNowBase` | local | HTTPS origin string | Missing/invalid value remains unconfigured; the user must choose **Edit URL** and apply an origin through the browser-permission prompt. |
| `companies` | local | `string[]` | Missing value defaults to `[]`. Non-string/blank entries are ignored when read (1.8.3); stored data is not rewritten. |
| `groups` | local | `string[]` | No group is preset (1.10.0): a missing value or an explicit empty array both mean all groups. Non-string/blank entries are ignored when read (1.8.3). |
| `incidentStates` | local | `string[]` of numeric state values | Added in 1.9.0; supersedes `incidentState`. Migrated from the old single-string key on first read; falls back to `['1']` if neither key is valid. |
| `incidentState` | local | legacy numeric string (read-only) | Superseded by `incidentStates` in 1.9.0. Migrated on first read; never rewritten by the extension after migration. |
| `pageRefreshMinutes` | local | integer `0..1440` | Missing/invalid value defaults to `0` (disabled). |
| `refreshActive` | local | boolean | Added in 1.9.0. `true` = monitoring running; `false` = stopped. Absent on legacy installs: inferred from `pageRefreshMinutes > 0`. |
| `alarmHistory` | local | newest-first ticket records | Missing value defaults to `[]`; retains at most 500 records. Version 1.5.0 records may include `descriptionTruncated`. Non-object entries are skipped by the popup (1.8.3). |
| `alarm`, `acked`, `status` | session | runtime alarm, acknowledgement, and health state | Cleared with Chrome; no migrations. |

### Migration history to date

No database migrations have been performed or are required (confirmed again for 1.8.1 through 1.8.3: no schema change). Settings were introduced as optional Chrome storage keys and are backward-compatible through default values:

- `incidentState` added in 1.2.0.
- `alarmHistory` added in 1.3.0.
- `pageRefreshMinutes` added in 1.4.0.
- `descriptionTruncated` added in 1.5.0; older history is still readable.
- `serviceNowBase` added in 1.7.0; version 1.8.0 removes the preset instance. Missing or invalid values are unconfigured until the user applies an HTTPS URL.
- 1.8.4 changed no stored data; it only stopped recreating the browser-managed `sn_refresh` alarm on every worker start.
- 1.8.3 added read-time sanitising of `companies`, `groups`, and `alarmHistory`; no keys, types, or defaults changed and no stored data is modified.
- 1.9.0: `incidentStates` (array) replaces `incidentState` (single string). On first read the old key's value is migrated to the new array key automatically; the old key is left in storage but never written again. `refreshActive` (boolean) added; absent on existing installs—legacy behavior (infer from `pageRefreshMinutes > 0`) is preserved until the user interacts with the toggle.
- 1.9.1 changed no stored data (no keys, types, or defaults); it only replaced the extension icons and added generated store assets. No migration.
- 1.9.2 changed no stored data; the popup footer now reads its version from the manifest. No migration.
- 1.9.3 changed no stored data; Firefox manifest only (data-collection declaration, minimum Firefox version). No migration.
- 1.9.4 changed no stored data; `background.js` only reads the Chromium offscreen API through a local variable. No migration.
- 1.10.0: no key was added, removed, or retyped. (a) `groups`: a missing value now means all groups instead of the old built-in default group; an explicit saved list (including an empty one) is unchanged, so only installs that never edited the group list change behaviour. (b) `serviceNowBase`: a stored value whose host does not end in `.service-now.com` is now treated as invalid (unconfigured); the value is not deleted or rewritten.
- 1.10.1 changed no stored data; `showAlarmNotification` only falls back to basic notification fields when the browser rejects Chromium-only options. No migration.
- 1.10.2 changed no stored data; `incidentStates` is read exactly as before. Only the ServiceNow query built from it changed, so every saved state now matches. No migration.
- 1.10.3 changed no stored data and added no keys. Read-time sanitising of `companies` and `groups` now also ignores any entry containing `^` (a ServiceNow query separator); such entries are not deleted or rewritten. No migration.



## Security model and controls

- No ServiceNow host is bundled as a required host permission. The only optional host access is `https://*.service-now.com/*` (1.10.0; previously `https://*/*`), and `normalizeServiceNowBase` rejects any other host. A user must choose **Edit URL** and explicitly approve the configured HTTPS host at runtime.
- Chrome/Edge use the offscreen document API for audio; Firefox uses the included background-page audio fallback because it does not use the Chromium offscreen-document permission.
- Requests execute in the signed-in ServiceNow page context and use existing session cookies/token; credentials are never saved by the extension.
- `chrome.storage.local` and `chrome.storage.session` are set to `TRUSTED_CONTEXTS`, so content scripts cannot access them.
- DOM output uses `textContent`; stored ServiceNow values are never inserted as HTML. Tests forbid `innerHTML`, `eval`, and similar sinks.
- The refresh alarm is only recreated when missing or when its interval changed; recreating it on every service-worker start (about once a minute) would keep postponing it forever.
- A discarded/unloaded ServiceNow tab is reloaded before polling, and script injection is bounded by a 30-second timeout so the serial queue cannot stall.
- Tab matching after a refresh uses exact origin comparison (`isServiceNowUrl`), not a string prefix.
- Stored lists and history are sanitised on read so a corrupted value cannot stop polling or break the popup.
- There are no content scripts, no `externally_connectable`, and no custom content-security-policy; tests enforce this. Runtime messages are accepted only from this extension.
- State and refresh values are strictly validated before they are used in ServiceNow queries or schedules.
- Alarm history is size-bounded, and history errors are isolated so they cannot prevent alarm playback.
- No external webhooks, email delivery, analytics, or remote-code execution are implemented.
- Exported CSV cells that start with a formula character are made literal text (`csvCell`, SEC-01); filter values may not contain `^` (`onlyStrings`, SEC-02); incident numbers are URL-encoded in the Open-in-ServiceNow link (SEC-03); runtime message actions are looked up as own keys only (SEC-04). All have regression tests.
- Open security items (1.10.3 assessment): SEC-05 (the injected request runs in the page's JavaScript world), SEC-06 (`tabs` permission may be removable; needs testing in all three browsers), SEC-07 (ticket data is held unencrypted in the browser profile and shown in notifications by design), SEC-08 (no minimum interval between page-load-triggered polls), SEC-09 (no CI/SAST pipeline, no dependency lockfile). Details and severities are in `RELEASE_NOTES.md` 1.10.3.

## Known limitations and operating guidance

- A ServiceNow tab must remain open and logged in.
- Polls query only the 200 newest incidents in the configured state.
- A full page refresh can discard unsaved edits. Use one dedicated monitoring tab and a separate work tab; 30 minutes is the recommended refresh setting.
- Local history may contain sensitive ticket information. Operators must clear history according to their organization's data-retention policy.
- Chrome alarms are best effort and can be delayed by browser or device power-saving behavior.
- Browsers may freeze or discard background tabs (Memory Saver / sleeping tabs). The extension reloads a discarded ServiceNow tab, but exempting the ServiceNow site from tab sleeping or pinning the tab is the most reliable setup.

## Testing and release checklist

Before every release:

1. Run `npm run verify` and `npm run package`.
2. Manually load/reload the Chromium build in Chrome or Edge and the Firefox build as a temporary add-on.
3. Verify **Test alarm**, **Acknowledge**, **Check now**, company/group/state filters, history display and clearing, invalid refresh input, configured page refresh, and health behavior with a logged-in test tab.
4. Confirm no unwanted host permissions or external scripts were added.
5. Review the size and sensitivity of newly persisted data.
6. Update both source manifests, `package.json`, `README.md`, this plan, and `RELEASE_NOTES.md` together. `npm test` fails if the README/plan/release-notes versions or package file names drift from `package.json`.

## Future-change documentation rule

Every future feature, modification, removal, security finding, vulnerability, data-schema change, configuration change, or migration must update:

- both source browser manifests and `package.json` version when a release is made,
- `README.md` user-facing behavior and configuration,
- `plan.md` architecture, storage schema, migration history, security controls, and tests,
- `RELEASE_NOTES.md` version-wise changes, database/migration status, assessment findings, and fixes,
- tests when behavior or a security contract changes,
- the publishing guide and screenshots for every release, with refreshed content whenever the store listing or visible interface changes,
- `publishing/PUBLISHING_ASSETS.md` whenever marketplace assets or their review process changes.
