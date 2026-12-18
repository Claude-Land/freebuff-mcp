#!/usr/bin/env python3
"""Validate the generated PULSE content against docs/CONTENT_SPEC.md."""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[1]
CONTENT = GAME / "public" / "content"
sys.path.insert(0, str(HERE))

from synth import SONGS, TUTORIAL_SPEC, bar_sec, beat_sec, target_duration  # noqa: E402

DIFFS = ("easy", "normal", "hard", "expert")
GAP = {"easy": 0.30, "normal": 0.24, "hard": 0.19, "expert": 0.14}
RANGE = {"easy": (90, 150), "normal": (200, 300), "hard": (340, 460), "expert": (480, 650)}
APPROACH = {"easy": 2.6, "normal": 2.3, "hard": 2.0, "expert": 1.8}
REQUIRED_SONG_KEYS = {"id", "title", "artist", "bpm", "key", "duration", "offset", "previewStart", "music",
                      "background", "environment", "environmentName", "themeId", "accent", "accent2",
                      "tagline", "description", "charts"}
REQUIRED_CHART_KEYS = {"version", "songId", "difficulty", "level", "bpm", "duration", "offset", "approachTime",
                       "noteCount", "counts", "sections", "notes"}


def mp3_info(path: Path) -> dict:
    data = path.read_bytes()
    if len(data) < 4096:
        return {"error": "too small"}
    # find first MPEG audio frame sync
    idx = 0
    header = None
    for i in range(0, min(len(data) - 4, 4096)):
        if data[i] == 0xFF and (data[i + 1] & 0xE0) == 0xE0:
            b1, b2 = data[i + 1], data[i + 2]
            version = (b1 >> 3) & 3  # 3 = MPEG1
            layer = (b1 >> 1) & 3    # 1 = Layer III
            bitrate_idx = (b2 >> 4) & 0xF
            sr_idx = (b2 >> 2) & 3
            if version == 3 and layer == 1 and bitrate_idx not in (0, 15) and sr_idx != 3:
                header = (i, b1, b2, b3 := data[i + 3])
                break
    if header is None:
        return {"error": "no MPEG1 Layer III frame header found"}
    i, b1, b2, b3 = header
    bitrate_table = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
    bitrate = bitrate_table[(b2 >> 4) & 0xF]
    sr_table = [44100, 48000, 32000]
    sr = sr_table[(b2 >> 2) & 3]
    channel_mode = (b3 >> 6) & 3  # 0 = stereo
    est_duration = (len(data) - i) * 8.0 / (bitrate * 1000.0)
    return {"frame_offset": i, "bitrate": bitrate, "sample_rate": sr,
            "channels": 2 if channel_mode == 0 else 1, "est_duration": round(est_duration, 3),
            "bytes": len(data)}


