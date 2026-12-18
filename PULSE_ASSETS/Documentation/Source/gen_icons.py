"""Generate the 20 glossy icons, 12 reward icons and 6 progression badges (SVG + PNG)."""
from __future__ import annotations

import math
from pathlib import Path

from common import OUT, PREVIEWS, ensure_dirs
from preview_utils import make_grid_preview
from svg_helpers import (
    blur_filter, lin_grad, rad_grad, save_vector, shadow_filter, sparkle, star_path, svg_doc, text_group,
)

ICON_DIR = OUT / "Icons"
REWARD_DIR = OUT / "Rewards"


# ----------------------------------------------------------------------------
# Icon glyphs (drawn in a 512 coordinate space, centred at 256,256)
# ----------------------------------------------------------------------------
def glyph(name: str, p: str) -> str:
    g = f"url(#{p}_glyph)"
    st = f'fill="none" stroke="{g}" stroke-linecap="round" stroke-linejoin="round"'
    if name == "play":
        return (
            f'<path d="M 214 166 Q 196 154 196 178 V 334 Q 196 358 216 344 L 358 268 Q 376 256 358 244 Z" fill="{g}"/>'
            f'<path d="M 226 204 V 308" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="10" stroke-linecap="round"/>'
        )
    if name == "pause":
        return (
            f'<rect x="190" y="164" width="48" height="184" rx="22" fill="{g}"/>'
            f'<rect x="274" y="164" width="48" height="184" rx="22" fill="{g}"/>'
            f'<rect x="200" y="178" width="10" height="70" rx="5" fill="#FFFFFF" opacity=".5"/>'
            f'<rect x="284" y="178" width="10" height="70" rx="5" fill="#FFFFFF" opacity=".5"/>'
        )
    if name == "home":
        return (
            f'<path d="M 146 258 L 256 158 L 366 258" {st} stroke-width="30"/>'
            f'<path d="M 184 242 V 350 H 328 V 242" {st} stroke-width="28"/>'
            f'<path d="M 230 350 V 286 H 282 V 350" {st} stroke-width="24"/>'
        )
    if name == "back":
        return f'<path d="M 302 156 L 198 256 L 302 356" {st} stroke-width="32"/><path d="M 206 256 H 372" {st} stroke-width="30"/>'
    if name == "restart":
        return (
            f'<path d="M 356 170 V 228 H 298" {st} stroke-width="30"/>'
            f'<path d="M 356 228 A 112 112 0 1 1 322 158" {st} stroke-width="30"/>'
        )
    if name == "settings":
        teeth = "".join(
            f'<line x1="256" y1="256" x2="{256 + 122 * math.cos(a):.1f}" y2="{256 + 122 * math.sin(a):.1f}" {st} stroke-width="30"/>'
            for a in [i * math.pi / 4 for i in range(8)]
        )
        return (
            f'<circle cx="256" cy="256" r="84" {st} stroke-width="30"/>'
            + teeth
            + f'<circle cx="256" cy="256" r="30" fill="{g}"/>'
        )
    if name == "music":
        return (
            f'<ellipse cx="204" cy="342" rx="42" ry="32" transform="rotate(-18 204 342)" fill="{g}"/>'
            f'<ellipse cx="336" cy="318" rx="42" ry="32" transform="rotate(-18 336 318)" fill="{g}"/>'
            f'<rect x="222" y="176" width="24" height="166" rx="12" fill="{g}"/>'
            f'<rect x="354" y="152" width="24" height="166" rx="12" fill="{g}"/>'
            f'<path d="M 222 180 L 378 154 V 206 L 222 232 Z" fill="{g}"/>'
        )
    if name == "volume":
        return (
            f'<path d="M 162 216 H 210 L 272 164 V 348 L 210 296 H 162 Z" fill="{g}" stroke="{g}" stroke-width="14" stroke-linejoin="round"/>'
            f'<path d="M 308 206 A 72 72 0 0 1 308 306" {st} stroke-width="26"/>'
            f'<path d="M 342 172 A 116 116 0 0 1 342 340" {st} stroke-width="26"/>'
        )
    if name == "profile":
        return (
            f'<circle cx="256" cy="206" r="62" fill="{g}"/>'
            f'<path d="M 146 378 C 146 314 196 286 256 286 C 316 286 366 314 366 378 Q 366 392 352 392 H 160 Q 146 392 146 378 Z" fill="{g}"/>'
            f'<ellipse cx="236" cy="184" rx="22" ry="12" fill="#FFFFFF" opacity=".45" transform="rotate(-25 236 184)"/>'
        )
    if name == "shop":
        return (
            f'<path d="M 176 214 H 336 L 352 372 Q 355 392 335 392 H 177 Q 157 392 160 372 Z" fill="{g}"/>'
            f'<path d="M 210 222 V 190 A 46 46 0 0 1 302 190 V 222" {st} stroke-width="26"/>'
            f'<path d="M 196 250 H 316" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="12" stroke-linecap="round"/>'
        )
    if name == "trophy":
        return (
            f'<path d="M 182 146 H 330 V 214 C 330 272 298 304 256 304 C 214 304 182 272 182 214 Z" fill="{g}"/>'
            f'<path d="M 182 176 H 148 C 134 176 130 190 134 204 C 142 240 168 256 196 258" {st} stroke-width="24"/>'
            f'<path d="M 330 176 H 364 C 378 176 382 190 378 204 C 370 240 344 256 316 258" {st} stroke-width="24"/>'
            f'<rect x="238" y="300" width="36" height="46" rx="12" fill="{g}"/>'
            f'<rect x="188" y="342" width="136" height="36" rx="18" fill="{g}"/>'
            f'<path d="{star_path(256, 214, 42, 18, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".55"/>'
        )
    if name == "gift":
        return (
            f'<rect x="154" y="230" width="204" height="156" rx="24" fill="{g}"/>'
            f'<rect x="140" y="184" width="232" height="62" rx="22" fill="{g}"/>'
            f'<rect x="238" y="184" width="36" height="202" fill="#FFFFFF" opacity=".5"/>'
            f'<path d="M 256 184 C 210 126 164 148 184 184 Z" fill="{g}"/>'
            f'<path d="M 256 184 C 302 126 348 148 328 184 Z" fill="{g}"/>'
            f'<circle cx="256" cy="184" r="18" fill="#FFFFFF" opacity=".65"/>'
        )
    if name == "lock":
        return (
            f'<path d="M 200 242 V 204 A 56 56 0 0 1 312 204 V 242" {st} stroke-width="30"/>'
            f'<rect x="162" y="236" width="188" height="152" rx="36" fill="{g}"/>'
            f'<circle cx="256" cy="296" r="22" fill="#0B0618" opacity=".42"/>'
            f'<rect x="244" y="306" width="24" height="48" rx="12" fill="#0B0618" opacity=".42"/>'
        )
    if name == "star":
        return (
            f'<path d="{star_path(256, 262, 126, 56, 5, -math.pi / 2, 0.28)}" fill="{g}" stroke="{g}" stroke-width="18" stroke-linejoin="round"/>'
            f'<path d="M 226 202 Q 244 178 270 174" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="12" stroke-linecap="round" fill="none"/>'
        )
    if name == "heart":
        return (
            f'<path d="M 256 378 C 156 314 132 252 148 208 C 164 158 224 150 256 198 C 288 150 348 158 364 208 C 380 252 356 314 256 378 Z" fill="{g}"/>'
            f'<path d="M 186 214 C 194 190 220 182 238 196" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="14" stroke-linecap="round" fill="none"/>'
        )
    if name == "check":
        return f'<path d="M 162 264 L 228 330 L 352 194" {st} stroke-width="38"/>'
    if name == "close":
        return f'<path d="M 180 180 L 332 332 M 332 180 L 180 332" {st} stroke-width="38"/>'
    if name == "info":
        return (
            f'<circle cx="256" cy="256" r="108" {st} stroke-width="28"/>'
            f'<circle cx="256" cy="194" r="19" fill="{g}"/>'
            f'<path d="M 256 244 V 332" {st} stroke-width="32"/>'
        )
    if name == "crown":
        return (
            f'<path d="M 146 342 L 128 190 L 204 250 L 256 160 L 308 250 L 384 190 L 366 342 Z" fill="{g}" stroke="{g}" stroke-width="16" stroke-linejoin="round"/>'
            f'<rect x="146" y="354" width="220" height="38" rx="19" fill="{g}"/>'
            f'<circle cx="256" cy="316" r="17" fill="#0B0618" opacity=".32"/>'
            f'<circle cx="196" cy="318" r="12" fill="#0B0618" opacity=".28"/>'
            f'<circle cx="316" cy="318" r="12" fill="#0B0618" opacity=".28"/>'
        )
    if name == "bolt":
        return (
            f'<path d="M 288 128 L 172 280 H 244 L 220 386 L 344 224 H 268 Z" fill="{g}" stroke="{g}" stroke-width="16" stroke-linejoin="round"/>'
        )
    return ""


