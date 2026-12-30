from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
OUT = ROOT / 'publishing'
ASSETS = OUT / 'assets'
OUT.mkdir(exist_ok=True)
ASSETS.mkdir(exist_ok=True)

FONT = 'C:/Windows/Fonts/segoeui.ttf'
FONT_BOLD = 'C:/Windows/Fonts/segoeuib.ttf'
def font(size, bold=False):
    try: return ImageFont.truetype(FONT_BOLD if bold else FONT, size)
    except OSError: return ImageFont.load_default()

NAVY = '#0f3d5e'; BLUE = '#1777b7'; SKY = '#edf6fc'; TEXT = '#17212b'; MUTED = '#56636f'; RED = '#b3261e'; GREEN = '#146c43'; BORDER = '#c8d3dc'

def rounded(draw, box, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)

def text(draw, xy, value, size=24, color=TEXT, bold=False, anchor=None):
    draw.text(xy, value, font=font(size, bold), fill=color, anchor=anchor)

def popup_base(title, status, status_color='#defbe6'):
    image = Image.new('RGB', (1280, 800), '#f4f7fa')
    draw = ImageDraw.Draw(image)
    # Header band
    draw.rectangle((0, 0, 1280, 106), fill=NAVY)
    text(draw, (58, 54), 'ServiceNow Ticket Alarm', 33, 'white', True, 'lm')
    text(draw, (1220, 54), 'Store preview', 18, '#d4e8f5', False, 'rm')
    # Extension popup
    x, y, w = 390, 142, 500
    rounded(draw, (x, y, x+w, 754), 18, 'white', BORDER, 2)
    text(draw, (x+28, y+30), title, 24, TEXT, True)
    rounded(draw, (x+28, y+72, x+w-28, y+130), 8, status_color)
    text(draw, (x+42, y+101), status, 14, TEXT)
    return image, draw, x, y, w

def field(draw, x, y, w, label, value, button=None, enabled=True):
    text(draw, (x, y), label, 14, MUTED)
    fill = 'white' if enabled else '#f2f4f6'
    rounded(draw, (x, y+22, x+w-110 if button else x+w, y+62), 6, fill, BORDER)
    text(draw, (x+12, y+42), value, 14, '#64717e' if not enabled else TEXT)
    if button:
        rounded(draw, (x+w-98, y+22, x+w, y+62), 6, BLUE)
        text(draw, (x+w-49, y+42), button, 13, 'white', True, 'mm')

def save(img, filename):
    img.save(ASSETS / filename, quality=95)

def make_setup():
    img, draw, x, y, w = popup_base('Ticket alarm', 'Click Edit URL to configure ServiceNow monitoring.', '#f2f4f6')
    field(draw, x+28, y+156, w-56, 'ServiceNow base URL (HTTPS only)', 'https://your-instance.service-now.com', 'Edit URL', False)
    text(draw, (x+28, y+240), 'Click Edit URL before entering or changing an instance.', 12, MUTED)
    field(draw, x+28, y+278, w-56, 'Companies to watch', 'Example Company', 'Add')
    field(draw, x+28, y+370, w-56, 'Incident state value to monitor', '1', 'Save')
    text(draw, (x+28, y+452), 'Assignment groups (empty list = all groups)', 14, MUTED)
    rounded(draw, (x+28, y+476, x+w-28, y+516), 6, '#edf6fc', BORDER)
    text(draw, (x+42, y+496), 'Example Group', 13, TEXT)
    text(draw, (x+w-44, y+496), '×', 19, RED, True, 'mm')
    text(draw, (640, 775), 'Configure your instance first. Access is requested only after Apply URL.', 16, NAVY, True, 'mm')
    save(img, '01-configure-instance.png')

def make_monitoring():
    img, draw, x, y, w = popup_base('Ticket alarm', 'Monitoring OK. 3 in state 1; 1 matches filters.', '#defbe6')
    field(draw, x+28, y+156, w-56, 'ServiceNow base URL (HTTPS only)', 'https://your-instance.service-now.com', 'Edit URL', False)
    field(draw, x+28, y+248, w-56, 'Refresh the ServiceNow tab every N minutes', '30', 'Save')
    text(draw, (x+28, y+326), 'Next ServiceNow page refresh in 29:42.', 13, GREEN, True)
    text(draw, (x+28, y+370), 'Best practice: use a dedicated monitoring tab and a 30 minute refresh.', 12, MUTED)
    text(draw, (640, 775), 'Monitoring view with current status and refresh countdown.', 16, NAVY, True, 'mm')
    save(img, '02-monitoring-status.png')

