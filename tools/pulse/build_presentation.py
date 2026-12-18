#!/usr/bin/env python3
"""Build the PULSE asset pack overview deck (PowerPoint .pptx)."""
from __future__ import annotations

import math
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parents[2]
PACK = ROOT / "PULSE_ASSETS"
PREV = PACK / "Documentation" / "Previews"
OUT = ROOT / "PULSE_Assets_Presentation.pptx"
TMP = Path(tempfile.gettempdir()) / "pulse_ppt_build"
SAMPLES = TMP / "samples"
DPI = 150

# Palette
INK = "08061A"
CARD = "130E2E"
CARD2 = "1B1440"
LINE = "30245E"
WHITE = "F8F5FF"
MUTED = "B9ADDC"
SOFT = "8C80B8"
VIOLET = "7C4DFF"
CYAN = "22D3EE"
ROSE = "FF4FA8"
CORAL = "FF7A59"
YELLOW = "FFD84D"
FONT = "Segoe UI"
MONO = "Consolas"


def rgb(h: str) -> RGBColor:
    return RGBColor.from_string(h)


# ---------------------------------------------------------------------------
# Background & image helpers
# ---------------------------------------------------------------------------
def make_bg() -> Path:
    W, H = 1920, 1080
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / (W - 1)
    v = yy / (H - 1)
    top = np.array([13, 8, 38], dtype=np.float32)
    bot = np.array([5, 3, 15], dtype=np.float32)
    arr = top[None, None, :] * (1 - v[..., None]) + bot[None, None, :] * v[..., None]
    for gx, gy, gr, col, ga in [
        (0.04, 0.0, 0.55, (124, 77, 255), 0.34),
        (0.98, 0.95, 0.50, (34, 211, 238), 0.16),
        (0.92, 0.10, 0.40, (255, 79, 168), 0.13),
    ]:
        d2 = ((u - gx) ** 2 + (v - gy) ** 2) / (gr * gr)
        arr += np.array(col, dtype=np.float32)[None, None, :] * (np.exp(-d2 * 2.4) * ga)[..., None]
    rng = np.random.default_rng(11)
    arr += (rng.random((H, W, 1), dtype=np.float32) - 0.5) * 3.0
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    img = img.filter(ImageFilter.GaussianBlur(0.4))
    out = TMP / "bg.png"
    img.save(out)
    return out


def prep_cover(src: Path, w_in: float, h_in: float, radius_in: float = 0.16, focus=(0.5, 0.5), key: str = "") -> Path:
    """Cover-crop an image to the box aspect, round the corners, save PNG."""
    tw, th = max(2, int(w_in * DPI)), max(2, int(h_in * DPI))
    im = Image.open(src).convert("RGB")
    s = max(tw / im.width, th / im.height)
    nw, nh = int(math.ceil(im.width * s)), int(math.ceil(im.height * s))
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    x0 = int((nw - tw) * focus[0])
    y0 = int((nh - th) * focus[1])
    im = im.crop((x0, y0, x0 + tw, y0 + th)).convert("RGBA")
    if radius_in > 0:
        r = int(radius_in * DPI)
        ss = 4
        mask = Image.new("L", (tw * ss, th * ss), 0)
        d = ImageDraw.Draw(mask)
        d.rounded_rectangle((0, 0, tw * ss - 1, th * ss - 1), radius=r * ss, fill=255)
        mask = mask.resize((tw, th), Image.Resampling.LANCZOS)
        im.putalpha(mask)
    out = TMP / f"img_{key or src.stem}_{tw}x{th}.png"
    im.save(out, optimize=True)
    return out


def fit_png(src: Path, max_w_in: float, max_h_in: float) -> tuple[Path, float, float]:
    """Return (path, w_in, h_in) preserving aspect ratio for transparent PNGs."""
    im = Image.open(src)
    s = min(max_w_in / im.width, max_h_in / im.height)
    return src, im.width * s, im.height * s


# ---------------------------------------------------------------------------
# Shape & text helpers
# ---------------------------------------------------------------------------
def set_bg(slide, img: Path):
    slide.shapes.add_picture(str(img), 0, 0, width=Inches(13.333), height=Inches(7.5))