ICONS = [
    ("play", "Play", "#6D4DFF", "#8B5CFF", "#22D3EE", "#22D3EE"),
    ("pause", "Pause", "#FF4FA8", "#FF5F9E", "#FF8A4C", "#FF4FA8"),
    ("restart", "Restart", "#22D3EE", "#3F8CFF", "#6D4DFF", "#22D3EE"),
    ("home", "Home", "#6D4DFF", "#8B3DFF", "#FF4FA8", "#8B5CFF"),
    ("back", "Back", "#2A2BB0", "#5B4DFF", "#22D3EE", "#5B8CFF"),
    ("settings", "Settings", "#3A3A8E", "#6D5CFF", "#22D3EE", "#8B7CFF"),
    ("music", "Music", "#22D3EE", "#3F6BFF", "#8B5CFF", "#22D3EE"),
    ("volume", "Volume", "#FF4FA8", "#B04DFF", "#22D3EE", "#FF6FB7"),
    ("profile", "Profile", "#FF7A59", "#FF4FA8", "#8B5CFF", "#FF7A8A"),
    ("shop", "Shop", "#FFB13D", "#FF7A59", "#FF4FA8", "#FFB86B"),
    ("trophy", "Trophy", "#FFD24A", "#FF9A3D", "#FF4F9E", "#FFD24A"),
    ("gift", "Gift", "#FF4FA8", "#FF7A59", "#FFD24A", "#FF6FB7"),
    ("lock", "Lock", "#3A2B8E", "#6D4DFF", "#22D3EE", "#8B7CFF"),
    ("star", "Star", "#FFD24A", "#FF9A3D", "#FF4FA8", "#FFD24A"),
    ("heart", "Heart", "#FF3F7E", "#FF4FA8", "#FF8A6A", "#FF5F9E"),
    ("check", "Check", "#15D6B0", "#22D3EE", "#3F8CFF", "#3FE6D0"),
    ("close", "Close", "#FF3F5E", "#FF4F9E", "#8B3DFF", "#FF5F7E"),
    ("info", "Info", "#3F8CFF", "#22D3EE", "#8B5CFF", "#5ADFFF"),
    ("crown", "Crown", "#FFD24A", "#FFB13D", "#FF4F9E", "#FFD24A"),
    ("bolt", "Bolt", "#8B5CFF", "#6D4DFF", "#22D3EE", "#8B7CFF"),
]


def icon_svg(name, c1, c2, c3, glow):
    p = "ic"
    defs = (
        lin_grad(f"{p}_tile", [(0, c1), (0.55, c2), (1, c3)], x1="8%", y1="0%", x2="92%", y2="100%")
        + lin_grad(f"{p}_glyph", [(0, "#FFFFFF"), (0.6, "#FFF6FF"), (1, "#EADFFF")], x1="0%", y1="0%", x2="60%", y2="100%")
        + lin_grad(f"{p}_gloss", [(0, "#FFFFFF", 0.72), (1, "#FFFFFF", 0.0)], x1="0%", y1="0%", x2="0%", y2="100%")
        + lin_grad(f"{p}_bottom", [(0, "#0B0618", 0.0), (0.55, "#0B0618", 0.0), (1, "#0B0618", 0.42)], x1="0%", y1="0%", x2="0%", y2="100%")
        + lin_grad(f"{p}_rim", [(0, "#FFFFFF", 0.75), (0.45, "#FFFFFF", 0.10), (1, "#FFFFFF", 0.38)], x1="0%", y1="0%", x2="100%", y2="100%")
        + blur_filter(f"{p}_glow", 24)
        + blur_filter(f"{p}_sh", 12)
        + shadow_filter(f"{p}_gsh", 0, 7, 7, "#0A0520", 0.42)
        + f'<clipPath id="{p}_clip"><rect x="64" y="64" width="384" height="384" rx="112"/></clipPath>'
    )
    body = f"""
    <rect x="76" y="86" width="360" height="360" rx="106" fill="{glow}" opacity=".55" filter="url(#{p}_glow)"/>
    <rect x="64" y="80" width="384" height="384" rx="112" fill="#05020F" opacity=".55" filter="url(#{p}_sh)"/>
    <rect x="64" y="64" width="384" height="384" rx="112" fill="url(#{p}_tile)"/>
    <g clip-path="url(#{p}_clip)">
      <rect x="64" y="64" width="384" height="384" fill="url(#{p}_bottom)"/>
      <path d="M 64 64 H 448 V 196 C 380 146 132 146 64 196 Z" fill="url(#{p}_gloss)" opacity=".42"/>
      <path d="M 92 140 C 122 96 168 82 220 80" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="7" stroke-linecap="round" fill="none"/>
      <ellipse cx="330" cy="390" rx="130" ry="60" fill="{glow}" opacity=".22"/>
    </g>
    <rect x="66" y="66" width="380" height="380" rx="110" stroke="url(#{p}_rim)" stroke-width="4"/>
    <rect x="78" y="78" width="356" height="356" rx="100" stroke="#0B0618" stroke-opacity=".22" stroke-width="3"/>
    <g filter="url(#{p}_gsh)">{glyph(name, p)}</g>
    {sparkle(408, 112, 22, "#FFFFFF", 0.92, 0.17, None, 10)}
    <circle cx="104" cy="404" r="7" fill="#FFFFFF" opacity=".55"/>
    """
    return svg_doc(body, 512, 512, defs)


