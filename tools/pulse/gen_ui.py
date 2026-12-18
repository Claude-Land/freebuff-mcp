"""Generate the PULSE UI kit: buttons, cards, progress bars, score HUD, combo, navigation, difficulty, profile, tags."""
from __future__ import annotations

import math
from pathlib import Path

from common import OUT, PREVIEWS, ensure_dirs, font, hex_rgb
from preview_utils import add_glass_card, draw_header, make_bg, paste_fit
from svg_helpers import (
    blur_filter, lin_grad, rad_grad, save_vector, shadow_filter, sparkle, star_path, svg_doc, text_group,
)

UI = OUT / "UI"


def save_ui(stem, svg, w, h, subdir=""):
    d = UI / subdir if subdir else UI
    return save_vector(svg, d, stem, w, h)


def base_defs(p, c1="#6D4DFF", c2="#22D3EE", c3="#FF4FA8"):
    return (
        lin_grad(f"{p}_glass", [(0, "#FFFFFF", 0.17), (0.45, "#FFFFFF", 0.06), (1, "#FFFFFF", 0.025)], x1="0%", y1="0%", x2="0%", y2="100%")
        + lin_grad(f"{p}_rim", [(0, "#FFFFFF", 0.72), (0.35, "#FFFFFF", 0.14), (0.7, "#FFFFFF", 0.08), (1, "#FFFFFF", 0.42)], x1="0%", y1="0%", x2="100%", y2="100%")
        + lin_grad(f"{p}_dark", [(0, "#211640"), (0.55, "#130B2C"), (1, "#0A0618")], x1="0%", y1="0%", x2="0%", y2="100%")
        + lin_grad(f"{p}_gloss", [(0, "#FFFFFF", 0.55), (1, "#FFFFFF", 0.0)], x1="0%", y1="0%", x2="0%", y2="100%")
        + lin_grad(f"{p}_grad", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        + blur_filter(f"{p}_glow", 20)
        + blur_filter(f"{p}_sh", 14)
        + shadow_filter(f"{p}_dsh", 0, 10, 14, "#04020E", 0.5)
    )


def glass_panel(p, x, y, w, h, rx, glow="#6D4DFF", accent="#22D3EE", opacity=1.0, inner=True):
    """Reusable frosted glass panel with gradient rim and gloss."""
    clip = f'<clipPath id="{p}_pclip"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}"/></clipPath>'
    body = f"""
    <rect x="{x + 6}" y="{y + 14}" width="{w - 12}" height="{h - 8}" rx="{rx}" fill="#04020E" opacity=".5" filter="url(#{p}_sh)"/>
    <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="url(#{p}_dark)" opacity="{opacity}"/>
    <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="url(#{p}_glass)" opacity="{opacity}"/>
    <g clip-path="url(#{p}_pclip)">
      <ellipse cx="{x + w * 0.18}" cy="{y + h * 0.05}" rx="{w * 0.42}" ry="{h * 0.28}" fill="{glow}" opacity=".22" filter="url(#{p}_glow)"/>
      <ellipse cx="{x + w * 0.92}" cy="{y + h * 0.95}" rx="{w * 0.34}" ry="{h * 0.26}" fill="{accent}" opacity=".14" filter="url(#{p}_glow)"/>
      <path d="M {x + rx * 0.7:.1f} {y + 16} H {x + w - rx * 0.7:.1f}" stroke="#FFFFFF" stroke-opacity=".42" stroke-width="3" stroke-linecap="round"/>
      <path d="M {x + 16} {y + rx * 0.7:.1f} V {y + h - rx * 0.7:.1f}" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="3" stroke-linecap="round"/>
    </g>
    <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" stroke="url(#{p}_rim)" stroke-width="3"/>
    <rect x="{x + 5}" y="{y + 5}" width="{w - 10}" height="{h - 10}" rx="{max(4, rx - 5)}" stroke="#05020F" stroke-opacity=".35" stroke-width="2"/>
    """
    return clip + body


# ----------------------------------------------------------------------------
# Buttons
# ----------------------------------------------------------------------------
def button_svg(p, w, h, c1, c2, c3, base_col, glow, state="normal", label=None, pill=True):
    defs = base_defs(p, c1, c2, c3)
    defs += lin_grad(f"{p}_fill", [(0, c1), (0.55, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
    defs += lin_grad(f"{p}_base", [(0, base_col), (1, "#0A0618")], x1="0%", y1="0%", x2="0%", y2="100%")
    defs += f'<clipPath id="{p}_clip"><rect x="24" y="{24 if state != "pressed" else 34}" width="{w - 48}" height="{h - 58}" rx="{(h - 58) // 2 if pill else 42}"/></clipPath>'
    x, y, bw, bh = 24, (24 if state != "pressed" else 34), w - 48, h - 58
    rx = bh // 2 if pill else 42
    if state == "disabled":
        defs += lin_grad(f"{p}_fill", [(0, "#4A4560"), (0.5, "#3A3550"), (1, "#2A2640")], x1="0%", y1="0%", x2="100%", y2="100%")
        defs += lin_grad(f"{p}_base", [(0, "#1E1A2E"), (1, "#0A0618")])
    body = ""
    if state != "disabled":
        body += f'<rect x="{x + 10}" y="{y + 10}" width="{bw - 20}" height="{bh}" rx="{rx}" fill="{glow}" opacity="{0.42 if state != "pressed" else 0.22}" filter="url(#{p}_glow)"/>'
    body += f'<rect x="{x}" y="{y + 14}" width="{bw}" height="{bh}" rx="{rx}" fill="url(#{p}_base)"/>'
    body += f'<rect x="{x}" y="{y}" width="{bw}" height="{bh}" rx="{rx}" fill="url(#{p}_fill)"/>'
    body += f'<g clip-path="url(#{p}_clip)">'
    body += f'<path d="M {x} {y} H {x + bw} V {y + bh * 0.52} C {x + bw * 0.72} {y + bh * 0.34} {x + bw * 0.28} {y + bh * 0.34} {x} {y + bh * 0.52} Z" fill="url(#{p}_gloss)" opacity="{0.42 if state != "pressed" else 0.22}"/>'
    body += f'<ellipse cx="{x + bw * 0.5}" cy="{y + bh + 10}" rx="{bw * 0.42}" ry="{bh * 0.34}" fill="#05020F" opacity=".28"/>'
    body += f'<path d="M {x + rx * 0.8:.1f} {y + 18} H {x + bw * 0.46:.1f}" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="4" stroke-linecap="round"/>'
    body += "</g>"
    body += f'<rect x="{x}" y="{y}" width="{bw}" height="{bh}" rx="{rx}" stroke="url(#{p}_rim)" stroke-width="3.5"/>'
    if state == "disabled":
        body += f'<rect x="{x}" y="{y}" width="{bw}" height="{bh}" rx="{rx}" fill="#0A0618" opacity=".28"/>'
    if label:
        body += text_group(label, "outfit", "ExtraBold", 44, w / 2, y + bh / 2 + 16, "#FFFFFF", anchor="middle", spacing=2, opacity=0.95 if state != "disabled" else 0.45)
    if state != "disabled":
        body += sparkle(x + bw - 54, y + 30, 16, "#FFFFFF", 0.85, 0.17)
    return svg_doc(body, w, h, defs)


def build_buttons():
    specs = [
        ("btn_primary_normal", 720, 200, "#6D4DFF", "#7C5CFF", "#22D3EE", "#3A1B9A", "#6D4DFF", "normal", None, True),
        ("btn_primary_pressed", 720, 200, "#5A3DE0", "#6A4CE8", "#1CC8D8", "#2A1278", "#6D4DFF", "pressed", None, True),
        ("btn_primary_disabled", 720, 200, "#4A4560", "#3A3550", "#2A2640", "#1E1A2E", "#6D4DFF", "disabled", None, True),
        ("btn_secondary_normal", 720, 200, "#2A1B5E", "#1B1238", "#3A2B8E", "#0E0A22", "#22D3EE", "normal", None, True),
        ("btn_secondary_pressed", 720, 200, "#1E1448", "#130B2C", "#2A1B6B", "#080514", "#22D3EE", "pressed", None, True),
        ("btn_accent_normal", 720, 200, "#FF4FA8", "#FF6A8A", "#FFB13D", "#9A2A5E", "#FF4FA8", "normal", None, True),
        ("btn_dark_normal", 720, 200, "#2A2148", "#1B1238", "#130B2C", "#07040F", "#8B5CFF", "normal", None, True),
        ("btn_ghost_normal", 720, 200, "#FFFFFF", "#FFFFFF", "#FFFFFF", "#0A0618", "#8B5CFF", "normal", None, True),
        ("btn_pill_small", 420, 132, "#FF4FA8", "#B04DFF", "#6D4DFF", "#4A126E", "#FF4FA8", "normal", None, True),
    ]
    for stem, w, h, c1, c2, c3, base_col, glow, state, label, pill in specs:
        if stem == "btn_ghost_normal":
            p = "bt"
            defs = base_defs(p, c1, c2, c3)
            defs += f'<clipPath id="{p}_clip"><rect x="24" y="24" width="672" height="142" rx="71"/></clipPath>'
            body = (
                '<rect x="24" y="24" width="672" height="142" rx="71" fill="#FFFFFF" fill-opacity=".06"/>'
                '<g clip-path="url(#bt_clip)"><path d="M 24 24 H 696 V 104 C 520 66 200 66 24 104 Z" fill="url(#bt_gloss)" opacity=".22"/></g>'
                '<rect x="24" y="24" width="672" height="142" rx="71" stroke="url(#bt_rim)" stroke-width="3.5" stroke-dasharray="2 0"/>'
                '<rect x="34" y="34" width="652" height="122" rx="61" stroke="#FFFFFF" stroke-opacity=".14" stroke-width="2"/>'
            )
            save_ui(stem, svg_doc(body, w, h, defs), w, h, "Buttons")
            continue
        svg = button_svg("bt", w, h, c1, c2, c3, base_col, glow, state, label, pill)
        save_ui(stem, svg, w, h, "Buttons")
    # icon circle button
    p = "bc"
    defs = base_defs(p, "#6D4DFF", "#8B5CFF", "#22D3EE")
    defs += lin_grad(f"{p}_fill", [(0, "#6D4DFF"), (0.55, "#8B5CFF"), (1, "#22D3EE")], x1="15%", y1="0%", x2="85%", y2="100%")
    defs += lin_grad(f"{p}_base", [(0, "#3A1B9A"), (1, "#0A0618")])
    defs += f'<clipPath id="{p}_clip"><circle cx="128" cy="118" r="88"/></clipPath>'
    body = (
        '<circle cx="128" cy="128" r="96" fill="#6D4DFF" opacity=".45" filter="url(#bc_glow)"/>'
        '<circle cx="128" cy="130" r="92" fill="url(#bc_base)"/>'
        '<circle cx="128" cy="118" r="92" fill="url(#bc_fill)"/>'
        '<g clip-path="url(#bc_clip)"><path d="M 36 118 A 92 92 0 0 1 220 118 V 152 C 170 128 86 128 36 152 Z" fill="url(#bc_gloss)" opacity=".42"/>'
        '<ellipse cx="128" cy="216" rx="80" ry="34" fill="#05020F" opacity=".28"/></g>'
        '<circle cx="128" cy="118" r="92" stroke="url(#bc_rim)" stroke-width="4" fill="none"/>'
        '<circle cx="128" cy="118" r="82" stroke="#05020F" stroke-opacity=".25" stroke-width="3" fill="none"/>'
        + sparkle(204, 54, 18, "#FFFFFF", 0.9, 0.17)
    )
    save_ui("btn_icon_circle_normal", svg_doc(body, 256, 256, defs), 256, 256, "Buttons")
    # close button
    p = "bx"
    defs = base_defs(p, "#2A1B5E", "#1B1238", "#FF4FA8")
    defs += lin_grad(f"{p}_fill", [(0, "#3A1B5E"), (0.5, "#1B1238"), (1, "#0E0A22")])
    defs += f'<clipPath id="{p}_clip"><circle cx="90" cy="84" r="62"/></clipPath>'
    body = (
        '<circle cx="90" cy="90" r="68" fill="#FF4FA8" opacity=".35" filter="url(#bx_glow)"/>'
        '<circle cx="90" cy="92" r="64" fill="#07040F"/>'
        '<circle cx="90" cy="84" r="64" fill="url(#bx_fill)"/>'
        '<g clip-path="url(#bx_clip)"><path d="M 26 84 A 64 64 0 0 1 154 84 V 108 C 118 92 62 92 26 108 Z" fill="url(#bx_gloss)" opacity=".3"/></g>'
        '<circle cx="90" cy="84" r="64" stroke="url(#bx_rim)" stroke-width="3.5" fill="none"/>'
        '<path d="M 68 62 L 112 106 M 112 62 L 68 106" stroke="#FFFFFF" stroke-width="13" stroke-linecap="round"/>'
    )
    save_ui("btn_close", svg_doc(body, 180, 180, defs), 180, 180, "Buttons")


# ----------------------------------------------------------------------------
# Cards
# ----------------------------------------------------------------------------
def build_cards():
    # generic glass panel
    p = "cp"
    defs = base_defs(p)
    body = glass_panel(p, 20, 20, 960, 580, 52)
    save_ui("card_glass_panel", svg_doc(body, 1000, 620, defs), 1000, 620, "Cards")

    # song card
    p = "cs"
    defs = base_defs(p, "#6D4DFF", "#FF4FA8", "#22D3EE")
    defs += lin_grad(f"{p}_art", [(0, "#6D4DFF"), (0.45, "#FF4FA8"), (1, "#22D3EE")], x1="10%", y1="0%", x2="90%", y2="100%")
    defs += rad_grad(f"{p}_disc", [(0, "#2A1B5E"), (0.55, "#130B2C"), (1, "#07040F")], cx="40%", cy="35%", r="75%")
    defs += lin_grad(f"{p}_play", [(0, "#6D4DFF"), (1, "#22D3EE")])
    defs += f'<clipPath id="{p}_aclip"><rect x="44" y="70" width="260" height="260" rx="44"/></clipPath>'
    body = glass_panel(p, 16, 16, 768, 368, 44, glow="#FF4FA8", accent="#22D3EE")
    body += f"""
    <rect x="44" y="70" width="260" height="260" rx="44" fill="url(#{p}_art)"/>
    <g clip-path="url(#{p}_aclip)">
      <circle cx="174" cy="200" r="96" fill="url(#{p}_disc)" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="4"/>
      <circle cx="174" cy="200" r="66" stroke="#FFFFFF" stroke-opacity=".14" stroke-width="3" fill="none"/>
      <circle cx="174" cy="200" r="38" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="3" fill="none"/>
      <circle cx="174" cy="200" r="22" fill="url(#{p}_art)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="3"/>
      <circle cx="174" cy="200" r="6" fill="#FFF6FF"/>
      <path d="M 44 70 H 304 V 150 C 230 116 118 116 44 156 Z" fill="url(#{p}_gloss)" opacity=".4"/>
      <path d="M 76 110 C 92 88 118 82 142 82" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="6" stroke-linecap="round" fill="none"/>
    </g>
    <rect x="44" y="70" width="260" height="260" rx="44" stroke="url(#{p}_rim)" stroke-width="3.5"/>
    <!-- text placeholders -->
    <rect x="340" y="88" width="300" height="30" rx="15" fill="#FFFFFF" opacity=".9"/>
    <rect x="340" y="134" width="210" height="22" rx="11" fill="#FFFFFF" opacity=".42"/>
    <rect x="340" y="176" width="112" height="40" rx="20" fill="#6D4DFF" opacity=".85"/>
    <rect x="466" y="176" width="112" height="40" rx="20" fill="#FF4FA8" opacity=".75"/>
    <rect x="340" y="246" width="370" height="18" rx="9" fill="#FFFFFF" opacity=".14"/>
    <rect x="340" y="246" width="236" height="18" rx="9" fill="url(#{p}_play)"/>
    <circle cx="236" cy="246" r="10" fill="#FFFFFF" opacity=".9"/>
    <circle cx="680" cy="300" r="42" fill="url(#{p}_play)" stroke="url(#{p}_rim)" stroke-width="3.5"/>
    <path d="M 670 282 L 698 300 L 670 318 Z" fill="#FFFFFF"/>
    {sparkle(700, 74, 18, "#FFFFFF", 0.9, 0.17)}
    """
    save_ui("card_song", svg_doc(body, 800, 400, defs), 800, 400, "Cards")

    # reward card
    p = "cr"
    defs = base_defs(p, "#FF4FA8", "#FFB13D", "#22D3EE")
    defs += lin_grad(f"{p}_btn", [(0, "#FF4FA8"), (0.5, "#FF7A59"), (1, "#FFD24A")])
    defs += rad_grad(f"{p}_ped", [(0, "#FFFFFF", 0.35), (0.6, "#8B5CFF", 0.18), (1, "#8B5CFF", 0.0)])
    body = glass_panel(p, 16, 16, 608, 728, 48, glow="#FF4FA8", accent="#FFB13D")
    body += f"""
    <rect x="48" y="48" width="150" height="44" rx="22" fill="#FF4FA8" opacity=".9"/>
    {text_group("REWARD", "manrope", "Bold", 19, 123, 77, "#FFFFFF", anchor="middle", spacing=3)}
    <ellipse cx="320" cy="370" rx="230" ry="170" fill="url(#{p}_ped)"/>
    <ellipse cx="320" cy="486" rx="150" ry="28" fill="#05020F" opacity=".45" filter="url(#{p}_sh)"/>
    <ellipse cx="320" cy="478" rx="128" ry="22" fill="none" stroke="url(#{p}_rim)" stroke-width="3"/>
    <ellipse cx="320" cy="478" rx="92" ry="14" fill="#22D3EE" opacity=".18"/>
    <!-- placeholder icon frame -->
    <rect x="210" y="220" width="220" height="220" rx="54" fill="#FFFFFF" fill-opacity=".05" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="3" stroke-dasharray="10 12"/>
    {sparkle(456, 196, 24, "#FFFFFF", 0.9, 0.17)}
    {sparkle(176, 300, 16, "#FFE38A", 0.9, 0.18)}
    <rect x="160" y="556" width="320" height="28" rx="14" fill="#FFFFFF" opacity=".9"/>
    <rect x="220" y="600" width="200" height="20" rx="10" fill="#FFFFFF" opacity=".4"/>
    <rect x="120" y="648" width="400" height="66" rx="33" fill="url(#{p}_btn)" stroke="url(#{p}_rim)" stroke-width="3"/>
    <path d="M 150 664 H 360" stroke="#FFFFFF" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"/>
    """
    save_ui("card_reward", svg_doc(body, 640, 760, defs), 640, 760, "Cards")

    # profile card
    p = "cpr"
    defs = base_defs(p, "#6D4DFF", "#22D3EE", "#FF4FA8")
    defs += lin_grad(f"{p}_av", [(0, "#6D4DFF"), (0.5, "#FF4FA8"), (1, "#22D3EE")])
    defs += lin_grad(f"{p}_xp", [(0, "#22D3EE"), (1, "#6D4DFF")])
    defs += lin_grad(f"{p}_lv", [(0, "#FFD24A"), (1, "#FF7A59")])
    body = glass_panel(p, 16, 16, 868, 308, 44, glow="#6D4DFF", accent="#22D3EE")
    body += f"""
    <circle cx="150" cy="170" r="96" fill="url(#{p}_av)"/>
    <circle cx="150" cy="170" r="96" stroke="url(#{p}_rim)" stroke-width="5" fill="none"/>
    <circle cx="150" cy="170" r="82" fill="#0B0618" opacity=".25"/>
    <circle cx="150" cy="146" r="30" fill="#FFFFFF" opacity=".92"/>
    <path d="M 96 224 C 100 190 122 176 150 176 C 178 176 200 190 204 224 Z" fill="#FFFFFF" opacity=".92"/>
    <rect x="286" y="74" width="300" height="30" rx="15" fill="#FFFFFF" opacity=".9"/>
    <rect x="286" y="118" width="180" height="20" rx="10" fill="#FFFFFF" opacity=".4"/>
    <rect x="286" y="166" width="440" height="20" rx="10" fill="#FFFFFF" opacity=".14"/>
    <rect x="286" y="166" width="310" height="20" rx="10" fill="url(#{p}_xp)"/>
    <circle cx="596" cy="176" r="12" fill="#FFFFFF" stroke="#22D3EE" stroke-width="4"/>
    <rect x="286" y="212" width="130" height="40" rx="20" fill="#6D4DFF" opacity=".85"/>
    <rect x="430" y="212" width="130" height="40" rx="20" fill="#FF4FA8" opacity=".75"/>
    <polygon points="790,86 842,116 842,180 790,210 738,180 738,116" fill="url(#{p}_lv)" stroke="url(#{p}_rim)" stroke-width="4"/>
    {text_group("42", "unbounded", "ExtraBold", 38, 790, 166, "#FFFFFF", anchor="middle")}
    {text_group("LVL", "manrope", "Bold", 15, 790, 136, "#FFFFFF", anchor="middle", spacing=2, opacity=0.85)}
    """
    save_ui("card_profile", svg_doc(body, 900, 340, defs), 900, 340, "Cards")

    # leaderboard row
    p = "clr"
    defs = base_defs(p, "#FFD24A", "#FF7A59", "#FF4FA8")
    defs += lin_grad(f"{p}_rank", [(0, "#FFD24A"), (1, "#FF7A59")])
    defs += lin_grad(f"{p}_av", [(0, "#6D4DFF"), (1, "#22D3EE")])
    body = glass_panel(p, 10, 10, 900, 120, 34, glow="#FFB13D", accent="#FF4FA8")
    body += f"""
    <polygon points="76,28 108,46 108,84 76,102 44,84 44,46" fill="url(#{p}_rank)" stroke="url(#{p}_rim)" stroke-width="3"/>
    {text_group("1", "unbounded", "ExtraBold", 34, 76, 80, "#FFFFFF", anchor="middle")}
    <circle cx="166" cy="70" r="36" fill="url(#{p}_av)" stroke="url(#{p}_rim)" stroke-width="3"/>
    <circle cx="166" cy="60" r="11" fill="#FFFFFF" opacity=".9"/>
    <path d="M 146 88 C 148 76 156 72 166 72 C 176 72 184 76 186 88 Z" fill="#FFFFFF" opacity=".9"/>
    <rect x="226" y="46" width="240" height="22" rx="11" fill="#FFFFFF" opacity=".9"/>
    <rect x="226" y="80" width="150" height="16" rx="8" fill="#FFFFFF" opacity=".4"/>
    <rect x="650" y="42" width="200" height="56" rx="28" fill="#FFFFFF" fill-opacity=".08" stroke="url(#{p}_rim)" stroke-width="2.5"/>
    {text_group("128,450", "unbounded", "Bold", 24, 750, 79, "#FFFFFF", anchor="middle")}
    """
    save_ui("card_leaderboard_row", svg_doc(body, 920, 140, defs), 920, 140, "Cards")

    # album placeholder
    p = "ca"
    defs = base_defs(p, "#6D4DFF", "#FF4FA8", "#22D3EE")
    defs += lin_grad(f"{p}_bg", [(0, "#6D4DFF"), (0.45, "#FF4FA8"), (1, "#22D3EE")], x1="10%", y1="0%", x2="90%", y2="100%")
    defs += rad_grad(f"{p}_disc", [(0, "#2A1B5E"), (0.55, "#130B2C"), (1, "#07040F")], cx="40%", cy="35%", r="75%")
    defs += f'<clipPath id="{p}_clip"><rect x="16" y="16" width="480" height="480" rx="92"/></clipPath>'
    body = f"""
    <rect x="16" y="16" width="480" height="480" rx="92" fill="url(#{p}_bg)"/>
    <g clip-path="url(#{p}_clip)">
      <circle cx="256" cy="256" r="176" fill="url(#{p}_disc)" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="6"/>
      <circle cx="256" cy="256" r="128" stroke="#FFFFFF" stroke-opacity=".12" stroke-width="4" fill="none"/>
      <circle cx="256" cy="256" r="82" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="4" fill="none"/>
      <circle cx="256" cy="256" r="46" fill="url(#{p}_bg)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5"/>
      <circle cx="256" cy="256" r="12" fill="#FFF6FF"/>
      <path d="M 16 16 H 496 V 190 C 380 130 150 130 16 200 Z" fill="url(#{p}_gloss)" opacity=".4"/>
      <path d="M 76 130 C 110 82 168 66 226 64" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="10" stroke-linecap="round" fill="none"/>
    </g>
    <rect x="16" y="16" width="480" height="480" rx="92" stroke="url(#{p}_rim)" stroke-width="5"/>
    {sparkle(430, 92, 30, "#FFFFFF", 0.9, 0.16)}
    """
    save_ui("card_album_placeholder", svg_doc(body, 512, 512, defs), 512, 512, "Cards")


# ----------------------------------------------------------------------------
# Progress
# ----------------------------------------------------------------------------
def build_progress():
    p = "pt"
    defs = base_defs(p)
    defs += lin_grad(f"{p}_track", [(0, "#0A0618"), (0.5, "#1B1238"), (1, "#0E0A22")])
    body = f"""
    <rect x="8" y="18" width="884" height="60" rx="30" fill="url(#{p}_track)" stroke="url(#{p}_rim)" stroke-width="3"/>
    <rect x="18" y="28" width="864" height="18" rx="9" fill="#05020F" opacity=".55"/>
    <path d="M 34 66 H 866" stroke="#FFFFFF" stroke-opacity=".08" stroke-width="3" stroke-linecap="round"/>
    """
    save_ui("progress_track", svg_doc(body, 900, 96, defs), 900, 96, "Progress")

    fills = [
        ("progress_fill_violet", [("#6D4DFF", 0), ("#8B5CFF", 0.5), ("#22D3EE", 1)], "#6D4DFF"),
        ("progress_fill_cyan", [("#22D3EE", 0), ("#3F8CFF", 0.5), ("#8B5CFF", 1)], "#22D3EE"),
        ("progress_fill_sunset", [("#FF4FA8", 0), ("#FF7A59", 0.5), ("#FFD24A", 1)], "#FF7A59"),
        ("progress_fill_rainbow", [("#6D4DFF", 0), ("#22D3EE", 0.35), ("#FFD24A", 0.7), ("#FF4FA8", 1)], "#FF4FA8"),
    ]
    for stem, stops, glow in fills:
        p = "pf"
        defs = lin_grad(f"{p}_fill", [(o, c) for c, o in stops], x1="0%", y1="0%", x2="100%", y2="0%")
        defs += lin_grad(f"{p}_gloss", [(0, "#FFFFFF", 0.65), (1, "#FFFFFF", 0.0)])
        defs += blur_filter(f"{p}_glow", 12)
        defs += f'<clipPath id="{p}_clip"><rect x="8" y="8" width="884" height="48" rx="24"/></clipPath>'
        body = f"""
        <rect x="12" y="14" width="876" height="44" rx="22" fill="{glow}" opacity=".45" filter="url(#{p}_glow)"/>
        <rect x="8" y="8" width="884" height="48" rx="24" fill="url(#{p}_fill)"/>
        <g clip-path="url(#{p}_clip)">
          <path d="M 8 8 H 892 V 30 C 620 16 280 16 8 34 Z" fill="url(#{p}_gloss)" opacity=".5"/>
          <ellipse cx="450" cy="62" rx="420" ry="20" fill="#05020F" opacity=".22"/>
        </g>
        <rect x="8" y="8" width="884" height="48" rx="24" stroke="url(#{p}_rim)" stroke-width="2.5"/>
        """
        save_ui(stem, svg_doc(body, 900, 64, defs), 900, 64, "Progress")

    # segmented bar
    p = "ps"
    defs = base_defs(p)
    defs += lin_grad(f"{p}_seg", [(0, "#6D4DFF"), (0.5, "#22D3EE"), (1, "#FF4FA8")], x1="0%", y1="0%", x2="100%", y2="0%")
    defs += lin_grad(f"{p}_seg2", [(0, "#2A1B5E"), (1, "#130B2C")])
    segs = ""
    for i in range(10):
        x = 8 + i * 88.8
        fill = f"url(#{p}_seg)" if i < 7 else f"url(#{p}_seg2)"
        segs += f'<rect x="{x:.1f}" y="20" width="80" height="56" rx="20" fill="{fill}" stroke="url(#{p}_rim)" stroke-width="2.5"/>'
        if i < 7:
            segs += f'<path d="M {x + 14:.1f} 32 H {x + 66:.1f}" stroke="#FFFFFF" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"/>'
    save_ui("progress_segmented", svg_doc(segs, 900, 96, defs), 900, 96, "Progress")

    # progress ring
    p = "pr"
    defs = base_defs(p, "#6D4DFF", "#22D3EE", "#FF4FA8")
    defs += lin_grad(f"{p}_arc", [(0, "#6D4DFF"), (0.45, "#22D3EE"), (1, "#FF4FA8")], x1="0%", y1="0%", x2="100%", y2="100%")
    defs += blur_filter(f"{p}_glow", 14)
    r = 176
    circ = 2 * math.pi * r
    dash = circ * 0.74
    body = f"""
    <circle cx="256" cy="256" r="204" fill="#6D4DFF" opacity=".25" filter="url(#{p}_glow)"/>
    <circle cx="256" cy="256" r="196" fill="url(#{p}_dark)" opacity=".72"/>
    <circle cx="256" cy="256" r="196" stroke="url(#{p}_rim)" stroke-width="3" fill="none"/>
    <circle cx="256" cy="256" r="{r}" stroke="#FFFFFF" stroke-opacity=".10" stroke-width="34" fill="none"/>
    <circle cx="256" cy="256" r="{r}" stroke="url(#{p}_arc)" stroke-width="34" stroke-linecap="round" fill="none" stroke-dasharray="{dash:.1f} {circ:.1f}" transform="rotate(-90 256 256)"/>
    <circle cx="256" cy="256" r="{r}" stroke="url(#{p}_arc)" stroke-width="52" stroke-linecap="round" fill="none" stroke-dasharray="{dash:.1f} {circ:.1f}" transform="rotate(-90 256 256)" opacity=".35" filter="url(#{p}_glow)"/>
    <circle cx="256" cy="256" r="132" stroke="#FFFFFF" stroke-opacity=".14" stroke-width="3" fill="none"/>
    <path d="M 140 180 A 176 176 0 0 1 256 80" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="8" stroke-linecap="round" fill="none"/>
    {text_group("74%", "unbounded", "ExtraBold", 62, 256, 278, "#FFFFFF", anchor="middle")}
    {sparkle(404, 112, 24, "#FFFFFF", 0.9, 0.17)}
    """
    save_ui("progress_ring_512", svg_doc(body, 512, 512, defs), 512, 512, "Progress")


# ----------------------------------------------------------------------------
# Score / judgments / digits
# ----------------------------------------------------------------------------
def build_score():
    p = "sp"
    defs = base_defs(p, "#6D4DFF", "#22D3EE", "#FF4FA8")
    defs += lin_grad(f"{p}_val", [(0, "#FFFFFF"), (0.55, "#D9FBFF"), (1, "#B9A8FF")], x1="0%", y1="0%", x2="100%", y2="0%")
    defs += lin_grad(f"{p}_star", [(0, "#FFD24A"), (1, "#FF7A59")])
    body = glass_panel(p, 14, 14, 692, 192, 44, glow="#6D4DFF", accent="#22D3EE")
    body += f"""
    <circle cx="104" cy="110" r="52" fill="url(#{p}_star)" stroke="url(#{p}_rim)" stroke-width="3"/>
    <path d="{star_path(104, 110, 32, 14, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".95"/>
    {text_group("SCORE", "manrope", "Bold", 20, 178, 86, "#C9B8FF", spacing=4)}
    {text_group("0,000,000", "unbounded", "ExtraBold", 50, 178, 152, f"url(#{p}_val)")}
    <rect x="178" y="170" width="360" height="6" rx="3" fill="url(#{p}_grad)" opacity=".8"/>
    {sparkle(650, 62, 18, "#FFFFFF", 0.85, 0.17)}
    """
    save_ui("score_plate", svg_doc(body, 720, 220, defs), 720, 220, "Score")

    p = "spi"
    defs = base_defs(p, "#6D4DFF", "#22D3EE", "#FF4FA8")
    defs += lin_grad(f"{p}_val", [(0, "#FFFFFF"), (1, "#B9F6FF")])
    body = glass_panel(p, 10, 10, 460, 120, 60, glow="#22D3EE", accent="#6D4DFF")
    body += f"""
    <circle cx="76" cy="70" r="36" fill="url(#{p}_grad)" stroke="url(#{p}_rim)" stroke-width="3"/>
    <path d="{star_path(76, 70, 22, 10, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".95"/>
    {text_group("SCORE", "manrope", "Bold", 16, 132, 56, "#C9B8FF", spacing=3)}
    {text_group("0,000,000", "unbounded", "ExtraBold", 31, 132, 98, f"url(#{p}_val)")}
    """
    save_ui("score_pill", svg_doc(body, 480, 140, defs), 480, 140, "Score")

    judgments = [
        ("judgment_perfect", "PERFECT", [("#FFFFFF", 0), ("#FFF2B8", 0.35), ("#FFD24A", 0.65), ("#FF8A5C", 1)], "#FFD24A"),
        ("judgment_great", "GREAT", [("#FFFFFF", 0), ("#B9F6FF", 0.4), ("#22D3EE", 0.75), ("#8B5CFF", 1)], "#22D3EE"),
        ("judgment_good", "GOOD", [("#FFFFFF", 0), ("#FFB9E6", 0.4), ("#FF4FA8", 0.75), ("#FF8A5C", 1)], "#FF4FA8"),
        ("judgment_miss", "MISS", [("#E6E0F5", 0), ("#B8B0D8", 0.5), ("#7A709E", 1)], "#8B7CFF"),
    ]
    for stem, word, stops, glow in judgments:
        p = "jd"
        defs = lin_grad(f"{p}_txt", [(o, c) for c, o in stops], x1="0%", y1="0%", x2="100%", y2="20%")
        defs += blur_filter(f"{p}_glow", 10)
        defs += blur_filter(f"{p}_sh", 8)
        size = 96 if len(word) <= 5 else 86
        txt = text_group(word, "unbounded", "Black", size, 350, 148, f"url(#{p}_txt)", anchor="middle", spacing=4, extra='stroke="#140A2A" stroke-width="4" stroke-linejoin="round"')
        body = f"""
        <g opacity="{0.3 if stem != 'judgment_miss' else 0.18}" filter="url(#{p}_glow)">{text_group(word, "unbounded", "Black", size, 350, 148, glow, anchor="middle", spacing=4)}</g>
        <g filter="url(#{p}_sh)" opacity=".6">{text_group(word, "unbounded", "Black", size, 350, 154, "#05020F", anchor="middle", spacing=4)}</g>
        {txt}
        <path d="M 150 190 C 250 206 450 206 550 190" stroke="url(#{p}_txt)" stroke-width="6" stroke-linecap="round" fill="none" opacity=".8"/>
        {sparkle(96, 84, 26, "#FFFFFF", 0.9, 0.16) if stem != 'judgment_miss' else ''}
        {sparkle(604, 84, 20, glow, 0.9, 0.18) if stem != 'judgment_miss' else ''}
        """
        save_ui(stem, svg_doc(body, 700, 240, defs), 700, 240, "Score")

    # score popup
    p = "pop"
    defs = lin_grad(f"{p}_txt", [(0, "#FFFFFF"), (0.35, "#FFE38A"), (0.7, "#FF7A59"), (1, "#FF4FA8")], x1="0%", y1="0%", x2="100%", y2="0%")
    defs += blur_filter(f"{p}_glow", 14)
    body = f"""
    <g filter="url(#{p}_glow)" opacity=".5">{text_group("+1,250", "unbounded", "ExtraBold", 72, 260, 108, "#FFB13D", anchor="middle", spacing=2)}</g>
    <g filter="url(#{p}_sh)" opacity=".65">{text_group("+1,250", "unbounded", "ExtraBold", 72, 260, 114, "#05020F", anchor="middle", spacing=2)}</g>
    {text_group("+1,250", "unbounded", "ExtraBold", 72, 260, 108, f"url(#{p}_txt)", anchor="middle", spacing=2, extra='stroke="#140A2A" stroke-width="3" stroke-linejoin="round"')}
    {sparkle(452, 52, 20, "#FFFFFF", 0.9, 0.17)}
    """
    save_ui("score_popup_plus", svg_doc(body, 520, 160, defs), 520, 160, "Score")

    # digits 0-9, x, +, %, comma
    digits = list("0123456789") + ["x", "+", "%", ","]
    ddir = UI / "Score" / "Digits"
    ensure_dirs(ddir)
    for ch in digits:
        p = "dg"
        defs = lin_grad(f"{p}_txt", [(0, "#FFFFFF"), (0.55, "#F2EAFF"), (1, "#B9D8FF")], x1="0%", y1="0%", x2="0%", y2="100%")
        defs += shadow_filter(f"{p}_sh", 0, 5, 5, "#05020F", 0.55)
        name = {"x": "x", "+": "plus", "%": "percent", ",": "comma"}.get(ch, ch)
        body = f'<g filter="url(#{p}_sh)">{text_group(ch, "unbounded", "ExtraBold", 112, 56, 122, f"url(#{p}_txt)", anchor="middle")}</g>'
        svg = svg_doc(body, 112, 152, defs)
        save_vector(svg, ddir, f"digit_{name}", 112, 152)


# ----------------------------------------------------------------------------
# Combo
# ----------------------------------------------------------------------------
def build_combo():
    p = "cb"
    defs = base_defs(p, "#FF4FA8", "#FF7A59", "#FFD24A")
    defs += lin_grad(f"{p}_flame", [(0, "#FFF2B8"), (0.4, "#FFD24A"), (0.75, "#FF7A59"), (1, "#FF3F9E")], x1="20%", y1="0%", x2="80%", y2="100%")
    defs += lin_grad(f"{p}_num", [(0, "#FFFFFF"), (0.5, "#FFE38A"), (1, "#FF7AC8")])
    body = glass_panel(p, 14, 14, 532, 232, 46, glow="#FF4FA8", accent="#FFD24A")
    body += f"""
    <path d="M 106 70 C 150 104 160 140 138 178 C 124 200 96 204 78 184 C 52 154 66 122 86 104 C 88 126 100 134 108 120 C 118 102 110 86 106 70 Z" fill="url(#{p}_flame)" stroke="url(#{p}_rim)" stroke-width="3"/>
    <path d="M 102 128 C 118 144 118 166 104 178 C 92 186 78 178 78 162 C 78 148 92 140 102 128 Z" fill="#FFF6D6" opacity=".85"/>
    {text_group("COMBO", "manrope", "Bold", 24, 190, 84, "#FFD9F2", spacing=5)}
    {text_group("×12", "unbounded", "Black", 78, 190, 176, f"url(#{p}_num)")}
    {sparkle(486, 58, 20, "#FFFFFF", 0.9, 0.17)}
    """
    save_ui("combo_plate", svg_doc(body, 560, 260, defs), 560, 260, "Combo")

    tiers = [
        ("combo_badge_x2", "×2", "#22D3EE", "#3F8CFF", "#6D4DFF", "#22D3EE"),
        ("combo_badge_x3", "×3", "#8B5CFF", "#B04DFF", "#FF4FA8", "#8B5CFF"),
        ("combo_badge_x4", "×4", "#FF4FA8", "#FF6A8A", "#FFB13D", "#FF4FA8"),
        ("combo_badge_x5", "×5", "#FFD24A", "#FF9A3D", "#FF4FA8", "#FFD24A"),
    ]
    for stem, label, c1, c2, c3, glow in tiers:
        p = "cx"
        defs = base_defs(p, c1, c2, c3)
        defs += lin_grad(f"{p}_fill", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        defs += lin_grad(f"{p}_base", [(0, "#3A1B5E"), (1, "#0A0618")])
        defs += f'<clipPath id="{p}_clip"><rect x="18" y="18" width="324" height="118" rx="59"/></clipPath>'
        body = f"""
        <rect x="26" y="26" width="308" height="118" rx="59" fill="{glow}" opacity=".45" filter="url(#{p}_glow)"/>
        <rect x="18" y="30" width="324" height="118" rx="59" fill="url(#{p}_base)"/>
        <rect x="18" y="18" width="324" height="118" rx="59" fill="url(#{p}_fill)"/>
        <g clip-path="url(#{p}_clip)"><path d="M 18 18 H 342 V 78 C 250 54 110 54 18 82 Z" fill="url(#{p}_gloss)" opacity=".45"/>
        <ellipse cx="180" cy="140" rx="140" ry="30" fill="#05020F" opacity=".25"/></g>
        <rect x="18" y="18" width="324" height="118" rx="59" stroke="url(#{p}_rim)" stroke-width="3.5"/>
        {text_group(label, "unbounded", "Black", 66, 180, 102, "#FFFFFF", anchor="middle")}
        {sparkle(306, 44, 16, "#FFFFFF", 0.9, 0.17)}
        """
        save_ui(stem, svg_doc(body, 360, 180, defs), 360, 180, "Combo")

    # flame
    p = "cf"
    defs = lin_grad(f"{p}_flame", [(0, "#FFF6C8"), (0.35, "#FFD24A"), (0.7, "#FF7A59"), (1, "#FF3F9E")], x1="20%", y1="0%", x2="80%", y2="100%")
    defs += lin_grad(f"{p}_inner", [(0, "#FFFFFF"), (0.6, "#FFE38A"), (1, "#FFB13D")])
    defs += blur_filter(f"{p}_glow", 16)
    body = f"""
    <path d="M 104 34 C 166 86 184 136 154 190 C 134 226 86 236 58 204 C 20 160 40 112 72 84 C 76 116 94 130 108 108 C 124 82 112 58 104 34 Z" fill="#FF7A59" opacity=".55" filter="url(#{p}_glow)"/>
    <path d="M 104 34 C 166 86 184 136 154 190 C 134 226 86 236 58 204 C 20 160 40 112 72 84 C 76 116 94 130 108 108 C 124 82 112 58 104 34 Z" fill="url(#{p}_flame)" stroke="url(#{p}_rim)" stroke-width="4"/>
    <path d="M 102 118 C 128 144 128 180 106 198 C 86 212 62 198 62 172 C 62 150 86 138 102 118 Z" fill="url(#{p}_inner)" opacity=".92"/>
    {sparkle(164, 62, 18, "#FFFFFF", 0.9, 0.17)}
    """
    save_ui("combo_flame", svg_doc(body, 200, 256, defs), 200, 256, "Combo")


# ----------------------------------------------------------------------------
# Navigation
# ----------------------------------------------------------------------------
def build_navigation():
    p = "tb"
    defs = lin_grad(f"{p}_bar", [(0, "#07040F", 0.92), (0.7, "#0E0A22", 0.72), (1, "#0E0A22", 0.0)], x1="0%", y1="0%", x2="0%", y2="100%")
    defs += lin_grad(f"{p}_line", [(0, "#6D4DFF", 0.0), (0.3, "#22D3EE", 0.8), (0.7, "#FF4FA8", 0.8), (1, "#FF4FA8", 0.0)], x1="0%", y1="0%", x2="100%", y2="0%")
    body = f"""
    <rect x="0" y="0" width="1920" height="140" fill="url(#{p}_bar)"/>
    <rect x="0" y="136" width="1920" height="4" fill="url(#{p}_line)"/>
    <path d="M 60 34 H 420" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="3" stroke-linecap="round"/>
    <rect x="760" y="22" width="400" height="44" rx="22" fill="#FFFFFF" fill-opacity=".07" stroke="url(#tb_rim)" stroke-width="2.5"/>
    <circle cx="792" cy="44" r="9" fill="#22D3EE"/>
    <rect x="816" y="36" width="150" height="16" rx="8" fill="#FFFFFF" opacity=".55"/>
    <circle cx="1840" cy="44" r="22" fill="#FFFFFF" fill-opacity=".08" stroke="url(#tb_rim)" stroke-width="2.5"/>
    """
    defs += lin_grad(f"{p}_rim", [(0, "#FFFFFF", 0.6), (1, "#FFFFFF", 0.12)])
    save_ui("top_bar", svg_doc(body, 1920, 140, defs), 1920, 140, "Navigation")

    p = "bd"
    defs = base_defs(p, "#6D4DFF", "#22D3EE", "#FF4FA8")
    body = glass_panel(p, 12, 12, 876, 136, 68, glow="#6D4DFF", accent="#22D3EE")
    for i in range(4):
        cx = 126 + i * 216
        body += f'<circle cx="{cx}" cy="80" r="42" fill="#FFFFFF" fill-opacity=".06" stroke="url(#{p}_rim)" stroke-width="2.5"/>'
        body += f'<circle cx="{cx}" cy="80" r="16" fill="#FFFFFF" opacity=".22"/>'
    body += f'<rect x="342" y="38" width="216" height="84" rx="42" fill="url(#{p}_grad)" opacity=".28" stroke="url(#{p}_rim)" stroke-width="2.5"/>'
    save_ui("bottom_dock", svg_doc(body, 900, 160, defs), 900, 160, "Navigation")

    for stem, active in [("tab_active", True), ("tab_inactive", False)]:
        p = "tab"
        defs = base_defs(p, "#6D4DFF", "#8B5CFF", "#22D3EE")
        if active:
            defs += lin_grad(f"{p}_fill", [(0, "#6D4DFF"), (0.55, "#8B5CFF"), (1, "#22D3EE")])
            body = f"""
            <rect x="14" y="16" width="232" height="86" rx="43" fill="#6D4DFF" opacity=".45" filter="url(#{p}_glow)"/>
            <rect x="10" y="10" width="240" height="90" rx="45" fill="url(#{p}_fill)" stroke="url(#{p}_rim)" stroke-width="3"/>
            <path d="M 42 24 H 218" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/>
            <circle cx="130" cy="55" r="14" fill="#FFFFFF" opacity=".85"/>
            """
        else:
            body = f"""
            <rect x="10" y="10" width="240" height="90" rx="45" fill="#FFFFFF" fill-opacity=".05" stroke="url(#{p}_rim)" stroke-width="2.5"/>
            <circle cx="130" cy="55" r="14" fill="#FFFFFF" opacity=".35"/>
            """
        save_ui(stem, svg_doc(body, 260, 110, defs), 260, 110, "Navigation")


# ----------------------------------------------------------------------------
# Difficulty
# ----------------------------------------------------------------------------
def build_difficulty():
    tiers = [
        ("difficulty_easy", "EASY", 1, "#15D6B0", "#22D3EE", "#3F8CFF"),
        ("difficulty_normal", "NORMAL", 2, "#3F8CFF", "#6D4DFF", "#8B5CFF"),
        ("difficulty_hard", "HARD", 3, "#FFB13D", "#FF7A59", "#FF4FA8"),
        ("difficulty_expert", "EXPERT", 4, "#FF4FA8", "#FF3F6E", "#8B3DFF"),
        ("difficulty_master", "MASTER", 5, "#8B3DFF", "#FF4FA8", "#FFD24A"),
    ]
    for stem, label, pips, c1, c2, c3 in tiers:
        p = "df"
        defs = base_defs(p, c1, c2, c3)
        defs += lin_grad(f"{p}_fill", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        defs += f'<clipPath id="{p}_clip"><rect x="10" y="10" width="400" height="100" rx="50"/></clipPath>'
        body = f"""
        <rect x="16" y="18" width="388" height="100" rx="50" fill="{c2}" opacity=".4" filter="url(#{p}_glow)"/>
        <rect x="10" y="10" width="400" height="100" rx="50" fill="url(#{p}_fill)"/>
        <g clip-path="url(#{p}_clip)"><path d="M 10 10 H 410 V 62 C 300 42 130 42 10 68 Z" fill="url(#{p}_gloss)" opacity=".4"/>
        <ellipse cx="210" cy="118" rx="170" ry="26" fill="#05020F" opacity=".25"/></g>
        <rect x="10" y="10" width="400" height="100" rx="50" stroke="url(#{p}_rim)" stroke-width="3.5"/>
        {text_group(label, "outfit", "ExtraBold", 38, 36, 72, "#FFFFFF", spacing=2)}
        """
        for i in range(5):
            px = 288 + i * 23
            fill = "#FFFFFF" if i < pips else "#FFFFFF"
            op = 0.95 if i < pips else 0.22
            body += f'<path d="{star_path(px, 60, 10, 4.4, 5, -math.pi / 2, 0.25)}" fill="{fill}" opacity="{op}"/>'
        save_ui(stem, svg_doc(body, 420, 120, defs), 420, 120, "Difficulty")

    for stem, full in [("difficulty_star_full", True), ("difficulty_star_empty", False)]:
        p = "ds"
        defs = lin_grad(f"{p}_fill", [(0, "#FFF2B8"), (0.5, "#FFD24A"), (1, "#FF8A3D")]) if full else lin_grad(f"{p}_fill", [(0, "#3A2B6E"), (1, "#1B1238")])
        defs += blur_filter(f"{p}_glow", 10)
        star = star_path(48, 50, 36, 16, 5, -math.pi / 2, 0.25)
        body = ""
        if full:
            body += f'<path d="{star}" fill="#FFD24A" opacity=".5" filter="url(#{p}_glow)"/>'
        body += f'<path d="{star}" fill="url(#{p}_fill)" stroke="url(#{p}_rim)" stroke-width="3" stroke-linejoin="round"/>'
        if full:
            body += '<path d="M 34 38 Q 42 28 54 26" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="5" stroke-linecap="round" fill="none"/>'
        save_ui(stem, svg_doc(body, 96, 96, defs + lin_grad(f"{p}_rim", [(0, "#FFFFFF", 0.8), (1, "#FFFFFF", 0.2)])), 96, 96, "Difficulty")


# ----------------------------------------------------------------------------
# Profile assets
# ----------------------------------------------------------------------------
def build_profile():
    # avatars
    avatars = [
        ("avatar_placeholder_01", "#6D4DFF", "#22D3EE", "cat"),
        ("avatar_placeholder_02", "#FF4FA8", "#FFB13D", "bot"),
        ("avatar_placeholder_03", "#22D3EE", "#8B5CFF", "astro"),
    ]
    for stem, c1, c2, kind in avatars:
        p = "av"
        defs = base_defs(p, c1, c2, "#FF4FA8")
        defs += lin_grad(f"{p}_bg", [(0, c1), (0.55, c2), (1, "#FF4FA8")], x1="10%", y1="0%", x2="90%", y2="100%")
        defs += lin_grad(f"{p}_face", [(0, "#FFFFFF"), (0.6, "#FFF6FF"), (1, "#D9C8FF")])
        defs += f'<clipPath id="{p}_clip"><circle cx="256" cy="256" r="220"/></clipPath>'
        body = f"""
        <circle cx="256" cy="256" r="228" fill="url(#{p}_bg)"/>
        <g clip-path="url(#{p}_clip)">
          <circle cx="160" cy="130" r="150" fill="#FFFFFF" opacity=".18"/>
          <circle cx="390" cy="410" r="150" fill="#0B0618" opacity=".22"/>
          <path d="M 40 40 H 472 V 190 C 360 130 150 130 40 200 Z" fill="url(#{p}_gloss)" opacity=".35"/>
        """
        if kind == "cat":
            body += f"""
            <path d="M 140 190 L 150 86 L 226 146 Z" fill="url(#{p}_face)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="5" stroke-linejoin="round"/>
            <path d="M 372 190 L 362 86 L 286 146 Z" fill="url(#{p}_face)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="5" stroke-linejoin="round"/>
            <path d="M 160 150 L 164 112 L 196 142 Z" fill="#FF7AC8"/><path d="M 352 150 L 348 112 L 316 142 Z" fill="#FF7AC8"/>
            <ellipse cx="256" cy="270" rx="146" ry="128" fill="url(#{p}_face)"/>
            <rect x="140" y="226" width="232" height="72" rx="36" fill="#130B2C"/>
            <ellipse cx="204" cy="262" rx="24" ry="18" fill="#22D3EE"/><ellipse cx="308" cy="262" rx="24" ry="18" fill="#22D3EE"/>
            <circle cx="196" cy="256" r="7" fill="#FFFFFF"/><circle cx="300" cy="256" r="7" fill="#FFFFFF"/>
            <path d="M 236 326 Q 256 344 276 326" stroke="#8B3DFF" stroke-width="9" stroke-linecap="round" fill="none"/>
            <ellipse cx="256" cy="304" rx="14" ry="10" fill="#FF7AC8"/>
            """
        elif kind == "bot":
            body += f"""
            <rect x="146" y="140" width="220" height="230" rx="84" fill="url(#{p}_face)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5"/>
            <rect x="120" y="196" width="36" height="96" rx="18" fill="#FF4FA8"/><rect x="356" y="196" width="36" height="96" rx="18" fill="#FF4FA8"/>
            <rect x="174" y="196" width="164" height="86" rx="43" fill="#130B2C"/>
            <circle cx="222" cy="238" r="22" fill="#22D3EE"/><circle cx="290" cy="238" r="22" fill="#22D3EE"/>
            <circle cx="214" cy="230" r="7" fill="#FFFFFF"/><circle cx="282" cy="230" r="7" fill="#FFFFFF"/>
            <path d="M 232 316 H 280" stroke="#8B3DFF" stroke-width="10" stroke-linecap="round"/>
            <rect x="244" y="86" width="24" height="58" rx="12" fill="url(#{p}_face)"/>
            <path d="{star_path(256, 76, 34, 14, 5, -math.pi / 2, 0.25)}" fill="#FFD24A" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="4"/>
            """
        else:
            body += f"""
            <circle cx="256" cy="268" r="152" fill="url(#{p}_face)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5"/>
            <ellipse cx="256" cy="270" rx="112" ry="92" fill="#130B2C"/>
            <circle cx="222" cy="258" r="20" fill="#22D3EE"/><circle cx="292" cy="258" r="20" fill="#FF7AC8"/>
            <circle cx="216" cy="252" r="6" fill="#FFFFFF"/><circle cx="286" cy="252" r="6" fill="#FFFFFF"/>
            <path d="M 232 308 Q 256 324 280 308" stroke="#B9F6FF" stroke-width="8" stroke-linecap="round" fill="none"/>
            <ellipse cx="256" cy="270" rx="190" ry="52" transform="rotate(-18 256 270)" stroke="#FFD24A" stroke-width="14" fill="none"/>
            <circle cx="256" cy="116" r="22" fill="#FFD24A"/>
            """
        body += f"""
        </g>
        <circle cx="256" cy="256" r="220" stroke="url(#{p}_rim)" stroke-width="8" fill="none"/>
        <circle cx="256" cy="256" r="206" stroke="#05020F" stroke-opacity=".25" stroke-width="4" fill="none"/>
        {sparkle(404, 112, 24, "#FFFFFF", 0.9, 0.17)}
        """
        save_ui(stem, svg_doc(body, 512, 512, defs), 512, 512, "Profile")

    # avatar frames
    for idx, (c1, c2, c3) in enumerate([("#22D3EE", "#6D4DFF", "#FF4FA8"), ("#FFD24A", "#FF7A59", "#FF4FA8"), ("#8B5CFF", "#22D3EE", "#FF4FA8")], start=1):
        p = "af"
        defs = base_defs(p, c1, c2, c3)
        defs += lin_grad(f"{p}_ring", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        body = f'<circle cx="256" cy="256" r="222" stroke="{c2}" stroke-width="26" opacity=".35" filter="url(#{p}_glow)" fill="none"/>'
        if idx == 1:
            body += f'<circle cx="256" cy="256" r="222" stroke="url(#{p}_ring)" stroke-width="22" fill="none"/>'
            body += '<circle cx="256" cy="256" r="236" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="4" fill="none"/>'
            for ang in (-45, 45, 135, 225):
                a = math.radians(ang)
                body += sparkle(256 + math.cos(a) * 224, 256 + math.sin(a) * 224, 28, "#FFFFFF", 0.95, 0.17)
        elif idx == 2:
            body += f'<circle cx="256" cy="256" r="222" stroke="url(#{p}_ring)" stroke-width="18" fill="none"/>'
            # wing / laurel arcs
            for side in (-1, 1):
                for k in range(5):
                    a = math.radians(-60 + k * 26)
                    x = 256 + side * math.cos(a) * 238
                    y = 256 + math.sin(a) * 238
                    body += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="34" ry="14" transform="rotate({(-side * (60 - k * 26)):.1f} {x:.1f} {y:.1f})" fill="url(#{p}_ring)" stroke="#FFFFFF" stroke-opacity=".45" stroke-width="3"/>'
            body += f'<path d="{star_path(256, 34, 30, 13, 5, -math.pi / 2, 0.25)}" fill="url(#{p}_ring)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="3"/>'
        else:
            # tech hex ring
            pts = []
            for k in range(6):
                a = math.radians(60 * k - 30)
                pts.append(f"{256 + math.cos(a) * 232:.1f},{256 + math.sin(a) * 232:.1f}")
            body += f'<polygon points="{" ".join(pts)}" stroke="{c2}" stroke-width="28" opacity=".35" filter="url(#{p}_glow)" fill="none"/>'
            body += f'<polygon points="{" ".join(pts)}" stroke="url(#{p}_ring)" stroke-width="20" stroke-linejoin="round" fill="none"/>'
            for k in range(6):
                a = math.radians(60 * k - 30)
                x, y = 256 + math.cos(a) * 232, 256 + math.sin(a) * 232
                body += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="16" fill="#FFF6FF" stroke="url(#{p}_ring)" stroke-width="5"/>'
        save_ui(f"avatar_frame_{idx:02d}", svg_doc(body, 512, 512, defs), 512, 512, "Profile")

    # level ring
    p = "lr"
    defs = base_defs(p, "#6D4DFF", "#22D3EE", "#FF4FA8")
    defs += lin_grad(f"{p}_ring", [(0, "#6D4DFF"), (0.45, "#22D3EE"), (1, "#FF4FA8")], x1="0%", y1="0%", x2="100%", y2="100%")
    body = f"""
    <circle cx="256" cy="256" r="214" stroke="#22D3EE" stroke-width="22" opacity=".3" filter="url(#{p}_glow)" fill="none"/>
    <circle cx="256" cy="256" r="214" stroke="url(#{p}_ring)" stroke-width="18" fill="none"/>
    <circle cx="256" cy="256" r="228" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="3" fill="none"/>
    <circle cx="256" cy="256" r="198" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="3" fill="none"/>
    <circle cx="256" cy="470" r="44" fill="url(#{p}_dark)" stroke="url(#{p}_ring)" stroke-width="6"/>
    <path d="{star_path(256, 470, 26, 11, 5, -math.pi / 2, 0.25)}" fill="#FFD24A"/>
    {sparkle(430, 96, 22, "#FFFFFF", 0.9, 0.17)}
    """
    save_ui("level_ring", svg_doc(body, 512, 512, defs), 512, 512, "Profile")

    # nameplate
    p = "np"
    defs = base_defs(p, "#6D4DFF", "#22D3EE", "#FF4FA8")
    body = glass_panel(p, 10, 10, 740, 120, 60, glow="#6D4DFF", accent="#22D3EE")
    body += f"""
    <rect x="34" y="34" width="14" height="72" rx="7" fill="url(#{p}_grad)"/>
    <circle cx="96" cy="70" r="26" fill="url(#{p}_grad)" stroke="url(#{p}_rim)" stroke-width="3"/>
    <path d="{star_path(96, 70, 15, 6.5, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" opacity=".95"/>
    <rect x="144" y="42" width="300" height="24" rx="12" fill="#FFFFFF" opacity=".9"/>
    <rect x="144" y="80" width="190" height="16" rx="8" fill="#FFFFFF" opacity=".4"/>
    <rect x="590" y="44" width="112" height="52" rx="26" fill="#FFFFFF" fill-opacity=".08" stroke="url(#{p}_rim)" stroke-width="2.5"/>
    {text_group("PRO", "manrope", "Bold", 20, 646, 77, "#FFE38A", anchor="middle", spacing=2)}
    """
    save_ui("nameplate", svg_doc(body, 760, 140, defs), 760, 140, "Profile")


# ----------------------------------------------------------------------------
# UI badges / tags
# ----------------------------------------------------------------------------
def build_tags():
    tags = [
        ("badge_new", "NEW", "#22D3EE", "#3F8CFF", "#6D4DFF", "#22D3EE"),
        ("badge_hot", "HOT", "#FF4FA8", "#FF5F7E", "#FFB13D", "#FF4FA8"),
        ("badge_limited", "LIMITED", "#FFD24A", "#FF9A3D", "#FF4FA8", "#FFD24A"),
        ("badge_ss", "SS", "#8B5CFF", "#FF4FA8", "#22D3EE", "#B18CFF"),
        ("badge_fc", "FC", "#15D6B0", "#22D3EE", "#3F8CFF", "#3FE6D0"),
        ("badge_clear", "CLEAR", "#6D4DFF", "#B04DFF", "#FF4FA8", "#8B5CFF"),
    ]
    for stem, label, c1, c2, c3, glow in tags:
        p = "tg"
        defs = base_defs(p, c1, c2, c3)
        defs += lin_grad(f"{p}_fill", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        defs += f'<clipPath id="{p}_clip"><rect x="8" y="8" width="304" height="96" rx="34"/></clipPath>'
        size = 44 if len(label) <= 3 else 34
        body = f"""
        <rect x="14" y="14" width="292" height="96" rx="34" fill="{glow}" opacity=".42" filter="url(#{p}_glow)"/>
        <rect x="8" y="8" width="304" height="96" rx="34" fill="url(#{p}_fill)"/>
        <g clip-path="url(#{p}_clip)"><path d="M 8 8 H 312 V 56 C 230 38 100 38 8 62 Z" fill="url(#{p}_gloss)" opacity=".45"/>
        <ellipse cx="160" cy="112" rx="130" ry="22" fill="#05020F" opacity=".25"/></g>
        <rect x="8" y="8" width="304" height="96" rx="34" stroke="url(#{p}_rim)" stroke-width="3.5"/>
        {text_group(label, "unbounded", "ExtraBold", size, 160, 72, "#FFFFFF", anchor="middle", spacing=2)}
        {sparkle(282, 34, 14, "#FFFFFF", 0.9, 0.17)}
        """
        save_ui(stem, svg_doc(body, 320, 128, defs), 320, 128, "Badges")


def build_all():
    build_buttons()
    build_cards()
    build_progress()
    build_score()
    build_combo()
    build_navigation()
    build_difficulty()
    build_profile()
    build_tags()
    print("UI kit done")


if __name__ == "__main__":
    build_all()
