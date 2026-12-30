# ServiceNow Ticket Alarm

A cross-browser Manifest V3 extension that watches a signed-in ServiceNow tab and raises a persistent alarm for incidents matching company, assignment-group, and incident-state filters.

**Current version:** 1.10.3. See [RELEASE_NOTES.md](RELEASE_NOTES.md) for version history, assessment findings, and fixes.

## Browser support and packages

| Browser | Support | Package / build directory | Audio approach |
| --- | --- | --- | --- |
| Google Chrome | Supported | `release/ServiceNow-Ticket-Alarm-1.10.3-chrome-edge.zip` / `dist/chromium` | Manifest V3 offscreen document |
| Microsoft Edge | Supported | Use the same Chromium package / `dist/chromium` | Manifest V3 offscreen document |
| Mozilla Firefox | Supported with the included compatibility build | `release/ServiceNow-Ticket-Alarm-1.10.3-firefox.xpi` / `dist/firefox` | Persistent background-page audio fallback |

### Install a development build

- **Chrome / Edge:** run `npm run build`, open the browser's extension-management page, enable developer mode, choose **Load unpacked**, then select `dist/chromium`.
- **Firefox:** run `npm run build`, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/firefox/manifest.json`. The included `.xpi` is an unsigned development package; normal Firefox installations require Mozilla signing for persistent installation.

The Chromium ZIP contains the extension files without an enclosing project folder. Extract it before choosing **Load unpacked**. The Firefox XPI is a ZIP-format extension package.

## Project structure

```text
src/extension/
  common/                 Shared extension source: background, popup, audio, icons
  manifests/              Browser-specific manifests
scripts/
  build.mjs               Produces browser-specific unpacked builds
  package.ps1             Produces Chrome/Edge ZIP and Firefox XPI packages
tests/
  project-check.mjs       Dependency-free structural/security regression checks
dist/                     Generated unpacked browser builds (not source of truth)
release/                  Generated distributable packages
README.md                 User and operator documentation
plan.md                   Architecture, storage, security, and maintenance plan
RELEASE_NOTES.md          Version history and security assessment
```

## Build, package, and verify

This project has no third-party runtime dependencies. Use Node.js and PowerShell on Windows:

```powershell
npm run verify
npm run package
```

- `npm run verify` performs script syntax checks, builds both browser directories, and runs structural/security contract tests, documentation/version synchronisation checks, and behavioural tests. `npm test` reads the generated `dist/` output, so build first (`npm run verify` does this in order).
- `npm run package` rebuilds the extension and produces the Chrome/Edge ZIP and Firefox XPI under `release/`.


## Publishing assets

The store-ready submission guide is available at `publishing/ServiceNow-Ticket-Alarm-Store-Submission-Package.docx` and as a PDF in the same folder. It includes product copy, privacy disclosures, store checklist, and generic screenshots. Use the standalone PNG files under `publishing/assets/` for Edge Add-ons and Firefox Add-ons submissions. They are the canonical marketplace screenshot set and contain no private ServiceNow URL or customer data. Do not remove or replace them with live customer data.

Ready-to-upload icons, promo tiles and screenshots for each store are under `publishing/store-assets/{chrome,edge,firefox}/`. They and the extension icons are generated from the single source logo `publishing/brand/snow-alerts-logo.png`; see `publishing/PUBLISHING_ASSETS.md`.

Regenerate the guide and screenshots for every release. Update the affected screenshot(s) whenever the UI, product flow, permissions, data handling, browser support, or store listing changes:

```powershell
npm run generate-publishing-guide
npm run generate-store-assets
```

## How it works

- The background code polls once per minute using the existing logged-in ServiceNow tab. The ServiceNow base URL has no preset value: click **Edit URL**, enter your HTTPS instance origin, then choose **Apply URL**. Applying the URL asks for an explicit browser permission for that origin. It requests incidents in one or more configured numeric `incident_state` values (default `1`, normally New).
- A ticket must match a configured company. If assignment groups are configured, it must also match one of them. Matching is case-insensitive and partial. No group is preset; an empty group list matches all groups.
- A matching unacknowledged ticket starts a looping synthesized siren, shows a sticky notification, and displays the number of active alarms on the extension badge.
- **Acknowledge** stops the alarm and suppresses the same ticket while it remains in the monitored state. A different matching ticket, or a ticket that leaves and later returns to the monitored state, can alert again.
- The popup can refresh the open ServiceNow tab at a configurable interval. When the refresh completes, the extension immediately polls again.
- A newly triggered alarm is recorded in local alarm history with ticket number, short description, stored Description, priority, company, assignment group, incident-state value, and trigger time.

## Configuration

| Setting | Default | Notes |
| --- | --- | --- |
| ServiceNow base URL | Not configured | HTTPS `*.service-now.com` origin only (the manifest's only host access is the optional `https://*.service-now.com/*`). Click **Edit URL** before entering a value; **Apply URL** prompts for access to that specific instance. |
| Companies | None | At least one company is required. Partial, case-insensitive matches are used. |
| Incident states | `1` | One or more numeric state values. Add multiple states to monitor (e.g. `1` for New, `2` for In Progress). |
| Assignment groups | None (all groups) | Add one or more groups to narrow monitoring. An empty list monitors every assignment group. |
| Page refresh | `0` (off) | Use the Start/Stop toggle to enable. Accepts whole minutes from `1` to `1440` when enabled. |
| Alarm history | 500 records maximum | A stored Description is capped at 4,000 characters per record. Searchable; exportable as CSV or JSON. |

