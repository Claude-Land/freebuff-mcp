"""Build the PULSE brand board preview from generated branding assets."""
from __future__ import annotations

from PIL import Image, ImageDraw

from common import OUT, PREVIEWS, font, hex_rgb
from preview_utils import add_glass_card, draw_header, make_bg

BRAND = OUT / "Branding"


def place(c, path, x, y, w, h, label=None, label_col=(204, 194, 236, 195)):
    im = Image.open(path).convert("RGBA").resize((int(w), int(h)), Image.Resampling.LANCZOS)
    c.alpha_composite(im, (int(x), int(y)))
    if label:
        d = ImageDraw.Draw(c)
        d.text((x + w / 2, y + h + 10), label, font=font("manrope", 15, "SemiBold"), fill=label_col, anchor="ma")


def build_brand_board():
    W, H = 1920, 1640
    c = make_bg(W, H, top="#140B2E", bottom="#05030E", glows=[(0.08, 0.05, 0.5, "#5B2BFF", 0.22), (0.92, 0.45, 0.45, "#FF3F9E", 0.12), (0.55, 0.95, 0.45, "#22D3EE", 0.10)])
    draw_header(c, "Branding  /  Brand Board", "PULSE Brand Identity", "Logo, icône d'application, key art, palette, typographie et variantes — cohérence premium sur fond sombre et clair.", accent="#8B7CFF", x=64, y=42)

    # Row 1: logo on dark + icons
    place(c, BRAND / "Logo/pulse_logo_primary_on_dark.png", 64, 170, 880, 286, "Primary lockup — on dark")
    place(c, BRAND / "AppIcon/app_icon_512.png", 990, 170, 220, 220, "App icon 512")
    place(c, BRAND / "AppIcon/app_icon_rounded_512.png", 1250, 170, 220, 220, "Rounded 512")
    place(c, BRAND / "Logo/pulse_logo_mark.png", 1520, 170, 200, 200, "Logo mark")
    place(c, BRAND / "Logo/pulse_logo_primary_on_light.png", 990, 440, 730, 237, "Primary lockup — on light")

    # Row 2: key art + palette + typography
    place(c, BRAND / "KeyArt/key_art_1920x1080.jpg", 64, 520, 960, 540, "Key art 1920 × 1080")
    d = ImageDraw.Draw(c)
    d.text((1080, 715), "COLOUR SYSTEM", font=font("manrope", 19, "Bold"), fill=(255, 255, 255, 225))
    cols = [("Electric Violet", "#7C4DFF"), ("Cyan Pulse", "#22D3EE"), ("Fluorescent Rose", "#FF4FA8"), ("Coral Orange", "#FF7A59"), ("Luminous Yellow", "#FFD84D"), ("Pearl White", "#FFF6FF"), ("Deep Ink", "#070614")]
    sw = 166; gap = 14
    for i, (name, hx) in enumerate(cols):
        r, col = divmod(i, 4)
        x = 1080 + col * (sw + gap); y = 755 + r * 138
        rr, gg, bb = hex_rgb(hx)
        d.rounded_rectangle([x, y, x + sw, y + 92], radius=20, fill=(rr, gg, bb, 255), outline=(255, 255, 255, 40), width=2)
        d.text((x + 4, y + 100), hx.upper(), font=font("unbounded", 14, "ExtraBold"), fill=(255, 255, 255, 230))
        d.text((x + 4, y + 120), name, font=font("manrope", 13, "Medium"), fill=(204, 194, 236, 185))
    # typography
    d.text((1080, 1055), "TYPOGRAPHY", font=font("manrope", 19, "Bold"), fill=(255, 255, 255, 225))
    d.text((1080, 1090), "Aa", font=font("unbounded", 86, "Black"), fill=(255, 255, 255, 245))
    d.text((1250, 1096), "Unbounded", font=font("outfit", 30, "Bold"), fill=(255, 255, 255, 240))
    d.text((1250, 1134), "Titres, scores, combos, wordmark", font=font("manrope", 16, "Medium"), fill=(204, 194, 236, 190))
    d.text((1250, 1168), "Outfit  —  labels, boutons, titres de cartes", font=font("outfit", 22, "SemiBold"), fill=(185, 246, 255, 225))
    d.text((1250, 1200), "Manrope  —  texte courant, métadonnées, tags", font=font("manrope", 18, "Medium"), fill=(204, 194, 236, 200))

    # Row 3: variants strip
    d.text((64, 1240), "LOGO VARIANTS & USAGE", font=font("manrope", 19, "Bold"), fill=(255, 255, 255, 225))
    place(c, BRAND / "Logo/pulse_logo_primary.png", 64, 1280, 360, 117, "Primary — transparent (dark surfaces)")
    place(c, BRAND / "Logo/pulse_logo_ink.png", 450, 1280, 360, 117, "Ink — transparent (light surfaces)")
    place(c, BRAND / "Logo/pulse_wordmark.png", 836, 1280, 360, 98, "Wordmark 1400 × 380")
    place(c, BRAND / "Logo/pulse_logo_mark.png", 1230, 1280, 120, 120, "Mark 512")
    place(c, BRAND / "AppIcon/app_icon_256.png", 1400, 1280, 120, 120, "App icon 256")
    place(c, BRAND / "Palette/palette.png", 1570, 1280, 286, 165, "Palette board 1800 × 1040")

    # footer
    d.text((64, H - 44), "PULSE  •  Branding  •  Logo SVG + PNG, app icons, palette JSON, key art JPG/WebP, brand board", font=font("manrope", 16, "Medium"), fill=(190, 180, 224, 165))
    d.text((W - 64, H - 44), "PULSE  •  PREMIUM RHYTHM GAME ASSETS", font=font("manrope", 15, "SemiBold"), fill=(190, 180, 224, 130), anchor="ra")
    c.convert("RGB").save(PREVIEWS / "brand_board.jpg", quality=93, optimize=True, progressive=True, subsampling=1)
    print("brand board done")


if __name__ == "__main__":
    build_brand_board()
