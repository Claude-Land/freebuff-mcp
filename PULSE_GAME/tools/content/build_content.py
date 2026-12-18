#!/usr/bin/env python3
"""Build all PULSE original music, charts and songs.json deterministically.

Usage:
    ../.venv/bin/python tools/content/build_content.py
    ../.venv/bin/python tools/content/build_content.py --only aurora_drift
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[1]
OUT = GAME / "public" / "content"
sys.path.insert(0, str(HERE))

from charts import APPROACH, DIFFICULTIES, LEVEL_BASE, build_chart, build_tutorial_chart, _build_plans  # noqa: E402
from synth import (SONGS, TUTORIAL_SPEC, bar_sec, render_and_encode, song_by_id, target_duration)  # noqa: E402


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def level_for(idx: int, diff: str) -> int:
    di = DIFFICULTIES.index(diff)
    return LEVEL_BASE[diff] + ((idx + di) % 2)


def build_catalog(report: dict) -> dict:
    songs_out = []
    for idx, spec in enumerate(SONGS):
        sid = spec["id"]
        charts_meta = {}
        for di, diff in enumerate(DIFFICULTIES):
            chart_path = OUT / "charts" / f"{sid}_{diff}.json"
            if not chart_path.exists():
                raise SystemExit(f"Missing chart {chart_path}; run without --only first.")
            chart = json.loads(chart_path.read_text(encoding="utf-8"))
            charts_meta[diff] = {
                "file": f"charts/{sid}_{diff}.json",
                "level": chart["level"],
                "noteCount": chart["noteCount"],
                "approachTime": APPROACH[diff],
            }
        music_path = OUT / "music" / f"{sid}.mp3"
        if not music_path.exists():
            raise SystemExit(f"Missing music {music_path}; run without --only first.")
        songs_out.append({
            "id": sid,
            "title": spec["title"],
            "artist": "PULSE Sound Lab",
            "bpm": spec["bpm"],
            "key": spec["key"],
            "duration": round(target_duration(spec), 3),
            "offset": 0.0,
            "previewStart": round(24 * bar_sec(spec), 2),
            "music": f"music/{sid}.mp3",
            "background": f"assets/pulse/Backgrounds/{spec['environment']}.webp",
            "environment": spec["environment"],
            "environmentName": spec["environmentName"],
            "themeId": spec["themeId"],
            "accent": spec["accent"],
            "accent2": spec["accent2"],
            "tagline": spec["tagline"],
            "description": spec["description"],
            "charts": charts_meta,
        })
    t = TUTORIAL_SPEC
    tutorial = {
        "id": "tutorial",
        "title": t["title"],
        "music": "music/tutorial.mp3",
        "chart": "charts/tutorial.json",
        "background": f"assets/pulse/Backgrounds/{t['environment']}.webp",
        "accent": t["accent"],
        "accent2": t["accent2"],
    }
    return {"version": 1, "songs": songs_out, "tutorial": tutorial}


def build(only: str | None = None) -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "music").mkdir(exist_ok=True)
    (OUT / "charts").mkdir(exist_ok=True)
    report_path = OUT / "build_report.json"
    report: dict = {}
    if report_path.exists():
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except Exception:
            report = {}
    report.setdefault("songs", {})
    report.setdefault("charts", {})

    targets = [s for s in SONGS if only in (None, s["id"])]
    if only in (None, "tutorial"):
        targets_tut = [TUTORIAL_SPEC]
    else:
        targets_tut = []
    if only is not None and not targets and not targets_tut:
        raise SystemExit(f"Unknown song id: {only}")

    t_all = time.time()
    for spec in targets + targets_tut:
        sid = spec["id"]
        t0 = time.time()
        print(f"[{sid}] rendering audio...", flush=True)
        meta = render_and_encode(spec, OUT)
        report["songs"][sid] = meta
        if sid == "tutorial":
            chart = build_tutorial_chart()
            write_json(OUT / "charts" / "tutorial.json", chart)
            report["charts"]["tutorial"] = {
                "noteCount": chart["noteCount"], "counts": chart["counts"],
            }
            print(f"[{sid}] {meta['duration']:.2f}s audio, {chart['noteCount']} judged notes  ({time.time() - t0:.1f}s)", flush=True)
            continue
        idx = [s["id"] for s in SONGS].index(sid)
        counts_row = []
        for di, diff in enumerate(DIFFICULTIES):
            chart = build_chart(spec, diff, level_for(idx, diff))
            write_json(OUT / "charts" / f"{sid}_{diff}.json", chart)
            report["charts"][f"{sid}_{diff}"] = {
                "noteCount": chart["noteCount"], "counts": chart["counts"], "level": chart["level"],
            }
            counts_row.append(f"{diff[:1].upper()}{chart['level']}:{chart['noteCount']}")
        print(f"[{sid}] {meta['duration']:.2f}s audio, peak {meta['peak']:.3f}, rms {meta['rms']:.1f} dB, "
              f"{' '.join(counts_row)}  ({time.time() - t0:.1f}s)", flush=True)

    songs = build_catalog(report)
    write_json(OUT / "songs.json", songs)
    report["catalog"] = {
        "songs": len(songs["songs"]),
        "charts": len(DIFFICULTIES) * len(SONGS) + 1,
        "updatedOrder": [s["id"] for s in targets + targets_tut],
    }
    write_json(report_path, report)

    print("\nSummary")
    print(f"{'song':14s} {'bpm':>4s} {'dur':>6s} {'peak':>5s} {'rms':>6s}  charts (level:judged notes)")
    for s in songs["songs"]:
        m = report["songs"][s["id"]]
        ch = "  ".join(f"{d[0].upper()}{s['charts'][d]['level']}:{s['charts'][d]['noteCount']}" for d in DIFFICULTIES)
        print(f"{s['id']:14s} {s['bpm']:4d} {s['duration']:6.2f} {m['peak']:5.3f} {m['rms']:6.1f}  {ch}")
    mt = report["songs"].get("tutorial", {})
    if mt:
        print(f"{'tutorial':14s} {TUTORIAL_SPEC['bpm']:4d} {mt.get('duration', 0):6.2f} {mt.get('peak', 0):5.3f} {mt.get('rms', 0):6.1f}  {report['charts'].get('tutorial', {}).get('noteCount', 0)} judged notes")
    print(f"Done in {time.time() - t_all:.1f}s -> {OUT}")
    return report


def main() -> None:
    ap = argparse.ArgumentParser(description="Build PULSE music, charts and songs.json")
    ap.add_argument("--only", default=None, help="Regenerate only one song id (e.g. aurora_drift or tutorial)")
    args = ap.parse_args()
    build(args.only)


if __name__ == "__main__":
    main()
