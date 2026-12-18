"""Generate all orb assets: 20 core orbs, 6 material balls and 20 cosmetic skins."""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from PIL import Image

from common import OUT, PREVIEWS, ensure_dirs, save_png_array
from orb_defs import CORE_ORBS, MATERIAL_BALLS, COSMETIC_SKINS
from orb_engine import render_orb
from preview_utils import make_grid_preview

GROUP_STYLE = {
    "Glass": dict(accent="#5ADFFF", glows=[(0.08, 0.05, 0.6, "#2C6BFF", 0.24), (0.92, 0.92, 0.55, "#7A4DFF", 0.20), (0.55, 0.15, 0.45, "#2DE2E6", 0.09)]),
    "Chrome": dict(accent="#B18CFF", glows=[(0.08, 0.05, 0.6, "#6D3DFF", 0.26), (0.92, 0.88, 0.55, "#1FC8FF", 0.18), (0.5, 0.1, 0.42, "#FF4F9E", 0.08)]),
    "Jelly": dict(accent="#FF6FB7", glows=[(0.08, 0.05, 0.6, "#FF2E88", 0.20), (0.92, 0.9, 0.55, "#FF9A3D", 0.17), (0.5, 0.1, 0.42, "#7A3DFF", 0.12)]),
    "Energy": dict(accent="#6FE9FF", glows=[(0.08, 0.05, 0.6, "#5A32FF", 0.26), (0.92, 0.9, 0.55, "#FF3F9E", 0.16), (0.55, 0.1, 0.42, "#2FE4FF", 0.10)]),
}


def _render_def(d: dict, size: int, force: bool = False) -> Path:
    path = d.get("_path")
    if path is None:
        raise ValueError("missing path")
    if path.exists() and not force:
        return path
    t = time.time()
    arr = render_orb(size=size, material=d["material"], pal=d["pal"], shape=d["shape"], seed=d["seed"], params=d.get("params"))
    save_png_array(arr, path)
    print(f"  {path.name} ({time.time() - t:.1f}s)", flush=True)
    return path


def render_core(groups=None, force=False, size=1024):
    for d in CORE_ORBS:
        if groups and d["group"] not in groups:
            continue
        d["_path"] = OUT / "Orbs" / d["group"] / f"{d['slug']}.png"
        ensure_dirs(d["_path"].parent)
        _render_def(d, size, force)


def render_materials(force=False, size=768):
    ensure_dirs(OUT / "Materials")
    for d in MATERIAL_BALLS:
        d["_path"] = OUT / "Materials" / f"{d['slug']}.png"
        _render_def(d, size, force)


def render_skins(force=False, size=512):
    ensure_dirs(OUT / "Cosmetics" / "Skins" / "Balls")
    for d in COSMETIC_SKINS:
        d["_path"] = OUT / "Cosmetics" / "Skins" / "Balls" / f"{d['slug']}.png"
        _render_def(d, size, force)


def build_previews():
    ensure_dirs(PREVIEWS)
    # per-group previews
    for group in ["Glass", "Chrome", "Jelly", "Energy"]:
        items = []
        for d in CORE_ORBS:
            if d["group"] != group:
                continue
            p = OUT / "Orbs" / group / f"{d['slug']}.png"
            items.append((p, d["title"], f"{d['material'].upper()}  •  {d['shape'].upper()}"))
        st = GROUP_STYLE[group]
        make_grid_preview(
            PREVIEWS / f"orbs_{group.lower()}.jpg",
            kicker=f"Collection  /  Orbs  /  {group}",
            title=f"{group} Orbs",
            subtitle="Cinq boules 3D indépendantes — 1024 × 1024 px, PNG transparent, variées en couleur, forme et reflets.",
            items=items, columns=5, cell_size=300, accent=st["accent"], glows=st["glows"],
            extra_footer="Fichiers sources : PULSE_ASSETS/Orbs/" + group + "/",
        )
    # all 20 overview
    items = []
    for d in CORE_ORBS:
        p = OUT / "Orbs" / d["group"] / f"{d['slug']}.png"
        items.append((p, d["title"], d["material"].upper()))
    make_grid_preview(
        PREVIEWS / "orbs_overview.jpg",
        kicker="Core Collection  /  Orbs",
        title="PULSE Orb Collection",
        subtitle="20 orbes principaux — Glass, Chrome, Jelly et Energy. Rendu 3D procédural, éclairage studio, alpha transparent.",
        items=items, columns=5, cell_size=250, accent="#B18CFF",
        extra_footer="20 assets indépendants  •  1024 × 1024 px  •  PNG RGBA",
    )
    # materials
    items = []
    for d in MATERIAL_BALLS:
        p = OUT / "Materials" / f"{d['slug']}.png"
        fam = d["title"].split(" — ")[0]
        items.append((p, fam, d["title"].split(" — ")[1]))
    make_grid_preview(
        PREVIEWS / "materials_overview.jpg",
        kicker="Material Library  /  6 Families",
        title="PULSE Materials",
        subtitle="Glass, Chrome, Jelly, Holographic, Energy et Liquid — une identité visuelle immédiatement reconnaissable.",
        items=items, columns=3, cell_size=360, accent="#5ADFFF",
        glows=[(0.08, 0.05, 0.6, "#2C6BFF", 0.22), (0.92, 0.9, 0.55, "#FF3F9E", 0.16), (0.5, 0.1, 0.42, "#7A4DFF", 0.12)],
        extra_footer="Chaque matériau : bille 768 px + swatch 512 px + fiche technique.",
    )
    # skins
    items = []
    for i, d in enumerate(COSMETIC_SKINS):
        p = OUT / "Cosmetics" / "Skins" / "Balls" / f"{d['slug']}.png"
        items.append((p, d["title"], d["material"].upper()))
    make_grid_preview(
        PREVIEWS / "cosmetics_skins.jpg",
        kicker="Customization  /  Ball Skins",
        title="20 Cosmetic Ball Skins",
        subtitle="Collection débloquable : Holo, Liquid, Glass, Chrome, Jelly et Energy dans des palettes inédites.",
        items=items, columns=5, cell_size=250, accent="#FF6FB7",
        extra_footer="20 skins  •  512 × 512 px  •  PNG RGBA transparent",
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["core", "materials", "skins", "previews", "all"], default="all", nargs="?")
    ap.add_argument("--groups", nargs="*", default=None)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--size", type=int, default=None)
    args = ap.parse_args()
    t0 = time.time()
    if args.what in ("core", "all"):
        print("Rendering core orbs...", flush=True)
        render_core(args.groups, args.force, args.size or 1024)
    if args.what in ("materials", "all"):
        print("Rendering material balls...", flush=True)
        render_materials(args.force, args.size or 768)
    if args.what in ("skins", "all"):
        print("Rendering cosmetic skins...", flush=True)
        render_skins(args.force, args.size or 512)
    if args.what in ("previews", "all"):
        print("Building orb previews...", flush=True)
        build_previews()
    print(f"Done in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