def card(slide, x, y, w, h, fill=CARD, line=LINE, radius=0.16, line_w=0.75):
    shp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shp.adjustments[0] = min(0.5, radius / min(w, h))
    shp.fill.solid()
    shp.fill.fore_color.rgb = rgb(fill)
    if line:
        shp.line.color.rgb = rgb(line)
        shp.line.width = Pt(line_w)
    else:
        shp.line.fill.background()
    shp.shadow.inherit = False
    return shp


def text(slide, x, y, w, h, s: str, size=14, color=WHITE, bold=False, font=FONT,
         align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, spacing=1.0, space_after=0):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    paras = s.split("\n")
    for i, line in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = spacing
        p.space_after = Pt(space_after)
        r = p.add_run()
        r.text = line
        r.font.name = font
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.color.rgb = rgb(color)
    return tb


def pill(slide, x, y, w, h, label, fill=CARD2, line=LINE, color=WHITE, size=8.5):
    shp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shp.adjustments[0] = 0.5
    shp.fill.solid()
    shp.fill.fore_color.rgb = rgb(fill)
    shp.line.color.rgb = rgb(line)
    shp.line.width = Pt(0.75)
    shp.shadow.inherit = False
    tf = shp.text_frame
    tf.word_wrap = False
    tf.margin_left = tf.margin_right = Inches(0.04)
    tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = label
    r.font.name = FONT
    r.font.size = Pt(size)
    r.font.bold = True
    r.font.color.rgb = rgb(color)
    return shp


def dot(slide, x, y, d, color):
    shp = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
    shp.fill.solid()
    shp.fill.fore_color.rgb = rgb(color)
    shp.line.fill.background()
    shp.shadow.inherit = False
    return shp


def header(slide, kicker, title, subtitle=None):
    text(slide, 0.62, 0.40, 8.0, 0.24, kicker.upper(), size=9.5, color=CYAN, bold=True)
    text(slide, 0.60, 0.64, 12.1, 0.58, title, size=28, color=WHITE, bold=True)
    if subtitle:
        text(slide, 0.62, 1.19, 12.0, 0.30, subtitle, size=11.5, color=MUTED)


def footer(slide, n: int, total: int, note="PULSE — Assets Pack  ·  Décembre 2026"):
    line = slide.shapes.add_connector(1, Inches(0.62), Inches(7.02), Inches(12.71), Inches(7.02))
    line.line.color.rgb = rgb("261B4E")
    line.line.width = Pt(0.75)
    text(slide, 0.62, 7.10, 7.0, 0.2, note, size=8, color=SOFT)
    text(slide, 10.72, 7.10, 2.0, 0.2, f"{n:02d} / {total:02d}", size=8, color=SOFT, align=PP_ALIGN.RIGHT)


def add_cover_pic(slide, src: Path, x, y, w, h, key, radius=0.16, focus=(0.5, 0.5)):
    p = prep_cover(src, w, h, radius_in=radius, focus=focus, key=key)
    return slide.shapes.add_picture(str(p), Inches(x), Inches(y), width=Inches(w), height=Inches(h))


def add_fit_png(slide, src: Path, cx, cy, max_w, max_h):
    """Add a transparent PNG centered in the box (cx, cy are box center)."""
    _, w, h = fit_png(src, max_w, max_h)
    x = cx - w / 2
    y = cy - h / 2
    return slide.shapes.add_picture(str(src), Inches(x), Inches(y), width=Inches(w), height=Inches(h))


def first(glob_pattern: str) -> Path:
    matches = sorted(PACK.glob(glob_pattern))
    if not matches:
        raise FileNotFoundError(glob_pattern)
    return matches[0]


