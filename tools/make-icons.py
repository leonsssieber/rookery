"""Draws the Rookery rook icon (no external assets) for the iOS app, splash screen and social preview."""
import sys
from PIL import Image, ImageDraw, ImageFont

HALL, BRASS, PENCIL, CHALK = (27, 32, 39), (201, 162, 39), (169, 180, 192), (233, 237, 241)
# Same outline as client/public/icon.svg (64x64 grid)
ROOK = [(18,14),(24,14),(24,19),(29,19),(29,14),(35,14),(35,19),(40,19),(40,14),(46,14),(46,26),(41,30),(41,44),(45,48),(45,52),(19,52),(19,48),(23,44),(23,30),(18,26)]

def rook(draw, cx, cy, size):
    s = size / 64
    draw.polygon([(cx + (x - 32) * s, cy + (y - 33) * s) for x, y in ROOK], fill=BRASS)

root = sys.argv[1]
icon = Image.new("RGB", (1024, 1024), HALL)  # App Store icons must not be transparent
rook(ImageDraw.Draw(icon), 512, 512, 1024)
icon.save(f"{root}/client/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")
icon.resize((512, 512)).save(f"{root}/client/public/icon-512.png")
icon.resize((180, 180)).save(f"{root}/client/public/apple-touch-icon.png")

splash = Image.new("RGB", (2732, 2732), HALL)
rook(ImageDraw.Draw(splash), 1366, 1366, 520)
for n in ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]:
    splash.save(f"{root}/client/ios/App/App/Assets.xcassets/Splash.imageset/{n}")

og = Image.new("RGB", (1200, 630), HALL)
d = ImageDraw.Draw(og)
# a strip of board squares in the site's slate/stone colours
for i in range(8):
    d.rectangle([i * 150, 560, i * 150 + 150, 630], fill=(221, 226, 230) if i % 2 == 0 else (125, 147, 168))
rook(d, 230, 280, 360)
def font(size):
    for f in ["C:/Windows/Fonts/segoeuib.ttf", "/System/Library/Fonts/SFNS.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]:
        try: return ImageFont.truetype(f, size)
        except OSError: pass
    return ImageFont.load_default()
d.text((430, 170), "Rookery", font=font(110), fill=CHALK)
d.text((434, 310), "Free online chess. Rated games,", font=font(40), fill=PENCIL)
d.text((434, 360), "140,000+ puzzles, Stockfish analysis.", font=font(40), fill=PENCIL)
og.save(f"{root}/client/public/og.png")
print("icons written")
