# Marketplace Publishing Assets

## Canonical assets

The files in this folder are the canonical, privacy-safe marketplace submission assets for ServiceNow Ticket Alarm. Keep them with every release and use them for Microsoft Edge Add-ons and Firefox Add-ons submissions unless a newer reviewed set replaces them. Listings are intended to be publicly searchable on the free paths only; Chrome Web Store is out of scope due to its paid developer registration.

| Asset | Purpose | Status |
| --- | --- | --- |
| `ServiceNow-Ticket-Alarm-Store-Submission-Package.docx` | Editable store-submission guide | Canonical document |
| `ServiceNow-Ticket-Alarm-Store-Submission-Package.pdf` | Shareable/reviewable store-submission guide | Canonical PDF |
| `privacy-policy/index.html` | Privacy policy covering data access, local storage, retention, and sharing | Draft only; public support email and hosted URL pending |
| `assets/01-configure-instance.png` | Instance configuration screenshot | Marketplace screenshot |
| `assets/02-monitoring-status.png` | Monitoring and refresh screenshot | Marketplace screenshot |
| `assets/03-alert-history.png` | Alarm acknowledgement and history screenshot | Marketplace screenshot |
| `privacy-policy/index.html` | Public privacy policy for marketplace listings | Draft; do not publish until support email and public host are finalized |

## Mandatory update rule

For **every release or user-visible change**:

1. Update `README.md`, `plan.md`, and `RELEASE_NOTES.md`.
2. Run `npm run generate-publishing-guide` to regenerate the DOCX and PNG screenshot set using the current version.
3. Re-export the PDF from the regenerated DOCX.
4. Visually review the document and each screenshot.
5. If the popup UI, feature flow, permissions, data handling, browser support, name, or store listing changes, update the affected screenshot(s) and listing copy before publishing.
6. Never replace marketplace screenshots with images containing a real ServiceNow URL, ticket, company, description, personal data, or other sensitive information.
7. Record the asset/document update in `RELEASE_NOTES.md`.

## Regeneration

```powershell
npm run generate-publishing-guide
```

The generator uses generic sample values and reads the current extension version from `package.json`. After generation, export the matching PDF and inspect it before submission.