def validate_chart(chart: dict, spec: dict, diff: str, path: Path, errors: list[str], is_tutorial: bool = False) -> dict:
    errs = errors
    tag = f"{path.name}: "
    if is_tutorial:
        need = REQUIRED_CHART_KEYS | {"tutorialSteps"}
    else:
        need = REQUIRED_CHART_KEYS
    missing = need - set(chart.keys())
    if missing:
        errs.append(tag + f"missing keys {sorted(missing)}")
    notes = chart.get("notes", [])
    if not notes:
        errs.append(tag + "no notes")
        return {}
    bpm = spec["bpm"]
    spb = beat_sec(spec)
    bs = bar_sec(spec)
    if chart.get("bpm") != bpm:
        errs.append(tag + f"bpm {chart.get('bpm')} != {bpm}")
    if abs(chart.get("duration", 0) - round(target_duration(spec), 3)) > 0.01:
        errs.append(tag + f"duration mismatch {chart.get('duration')}")
    if not is_tutorial and chart.get("approachTime") != APPROACH[diff]:
        errs.append(tag + f"approachTime mismatch {chart.get('approachTime')}")
    if not isinstance(chart.get("offset"), (int, float)):
        errs.append(tag + "offset must be a number")
    elif abs(chart.get("offset", 0)) > 0.5:
        errs.append(tag + f"offset {chart.get('offset')} out of range")
    sections = chart.get("sections")
    if not isinstance(sections, list) or not sections:
        errs.append(tag + "sections missing")
    elif not is_tutorial:
        if len(sections) != 8:
            errs.append(tag + f"sections count {len(sections)} != 8")
        else:
            cursor = 0.0
            for sec in sections:
                if not isinstance(sec, dict) or not {"id", "name", "startBar", "endBar", "start", "end"} <= set(sec):
                    errs.append(tag + f"bad section {sec}")
                    continue
                if abs(sec["start"] - cursor) > 0.002 or abs(sec["end"] - round(sec["endBar"] * bs, 3)) > 0.002 or sec["endBar"] <= sec["startBar"]:
                    errs.append(tag + f"section bounds invalid {sec['id']}")
                if not isinstance(sec["name"], dict) or not sec["name"].get("fr") or not sec["name"].get("en"):
                    errs.append(tag + f"section name missing {sec['id']}")
                cursor = sec["end"]
            if abs(cursor - round(target_duration(spec), 3)) > 0.01:
                errs.append(tag + "sections do not cover the song")
            if sections[0]["startBar"] != 0 or sections[-1]["endBar"] != 46:
                errs.append(tag + "sections must span bars 0..46")
    gap = 0.0 if is_tutorial else GAP[diff]
    playable_start = 8 * spb if not is_tutorial else 0.0
    playable_end = 44 * bs if not is_tutorial else 1e9
    counts = {"tap": 0, "hold": 0, "slide": 0, "double": 0, "special": 0}
    ids = set()
    times = []
    # per-pad reservation: (time, end, kind) check overlap with gap
    pad_events: dict[int, list[tuple[float, float, str]]] = {0: [], 1: [], 2: [], 3: []}
    for nt in notes:
        nid = nt.get("id")
        if not nid or nid in ids:
            errs.append(tag + f"duplicate/missing id {nid}")
        ids.add(nid)
        typ = nt.get("type")
        if typ not in counts:
            errs.append(tag + f"bad type {typ}")
            continue
        counts[typ] += 1
        t = nt.get("time")
        if not isinstance(t, (int, float)):
            errs.append(tag + f"bad time in {nid}")
            continue
        times.append(t)
        if t < playable_start - 1e-6:
            errs.append(tag + f"{nid} before beat 8 ({t})")
        if t > playable_end + 1e-6:
            errs.append(tag + f"{nid} after playable end ({t})")
        if typ == "double":
            pads = nt.get("pads")
            if not (isinstance(pads, list) and len(pads) == 2 and len(set(pads)) == 2 and all(isinstance(p, int) and 0 <= p <= 3 for p in pads)):
                errs.append(tag + f"{nid} bad double pads {pads}")
                continue
            span_end = t
            for p in pads:
                pad_events[p].append((t, span_end, nid))
        else:
            p = nt.get("pad")
            if not (isinstance(p, int) and 0 <= p <= 3):
                errs.append(tag + f"{nid} bad pad {p}")
                continue
            if typ == "tap" or typ == "special":
                pad_events[p].append((t, t, nid))
            elif typ == "hold":
                e = nt.get("end")
                if not isinstance(e, (int, float)) or e <= t + 0.25:
                    errs.append(tag + f"{nid} hold end invalid {e} (t={t})")
                    continue
                if e > playable_end + 1e-6:
                    errs.append(tag + f"{nid} hold ends after playable end")
                pad_events[p].append((t, e, nid))
            elif typ == "slide":
                e = nt.get("end")
                to = nt.get("to")
                if not isinstance(to, int) or not (0 <= to <= 3) or to == p:
                    errs.append(tag + f"{nid} bad slide target {to} from {p}")
                    continue
                if not isinstance(e, (int, float)) or e <= t + 0.20:
                    errs.append(tag + f"{nid} slide end invalid {e} (t={t})")
                    continue
                dur = e - t
                if not (0.35 - 1e-6 <= dur <= 0.90 + 1e-6):
                    errs.append(tag + f"{nid} slide duration {dur:.3f}s out of 0.35..0.90")
                if e > playable_end + 1e-6:
                    errs.append(tag + f"{nid} slide ends after playable end")
                pad_events[p].append((t, e, nid))
                pad_events[to].append((t, e, nid))
    if times != sorted(times):
        errs.append(tag + "notes not sorted by time")
    if len(set(times)) > 0 and len(times) > 1:
        pass
    # conflicts per pad
    for p, evs in pad_events.items():
        evs_sorted = sorted(evs, key=lambda e: e[0])
        for (t0, e0, id0), (t1, e1, id1) in zip(evs_sorted, evs_sorted[1:]):
            # minimum head gap: next head >= previous head + gap; holds/slides reserve end+gap
            need_next = max(t0 + gap, e0 + gap) if (e0 > t0 or gap > 0) else t0
            # For taps, contract minimum head gap: t1 - t0 >= gap; for holds/slides: t1 >= end + gap
            req = e0 + gap if e0 > t0 else t0 + gap
            if t1 < req - 1e-4:
                errs.append(tag + f"pad {p} overlap/gap: {id0}({t0:.3f}->{e0:.3f}) then {id1}@{t1:.3f} need {req:.3f}")
    # counts
    cc = chart.get("counts", {})
    for k in counts:
        if cc.get(k) != counts[k]:
            errs.append(tag + f"counts[{k}] {cc.get(k)} != {counts[k]}")
    judged = counts["tap"] + counts["hold"] + counts["slide"] + counts["special"] + 2 * counts["double"]
    if chart.get("noteCount") != judged:
        errs.append(tag + f"noteCount {chart.get('noteCount')} != judged {judged}")

    if is_tutorial:
        order = [nt["type"] for nt in notes]
        expected = ["tap", "tap", "hold", "slide", "double", "special", "tap", "tap"]
        if order != expected:
            errs.append(tag + f"tutorial order {order} != {expected}")
        # spacing between note stages >= 1.2 s (using end for longs)
        spans = []
        for nt in notes:
            e = nt.get("end", nt["time"])
            spans.append((nt["time"], e))
        for (t0, e0), (t1, e1) in zip(spans, spans[1:]):
            if t1 - e0 < 1.2 - 1e-4:
                errs.append(tag + f"tutorial spacing {t1 - e0:.3f}s < 1.2 between {t0} and {t1}")
        steps = chart.get("tutorialSteps", [])
        if len(steps) < 4:
            errs.append(tag + "tutorialSteps too short")
        last_at = -1
        for st in steps:
            if not {"at", "noteType", "fr", "en"} <= set(st.keys()):
                errs.append(tag + f"bad tutorialStep {st}")
            if st.get("at", -1) < last_at:
                errs.append(tag + "tutorialSteps not sorted")
            last_at = st.get("at", -1)
        if not (22.0 <= chart.get("duration", 0) <= 26.0):
            errs.append(tag + f"tutorial duration {chart.get('duration')} not ~24s")
        return {"judged": judged, "counts": counts}

    lo, hi = RANGE[diff]
    if not (lo <= judged <= hi):
        errs.append(tag + f"density {judged} outside {diff} range {lo}..{hi}")
    if diff == "easy":
        if not (2 <= counts["slide"] <= 4):
            errs.append(tag + f"easy slides {counts['slide']} not in 2..4")
        if not (2 <= counts["double"] <= 4):
            errs.append(tag + f"easy doubles {counts['double']} not >=2")
        if not (2 <= counts["special"] <= 4):
            errs.append(tag + f"easy specials {counts['special']} not 2..3")
    if diff != "easy":
        # richness should grow with difficulty (checked against easy chart by caller)
        pass
    return {"judged": judged, "counts": counts, "last_end": max([nt.get("end", nt["time"]) for nt in notes])}


