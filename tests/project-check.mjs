import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (file) => readFileSync(join(root, file), 'utf8');
const chromiumManifest = JSON.parse(read('src/extension/manifests/chromium.json'));
const firefoxManifest = JSON.parse(read('src/extension/manifests/firefox.json'));
const pkg = JSON.parse(read('package.json'));
const background = read('src/extension/common/background.js');
const popup = read('src/extension/common/popup.js');
const popupHtml = read('src/extension/common/popup.html');
const readme = read('README.md');
const releaseNotes = read('RELEASE_NOTES.md');
const plan = read('plan.md');

for (const manifest of [chromiumManifest, firefoxManifest]) {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/, 'Manifest version must use SemVer.');
  assert.equal(manifest.version, pkg.version, 'Every manifest version must match package.json.');
  assert.equal(manifest.manifest_version, 3, 'This project requires Manifest V3.');
  assert.equal(manifest.action.default_popup, 'popup.html', 'The expected popup must remain configured.');
  assert(!('host_permissions' in manifest), 'No ServiceNow URL may be hardcoded in the package manifest.');
  assert.deepEqual(manifest.optional_host_permissions, ['https://*/*'], 'ServiceNow hosts must require an explicit HTTPS runtime permission grant.');
  for (const permission of ['alarms', 'notifications', 'scripting', 'storage', 'tabs']) {
    assert(manifest.permissions.includes(permission), `Missing required permission: ${permission}`);
  }
}
assert.equal(chromiumManifest.background.service_worker, 'background.js', 'Chromium must use the MV3 service worker.');
assert(chromiumManifest.permissions.includes('offscreen'), 'Chromium requires the offscreen audio permission.');
assert.deepEqual(firefoxManifest.background.scripts, ['audio.js', 'background.js'], 'Firefox must use the background-page audio fallback.');
assert(!firefoxManifest.permissions.includes('offscreen'), 'Firefox package must not request Chromium-only offscreen permission.');
assert(firefoxManifest.browser_specific_settings?.gecko?.id, 'Firefox requires a Gecko application id.');

for (const file of [
  'src/extension/common/background.js', 'src/extension/common/audio.js', 'src/extension/common/popup.html',
  'src/extension/common/popup.js', 'src/extension/common/offscreen.html', 'src/extension/common/offscreen.js',
  'src/extension/manifests/chromium.json', 'src/extension/manifests/firefox.json',
  'scripts/build.mjs', 'scripts/package.ps1', 'scripts/create_publishing_guide.py', 'README.md', 'RELEASE_NOTES.md', 'plan.md',
  'publishing/PUBLISHING_ASSETS.md', 'publishing/ServiceNow-Ticket-Alarm-Store-Submission-Package.docx',
  'publishing/ServiceNow-Ticket-Alarm-Store-Submission-Package.pdf',
  'publishing/assets/01-configure-instance.png', 'publishing/assets/02-monitoring-status.png', 'publishing/assets/03-alert-history.png'
]) {
  assert(existsSync(join(root, file)), `Required project file is missing: ${file}`);
}
assert.match(background, /MAX_HISTORY_ITEMS = 500/, 'Alarm history retention must remain bounded.');
assert.match(background, /MAX_HISTORY_DESCRIPTION_CHARS = 4000/, 'Stored descriptions must remain size-bounded.');
assert.match(background, /could not save triggered-ticket history/, 'History failures must not stop the alarm path.');
assert.match(background, /setAccessLevel\(\{ accessLevel: 'TRUSTED_CONTEXTS' \}\)/, 'Extension storage must be restricted to trusted contexts.');
assert.match(background, /supportsOffscreenAudio/, 'Cross-browser audio capability detection must remain present.');
assert.match(background, /fallbackAudio/, 'Firefox-compatible background-page audio fallback must remain present.');
assert.match(background, /REFRESH_ALARM/, 'Configurable page refresh scheduling must remain present.');
assert.doesNotMatch(background, /secsupportprd\.service-now\.com/, 'The prior ServiceNow URL must not remain in source.');
assert.match(background, /normalizeServiceNowBase/, 'The ServiceNow URL must be validated before use.');
assert.match(popup, /Click Edit URL/, 'A missing URL must require explicit user configuration.');
assert.match(background, /serviceNowBase\}\/\*/, 'Ticket requests must target the configured ServiceNow origin.');
assert.match(popup, /chrome\.permissions\.request/, 'A new ServiceNow origin must be approved through a browser permission prompt.');
assert.match(popupHtml, /id="serviceNowUrlInput"/, 'The popup must expose the configurable ServiceNow URL field.');
assert.match(background, /incident_state=\$\{encodeURIComponent\(incidentState\)\}/, 'Incident-state queries must use the configured state safely.');
assert.match(popupHtml, /id="refreshCountdown"/, 'The refresh countdown must be available in the popup.');
assert.match(popup, /chrome\.alarms\.get\(REFRESH_ALARM\)/, 'Countdown must use Chrome alarm scheduling rather than a background timer.');
assert.match(popup, /descriptionTruncated/, 'The popup must disclose a truncated stored description.');
assert.match(readme, /## Browser support and packages/, 'README must document browser packages.');
assert.match(readme, /## Security and data handling/, 'README must document security and data handling.');
assert.match(releaseNotes, /## Security & Vulnerability Assessment — Summary/, 'Release notes must contain the security assessment summary.');
assert.match(plan, /## Data storage and migrations/, 'The project plan must document storage and migrations.');
assert.match(readme, /## Publishing assets/, 'README must document publishing assets.');
assert.match(read('publishing/PUBLISHING_ASSETS.md'), /Mandatory update rule/, 'Marketplace assets must have a mandatory update policy.');

for (const target of ['chromium', 'firefox']) {
  const distManifest = JSON.parse(read(`dist/${target}/manifest.json`));
  assert.equal(distManifest.version, pkg.version, `${target} build artifact version mismatch.`);
  assert(existsSync(join(root, 'dist', target, 'background.js')), `${target} build lacks background.js.`);
  assert(existsSync(join(root, 'dist', target, 'popup.html')), `${target} build lacks popup.html.`);
}

console.log(`Project contract checks passed for v${pkg.version}.`);
