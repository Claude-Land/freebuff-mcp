"""Build UI overview board and an in-context HUD mockup (preview only)."""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

from common import OUT, PREVIEWS, ensure_dirs, font, hex_rgb
from preview_utils import add_glass_card, draw_header, make_bg, paste_fit

UI = OUT / "UI"


def place(canvas, path, x, y, w, h, label=None, label_col=(204, 194, 236, 190)):
    im = Image.open(path).convert("RGBA").resize((int(w), int(h)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(im, (int(x), int(y)))
    if label:
        d = ImageDraw.Draw(canvas)
        d.text((x + w / 2, y + h + 12), label, font=font("manrope", 15, "SemiBold"), fill=label_col, anchor="ma")


def section(canvas, x, y, title, accent="#8B7CFF"):
    d = ImageDraw.Draw(canvas)
    r, g, b = hex_rgb(accent)
    d.rounded_rectangle([x, y + 6, x + 10, y + 26], radius=5, fill=(r, g, b, 255))
    d.text((x + 22, y), title.upper(), font=font("manrope", 19, "Bold"), fill=(255, 255, 255, 225))


def build_ui_overview():
    W, H = 1920, 2360
    canvas = make_bg(W, H, top="#130A2C", bottom="#05030E", glows=[(0.08, 0.04, 0.5, "#5B2BFF", 0.22), (0.92, 0.5, 0.45, "#FF3F9E", 0.12), (0.6, 0.96, 0.45, "#22D3EE", 0.10)])
    draw_header(canvas, "Interface  /  UI Kit", "PULSE UI Kit", "Composants glossy paysage pour écran mobile horizontal — PNG transparent + sources SVG.", accent="#8B7CFF", x=64, y=42)
    M = 64

    # ---------------- Buttons ----------------
    section(canvas, M, 170, "Buttons  /  États & variantes", "#8B7CFF")
    btns = [
        ("btn_primary_normal", "Primary"), ("btn_primary_pressed", "Pressed"), ("btn_primary_disabled", "Disabled"),
        ("btn_secondary_normal", "Secondary"), ("btn_accent_normal", "Accent"), ("btn_dark_normal", "Dark glass"),
        ("btn_ghost_normal", "Ghost"), ("btn_pill_small", "Pill small"), ("btn_icon_circle_normal", "Icon circle"), ("btn_close", "Close"),
    ]
    cw = (W - 2 * M - 4 * 18) / 5
    for i, (stem, label) in enumerate(btns):
        r, c = divmod(i, 5)
        x = M + c * (cw + 18)
        y = 212 + r * 132
        p = UI / "Buttons" / f"{stem}.png"
        im = Image.open(p).convert("RGBA")
        scale = min(cw / im.width, 104 / im.height)
        nw, nh = int(im.width * scale), int(im.height * scale)
        place(canvas, p, x + (cw - nw) / 2, y + (104 - nh) / 2, nw, nh, label)

    # ---------------- Cards ----------------
    section(canvas, M, 500, "Cards & Panels", "#22D3EE")
    place(canvas, UI / "Cards/card_song.png", 64, 540, 620, 310, "Song card")
    place(canvas, UI / "Cards/card_reward.png", 710, 540, 250, 297, "Reward card")
    place(canvas, UI / "Cards/card_profile.png", 986, 540, 560, 212, "Profile card")
    place(canvas, UI / "Cards/card_leaderboard_row.png", 986, 790, 560, 85, "Leaderboard row")
    place(canvas, UI / "Cards/card_album_placeholder.png", 1580, 540, 276, 276, "Album placeholder")
    place(canvas, UI / "Cards/card_glass_panel.png", 710, 862, 250, 155, "Glass panel")

    # ---------------- HUD & feedback ----------------
    section(canvas, M, 1060, "Progress, Score & Feedback", "#FF4FA8")
    # progress bars
    place(canvas, UI / "Progress/progress_track.png", 64, 1108, 720, 77)
    for i, (stem, lab) in enumerate([("progress_fill_violet", "Violet"), ("progress_fill_cyan", "Cyan"), ("progress_fill_sunset", "Sunset"), ("progress_fill_rainbow", "Rainbow")]):
        place(canvas, UI / "Progress" / f"{stem}.png", 64, 1196 + i * 60, 720, 51, None)
        d = ImageDraw.Draw(canvas)
        d.text((794, 1222 + i * 60), lab, font=font("manrope", 13, "SemiBold"), fill=(204, 194, 236, 180), anchor="lm")
    place(canvas, UI / "Progress/progress_segmented.png", 64, 1450, 720, 77, "Segmented progress")
    place(canvas, UI / "Progress/progress_ring_512.png", 64, 1570, 180, 180, "Progress ring")
    place(canvas, UI / "Score/score_plate.png", 300, 1580, 470, 144, "Score plate")
    place(canvas, UI / "Score/score_pill.png", 300, 1760, 380, 111, "Score pill")
    place(canvas, UI / "Score/score_popup_plus.png", 64, 1794, 220, 68, "Score popup")

    # right column
    place(canvas, UI / "Combo/combo_plate.png", 860, 1108, 400, 186, "Combo plate")
    place(canvas, UI / "Combo/combo_flame.png", 1280, 1108, 96, 123, "Flame")
    for i, stem in enumerate(["combo_badge_x2", "combo_badge_x3", "combo_badge_x4", "combo_badge_x5"]):
        r, c = divmod(i, 2)
        place(canvas, UI / "Combo" / f"{stem}.png", 1400 + c * 228, 1110 + r * 104, 212, 106)
    d = ImageDraw.Draw(canvas)
    d.text((1400, 1322), "Combo tiers ×2 → ×5", font=font("manrope", 15, "SemiBold"), fill=(204, 194, 236, 180))
    # judgments
    for i, (stem, lab) in enumerate([("judgment_perfect", "Perfect"), ("judgment_great", "Great"), ("judgment_good", "Good"), ("judgment_miss", "Miss")]):
        place(canvas, UI / "Score" / f"{stem}.png", 860 + i * 246, 1340, 236, 81, lab)
    # difficulty pills
    for i, (stem, lab) in enumerate([("difficulty_easy", "Easy"), ("difficulty_normal", "Normal"), ("difficulty_hard", "Hard"), ("difficulty_expert", "Expert"), ("difficulty_master", "Master")]):
        place(canvas, UI / "Difficulty" / f"{stem}.png", 860 + i * 198, 1480, 186, 53, lab)
    place(canvas, UI / "Difficulty/difficulty_star_full.png", 860, 1580, 64, 64, "Star full")
    place(canvas, UI / "Difficulty/difficulty_star_empty.png", 940, 1580, 64, 64, "Star empty")
    # tags
    for i, stem in enumerate(["badge_new", "badge_hot", "badge_limited", "badge_ss", "badge_fc", "badge_clear"]):
        place(canvas, UI / "Badges" / f"{stem}.png", 1040 + i * 132, 1574, 122, 49)
    d.text((1040, 1634), "Content tags", font=font("manrope", 15, "SemiBold"), fill=(204, 194, 236, 180))
    # navigation
    place(canvas, UI / "Navigation/bottom_dock.png", 860, 1690, 480, 85, "Bottom dock")
    place(canvas, UI / "Navigation/tab_active.png", 1370, 1690, 200, 85, "Tab active")
    place(canvas, UI / "Navigation/tab_inactive.png", 1590, 1690, 200, 85, "Tab inactive")
    place(canvas, UI / "Navigation/top_bar.png", 860, 1820, 960, 70, "Top bar 1920 × 140")

    # ---------------- Profile & customization ----------------
    section(canvas, M, 1930, "Profile & Customization", "#FFD24A")
    for i in range(3):
        av = Image.open(UI / f"Profile/avatar_placeholder_{i + 1:02d}.png").convert("RGBA").resize((176, 176), Image.Resampling.LANCZOS)
        fr = Image.open(UI / f"Profile/avatar_frame_{i + 1:02d}.png").convert("RGBA").resize((176, 176), Image.Resampling.LANCZOS)
        x = 64 + i * 196
        canvas.alpha_composite(av, (x, 1974))
        canvas.alpha_composite(fr, (x, 1974))
        d = ImageDraw.Draw(canvas)
        d.text((x + 88, 2162), f"Avatar + Frame {i + 1:02d}", font=font("manrope", 15, "SemiBold"), fill=(204, 194, 236, 190), anchor="ma")
    place(canvas, UI / "Profile/level_ring.png", 670, 1970, 190, 190, "Level ring")
    place(canvas, UI / "Profile/nameplate.png", 890, 1990, 520, 96, "Nameplate")
    place(canvas, UI / "Score/Digits/digit_1.png", 890, 2120, 42, 57)
    place(canvas, UI / "Score/Digits/digit_2.png", 936, 2120, 42, 57)
    place(canvas, UI / "Score/Digits/digit_8.png", 982, 2120, 42, 57)
    place(canvas, UI / "Score/Digits/digit_x.png", 1032, 2120, 42, 57)
    place(canvas, UI / "Score/Digits/digit_4.png", 1078, 2120, 42, 57)
    d = ImageDraw.Draw(canvas)
    d.text((1140, 2140), "Digits 0–9, ×, +, %, ,", font=font("manrope", 15, "SemiBold"), fill=(204, 194, 236, 190))
    place(canvas, UI / "Score/Digits/digit_9.png", 1500, 1970, 84, 114)
    place(canvas, UI / "Score/Digits/digit_9.png", 1590, 1970, 84, 114)
    place(canvas, UI / "Score/Digits/digit_percent.png", 1680, 1970, 84, 114)
    d.text((1500, 2096), "Score digits 112 × 152", font=font("manrope", 15, "SemiBold"), fill=(204, 194, 236, 190))

    d = ImageDraw.Draw(canvas)
    d.text((M, H - 42), "76 composants PNG + 76 sources SVG  •  PULSE_ASSETS/UI/", font=font("manrope", 17, "Medium"), fill=(190, 180, 224, 160))
    d.text((W - M, H - 42), "PULSE  •  PREMIUM RHYTHM GAME ASSETS", font=font("manrope", 16, "SemiBold"), fill=(190, 180, 224, 130), anchor="ra")
    ensure_dirs(PREVIEWS)
    canvas.convert("RGB").save(PREVIEWS / "ui_overview.jpg", quality=93, optimize=True, progressive=True, subsampling=1)


if __name__ == "__main__":
    build_ui_overview()
    print("ui overview done")