def main() -> int:
    errors: list[str] = []
    info = []
    songs_path = CONTENT / "songs.json"
    if not songs_path.exists():
        print("FAIL songs.json missing")
        return 1
    catalog = json.loads(songs_path.read_text(encoding="utf-8"))
    if catalog.get("version") != 1:
        errors.append("songs.json version != 1")
    if len(catalog.get("songs", [])) != 6:
        errors.append(f"expected 6 songs, got {len(catalog.get('songs', []))}")
    tut = catalog.get("tutorial")
    if not tut:
        errors.append("missing tutorial catalog entry")
    for spec in SONGS:
        sid = spec["id"]
        song = next((s for s in catalog["songs"] if s["id"] == sid), None)
        if song is None:
            errors.append(f"missing song {sid} in songs.json")
            continue
        missing = REQUIRED_SONG_KEYS - set(song.keys())
        if missing:
            errors.append(f"{sid}: missing song keys {missing}")
        if song.get("bpm") != spec["bpm"] or song.get("title") != spec["title"]:
            errors.append(f"{sid}: bpm/title mismatch")
        if song.get("artist") != "PULSE Sound Lab" or song.get("offset") != 0.0:
            errors.append(f"{sid}: artist/offset mismatch")
        bg_expected = f"assets/pulse/Backgrounds/{spec['environment']}.webp"
        if song.get("background") != bg_expected:
            errors.append(f"{sid}: background {song.get('background')} != {bg_expected}")
        if song.get("themeId") != spec["themeId"]:
            errors.append(f"{sid}: themeId mismatch")
        # real file checks
        mp3 = CONTENT / song["music"]
        if not mp3.exists():
            errors.append(f"{sid}: missing {song['music']}")
        else:
            mi = mp3_info(mp3)
            if "error" in mi:
                errors.append(f"{sid}: mp3 error {mi['error']}")
            else:
                if mi["bitrate"] != 160 or mi["sample_rate"] != 44100 or mi["channels"] != 2:
                    errors.append(f"{sid}: mp3 params {mi}")
                if abs(mi["est_duration"] - song["duration"]) > 0.30:
                    errors.append(f"{sid}: mp3 est duration {mi['est_duration']} vs catalog {song['duration']}")
        if abs(song["duration"] - round(target_duration(spec), 3)) > 0.01:
            errors.append(f"{sid}: catalog duration {song['duration']} != target {round(target_duration(spec), 3)}")
        charts = song.get("charts", {})
        if list(charts.keys()) != list(DIFFS):
            errors.append(f"{sid}: difficulty keys {list(charts.keys())}")
        counts_by_diff = {}
        for diff in DIFFS:
            meta = charts.get(diff, {})
            cpath = CONTENT / meta.get("file", "")
            if not cpath.exists():
                errors.append(f"{sid}/{diff}: missing {meta.get('file')}")
                continue
            chart = json.loads(cpath.read_text(encoding="utf-8"))
            res = validate_chart(chart, spec, diff, cpath, errors)
            if res:
                counts_by_diff[diff] = res["counts"]
                if meta.get("noteCount") != res["judged"]:
                    errors.append(f"{sid}/{diff}: songs.json noteCount {meta.get('noteCount')} != {res['judged']}")
                if meta.get("level") != chart.get("level"):
                    errors.append(f"{sid}/{diff}: songs.json level != chart level")
                if meta.get("approachTime") != APPROACH[diff]:
                    errors.append(f"{sid}/{diff}: songs.json approachTime mismatch")
            # chart file name pattern
            if meta.get("file") != f"charts/{sid}_{diff}.json":
                errors.append(f"{sid}/{diff}: unexpected chart file {meta.get('file')}")
        # richness must grow with difficulty
        if all(d in counts_by_diff for d in DIFFS):
            for a, b in (("easy", "normal"), ("normal", "hard"), ("hard", "expert")):
                ca, cb = counts_by_diff[a], counts_by_diff[b]
                if not (cb["slide"] >= ca["slide"] and cb["double"] >= ca["double"] and cb["special"] >= ca["special"]):
                    errors.append(f"{sid}: type quotas do not grow {a}->{b}: {ca} -> {cb}")
                if cb["tap"] + cb["hold"] + cb["slide"] + cb["special"] + 2 * cb["double"] <= ca["tap"] + ca["hold"] + ca["slide"] + ca["special"] + 2 * ca["double"]:
                    errors.append(f"{sid}: {b} density not above {a}")
        info.append((sid, song.get("bpm"), song.get("duration"), counts_by_diff))
    # tutorial
    if tut:
        tpath = CONTENT / tut.get("chart", "")
        if not tpath.exists():
            errors.append("tutorial chart missing")
        else:
            tc = json.loads(tpath.read_text(encoding="utf-8"))
            validate_chart(tc, TUTORIAL_SPEC, "tutorial", tpath, errors, is_tutorial=True)
        tmp3 = CONTENT / tut.get("music", "music/tutorial.mp3")
        if not tmp3.exists():
            errors.append("tutorial.mp3 missing")
        else:
            mi = mp3_info(tmp3)
            if "error" in mi:
                errors.append(f"tutorial mp3 error {mi['error']}")
            elif abs(mi["est_duration"] - TUTORIAL_SPEC["duration"]) > 0.30:
                errors.append(f"tutorial mp3 duration {mi['est_duration']} vs {TUTORIAL_SPEC['duration']}")
        if tut.get("background") != "assets/pulse/Backgrounds/bg_04_digital_ocean.webp":
            errors.append("tutorial background mismatch")

    # no extra chart files
    chart_files = sorted(p.name for p in (CONTENT / "charts").glob("*.json"))
    expected_files = sorted([f"{s['id']}_{d}.json" for s in SONGS for d in DIFFS] + ["tutorial.json"])
    if chart_files != expected_files:
        errors.append(f"chart files mismatch: {set(chart_files) ^ set(expected_files)}")
    mp3_files = sorted(p.name for p in (CONTENT / "music").glob("*.mp3"))
    expected_mp3 = sorted([f"{s['id']}.mp3" for s in SONGS] + ["tutorial.mp3"])
    if mp3_files != expected_mp3:
        errors.append(f"mp3 files mismatch: {set(mp3_files) ^ set(expected_mp3)}")

    print("Content validation")
    for sid, bpm, dur, cb in info:
        row = "  ".join(f"{d[0].upper()}:{cb.get(d, {}).get('tap', 0)+cb.get(d, {}).get('hold', 0)+cb.get(d, {}).get('slide', 0)+cb.get(d, {}).get('special', 0)+2*cb.get(d, {}).get('double', 0)}" for d in DIFFS)
        detail = "  ".join(f"{d[0].upper()}[tap{cb[d]['tap']} hold{cb[d]['hold']} slide{cb[d]['slide']} dbl{cb[d]['double']} sp{cb[d]['special']}]" for d in DIFFS if d in cb)
        print(f"{sid:13s} {bpm:3d} BPM {dur:6.2f}s  judged: {row}\n              {detail}")
    if errors:
        print(f"\nFAILED: {len(errors)} error(s)")
        for e in errors[:80]:
            print("  -", e)
        return 1
    print("\nOK: all content follows docs/CONTENT_SPEC.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