def make_alert():
    img, draw, x, y, w = popup_base('Ticket alarm', 'Monitoring OK. 1 ticket matches your filters.', '#defbe6')
    rounded(draw, (x+28, y+154, x+w-28, y+268), 8, RED)
    text(draw, (x+44, y+180), 'Matching ticket: INC0001234', 17, 'white', True)
    text(draw, (x+44, y+208), 'Example service interruption', 14, 'white')
    rounded(draw, (x+44, y+232, x+w-44, y+258), 5, 'white')
    text(draw, (x+w/2, y+245), 'ACKNOWLEDGE', 12, RED, True, 'mm')
    text(draw, (x+28, y+292), 'Triggered-ticket history (stored on this computer)', 14, MUTED)
    rounded(draw, (x+28, y+318, x+w-28, y+424), 7, '#f4f7fa', BORDER)
    text(draw, (x+42, y+344), 'INC0001234 - Example service interruption', 14, TEXT, True)
    text(draw, (x+42, y+371), 'Triggered: 10:32 AM | State: 1 | Company: Example Company', 11, MUTED)
    text(draw, (x+42, y+398), 'Example ticket description retained in local alarm history.', 12, TEXT)
    text(draw, (640, 775), 'Alert and local-history view. Generic example values only.', 16, NAVY, True, 'mm')
    save(img, '03-alert-history.png')

make_setup(); make_monitoring(); make_alert()

# Build Word submission guide
doc = Document()
section = doc.sections[0]
section.top_margin = Inches(0.6); section.bottom_margin = Inches(0.6)
section.left_margin = Inches(0.7); section.right_margin = Inches(0.7)
styles = doc.styles
styles['Normal'].font.name = 'Aptos'; styles['Normal']._element.rPr.rFonts.set(qn('w:eastAsia'), 'Aptos'); styles['Normal'].font.size = Pt(10)
styles['Title'].font.name = 'Aptos Display'; styles['Title'].font.size = Pt(28); styles['Title'].font.bold = True; styles['Title'].font.color.rgb = RGBColor(15, 61, 94)
for name in ['Heading 1','Heading 2']:
    styles[name].font.name = 'Aptos Display'; styles[name].font.color.rgb = RGBColor(15, 61, 94)

# Header
header = section.header.paragraphs[0]
header.text = 'ServiceNow Ticket Alarm | Store Submission Package'
header.style = styles['Normal']; header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
for r in header.runs: r.font.size = Pt(8); r.font.color.rgb = RGBColor(86,99,111)
footer = section.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
footer.add_run(f'Prepared for Edge Add-ons and Firefox Add-ons public listing | Version {VERSION}')
for r in footer.runs: r.font.size = Pt(8); r.font.color.rgb = RGBColor(86,99,111)

def shade(cell, color):
    tcPr = cell._tc.get_or_add_tcPr(); shd = OxmlElement('w:shd'); shd.set(qn('w:fill'), color); tcPr.append(shd)

def add_bullets(items):
    for item in items:
        p=doc.add_paragraph(style='List Bullet'); p.add_run(item)

def image_with_caption(path, caption):
    doc.add_picture(str(path), width=Inches(6.6))
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    r=p.add_run(caption); r.italic=True; r.font.size=Pt(9); r.font.color.rgb=RGBColor(86,99,111)

title = doc.add_paragraph(style='Title'); title.add_run('ServiceNow Ticket Alarm Store Submission Package')
p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.LEFT
r=p.add_run('Public listing material for Microsoft Edge Add-ons and Firefox Add-ons'); r.font.size=Pt(14); r.font.color.rgb=RGBColor(23,119,183)
doc.add_paragraph('This document contains the product description, publication checklist, and generic screenshots intended for the extension-store submission. The screenshots use example values only and do not show an actual ServiceNow instance, company, ticket, or user data.')

# Summary table
doc.add_heading('Submission summary', level=1)
table=doc.add_table(rows=1, cols=2); table.alignment=WD_TABLE_ALIGNMENT.CENTER; table.style='Table Grid'
for c, text_value in zip(table.rows[0].cells, ['Item','Submission value']):
    c.text=text_value; shade(c,'0F3D5E')
    for r in c.paragraphs[0].runs: r.font.bold=True; r.font.color.rgb=RGBColor(255,255,255)
for a,b in [
 ('Product name','ServiceNow Ticket Alarm'),
 ('Current extension version', VERSION),
 ('Target stores','Microsoft Edge Add-ons and Firefox Add-ons'),
 ('Visibility','Publicly searchable, subject to each store approval'),
 ('Publisher type','Individual developer'),
 ('Chrome Web Store','Not included because paid registration is excluded'),
 ('Public support email','Pending developer confirmation'),
 ('Privacy policy','Draft prepared; public URL pending support contact and hosting'),
 ('Primary function','Monitors configured ServiceNow incidents and raises a persistent alarm until acknowledged'),
 ('ServiceNow URL','User-configured HTTPS instance on service-now.com; no URL is bundled in the package'),
 ('Host access','Optional, limited to https://*.service-now.com/*; granted only for the single instance the user approves'),
]:
    row=table.add_row().cells; row[0].text=a; row[1].text=b
    for c in row: c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER

# Listing copy
doc.add_heading('Store listing copy', level=1)
doc.add_heading('Short description', level=2)
doc.add_paragraph('Monitor selected ServiceNow incidents and receive a persistent browser alarm until the ticket is acknowledged.')
doc.add_heading('Full description', level=2)
doc.add_paragraph('ServiceNow Ticket Alarm helps support teams notice matching incidents without continuously watching a ServiceNow queue. Configure your own HTTPS ServiceNow instance, companies, assignment groups, and incident state. When a matching ticket is found, the extension shows a persistent notification, plays an alarm, and records the alert locally for review.')
add_bullets([
    'Configure the ServiceNow instance URL directly in the extension. No instance URL is preconfigured or bundled.',
    'Filter incidents by company, assignment group, and numeric incident state.',
    'Use a persistent siren, notification, and badge count for matching tickets.',
    'Acknowledge alarms to stop sound and avoid repeat alerts for the same active ticket.',
    'Optionally refresh a dedicated ServiceNow monitoring tab at a selected interval.',
    'Review and clear locally stored alarm history from the extension popup.',
])

doc.add_heading('Permissions and privacy disclosure', level=1)
doc.add_paragraph('The extension requests access to a ServiceNow HTTPS origin (a *.service-now.com host; no other sites can be requested) only after the user configures and approves that origin. It uses the user\'s existing signed-in ServiceNow browser session and does not store ServiceNow passwords. It stores configuration and triggered-ticket history locally in the browser profile. Stored history can include ticket number, short description, a bounded Description, priority, company, assignment group, incident state, and trigger time. No analytics, advertising, remote code, email, or webhook integration is included in this version.')
doc.add_paragraph('The canonical privacy-policy draft is publishing/privacy-policy/index.html (a short public version is privacy.html). It explains the user-approved ServiceNow origin (limited to *.service-now.com), the incident fields requested, local and session storage, notifications, browser permissions, bounded retention, sharing practices, and user controls. The designated public support email is still pending, so the policy is marked draft and must not be published or submitted until that email is confirmed and the page is reviewed.')
doc.add_paragraph('After contact details are finalized, deploy the page to an authorized public static host, verify the live URL, then enter that URL in both store listings. Current host authentication is unavailable, so no public URL is claimed.')

# Screenshots
doc.add_heading('Store screenshots', level=1)
doc.add_paragraph('Use the standalone PNG files in the publishing assets folder for the store submission. These images show the current user interface with generic example data and no private instance information.')
image_with_caption(ASSETS/'01-configure-instance.png', 'Screenshot 1. Configure a ServiceNow HTTPS instance through the Edit URL workflow.')
image_with_caption(ASSETS/'02-monitoring-status.png', 'Screenshot 2. Monitoring status and the optional dedicated-tab refresh countdown.')
image_with_caption(ASSETS/'03-alert-history.png', 'Screenshot 3. Alarm acknowledgement and locally stored triggered-ticket history.')

# Checklist
doc.add_heading('Publication checklist', level=1)
add_bullets([
    'Upload the current browser-specific package from the release folder.',
    'Use the product name, short description, and full description from this document.',
    'Upload the three screenshot PNG files from the publishing assets folder.',
    'Set visibility to publicly searchable where permitted by the free publishing path.',
    'Confirm the designated public support email, replace the draft placeholder, and review the privacy policy.',
    'Publish the approved policy to a public static host and verify its URL before submitting for review.',
    'Review store-generated permission disclosures and confirm they match this document.',
    'Use a generic screenshot set only; do not upload screenshots containing a private ServiceNow URL, ticket description, company, or personal data.',
])

doc.add_heading('Package references', level=1)
doc.add_paragraph(f'Chrome and Edge package: release/ServiceNow-Ticket-Alarm-{VERSION}-chrome-edge.zip')
doc.add_paragraph(f'Firefox package: release/ServiceNow-Ticket-Alarm-{VERSION}-firefox.xpi')
doc.add_paragraph('Source of truth: README.md, plan.md, RELEASE_NOTES.md, and the current source manifests.')

docx_path=OUT/'ServiceNow-Ticket-Alarm-Store-Submission-Package.docx'
doc.save(docx_path)
print(docx_path)