# ---------------------------------------------------------------------------
# Deck
# ---------------------------------------------------------------------------
def build():
    TMP.mkdir(parents=True, exist_ok=True)
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from pulse_texture_studio import THEMES, generate
    generate(SAMPLES, THEMES["aurora"], seed=42, size=512, count=6,
             only=["orbs", "tiles", "trails", "rings", "particles"], tile_size=512)
    bg = make_bg()
    assets_total = len([
        p for p in PACK.rglob("*")
        if p.is_file() and p.name not in ("ASSET_MANIFEST.json", "VALIDATION_REPORT.md")
    ])
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    TOTAL = 11

    def new_slide():
        s = prs.slides.add_slide(blank)
        set_bg(s, bg)
        return s

    # 1 — Cover (key art full bleed)
    s = prs.slides.add_slide(blank)
    s.shapes.add_picture(str(PACK / "Branding/KeyArt/key_art_1920x1080.jpg"), 0, 0, width=Inches(13.333), height=Inches(7.5))
    # 2 — Vue d'ensemble
    s = new_slide()
    header(s, "PULSE / ASSET PACK", "Vue d'ensemble", "Un pack complet pour un jeu de rythme mobile : orbes, matières, effets, interface et branding.")
    stats = [
        (str(assets_total), "fichiers livrés"),
        ("107 Mo", "d'assets haute définition"),
        ("11", "collections"),
        ("0", "erreur de validation"),
    ]
    for i, (num, lab) in enumerate(stats):
        x = 0.6 + i * 3.06
        card(s, x, 1.68, 2.92, 1.12, fill=CARD, radius=0.14)
        text(s, x + 0.22, 1.80, 2.5, 0.46, num, size=25, color=[YELLOW, CYAN, ROSE, VIOLET][i], bold=True)
        text(s, x + 0.22, 2.32, 2.55, 0.26, lab, size=9.5, color=MUTED)
    cols = [
        ("Branding", "Logos, app icons, palette, key art, brand board", ROSE),
        ("Orbes 3D", "20 orbes 1024 px  ·  6 billes  ·  6 swatches", VIOLET),
        ("Cosmétiques", "20 skins  ·  10 traînées  ·  10 anneaux  ·  4 thèmes", CYAN),
        ("Fonds", "6 fonds 1920 × 1080 PNG + WebP", CORAL),
        ("UI", "76 composants PNG + SVG  ·  maquette HUD", YELLOW),
        ("Icônes & récompenses", "20 icônes  ·  12 récompenses  ·  6 badges", ROSE),
        ("VFX, particules & sprites", "37 VFX  ·  12 sprites  ·  12 animations", VIOLET),
        ("Documentation", "Guide, manifest, 26 aperçus, 20 scripts", CYAN),
    ]
    for i, (name, desc, col) in enumerate(cols):
        cx = 0.6 + (i % 2) * 6.1
        cy = 3.04 + (i // 2) * 0.94
        card(s, cx, cy, 5.98, 0.82, fill=CARD, radius=0.12)
        bar = card(s, cx + 0.14, cy + 0.15, 0.055, 0.52, fill=col, line=None, radius=0.02)
        text(s, cx + 0.34, cy + 0.11, 2.25, 0.28, name, size=11.5, color=WHITE, bold=True)
        text(s, cx + 2.55, cy + 0.14, 3.28, 0.26, desc, size=8.8, color=MUTED, align=PP_ALIGN.RIGHT)
    footer(s, 2, TOTAL)

    # 3 — Identité & palette
    s = new_slide()
    header(s, "01 / IDENTITÉ", "Identité visuelle & palette", "Violet électrique, cyan, rose fluorescent : une signature immédiatement reconnaissable.")
    add_cover_pic(s, PREV / "brand_palette.jpg", 0.6, 1.68, 8.15, 4.70, "palette", focus=(0.5, 0.5))
    principles = [
        ("Lumière", "Source haut-gauche, spéculaire net, rim light colorée, ombre douce.", YELLOW),
        ("Matière", "Verre, chrome, jelly, holographique, énergie et liquide.", CYAN),
        ("Forme", "Silhouettes arrondies et organiques, lisibles dès 96 px.", ROSE),
    ]
    for i, (t, d, col) in enumerate(principles):
        y = 1.68 + i * 1.36
        card(s, 9.02, y, 3.72, 1.20, fill=CARD, radius=0.14)
        dot(s, 9.24, y + 0.22, 0.14, col)
        text(s, 9.48, y + 0.16, 3.0, 0.3, t, size=12.5, color=WHITE, bold=True)
        text(s, 9.24, y + 0.52, 3.28, 0.60, d, size=9.5, color=MUTED, spacing=1.05)
    # Palette strips
    sw = [VIOLET, CYAN, ROSE, CORAL, YELLOW, "FFF6FF", "070614"]
    for i, c in enumerate(sw):
        card(s, 0.6 + i * 1.175, 6.52, 1.10, 0.30, fill=c, line="3A2D6B" if c == "070614" else None, radius=0.06, line_w=0.75)
    footer(s, 3, TOTAL)

    # 4 — Orbes
    s = new_slide()
    header(s, "02 / ORBES 3D", "Orbes 3D — 4 familles, 20 pièces", "Chaque orbe est rendu en 1024 × 1024, PNG transparent, pensé pour rester lisible en jeu.")
    fam = [("orbs_glass.jpg", "GLASS", "Verre translucide, réfraction, caustiques"),
           ("orbs_chrome.jpg", "CHROME", "Miroir métallique, reflets colorés"),
           ("orbs_jelly.jpg", "JELLY", "Gélatine douce, bulles, gloss"),
           ("orbs_energy.jpg", "ENERGY", "Plasma interne, éclairs, cœur lumineux")]
    for i, (fn, name, desc) in enumerate(fam):
        x = 0.6 + (i % 2) * 6.1
        y = 1.68 + (i // 2) * 2.08
        add_cover_pic(s, PREV / fn, x, y, 5.96, 1.96, f"orb{i}")
    card(s, 0.6, 5.94, 12.13, 0.84, fill=CARD, radius=0.14)
    text(s, 0.86, 6.08, 5.6, 0.28, "20 orbes 1024 px  ·  PNG transparent", size=11.5, color=WHITE, bold=True)
    text(s, 0.86, 6.39, 5.6, 0.24, "5 orbes par famille  ·  4 familles", size=9, color=MUTED)
    text(s, 7.0, 6.08, 5.5, 0.28, "20 skins cosmétiques 512 px", size=11.5, color=WHITE, bold=True, align=PP_ALIGN.RIGHT)
    text(s, 7.0, 6.39, 5.5, 0.24, "Déclinaisons prêtes pour la boutique", size=9, color=MUTED, align=PP_ALIGN.RIGHT)
    footer(s, 4, TOTAL)

    # 5 — Matériaux & cosmétiques
    s = new_slide()
    header(s, "03 / MATIÈRES & COSMÉTIQUES", "Six matières, une bibliothèque d'effets", "Des billes de référence aux traînées, anneaux et effets de particules.")
    add_cover_pic(s, PREV / "materials_overview.jpg", 0.6, 1.68, 6.55, 4.05, "materials")
    text(s, 0.62, 5.86, 6.5, 0.24, "6 matériaux  ·  billes 768 px  ·  swatches 512 px  ·  materials.json", size=9.2, color=MUTED)
    card(s, 7.45, 1.68, 5.28, 4.72, fill=CARD, radius=0.16)
    text(s, 7.70, 1.86, 4.8, 0.28, "COSMÉTIQUES", size=9.5, color=CYAN, bold=True)
    cells = [
        (first("Cosmetics/Trails/*.png"), "10 traînées", "1024 × 512  ·  SVG + PNG"),
        (first("Cosmetics/HitRings/*.png"), "10 anneaux", "512 × 512  ·  SVG + PNG"),
        (first("Cosmetics/ParticleEffects/*.png"), "10 effets", "512 × 512  ·  SVG + PNG"),
        (first("Cosmetics/Skins/Balls/*.png"), "20 skins", "512 × 512  ·  PNG"),
    ]
    for i, (src, name, meta) in enumerate(cells):
        cx = 7.70 + (i % 2) * 2.48
        cy = 2.22 + (i // 2) * 1.98
        card(s, cx, cy, 2.32, 1.82, fill="0E0A24", line="271D50", radius=0.12)
        add_fit_png(s, src, cx + 1.16, cy + 0.80, 2.05, 1.30)
        text(s, cx + 0.14, cy + 1.40, 2.05, 0.22, name, size=9.5, color=WHITE, bold=True)
        text(s, cx + 0.14, cy + 1.61, 2.05, 0.18, meta, size=7.2, color=MUTED)
    footer(s, 5, TOTAL)

    # 6 — Fonds
    s = new_slide()
    header(s, "04 / FONDS", "Six fonds 1920 × 1080", "Des ambiances riches sur les bords et une zone centrale calme pour garder le jeu lisible.")
    add_cover_pic(s, PREV / "backgrounds_overview.jpg", 0.6, 1.68, 8.0, 4.75, "backgrounds")
    bgs = [
        ("Liquid Dreams", "Rubans liquides, organique", ROSE),
        ("Neon Galaxy", "Espace abstrait, planètes", VIOLET),
        ("Crystal World", "Structures cristallines", CYAN),
        ("Digital Ocean", "Vagues lumineuses", "2F4DFF"),
        ("Candy Universe", "Bonbons glossy, pastel", YELLOW),
        ("Cyber Space", "Portails géométriques", CORAL),
    ]
    for i, (name, desc, col) in enumerate(bgs):
        y = 1.72 + i * 0.80
        card(s, 8.82, y, 3.92, 0.68, fill=CARD, radius=0.12)
        dot(s, 9.02, y + 0.25, 0.14, col)
        text(s, 9.26, y + 0.10, 3.3, 0.26, f"0{i + 1}  {name}", size=10.5, color=WHITE, bold=True)
        text(s, 9.26, y + 0.36, 3.3, 0.22, desc, size=8.3, color=MUTED)
    text(s, 0.62, 6.56, 12.0, 0.24, "Livrés en PNG master + WebP  ·  Zone centrale contrôlée : écart-type de luminance < 62, densité d'arêtes < 22", size=9, color=MUTED)
    footer(s, 6, TOTAL)

    # 7 — VFX & particules
    s = new_slide()
    header(s, "05 / EFFETS", "VFX & particules", "37 effets vectoriels et 12 sprites pour habiller chaque note, chaque impact et chaque récompense.")
    add_cover_pic(s, PREV / "vfx_rings_halos.jpg", 0.6, 1.68, 7.45, 3.81, "vfx_rh")
    add_cover_pic(s, PREV / "particles_overview.jpg", 8.25, 1.68, 4.48, 2.89, "particles")
    card(s, 8.25, 4.68, 4.48, 2.16, fill=CARD, radius=0.14)
    text(s, 8.47, 4.86, 4.0, 0.26, "PARTICULES", size=9, color=CYAN, bold=True)
    text(s, 8.47, 5.14, 4.05, 0.28, "12 sprites 256 px", size=15, color=WHITE, bold=True)
    text(s, 8.47, 5.48, 4.05, 0.62, "Planche unique, JSON de métadonnées et variantes sparkles, pétales, étoiles, bulles.", size=8.8, color=MUTED, spacing=1.05)
    text(s, 8.47, 6.27, 4.05, 0.30, "SVG + PNG  ·  particles.json", size=8.2, color=SOFT)
    card(s, 0.6, 5.66, 7.45, 1.20, fill=CARD, radius=0.14)
    tags = [("Rings", 5, VIOLET), ("Halos", 5, CYAN), ("Outlines", 5, ROSE), ("Activation", 5, YELLOW), ("Impact", 5, CORAL), ("Static", 12, VIOLET)]
    for i, (name, n, col) in enumerate(tags):
        x = 0.82 + i * 1.20
        text(s, x, 5.84, 1.12, 0.26, f"{n:02d}", size=15, color=col, bold=True)
        text(s, x, 6.14, 1.12, 0.22, name, size=8.2, color=WHITE)
    text(s, 0.82, 6.50, 7.0, 0.22, "37 effets  ·  768 px / 1024 px  ·  PNG + SVG", size=8.4, color=MUTED)
    footer(s, 7, TOTAL)

    # 8 — UI & HUD
    s = new_slide()
    header(s, "06 / INTERFACE", "Kit UI complet & maquette HUD", "76 composants sans texte, prêts à composer, et une maquette d'intégration en 1920 × 1080.")
    add_cover_pic(s, PREV / "ui_hud_mockup.jpg", 0.6, 1.68, 7.95, 4.47, "hud")
    text(s, 0.62, 6.27, 7.9, 0.24, "Maquette HUD : fond Digital Ocean, orbes, traînées, VFX et composants UI du pack.", size=9, color=MUTED)
    card(s, 8.78, 1.68, 3.95, 4.83, fill=CARD, radius=0.16)
    text(s, 9.02, 1.86, 3.5, 0.26, "76 COMPOSANTS", size=9.5, color=CYAN, bold=True)
    text(s, 9.02, 2.14, 3.5, 0.36, "PNG + SVG", size=20, color=WHITE, bold=True)
    families = ["Buttons", "Cards", "Progress", "Score & jugements", "Combo", "Navigation", "Difficulty", "Profile", "Badges"]
    for i, fam in enumerate(families):
        y = 2.72 + i * 0.36
        dot(s, 9.04, y + 0.075, 0.09, [VIOLET, CYAN, ROSE, YELLOW, CORAL][i % 5])
        text(s, 9.24, y, 3.2, 0.24, fam, size=9.6, color=WHITE)
    text(s, 9.02, 6.08, 3.5, 0.24, "Dont fonds d'écran HUD et aperçus.", size=8.2, color=MUTED)
    footer(s, 8, TOTAL)

    # 9 — Thèmes & branding
    s = new_slide()
    header(s, "07 / THÈMES & BRANDING", "Thèmes complets & identité de marque", "Quatre univers clés en main et tous les éléments de marque pour lancer le jeu.")
    add_cover_pic(s, PREV / "cosmetics_themes.jpg", 0.6, 1.68, 6.15, 4.80, "themes")
    card(s, 7.02, 1.68, 5.71, 4.86, fill=CARD, radius=0.16)
    text(s, 7.28, 1.86, 5.0, 0.26, "4 THÈMES COMPLETS", size=9.5, color=CYAN, bold=True)
    themes = [("Aurora Dream", "Aurore boréale, violet et cyan", VIOLET),
              ("Neon Galaxy", "Espace profond, rose et or", ROSE),
              ("Crystal Frost", "Glace et cristal, bleu pâle", CYAN),
              ("Cyber Pulse", "Néon structuré, magenta et or", YELLOW)]
    for i, (name, desc, col) in enumerate(themes):
        y = 2.20 + i * 0.48
        dot(s, 7.30, y + 0.11, 0.12, col)
        text(s, 7.54, y, 2.15, 0.26, name, size=10.5, color=WHITE, bold=True)
        text(s, 9.72, y + 0.02, 2.8, 0.24, desc, size=8.8, color=MUTED)
    text(s, 7.28, 4.18, 5.0, 0.24, "Chaque thème : 10 assets + theme.json + aperçu", size=8.4, color=SOFT)
    line = s.shapes.add_connector(1, Inches(7.28), Inches(4.56), Inches(12.42), Inches(4.56))
    line.line.color.rgb = rgb("2A2052")
    line.line.width = Pt(0.75)
    text(s, 7.28, 4.70, 5.0, 0.26, "BRANDING", size=9.5, color=CYAN, bold=True)
    brand_lines = [
        "Logos : mark, wordmark, primary, ink, on dark, on light",
        "App icons : 512, 256 et version arrondie",
        "Palette : SVG, PNG et palette.json",
        "Key art 1920 × 1080 : JPG, WebP et overlay SVG",
    ]
    for i, ln in enumerate(brand_lines):
        y = 5.02 + i * 0.34
        dot(s, 7.30, y + 0.08, 0.08, ROSE)
        text(s, 7.50, y, 5.0, 0.24, ln, size=9.2, color=WHITE)
    footer(s, 9, TOTAL)

    # 10 — Skill & générateur
    s = new_slide()
    header(s, "08 / SKILL & GÉNÉRATEUR", "Générer de nouvelles textures", "Le skill pulse-texture-studio rejoue la même direction artistique sur de nouveaux assets.")
    card(s, 0.6, 1.68, 6.55, 4.86, fill=CARD, radius=0.16)
    text(s, 0.86, 1.86, 6.0, 0.26, "GÉNÉRATEUR AUTONOME", size=9.5, color=CYAN, bold=True)
    card(s, 0.86, 2.18, 6.03, 1.20, fill="0B0820", line="2A2052", radius=0.10)
    cmd = "python pulse_texture_studio.py \\\n  --out MON_PACK --theme aurora \\\n  --seed 42 --size 768 --count 6"
    text(s, 1.04, 2.32, 5.7, 0.92, cmd, size=9.6, color="D8CCFF", font=MONO, spacing=1.12)
    steps = [
        ("1", "Choisir", "6 thèmes intégrés ou une palette hex personnalisée."),
        ("2", "Générer", "Orbes, 6 tiles sans couture, traînées, anneaux, particules."),
        ("3", "Exporter", "PNG + SVG, aperçu JPG et manifest.json."),
    ]
    for i, (n, t, d) in enumerate(steps):
        y = 3.62 + i * 0.92
        c = card(s, 0.88, y, 0.46, 0.46, fill=VIOLET, line=None, radius=0.23)
        text(s, 0.88, y + 0.09, 0.46, 0.28, n, size=12, color=WHITE, bold=True, align=PP_ALIGN.CENTER)
        text(s, 1.50, y - 0.02, 4.8, 0.28, t, size=11.5, color=WHITE, bold=True)
        text(s, 1.50, y + 0.24, 5.2, 0.26, d, size=9.2, color=MUTED)
    pill(s, 0.88, 6.06, 2.42, 0.30, "SKILL ENREGISTRÉ", fill="1B1440", line=VIOLET, color="D8CCFF", size=8)
    pill(s, 3.42, 6.06, 2.62, 0.30, "SKILL_TEXTURE_GENERATION.md", fill="1B1440", line=LINE, color=MUTED, size=7.6)
    card(s, 7.45, 1.68, 5.28, 4.86, fill=CARD, radius=0.16)
    text(s, 7.70, 1.86, 4.8, 0.26, "EXEMPLES GÉNÉRÉS  ·  THÈME AURORA", size=9, color=CYAN, bold=True)
    samples = [
        (SAMPLES / "Orbs/orb_01_glass_pebble.png", "Orbe glass"),
        (SAMPLES / "Materials/texture_glass_tile_512.png", "Tile sans couture"),
        (SAMPLES / "Trails/trail_01.png", "Traînée"),
        (SAMPLES / "Rings/hit_ring_01.png", "Anneau"),
    ]
    for i, (src, label) in enumerate(samples):
        cx = 7.70 + (i % 2) * 2.42
        cy = 2.24 + (i // 2) * 1.98
        card(s, cx, cy, 2.26, 1.80, fill="0E0A24", line="271D50", radius=0.12)
        add_fit_png(s, src, cx + 1.13, cy + 0.78, 2.0, 1.28)
        text(s, cx + 0.12, cy + 1.50, 2.04, 0.22, label, size=8.6, color=MUTED, align=PP_ALIGN.CENTER)
    footer(s, 10, TOTAL)

    # 11 — Closing
    s = new_slide()
    header(s, "09 / INTÉGRATION", "Prêt à intégrer", "Tout est documenté, nommé et validé pour passer directement en production.")
    docs = [
        ("Guide du pack", "README.md — arborescence, formats, conventions", CYAN),
        ("Intégration moteur", "Unity et Godot : import, spritesheets, licences", VIOLET),
        ("Manifest & validation", "ASSET_MANIFEST.json — 621 fichiers, 0 erreur", ROSE),
        ("Qualité & crédits", "Checklist de livraison, polices OFL, sources", YELLOW),
    ]
    for i, (t, d, col) in enumerate(docs):
        y = 1.72 + i * 1.06
        card(s, 0.6, y, 7.4, 0.90, fill=CARD, radius=0.13)
        card(s, 0.76, y + 0.16, 0.06, 0.58, fill=col, line=None, radius=0.02)
        text(s, 0.98, y + 0.15, 6.6, 0.28, t, size=11.5, color=WHITE, bold=True)
        text(s, 0.98, y + 0.45, 6.7, 0.26, d, size=9.2, color=MUTED)
    card(s, 8.35, 1.72, 4.38, 2.30, fill=CARD, radius=0.16)
    add_cover_pic(s, PACK / "Branding/Logo/pulse_logo_primary_on_dark.png", 8.53, 2.22, 4.02, 1.31, "logo", radius=0.10)
    card(s, 8.35, 4.22, 4.38, 2.42, fill=CARD, radius=0.16)
    text(s, 8.60, 4.42, 3.9, 0.26, "VALIDATION", size=9.5, color=CYAN, bold=True)
    text(s, 8.60, 4.72, 3.9, 0.62, "0 erreur\n0 avertissement", size=22, color=WHITE, bold=True, spacing=1.05)
    text(s, 8.60, 5.55, 3.9, 0.50, "26 aperçus JPG  ·  20 scripts sources\n4 polices OFL  ·  1 présentation", size=8.8, color=MUTED, spacing=1.15)
    pill(s, 8.60, 6.18, 2.0, 0.28, "PULSE  ·  V1.0  ·  2026", fill="1B1440", line=VIOLET, color="D8CCFF", size=8)
    footer(s, 11, TOTAL)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    prs.save(OUT)
    print(f"saved {OUT} ({OUT.stat().st_size / 1e6:.2f} MB), {len(prs.slides)} slides")


if __name__ == "__main__":
    build()
