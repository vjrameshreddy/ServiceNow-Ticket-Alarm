# Release Notes

## Versioning strategy

This project uses **Semantic Versioning**:

- **MAJOR**: breaking configuration, storage, browser-support, or user-workflow changes.
- **MINOR**: backward-compatible features or material improvements.
- **PATCH**: backward-compatible fixes, security hardening, and documentation/test-only corrections.

Both source browser manifest versions and the `package.json` version must always match.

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
- - Added an explicit runtime browser-permission request whenever the user saves a new HTTPS ServiceNow origin.
- Polling, page refresh, health-tab opening, status display, and immediate post-refresh polling now use the saved instance.

### Security findings, vulnerabilities, and fixes

| Finding | Severity | Fix | Verification |
| --- | --- | --- | --- |
| The fixed ServiceNow host prevented use with other authorized instances. Broad static host access would solve this but unnecessarily expand permissions. | Medium | Added a strictly validated HTTPS base URL and an explicit user-approved optional-host permission request. No ServiceNow host is preset. | Contract tests verify URL validation, permission request, optional-host declaration, and configured-origin targeting. |

### Database updates and migrations

- No database exists and no database migrations were performed.
- Added optional local storage key `serviceNowBase`. Missing or invalid values fall back to the original ServiceNow instance, so no destructive migration is needed.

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

Static review of the Chromium and Firefox Manifest V3 configurations, shared background/popup/audio source, storage behavior, build/package scripts, and dependency footprint as of version 1.7.0. No live penetration test or authenticated ServiceNow API test was performed.

### Current assessment

| Area | Status | Notes |
| --- | --- | --- |
| Permissions and network scope | Pass | Host permission is restricted to the single approved ServiceNow instance. |
| Credentials and authentication | Pass | Uses the existing ServiceNow session; no password/token persistence is implemented. |
| Injection / UI rendering | Pass | Popup uses `textContent` for ServiceNow-provided values. |
| Local data exposure | Mitigated | History is local and restricted to trusted extension contexts, but it remains sensitive data in the Chrome profile. |
| Storage availability | Mitigated | History has entry/description limits and cannot stop the alarm when a write fails. |
| Page refresh | Residual operational risk | Reload can discard unsaved work; dedicated monitoring tab and warning are required mitigations. |
| Dependency risk | Pass | No third-party package or runtime dependency is used. |
| Email/webhook exfiltration | Not present | No outbound integration beyond the approved ServiceNow endpoint exists in 1.6.0. |

### Residual risks

1. The local browser profile may be accessible to other users or malware on the same device; history should be treated as sensitive.
2. ServiceNow session expiry, API authorization, computer sleep, or Chrome scheduling delays can interrupt monitoring.
3. Only the 200 newest incidents in the selected state are retrieved per poll.
4. A future email/webhook implementation must use a reviewed authentication model, narrowly scoped permissions, explicit data-minimization rules, and updated security documentation before release.
