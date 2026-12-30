# Marketplace Publishing Assets

## Canonical assets

The files in this folder are the canonical, privacy-safe marketplace submission assets for ServiceNow Ticket Alarm. Keep them with every release and use them for Microsoft Edge Add-ons and Firefox Add-ons submissions unless a newer reviewed set replaces them. Listings are intended to be publicly searchable on the free paths only; Chrome Web Store is out of scope due to its paid developer registration.

| Asset | Purpose | Status |
| --- | --- | --- |
| `ServiceNow-Ticket-Alarm-Store-Submission-Package.docx` | Editable store-submission guide | Canonical document |
| `ServiceNow-Ticket-Alarm-Store-Submission-Package.pdf` | Shareable/reviewable store-submission guide | Canonical PDF |
| `privacy-policy/index.html` | Full privacy policy: data access, local storage, notifications, permissions, retention, and sharing (covers 1.10.2) | Draft only; public support email and hosted URL pending |
| `privacy-policy/privacy.html` | Short public privacy policy for Edge, Chrome and Firefox listings; identical to `privacy.html` in the repository root (keep both identical; covers 1.10.2) | Current |
| `assets/01-configure-instance.png` | Instance configuration screenshot | Marketplace screenshot |
| `assets/02-monitoring-status.png` | Monitoring and refresh screenshot | Marketplace screenshot |
| `assets/03-alert-history.png` | Alarm acknowledgement and history screenshot | Marketplace screenshot |

## Mandatory update rule

For **every release or user-visible change**:

1. Update `README.md`, `plan.md`, and `RELEASE_NOTES.md`.
2. Run `npm run generate-publishing-guide` to regenerate the DOCX and PNG screenshot set using the current version.
3. Re-export the PDF from the regenerated DOCX.
4. Visually review the document and each screenshot.
5. If the popup UI, feature flow, permissions, data handling, browser support, name, or store listing changes, update the affected screenshot(s), listing copy, and all privacy-policy pages (`privacy-policy/index.html`, `privacy.html`, `privacy-policy/privacy.html`) before publishing.
6. Never replace marketplace screenshots with images containing a real ServiceNow URL, ticket, company, description, personal data, or other sensitive information.
7. Record the asset/document update in `RELEASE_NOTES.md`.

## Per-store icons and screenshots

`publishing/store-assets/` holds ready-to-upload sets for each store. They are generated, so do not edit them by hand.

| Store | Icon | Promo tiles | Screenshots |
| --- | --- | --- | --- |
| Chrome Web Store (`chrome/`) | `store-icon-128.png` (128x128; 96x96 artwork + 16px transparent padding) | `small-promo-tile-440x280.png`, `marquee-promo-tile-1400x560.png` (optional) | `01`-`03` PNG, 1280x800, 24-bit |
| Microsoft Edge Add-ons (`edge/`) | `store-logo-300.png` (300x300) | `small-promo-tile-440x280.png`, `large-promo-tile-1400x560.png` (optional) | `01`-`03` PNG, 1280x800, 24-bit |
| Firefox Add-ons (`firefox/`) | `icon-128.png`, `icon-64.png` (AMO takes the listing icon from the package manifest) | none required | `01`-`03` PNG, 1280x800, 24-bit |

All icons come from one source logo, `publishing/brand/snow-alerts-logo.png`. The script crops it to its circle (transparent outside) and also writes the in-package extension icons (`src/extension/common/icons/{light,dark}/icon{16,32,48,128,256}.png`). The logo is a colour mark, so `light` and `dark` hold identical files. To change the logo, replace the source file and re-run the script, then `npm run build`.

```powershell
npm run generate-publishing-guide   # writes publishing/assets/*.png (screenshots)
npm run generate-store-assets       # extension icons, store icons, promo tiles, per-store screenshot copies
npm run build                       # copies the new extension icons into dist/
```

Run the commands in that order. Both Python scripts need Pillow; the first also needs python-docx.

## Regeneration

```powershell
npm run generate-publishing-guide
```

The generator uses generic sample values and reads the current extension version from `package.json`. After generation, export the matching PDF and inspect it before submission.