def build_icons():
    ensure_dirs(ICON_DIR)
    for name, label, c1, c2, c3, glow in ICONS:
        svg = icon_svg(name, c1, c2, c3, glow)
        save_vector(svg, ICON_DIR, f"icon_{name}", 512, 512)
    items = [(ICON_DIR / f"icon_{n}.png", label, "512 px") for n, label, *_ in ICONS]
    make_grid_preview(
        PREVIEWS / "icons_overview.jpg",
        kicker="Interface  /  Icon Set",
        title="20 Glossy Icons",
        subtitle="Icônes vectorielles 512 px, tuiles glossy et glyphes blancs — PNG transparent + source SVG.",
        items=items, columns=5, cell_size=250, accent="#8B7CFF",
        extra_footer="20 icônes  •  PNG 512 × 512 + SVG  •  PULSE_ASSETS/Icons/",
    )


# ----------------------------------------------------------------------------
# Reward icons (12)
# ----------------------------------------------------------------------------
def _reward_wrap(p, defs, content, glow_col="#8B5CFF"):
    defs = defs + blur_filter(f"{p}_glow", 34) + blur_filter(f"{p}_sh", 14) + shadow_filter(f"{p}_dsh", 0, 10, 12, "#05020F", 0.45)
    body = (
        f'<ellipse cx="256" cy="262" rx="190" ry="180" fill="{glow_col}" opacity=".42" filter="url(#{p}_glow)"/>'
        f'<ellipse cx="256" cy="446" rx="128" ry="22" fill="#04020E" opacity=".55" filter="url(#{p}_sh)"/>'
        f'<g filter="url(#{p}_dsh)">{content}</g>'
    )
    return svg_doc(body, 512, 512, defs)