### Page refresh best practice

Use a **dedicated ServiceNow tab** for monitoring and set its refresh interval to **30 minutes**. Use a separate tab for normal ticket work. A refresh can discard unsaved form edits, so leave refresh at `0` if you use the monitored tab to edit records. The visible countdown updates only while the popup is open and does not create a background timer or additional ticket polling.

## Privacy policy and marketplace publishing

Two privacy-policy pages are kept in step with the extension (currently covering 1.10.3):

- `publishing/privacy-policy/index.html` is the full policy. It documents access limited to the user-approved ServiceNow instance (`*.service-now.com` only), the incident fields requested, local and session storage, notifications, browser permissions, the Firefox "no data collected" declaration, retention, sharing, and user controls. It is a **draft** because the designated public support email is still pending; it must not be published or submitted to a marketplace until that contact is confirmed and the page is reviewed.
- `privacy.html` (repository root) and its identical copy `publishing/privacy-policy/privacy.html` are the short public page for Edge, Chrome and Firefox listings. Keep the two copies identical.

Update all three whenever data handling, permissions, supported browsers, or stored data change, and set the "version covered" and date.

The repository is configured with a GitHub remote, but the current environment is not authenticated to GitHub, so the page has not been publicly hosted and no final privacy-policy URL is available yet. GitHub Pages on GitHub Free requires a public repository. To avoid exposing the extension source, the recommended free route is a separate public repository containing only this policy page. Once the support email is confirmed and GitHub publishing access is authorized, publish that page and verify the live URL before using it in the Edge or Firefox listings. If GitHub Pages is selected, GitHub may process visitor IP addresses for site security under its own privacy statement. Chrome Web Store remains out of scope.

## Data storage and migrations

This project has **no server database, local database file, schema engine, or database migration scripts**.

It uses browser extension storage instead:

| Storage area | Keys | Lifetime | Migration status |
| --- | --- | --- | --- |
| local extension storage | `serviceNowBase`, `companies`, `groups`, `incidentStates` (replaces `incidentState`), `pageRefreshMinutes`, `refreshActive`, `alarmHistory` | Persists in the local browser profile | `incidentState` → `incidentStates` migration on first read in 1.9.0. `refreshActive` added in 1.9.0; absent = infer from interval. |
| session extension storage | `alarm`, `acked`, `status` | Cleared when the browser closes | No migration required; this is ephemeral runtime state. |

`alarmHistory` entries in version 1.5.0+ can include `descriptionTruncated`. Older entries remain compatible; the popup omits the truncation note if the field is absent. Since 1.8.3, non-string entries in `companies`/`groups` and non-object history entries are ignored when read; stored data is never rewritten by this check. In 1.9.0, `incidentState` (single string) is superseded by `incidentStates` (array); on first read the old key is migrated automatically. `refreshActive` (boolean) is a new key; when absent, the legacy behavior of inferring active state from `pageRefreshMinutes > 0` is preserved.

## Security and data handling

- No ServiceNow host is hardcoded in the package. The user must configure an HTTPS instance origin and approve the corresponding runtime browser permission; the extension does not store ServiceNow credentials.
- Stored ticket history can contain sensitive operational data, including Descriptions. It is held in the local browser extension profile, restricted to trusted extension contexts, and can be cleared from the popup.
- History retention is limited to 500 records and Descriptions are limited to 4,000 characters. A history-write error is logged but never stops the audible alert.
- There are no third-party scripts, analytics, email/webhook integrations, or remote code loaders in this release.
- Automatic page refresh can discard unsaved ServiceNow changes; use the dedicated monitoring tab approach above.
- CSV exports neutralise spreadsheet formulas (a cell starting with `=`, `+`, `-`, `@`, tab or CR gets a leading apostrophe), because ticket text is written by other ServiceNow users. Open exports as text if you need the exact original values.
- Company and assignment-group names cannot contain `^`, which separates conditions in a ServiceNow query; such values are rejected when added and ignored when read.
- The latest full assessment (1.10.3) found no critical or high-severity issues; one Medium (CSV injection) and three Low/Informational findings were fixed, and the remaining potential risks are listed in the Security & Vulnerability Assessment — Summary in [RELEASE_NOTES.md](RELEASE_NOTES.md).

## Limits

- The browser must be running and the computer must not be asleep.
- Browsers can freeze or discard background tabs (Chrome/Edge Memory Saver, sleeping tabs). The extension reloads a discarded ServiceNow tab and keeps monitoring, but for the most reliable results pin the ServiceNow monitoring tab or exempt your ServiceNow site from tab sleeping.
- The normal detection delay is up to one minute; browser scheduling can delay it while the device is heavily constrained.
- A logged-in ServiceNow tab must be available. If the session expires, the extension cannot log in again; after two failed checks it shows an orange **OFF** badge and a health notification.
- The ServiceNow request currently limits a poll to the 200 most recently opened incidents in the selected state. If more than 200 such incidents exist, an older matching ticket may not be observed until it appears within that window.

For architecture, maintenance requirements, known limitations, and future-change rules, see [plan.md](plan.md). Marketplace asset rules are in [publishing/PUBLISHING_ASSETS.md](publishing/PUBLISHING_ASSETS.md).
