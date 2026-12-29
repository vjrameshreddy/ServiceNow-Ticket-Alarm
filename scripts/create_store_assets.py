"""Build the extension icons plus per-store listing icons, promo tiles and screenshots.

Source logo: publishing/brand/snow-alerts-logo.png (blue circle on an opaque white square).
Run create_publishing_guide.py first (it writes the 1280x800 screenshots); this script reuses them.
Outputs:
  src/extension/common/icons/{light,dark}/icon{16,32,48,128,256}.png
  publishing/store-assets/{chrome,edge,firefox}/
"""
from pathlib import Path
import shutil
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
LOGO = ROOT / 'publishing/brand/snow-alerts-logo.png'
ICON_DIR = ROOT / 'src/extension/common/icons'
SCREENSHOTS = sorted((ROOT / 'publishing/assets').glob('0*.png'))
OUT = ROOT / 'publishing/store-assets'

NAVY = '#0f3d5e'; MUTED = '#56636f'; BG = '#f4f7fa'; LOGO_BLUE = '#1f5f98'
FONT_BOLD = 'C:/Windows/Fonts/segoeuib.ttf'
FONT = 'C:/Windows/Fonts/segoeui.ttf'

def font(size, bold=False):
    try: return ImageFont.truetype(FONT_BOLD if bold else FONT, size)
    except OSError: return ImageFont.load_default()

def circle_master():
    """Crop the logo to its blue circle and make everything outside it transparent."""
    src = Image.open(LOGO).convert('RGB')
    px = src.load()
    xs = []; ys = []
    for y in range(src.height):
        for x in range(src.width):
            r, g, b = px[x, y]
            if b > r + 40:  # blue circle body (the white background and bell are not blue)
                xs.append(x); ys.append(y)
    cx = (min(xs) + max(xs) + 1) / 2; cy = (min(ys) + max(ys) + 1) / 2
    radius = (max(xs) - min(xs) + 1 + max(ys) - min(ys) + 1) / 4
    side = int(round(radius * 2))
    left = int(round(cx - side / 2)); top = int(round(cy - side / 2))
    crop = src.crop((left, top, left + side, top + side)).convert('RGBA')
    ss = 4
    mask = Image.new('L', (side * ss, side * ss), 0)
    inset = 2 * ss  # drop the anti-aliased white fringe
    ImageDraw.Draw(mask).ellipse((inset, inset, side * ss - 1 - inset, side * ss - 1 - inset), fill=255)
    crop.putalpha(mask.resize((side, side), Image.LANCZOS))
    return crop

MASTER = circle_master()

def logo(size, padding=0):
    """Logo at size x size on a transparent canvas, with `padding` px of transparent margin per side."""
    art = MASTER.resize((size - 2 * padding, size - 2 * padding), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(art, (padding, padding))
    return canvas

def promo(width, height):
    img = Image.new('RGB', (width, height), BG)
    d = ImageDraw.Draw(img)
    d.rectangle((0, height - max(6, height // 40), width, height), fill=LOGO_BLUE)
    icon_size = int(height * 0.50)
    icon = logo(icon_size)
    cx = width // 2
    img.paste(icon, (cx - icon_size // 2, int(height * 0.10)), icon)
    d.text((cx, int(height * 0.75)), 'ServiceNow Ticket Alarm', font=font(max(14, height // 11), True), fill=NAVY, anchor='mm')
    d.text((cx, int(height * 0.88)), 'Persistent alarm for matching incidents', font=font(max(11, height // 17)), fill=MUTED, anchor='mm')
    return img

def put_screenshots(folder):
    for shot in SCREENSHOTS:
        # 24-bit RGB PNG, 1280x800: accepted by Chrome, Edge and Firefox listings
        Image.open(shot).convert('RGB').save(folder / shot.name)

# Extension (toolbar/notification/manifest) icons. The logo is colour, so light and dark share it.
for theme in ('light', 'dark'):
    (ICON_DIR / theme).mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128, 256):
        logo(size).save(ICON_DIR / theme / f'icon{size}.png')

if OUT.exists():
    shutil.rmtree(OUT)
for store in ('chrome', 'edge', 'firefox'):
    (OUT / store).mkdir(parents=True)

# Chrome Web Store: 128x128 icon with 96x96 artwork and 16px transparent padding
logo(128, 16).save(OUT / 'chrome/store-icon-128.png')
promo(440, 280).save(OUT / 'chrome/small-promo-tile-440x280.png')
promo(1400, 560).save(OUT / 'chrome/marquee-promo-tile-1400x560.png')

# Microsoft Edge Add-ons: 300x300 logo (128 minimum), 440x280 small promo tile
logo(300, 6).save(OUT / 'edge/store-logo-300.png')
promo(440, 280).save(OUT / 'edge/small-promo-tile-440x280.png')
promo(1400, 560).save(OUT / 'edge/large-promo-tile-1400x560.png')

# Firefox Add-ons: listing icon comes from the manifest; 128 and 64 provided for the listing/AMO pages
logo(128).save(OUT / 'firefox/icon-128.png')
logo(64).save(OUT / 'firefox/icon-64.png')

for store in ('chrome', 'edge', 'firefox'):
    put_screenshots(OUT / store)

for f in sorted(list(ICON_DIR.rglob('*.png')) + list(OUT.rglob('*.png'))):
    with Image.open(f) as im:
        print(f.relative_to(ROOT), im.size)