def reward_prism_gem():
    p = "rw1"
    defs = (
        lin_grad(f"{p}_a", [(0, "#D9FBFF"), (0.5, "#22D3EE"), (1, "#3F6BFF")])
        + lin_grad(f"{p}_b", [(0, "#FFE6FA"), (0.5, "#FF4FA8"), (1, "#8B3DFF")])
        + lin_grad(f"{p}_c", [(0, "#FFFFFF"), (0.5, "#B9F6FF"), (1, "#8B5CFF")])
        + lin_grad(f"{p}_d", [(0, "#FFD24A"), (0.5, "#FF7A59"), (1, "#FF3F9E")])
        + lin_grad(f"{p}_e", [(0, "#FFFFFF", 0.85), (1, "#FFFFFF", 0.0)], x1="0%", y1="0%", x2="0%", y2="100%")
    )
    c = f"""
    <polygon points="190,142 322,142 232,150 280,150" fill="url(#{p}_e)" opacity=".9"/>
    <polygon points="190,142 322,142 380,214 132,214" fill="url(#{p}_c)"/>
    <polygon points="190,142 132,214 214,214 232,150" fill="url(#{p}_a)"/>
    <polygon points="232,150 214,214 298,214 280,150" fill="url(#{p}_c)"/>
    <polygon points="280,150 298,214 380,214 322,142" fill="url(#{p}_b)"/>
    <polygon points="132,214 214,214 256,424" fill="url(#{p}_b)"/>
    <polygon points="214,214 256,214 256,424" fill="url(#{p}_a)"/>
    <polygon points="256,214 298,214 256,424" fill="url(#{p}_d)"/>
    <polygon points="298,214 380,214 256,424" fill="url(#{p}_c)"/>
    <path d="M 190 142 L 132 214 L 256 424 L 380 214 L 322 142 Z" stroke="#FFFFFF" stroke-opacity=".85" stroke-width="5" stroke-linejoin="round" fill="none"/>
    <path d="M 132 214 H 380 M 214 214 L 256 424 L 298 214 M 232 150 L 214 214 M 280 150 L 298 214" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="3" fill="none"/>
    <path d="M 160 200 L 196 160" stroke="#FFFFFF" stroke-opacity=".75" stroke-width="7" stroke-linecap="round"/>
    <path d="M 276 250 L 256 390" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>
    {sparkle(392, 138, 34, "#FFFFFF", 0.95, 0.16, None, 12)}
    {sparkle(126, 300, 20, "#FFE6FA", 0.9, 0.18, None, -8)}
    {sparkle(350, 372, 16, "#B9F6FF", 0.9, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#22D3EE")


def reward_pulse_coin():
    p = "rw2"
    defs = (
        rad_grad(f"{p}_outer", [(0, "#FFF6C8"), (0.45, "#FFD24A"), (0.8, "#FF9A3D"), (1, "#E05A2E")], cx="35%", cy="28%", r="80%")
        + rad_grad(f"{p}_inner", [(0, "#FFE38A"), (0.6, "#FFB13D"), (1, "#E8752E")], cx="38%", cy="32%", r="78%")
        + lin_grad(f"{p}_rim", [(0, "#FFFFFF", 0.9), (0.4, "#FFFFFF", 0.1), (1, "#FFE6A8", 0.6)])
        + lin_grad(f"{p}_shine", [(0, "#FFFFFF", 0.75), (1, "#FFFFFF", 0.0)], x1="0%", y1="0%", x2="100%", y2="100%")
        + f'<clipPath id="{p}_clip"><circle cx="256" cy="256" r="152"/></clipPath>'
    )
    c = f"""
    <circle cx="256" cy="256" r="156" fill="url(#{p}_outer)"/>
    <circle cx="256" cy="256" r="156" stroke="url(#{p}_rim)" stroke-width="7" fill="none"/>
    <circle cx="256" cy="256" r="128" fill="url(#{p}_inner)" stroke="#B85A1E" stroke-opacity=".55" stroke-width="5"/>
    <circle cx="256" cy="256" r="112" stroke="#FFF2B8" stroke-opacity=".55" stroke-width="4" stroke-dasharray="3 14" stroke-linecap="round" fill="none"/>
    <g clip-path="url(#{p}_clip)">
      <path d="M 120 210 L 300 90 L 360 110 L 160 300 Z" fill="url(#{p}_shine)" opacity=".5"/>
      <ellipse cx="256" cy="392" rx="150" ry="70" fill="#7A2E0E" opacity=".25"/>
    </g>
    <!-- embossed PULSE P -->
    <rect x="204" y="168" width="42" height="180" rx="21" fill="#A84E16" opacity=".55" transform="translate(4 5)"/>
    <path d="M 232 190 H 286 A 52 52 0 0 1 286 294 H 232" stroke="#A84E16" stroke-opacity=".55" stroke-width="42" stroke-linecap="round" fill="none" transform="translate(4 5)"/>
    <rect x="204" y="168" width="42" height="180" rx="21" fill="#FFF2B8"/>
    <path d="M 232 190 H 286 A 52 52 0 0 1 286 294 H 232" stroke="#FFF2B8" stroke-width="42" stroke-linecap="round" fill="none"/>
    <path d="M 218 186 V 250" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" opacity=".8"/>
    <path d="M 250 176 H 286 A 38 38 0 0 1 322 198" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" opacity=".7" fill="none"/>
    {sparkle(388, 140, 36, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(122, 330, 20, "#FFF2B8", 0.9, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#FFB13D")


def reward_starlight_shard():
    p = "rw3"
    defs = (
        lin_grad(f"{p}_outer", [(0, "#FFF6C8"), (0.35, "#FFD24A"), (0.65, "#FF7AC8"), (1, "#8B4DFF")])
        + lin_grad(f"{p}_inner", [(0, "#FFFFFF"), (0.45, "#FFE38A"), (1, "#FF7AC8")])
        + lin_grad(f"{p}_edge", [(0, "#FFFFFF", 0.95), (0.5, "#FFFFFF", 0.3), (1, "#FFFFFF", 0.75)])
    )
    star = star_path(256, 256, 178, 66, 5, -math.pi / 2, 0.22)
    star_in = star_path(256, 256, 112, 42, 5, -math.pi / 2, 0.22)
    c = f"""
    <path d="{star}" fill="url(#{p}_outer)" stroke="url(#{p}_edge)" stroke-width="7" stroke-linejoin="round"/>
    <path d="{star_in}" fill="url(#{p}_inner)" opacity=".92"/>
    <path d="M 256 96 L 286 214 L 256 256 L 226 214 Z" fill="#FFFFFF" opacity=".28"/>
    <path d="M 256 256 L 286 214 L 408 236 L 304 300 Z" fill="#FFFFFF" opacity=".18"/>
    <path d="M 256 256 L 304 300 L 330 410 L 256 330 Z" fill="#5B2BFF" opacity=".22"/>
    <path d="M 256 256 L 208 300 L 182 410 L 256 330 Z" fill="#FFFFFF" opacity=".16"/>
    <path d="M 256 256 L 104 236 L 208 300 Z" fill="#5B2BFF" opacity=".16"/>
    <path d="M 256 100 V 250" stroke="#FFFFFF" stroke-opacity=".8" stroke-width="7" stroke-linecap="round"/>
    {sparkle(392, 140, 38, "#FFFFFF", 0.95, 0.16, None, 12)}
    {sparkle(118, 350, 24, "#FFF2B8", 0.92, 0.18)}
    {sparkle(380, 386, 18, "#FFD9F2", 0.9, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#FF7AC8")


def reward_melody_key():
    p = "rw4"
    defs = (
        lin_grad(f"{p}_metal", [(0, "#D9FBFF"), (0.35, "#22D3EE"), (0.7, "#6D4DFF"), (1, "#FF4FA8")])
        + lin_grad(f"{p}_gold", [(0, "#FFF6C8"), (0.5, "#FFD24A"), (1, "#FF8A3D")])
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.9), (1, "#FFFFFF", 0.0)])
    )
    c = f"""
    <g transform="rotate(-28 256 256)">
      <circle cx="190" cy="196" r="86" stroke="url(#{p}_metal)" stroke-width="34" fill="none"/>
      <circle cx="190" cy="196" r="86" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="6" fill="none"/>
      <circle cx="190" cy="196" r="46" fill="url(#{p}_gold)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="5"/>
      <path d="{star_path(190, 196, 30, 13, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".85"/>
      <rect x="252" y="238" width="38" height="196" rx="19" fill="url(#{p}_metal)" transform="rotate(-45 271 336)"/>
      <rect x="330" y="330" width="86" height="34" rx="17" fill="url(#{p}_metal)" transform="rotate(-45 373 347)"/>
      <rect x="356" y="368" width="62" height="34" rx="17" fill="url(#{p}_metal)" transform="rotate(-45 387 385)"/>
      <rect x="304" y="368" width="34" height="58" rx="17" fill="url(#{p}_gold)" transform="rotate(-45 321 397)"/>
      <path d="M 118 164 A 86 86 0 0 1 190 110" stroke="url(#{p}_hl)" stroke-width="10" stroke-linecap="round" fill="none"/>
      <path d="M 288 300 L 372 384" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="8" stroke-linecap="round"/>
    </g>
    {sparkle(392, 132, 34, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(116, 356, 22, "#B9F6FF", 0.92, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#22D3EE")


def reward_neon_ticket():
    p = "rw5"
    defs = (
        lin_grad(f"{p}_fill", [(0, "#FF4FA8"), (0.5, "#FF7A59"), (1, "#FFD24A")], x1="0%", y1="0%", x2="100%", y2="100%")
        + lin_grad(f"{p}_gloss", [(0, "#FFFFFF", 0.55), (1, "#FFFFFF", 0.0)], x1="0%", y1="0%", x2="0%", y2="100%")
        + lin_grad(f"{p}_rim", [(0, "#FFFFFF", 0.9), (0.5, "#FFFFFF", 0.2), (1, "#FFFFFF", 0.7)])
        + f'<mask id="{p}_mask"><rect x="0" y="0" width="512" height="512" fill="white"/><circle cx="86" cy="256" r="30" fill="black"/><circle cx="426" cy="256" r="30" fill="black"/></mask>'
        + f'<clipPath id="{p}_clip"><rect x="86" y="156" width="340" height="200" rx="34"/></clipPath>'
    )
    c = f"""
    <g transform="rotate(-10 256 256)" mask="url(#{p}_mask)">
      <rect x="86" y="156" width="340" height="200" rx="34" fill="url(#{p}_fill)"/>
      <g clip-path="url(#{p}_clip)">
        <path d="M 86 156 H 426 V 236 C 360 200 170 200 86 250 Z" fill="url(#{p}_gloss)" opacity=".55"/>
        <ellipse cx="256" cy="380" rx="220" ry="70" fill="#7A1B4E" opacity=".22"/>
      </g>
      <rect x="86" y="156" width="340" height="200" rx="34" stroke="url(#{p}_rim)" stroke-width="5" fill="none"/>
      <line x1="298" y1="176" x2="298" y2="336" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="4" stroke-dasharray="4 12" stroke-linecap="round"/>
      <circle cx="214" cy="256" r="56" fill="#FFFFFF" opacity=".18" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="4"/>
      <path d="{star_path(214, 256, 40, 17, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".95"/>
      {text_group("PULSE", "unbounded", "ExtraBold", 21, 345, 248, "#FFFFFF", anchor="middle", spacing=1)}
      {text_group("PASS", "manrope", "Bold", 17, 345, 280, "#FFFFFF", anchor="middle", spacing=3, opacity=0.85)}
      <rect x="319" y="298" width="52" height="10" rx="5" fill="#FFFFFF" opacity=".65"/>
    </g>
    {sparkle(402, 128, 32, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(112, 372, 22, "#FFF2B8", 0.92, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#FF7A59")


def reward_aurora_chest():
    p = "rw6"
    defs = (
        lin_grad(f"{p}_body", [(0, "#6D4DFF"), (0.5, "#3A1B9A"), (1, "#1B0B5E")])
        + lin_grad(f"{p}_lid", [(0, "#B9F6FF"), (0.35, "#22D3EE"), (0.7, "#8B4DFF"), (1, "#FF4FA8")])
        + lin_grad(f"{p}_gold", [(0, "#FFF6C8"), (0.5, "#FFD24A"), (1, "#FF8A3D")])
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.8), (1, "#FFFFFF", 0.0)])
        + rad_grad(f"{p}_gem", [(0, "#FFFFFF"), (0.4, "#7FE9FF"), (1, "#3F6BFF")], cx="35%", cy="30%", r="75%")
    )
    c = f"""
    <!-- feet -->
    <rect x="142" y="392" width="52" height="34" rx="14" fill="url(#{p}_gold)"/>
    <rect x="318" y="392" width="52" height="34" rx="14" fill="url(#{p}_gold)"/>
    <!-- body -->
    <rect x="126" y="244" width="260" height="164" rx="30" fill="url(#{p}_body)"/>
    <rect x="126" y="244" width="260" height="164" rx="30" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="4" fill="none"/>
    <!-- lid -->
    <path d="M 116 252 V 220 C 116 176 152 150 196 150 H 316 C 360 150 396 176 396 220 V 252 Z" fill="url(#{p}_lid)"/>
    <path d="M 116 252 V 220 C 116 176 152 150 196 150 H 316 C 360 150 396 176 396 220 V 252 Z" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5" fill="none"/>
    <path d="M 140 214 C 146 184 172 168 206 166" stroke="url(#{p}_hl)" stroke-width="10" stroke-linecap="round" fill="none"/>
    <!-- gold bands -->
    <rect x="168" y="150" width="28" height="258" fill="url(#{p}_gold)" opacity=".95"/>
    <rect x="316" y="150" width="28" height="258" fill="url(#{p}_gold)" opacity=".95"/>
    <rect x="116" y="238" width="280" height="24" rx="10" fill="url(#{p}_gold)"/>
    <rect x="116" y="238" width="280" height="24" rx="10" stroke="#FFFFFF" stroke-opacity=".4" stroke-width="3" fill="none"/>
    <!-- lock -->
    <rect x="212" y="222" width="88" height="86" rx="24" fill="url(#{p}_gold)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="4"/>
    <circle cx="256" cy="260" r="24" fill="url(#{p}_gem)" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="4"/>
    <circle cx="248" cy="252" r="7" fill="#FFFFFF" opacity=".8"/>
    <rect x="248" y="278" width="16" height="20" rx="8" fill="#8A4A1E" opacity=".65"/>
    <!-- glow seam -->
    <path d="M 132 254 H 380" stroke="#B9F6FF" stroke-opacity=".65" stroke-width="5" stroke-linecap="round"/>
    {sparkle(388, 138, 34, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(122, 320, 20, "#B9F6FF", 0.9, 0.18)}
    {sparkle(360, 380, 16, "#FFE6FA", 0.9, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#8B4DFF")


def reward_combo_core():
    p = "rw7"
    defs = (
        rad_grad(f"{p}_core", [(0, "#FFFFFF"), (0.25, "#B9F6FF"), (0.55, "#22D3EE"), (0.8, "#6D4DFF"), (1, "#2A0B6E")], cx="38%", cy="34%", r="72%")
        + lin_grad(f"{p}_ring1", [(0, "#FF4FA8"), (0.5, "#FFD24A"), (1, "#22D3EE")])
        + lin_grad(f"{p}_ring2", [(0, "#B9F6FF"), (0.5, "#8B5CFF"), (1, "#FF4FA8")])
        + lin_grad(f"{p}_bolt", [(0, "#FFFFFF"), (1, "#FFE38A")])
        + rad_grad(f"{p}_halo", [(0, "#22D3EE", 0.55), (0.6, "#8B5CFF", 0.22), (1, "#8B5CFF", 0.0)])
    )
    c = f"""
    <circle cx="256" cy="256" r="190" fill="url(#{p}_halo)"/>
    <ellipse cx="256" cy="256" rx="196" ry="72" transform="rotate(-24 256 256)" stroke="url(#{p}_ring1)" stroke-width="18" fill="none"/>
    <ellipse cx="256" cy="256" rx="196" ry="72" transform="rotate(28 256 256)" stroke="url(#{p}_ring2)" stroke-width="14" fill="none" opacity=".9"/>
    <circle cx="256" cy="256" r="104" fill="url(#{p}_core)"/>
    <circle cx="256" cy="256" r="104" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="5" fill="none"/>
    <ellipse cx="222" cy="214" rx="38" ry="22" transform="rotate(-32 222 214)" fill="#FFFFFF" opacity=".65"/>
    <path d="M 276 176 L 214 268 H 252 L 236 340 L 304 242 H 264 Z" fill="url(#{p}_bolt)" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="396" cy="196" r="13" fill="#FFD24A"/>
    <circle cx="112" cy="300" r="10" fill="#FF4FA8"/>
    {sparkle(392, 128, 36, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(120, 360, 22, "#B9F6FF", 0.92, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#6D4DFF")


def reward_lucky_capsule():
    p = "rw8"
    defs = (
        lin_grad(f"{p}_top", [(0, "#FFB9E6"), (0.4, "#FF4FA8"), (1, "#C42E9E")], x1="15%", y1="0%", x2="85%", y2="100%")
        + lin_grad(f"{p}_bot", [(0, "#D9FBFF"), (0.4, "#22D3EE"), (1, "#5B4DFF")], x1="15%", y1="0%", x2="85%", y2="100%")
        + lin_grad(f"{p}_band", [(0, "#FFFFFF"), (0.5, "#FFE6FA"), (1, "#B9F6FF")])
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.85), (1, "#FFFFFF", 0.0)])
        + rad_grad(f"{p}_win", [(0, "#FFFFFF"), (0.45, "#FFE38A"), (1, "#FF7A59")], cx="35%", cy="30%", r="75%")
        + f'<clipPath id="{p}_clip"><rect x="176" y="106" width="160" height="300" rx="80"/></clipPath>'
    )
    c = f"""
    <g transform="rotate(-22 256 256)">
      <rect x="176" y="106" width="160" height="300" rx="80" fill="url(#{p}_bot)"/>
      <g clip-path="url(#{p}_clip)">
        <rect x="176" y="106" width="160" height="152" fill="url(#{p}_top)"/>
        <rect x="176" y="248" width="160" height="26" fill="url(#{p}_band)"/>
        <path d="M 176 106 H 336 V 190 C 290 160 220 160 176 196 Z" fill="url(#{p}_hl)" opacity=".5"/>
        <ellipse cx="256" cy="386" rx="120" ry="60" fill="#1B0B5E" opacity=".28"/>
      </g>
      <rect x="176" y="106" width="160" height="300" rx="80" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="5" fill="none"/>
      <circle cx="256" cy="258" r="48" fill="url(#{p}_win)" stroke="#FFFFFF" stroke-opacity=".8" stroke-width="5"/>
      <path d="{star_path(256, 258, 32, 14, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".95"/>
      <path d="M 204 150 C 210 130 226 122 244 120" stroke="url(#{p}_hl)" stroke-width="10" stroke-linecap="round" fill="none"/>
    </g>
    {sparkle(394, 132, 34, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(116, 356, 22, "#FFE6FA", 0.92, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#FF4FA8")


def reward_heart_note():
    p = "rw9"
    defs = (
        lin_grad(f"{p}_heart", [(0, "#FFB9D9"), (0.35, "#FF4FA8"), (0.75, "#FF3F6E"), (1, "#B01E6E")], x1="20%", y1="0%", x2="80%", y2="100%")
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.85), (1, "#FFFFFF", 0.0)])
        + lin_grad(f"{p}_note", [(0, "#FFFFFF"), (1, "#FFE6FA")])
    )
    c = f"""
    <path d="M 256 420 C 136 340 104 264 124 208 C 144 146 220 136 256 194 C 292 136 368 146 388 208 C 408 264 376 340 256 420 Z" fill="url(#{p}_heart)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5"/>
    <path d="M 164 214 C 176 178 214 168 238 188" stroke="url(#{p}_hl)" stroke-width="14" stroke-linecap="round" fill="none"/>
    <ellipse cx="256" cy="392" rx="120" ry="44" fill="#6E0B3A" opacity=".22"/>
    <!-- music note -->
    <ellipse cx="222" cy="316" rx="30" ry="23" transform="rotate(-18 222 316)" fill="url(#{p}_note)"/>
    <ellipse cx="316" cy="298" rx="30" ry="23" transform="rotate(-18 316 298)" fill="url(#{p}_note)"/>
    <rect x="238" y="196" width="18" height="118" rx="9" fill="url(#{p}_note)"/>
    <rect x="332" y="178" width="18" height="118" rx="9" fill="url(#{p}_note)"/>
    <path d="M 238 200 L 350 180 V 220 L 238 240 Z" fill="url(#{p}_note)"/>
    {sparkle(392, 136, 34, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(118, 330, 22, "#FFE6FA", 0.92, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#FF4FA8")


def reward_star_trophy():
    p = "rw10"
    defs = (
        lin_grad(f"{p}_gold", [(0, "#FFF6C8"), (0.35, "#FFD24A"), (0.7, "#FF9A3D"), (1, "#E05A2E")], x1="10%", y1="0%", x2="90%", y2="100%")
        + lin_grad(f"{p}_gold2", [(0, "#FFE38A"), (0.5, "#FFB13D"), (1, "#D86A2E")])
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.9), (1, "#FFFFFF", 0.0)])
        + lin_grad(f"{p}_base", [(0, "#6D4DFF"), (0.5, "#3A1B9A"), (1, "#1B0B5E")])
    )
    c = f"""
    <!-- handles -->
    <path d="M 176 170 H 132 C 110 170 104 192 112 214 C 126 260 164 280 204 282" stroke="url(#{p}_gold2)" stroke-width="26" stroke-linecap="round" fill="none"/>
    <path d="M 336 170 H 380 C 402 170 408 192 400 214 C 386 260 348 280 308 282" stroke="url(#{p}_gold2)" stroke-width="26" stroke-linecap="round" fill="none"/>
    <!-- cup -->
    <path d="M 170 128 H 342 V 210 C 342 280 306 318 256 318 C 206 318 170 280 170 210 Z" fill="url(#{p}_gold)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5"/>
    <path d="M 190 148 V 208 C 190 250 206 278 232 292" stroke="url(#{p}_hl)" stroke-width="12" stroke-linecap="round" fill="none"/>
    <!-- stem and base -->
    <rect x="234" y="314" width="44" height="52" rx="14" fill="url(#{p}_gold2)"/>
    <rect x="196" y="356" width="120" height="26" rx="13" fill="url(#{p}_gold)"/>
    <rect x="164" y="380" width="184" height="42" rx="18" fill="url(#{p}_base)" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="4"/>
    <rect x="184" y="390" width="70" height="8" rx="4" fill="#FFFFFF" opacity=".35"/>
    <!-- star -->
    <path d="{star_path(256, 210, 58, 25, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".9"/>
    <path d="{star_path(256, 210, 38, 16, 5, -math.pi / 2, 0.25)}" fill="#FFB13D" opacity=".65"/>
    {sparkle(392, 128, 36, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(116, 320, 22, "#FFF2B8", 0.92, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#FFB13D")


def reward_royal_crown():
    p = "rw11"
    defs = (
        lin_grad(f"{p}_gold", [(0, "#FFF6C8"), (0.3, "#FFD24A"), (0.65, "#FF9A3D"), (1, "#E05A2E")], x1="10%", y1="0%", x2="90%", y2="100%")
        + lin_grad(f"{p}_gold2", [(0, "#FFE38A"), (0.5, "#FFB13D"), (1, "#D86A2E")])
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.9), (1, "#FFFFFF", 0.0)])
        + rad_grad(f"{p}_gem1", [(0, "#FFFFFF"), (0.4, "#7FE9FF"), (1, "#3F6BFF")], cx="35%", cy="30%", r="75%")
        + rad_grad(f"{p}_gem2", [(0, "#FFFFFF"), (0.4, "#FF9BDD"), (1, "#C42E9E")], cx="35%", cy="30%", r="75%")
    )
    c = f"""
    <path d="M 126 338 L 102 168 L 196 242 L 256 122 L 316 242 L 410 168 L 386 338 Z" fill="url(#{p}_gold)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="6" stroke-linejoin="round"/>
    <path d="M 126 338 L 102 168 L 196 242 L 256 122 L 316 242 L 410 168 L 386 338 Z" fill="none" stroke="url(#{p}_hl)" stroke-width="4" stroke-linejoin="round" opacity=".6"/>
    <circle cx="102" cy="160" r="22" fill="url(#{p}_gold2)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="4"/>
    <circle cx="256" cy="112" r="26" fill="url(#{p}_gold2)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="4"/>
    <circle cx="410" cy="160" r="22" fill="url(#{p}_gold2)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="4"/>
    <rect x="120" y="330" width="272" height="58" rx="26" fill="url(#{p}_gold2)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5"/>
    <rect x="142" y="342" width="110" height="10" rx="5" fill="#FFFFFF" opacity=".45"/>
    <circle cx="256" cy="360" r="22" fill="url(#{p}_gem1)" stroke="#FFFFFF" stroke-opacity=".8" stroke-width="4"/>
    <circle cx="184" cy="360" r="15" fill="url(#{p}_gem2)" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="3"/>
    <circle cx="328" cy="360" r="15" fill="url(#{p}_gem2)" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="3"/>
    <path d="M 160 300 L 196 262" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="8" stroke-linecap="round"/>
    {sparkle(392, 126, 36, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(116, 300, 22, "#FFF2B8", 0.92, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#FFD24A")


def reward_mystery_box():
    p = "rw12"
    defs = (
        lin_grad(f"{p}_front", [(0, "#8B5CFF"), (0.5, "#5B2BFF"), (1, "#2A0B6E")])
        + lin_grad(f"{p}_top", [(0, "#D9C8FF"), (0.5, "#8B5CFF"), (1, "#5B2BFF")])
        + lin_grad(f"{p}_side", [(0, "#3A1B9A"), (1, "#1B0B4E")])
        + lin_grad(f"{p}_ribbon", [(0, "#FFF6C8"), (0.5, "#FFD24A"), (1, "#FF7A59")])
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.75), (1, "#FFFFFF", 0.0)])
        + lin_grad(f"{p}_q", [(0, "#FFFFFF"), (1, "#B9F6FF")])
    )
    c = f"""
    <!-- top face -->
    <polygon points="256,112 408,176 256,240 104,176" fill="url(#{p}_top)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="5" stroke-linejoin="round"/>
    <!-- side face -->
    <polygon points="408,176 408,376 256,440 256,240" fill="url(#{p}_side)" stroke="#FFFFFF" stroke-opacity=".3" stroke-width="5" stroke-linejoin="round"/>
    <!-- front face -->
    <polygon points="104,176 256,240 256,440 104,376" fill="url(#{p}_front)" stroke="#FFFFFF" stroke-opacity=".45" stroke-width="5" stroke-linejoin="round"/>
    <!-- ribbons -->
    <polygon points="180,144 220,128 372,192 332,208" fill="url(#{p}_ribbon)" opacity=".95"/>
    <polygon points="180,144 332,208 332,408 180,344" fill="url(#{p}_ribbon)" opacity=".9"/>
    <polygon points="332,208 372,192 372,392 332,408" fill="#D86A2E" opacity=".85"/>
    <!-- bow -->
    <path d="M 256 112 C 200 56 150 84 176 124 Z" fill="url(#{p}_ribbon)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="4"/>
    <path d="M 256 112 C 312 56 362 84 336 124 Z" fill="url(#{p}_ribbon)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="4"/>
    <circle cx="256" cy="116" r="22" fill="url(#{p}_ribbon)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="4"/>
    <!-- question mark -->
    {text_group("?", "unbounded", "Black", 150, 256, 372, "url(#" + p + "_q)", anchor="middle")}
    <path d="M 124 206 L 236 252" stroke="url(#{p}_hl)" stroke-width="10" stroke-linecap="round"/>
    {sparkle(394, 130, 36, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(116, 330, 22, "#FFE6FA", 0.92, 0.18)}
    {sparkle(388, 376, 16, "#B9F6FF", 0.9, 0.18)}
    """
    return _reward_wrap(p, defs, c, "#8B5CFF")


REWARDS = [
    ("reward_01_prism_gem", "Prism Gem", "Gemme prismatique", reward_prism_gem),
    ("reward_02_pulse_coin", "Pulse Coin", "Monnaie du jeu", reward_pulse_coin),
    ("reward_03_starlight_shard", "Starlight Shard", "Éclat stellaire", reward_starlight_shard),
    ("reward_04_melody_key", "Melody Key", "Clé musicale", reward_melody_key),
    ("reward_05_neon_ticket", "Neon Ticket", "Ticket événement", reward_neon_ticket),
    ("reward_06_aurora_chest", "Aurora Chest", "Coffre de récompense", reward_aurora_chest),
    ("reward_07_combo_core", "Combo Core", "Noyau de combo", reward_combo_core),
    ("reward_08_lucky_capsule", "Lucky Capsule", "Capsule mystère", reward_lucky_capsule),
    ("reward_09_heart_note", "Heart Note", "Note d'amour", reward_heart_note),
    ("reward_10_star_trophy", "Star Trophy", "Trophée étoilé", reward_star_trophy),
    ("reward_11_royal_crown", "Royal Crown", "Couronne royale", reward_royal_crown),
    ("reward_12_mystery_box", "Mystery Box", "Boîte mystère", reward_mystery_box),
]


# ----------------------------------------------------------------------------
# Progression badges (6)
# ----------------------------------------------------------------------------
BADGES = [
    ("badge_01_rookie", "I", "Rookie", ["#C97A4A", "#F0B58A", "#8A4A2E"], "#FFD0A8", 1),
    ("badge_02_rising", "II", "Rising", ["#9FB4D8", "#F4F8FF", "#5B6FA8"], "#D9E6FF", 2),
    ("badge_03_pro", "III", "Pro", ["#FFB13D", "#FFF0B8", "#D86A2E"], "#FFE38A", 3),
    ("badge_04_elite", "IV", "Elite", ["#5ADFFF", "#E6FBFF", "#3F6BFF"], "#B9F6FF", 4),
    ("badge_05_master", "V", "Master", ["#8B5CFF", "#FF9BDD", "#22D3EE"], "#FFB9F2", 5),
    ("badge_06_legend", "VI", "Legend", ["#FF4FA8", "#FFD24A", "#22D3EE"], "#FFF6C8", 6),
]


def badge_svg(slug, numeral, title, cols, glow, pips):
    p = "bg"
    c1, c2, c3 = cols
    defs = (
        lin_grad(f"{p}_metal", [(0, c2), (0.35, c1), (0.7, c2), (1, c3)], x1="10%", y1="0%", x2="90%", y2="100%")
        + lin_grad(f"{p}_inner", [(0, "#1B1238"), (0.55, "#2A1B5E"), (1, "#0C0722")], x1="0%", y1="0%", x2="100%", y2="100%")
        + lin_grad(f"{p}_ribbon", [(0, c1), (1, c3)])
        + lin_grad(f"{p}_hl", [(0, "#FFFFFF", 0.85), (1, "#FFFFFF", 0.0)])
        + lin_grad(f"{p}_num", [(0, "#FFFFFF"), (0.6, c2), (1, c1)])
        + blur_filter(f"{p}_glow", 28)
        + shadow_filter(f"{p}_sh", 0, 10, 12, "#05020F", 0.5)
    )
    shield = "M 256 54 L 408 108 V 258 C 408 350 342 416 256 456 C 170 416 104 350 104 258 V 108 Z"
    inner = "M 256 92 L 372 134 V 256 C 372 326 322 378 256 412 C 190 378 140 326 140 256 V 134 Z"
    # ribbon tails behind
    ribbon = f"""
    <path d="M 176 372 L 138 470 L 204 438 L 240 478 L 256 412 Z" fill="url(#{p}_ribbon)" opacity=".95"/>
    <path d="M 336 372 L 374 470 L 308 438 L 272 478 L 256 412 Z" fill="url(#{p}_ribbon)" opacity=".95"/>
    """
    pips_svg = ""
    for i in range(pips):
        ang = -math.pi / 2 + (i - (pips - 1) / 2) * 0.34
        px, py = 256 + math.cos(ang) * 118, 330 + math.sin(ang) * 62 + 12
        pips_svg += f'<path d="{star_path(px, py, 13, 5.5, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".95"/>'
    content = f"""
    <ellipse cx="256" cy="262" rx="190" ry="200" fill="{glow}" opacity=".38" filter="url(#{p}_glow)"/>
    {ribbon}
    <g filter="url(#{p}_sh)">
      <path d="{shield}" fill="url(#{p}_metal)" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="6" stroke-linejoin="round"/>
      <path d="{inner}" fill="url(#{p}_inner)" stroke="{c2}" stroke-opacity=".55" stroke-width="5" stroke-linejoin="round"/>
      <path d="M 256 92 L 372 134 V 256 C 372 326 322 378 256 412" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="4" fill="none"/>
    </g>
    <path d="M 150 148 C 176 112 214 98 256 94" stroke="url(#{p}_hl)" stroke-width="10" stroke-linecap="round" fill="none"/>
    <!-- emblem -->
    <circle cx="256" cy="212" r="76" fill="#FFFFFF" fill-opacity=".06" stroke="{c2}" stroke-opacity=".45" stroke-width="4"/>
    <path d="{star_path(256, 212, 62, 27, 5, -math.pi / 2, 0.25)}" fill="url(#{p}_metal)" opacity=".95"/>
    <path d="{star_path(256, 212, 38, 16, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".55"/>
    {text_group(numeral, "unbounded", "Black", 74, 256, 356, "url(#{p}_num)", anchor="middle", spacing=1)}
    {pips_svg}
    {sparkle(392, 118, 30, "#FFFFFF", 0.95, 0.16, None, 10)}
    {sparkle(118, 300, 18, glow, 0.9, 0.18)}
    """
    return svg_doc(content, 512, 512, defs)


def build_rewards():
    ensure_dirs(REWARD_DIR / "Icons", REWARD_DIR / "ProgressionBadges")
    for slug, title, sub, fn in REWARDS:
        svg = fn()
        save_vector(svg, REWARD_DIR / "Icons", slug, 512, 512)
    for slug, numeral, title, cols, glow, pips in BADGES:
        svg = badge_svg(slug, numeral, title, cols, glow, pips)
        save_vector(svg, REWARD_DIR / "ProgressionBadges", slug, 512, 512)
    items = [(REWARD_DIR / "Icons" / f"{s}.png", t, sub) for s, t, sub, _ in REWARDS]
    make_grid_preview(
        PREVIEWS / "rewards_overview.jpg",
        kicker="Rewards  /  12 Icons",
        title="Reward Collection",
        subtitle="Douze récompenses glossy : gemmes, monnaies, coffres, trophées et objets de collection.",
        items=items, columns=4, cell_size=300, accent="#FFD24A",
        glows=[(0.08, 0.05, 0.6, "#FF9A3D", 0.18), (0.92, 0.9, 0.55, "#FF3F9E", 0.16), (0.5, 0.1, 0.42, "#6D4DFF", 0.14)],
        extra_footer="12 icônes  •  PNG 512 × 512 + SVG  •  PULSE_ASSETS/Rewards/Icons/",
    )
    items = [(REWARD_DIR / "ProgressionBadges" / f"{s}.png", t, f"Palier {i + 1} / 6") for i, (s, n, t, c, g, p) in enumerate(BADGES)]
    make_grid_preview(
        PREVIEWS / "badges_overview.jpg",
        kicker="Rewards  /  Progression Badges",
        title="6 Progression Badges",
        subtitle="Rookie, Rising, Pro, Elite, Master et Legend — badges à pips pour niveaux, ligues et saisons.",
        items=items, columns=3, cell_size=300, accent="#FFD24A",
        extra_footer="6 badges  •  PNG 512 × 512 + SVG  •  PULSE_ASSETS/Rewards/ProgressionBadges/",
    )


if __name__ == "__main__":
    build_icons()
    build_rewards()
    print("icons + rewards done")
