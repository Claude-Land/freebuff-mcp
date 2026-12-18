"""Chart generation for PULSE.

Charts are composed on the same 16-step per bar grid as the music grooves so
notes land on kicks, snares, claps and section boundaries. Difficulty changes
density, simultaneous notes, slides, holds and syncopation.
"""
from __future__ import annotations

import math
import random

from synth import GROOVES, beat_sec, bar_sec, section_of_bar, target_duration, TUTORIAL_SPEC

DIFFICULTIES = ("easy", "normal", "hard", "expert")
APPROACH = {"easy": 2.6, "normal": 2.3, "hard": 2.0, "expert": 1.8}
GAP = {"easy": 0.30, "normal": 0.24, "hard": 0.19, "expert": 0.14}
LEVEL_BASE = {"easy": 2, "normal": 5, "hard": 8, "expert": 10}
CHART_OFFSET = 0.0  # seconds; positive values delay the notes

# (id, start bar, end bar, localized name) - matches the 46-bar song structure.
SECTION_PLAN = (
    ("intro", 0, 4, {"fr": "Intro", "en": "Intro"}),
    ("a", 4, 12, {"fr": "Couplet A", "en": "Verse A"}),
    ("b", 12, 20, {"fr": "Couplet B", "en": "Verse B"}),
    ("build", 20, 24, {"fr": "Montée", "en": "Build"}),
    ("drop1", 24, 32, {"fr": "Drop 1", "en": "Drop 1"}),
    ("break", 32, 36, {"fr": "Pont", "en": "Break"}),
    ("drop2", 36, 44, {"fr": "Drop 2", "en": "Drop 2"}),
    ("outro", 44, 46, {"fr": "Outro", "en": "Outro"}),
)


def build_sections(spec: dict) -> list[dict]:
    """Progression metadata: each musical section with bar and second bounds."""
    bs = bar_sec(spec)
    return [
        {"id": sid, "name": name, "startBar": b0, "endBar": b1,
         "start": round(b0 * bs, 3), "end": round(b1 * bs, 3)}
        for sid, b0, b1, name in SECTION_PLAN
    ]

SLOTS = {
    "easy": dict(A1=1.5, A2=2.0, B1=2.0, B2=2.5, BUILD=[1, 2, 3, 4], DROP1=3.0, BREAK=1.5, DROP2=3.5),
    "normal": dict(A1=3.8, A2=5.0, B1=4.5, B2=5.6, BUILD=[3, 4, 5, 7], DROP1=6.8, BREAK=3.0, DROP2=8.0),
    "hard": dict(A1=5.8, A2=7.5, B1=7.0, B2=8.8, BUILD=[4, 6, 8, 11], DROP1=10.2, BREAK=4.0, DROP2=12.0),
    "expert": dict(A1=8.6, A2=10.6, B1=10.2, B2=12.8, BUILD=[5, 8, 12, 15], DROP1=14.8, BREAK=4.5, DROP2=16.0),
}
TYPE_QUOTAS = {
    "easy": dict(special=3, double=3, slide=4, hold=8),
    "normal": dict(special=5, double=8, slide=12, hold=14),
    "hard": dict(special=7, double=18, slide=24, hold=20),
    "expert": dict(special=9, double=30, slide=36, hold=24),
}
SPECIAL_BARS = [24, 36, 12, 28, 40, 20, 8, 16, 32, 4, 38, 30, 10, 42, 6, 18, 22, 26, 34, 14]
HOLD_PREF = [32, 33, 34, 35, 8, 13, 17, 5, 10, 14, 18, 38, 42, 6, 11, 15, 19, 30, 41, 9, 16, 40, 7, 12, 20, 28, 39, 4, 44, 22, 26, 24, 36]
SLIDE_PREF = [12, 13, 14, 15, 16, 17, 18, 19, 24, 25, 26, 27, 28, 29, 30, 31, 36, 37, 38, 39, 40, 41, 42, 43,
              4, 5, 6, 7, 8, 9, 10, 11, 20, 21, 22, 23, 32, 33, 34, 35]


def _section_key(bar: int) -> str:
    if bar < 8:
        return "A1"
    if bar < 12:
        return "A2"
    if bar < 16:
        return "B1"
    if bar < 20:
        return "B2"
    if bar < 24:
        return "BUILD"
    if bar < 32:
        return "DROP1"
    if bar < 36:
        return "BREAK"
    if bar < 44:
        return "DROP2"
    return "OUTRO"


def _slots_for_bar(spec: dict, diff: str, bar: int) -> int:
    s = SLOTS[diff]
    key = _section_key(bar)
    if key == "BUILD":
        return s["BUILD"][bar - 20]
    v = s[key]
    base = int(math.floor(v))
    frac = v - base
    if frac <= 0:
        return base
    # deterministic alternation for fractional densities
    phase = (bar + spec["seed"] + len(diff)) % 3
    return base + (1 if phase < round(frac * 3) else 0)


def _pick_steps(spec: dict, diff: str, bar: int, n: int, rng: random.Random) -> list[int]:
    key = _section_key(bar)
    n = max(0, min(16, n))
    if key == "BUILD":
        # accelerating snare-roll aligned spacing
        steps = sorted({min(15, int(round(i * 16 / max(n, 1)))) for i in range(n)})
        return steps
    g = GROOVES[spec["style"]]
    kicks = g["kick_drop"] if key in ("DROP1", "DROP2") else g["kick"]
    snares = g["snare"] + g["clap"]
    strong = [0, 4, 8, 12]
    offs = [2, 6, 10, 14]
    prio: list[int] = []
    for group in (strong, kicks, snares, offs, g["hat"], g["shaker"], g["perc"], list(range(16))):
        for s in group:
            if s not in prio:
                prio.append(s)
    base = prio[:n]
    if 0 < n < 16:
        # musical variation: sometimes swap a non-downbeat for a groove accent
        accent_pool = [s for s in (kicks + snares + offs) if s not in base]
        removable = [s for s in base if s != 0]
        if accent_pool and removable and rng.random() < 0.55:
            old = rng.choice(removable)
            new = rng.choice(accent_pool)
            base.remove(old)
            base.append(new)
        elif n < 14 and rng.random() < 0.22:
            extra = [s for s in prio[n:] if s not in base]
            removable = [s for s in base if s != 0]
            if extra and removable:
                base.remove(rng.choice(removable))
                base.append(rng.choice(extra[:5]))
    return sorted(set(base))


def _next_pad(state: dict, diff: str, rng: random.Random, free_at: list[float], t: float,
              forbid: set[int] | None = None) -> int | None:
    prev = state["prev"]
    d = state["dir"]
    forbid = forbid or set()
    if diff == "easy":
        cand = [prev + d, prev - d, prev + 2 * d, prev - 2 * d, prev + 1, prev - 1, 0, 1, 2, 3]
    elif diff == "normal":
        cand = [prev + d, prev - d, 3 - prev, prev + 2 * d, prev - 2 * d, prev + 1, prev - 1, 0, 1, 2, 3]
    elif diff == "hard":
        cand = [prev + d, prev - d, 3 - prev, prev + 2 * d, prev - 2 * d, prev + 1, prev - 1, 0, 1, 2, 3]
        if rng.random() < 0.3:
            rng.shuffle(cand)
            cand.sort(key=lambda p: 0 if 0 <= p <= 3 else 1)
    else:
        cand = [prev + d, prev - d, 3 - prev, prev + 2 * d, prev - 2 * d, prev + 1, prev - 1, 0, 1, 2, 3, 0, 1, 2, 3]
        if rng.random() < 0.45:
            rng.shuffle(cand)
    seen = []
    for p in cand:
        if not (0 <= p <= 3) or p in seen:
            continue
        seen.append(p)
        if p in forbid:
            continue
        if free_at[p] <= t + 1e-6:
            state["prev"] = p
            if p != prev:
                state["dir"] = 1 if p > prev else -1
            return p
    # last chance: any free pad
    for p in range(4):
        if p not in forbid and free_at[p] <= t + 1e-6:
            state["prev"] = p
            return p
    return None


def _choose_double_pads(state: dict, rng: random.Random, free_at: list[float], t: float):
    prev = state["prev"]
    pairs = [(0, 2), (1, 3), (0, 3), (1, 2), (0, 1), (2, 3)]
    # prefer pairs that include the next natural lane and mirror pairs
    pairs.sort(key=lambda pr: (0 if prev in pr else 1, abs(pr[0] - pr[1]) != 2, abs(pr[0] - pr[1])))
    if rng.random() < 0.4:
        rng.shuffle(pairs)
    for a, b in pairs:
        if free_at[a] <= t + 1e-6 and free_at[b] <= t + 1e-6:
            state["prev"] = b
            state["dir"] = 1 if b > a else -1
            return a, b
    return None


def _build_plans(spec: dict, diff: str, rng: random.Random):
    q = TYPE_QUOTAS[diff]
    special_bars = {}
    for b in SPECIAL_BARS[: q["special"]]:
        if 4 <= b <= 43:
            special_bars[b] = 0
    # doubles: section starts first then the rest
    pref = [4, 12, 20, 24, 32, 36, 8, 16, 28, 40, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42,
            5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31, 33, 35, 37, 39, 41, 43]
    double_plan: dict[int, int] = {}
    for b in pref:
        if len(double_plan) >= q["double"]:
            break
        if b in double_plan:
            continue
        n = _slots_for_bar(spec, diff, b)
        if n <= 0:
            continue
        if b in special_bars:
            if n >= 2:
                double_plan[b] = 8
        else:
            double_plan[b] = 0
    # holds: prefer break and calm bars
    hold_bars = set()
    for b in HOLD_PREF:
        if len(hold_bars) >= q["hold"]:
            break
        if b in hold_bars:
            continue
        n = _slots_for_bar(spec, diff, b)
        if n <= 0:
            continue
        hold_bars.add(b)
    # slides: spread through B and drops first
    slide_bars = set()
    for b in SLIDE_PREF:
        if len(slide_bars) >= q["slide"]:
            break
        if _slots_for_bar(spec, diff, b) <= 0:
            continue
        slide_bars.add(b)
    return special_bars, double_plan, hold_bars, slide_bars


def build_chart(spec: dict, diff: str, level: int | None = None) -> dict:
    sid = spec["id"]
    rng = random.Random(spec["seed"] * 31 + sum(ord(c) for c in diff) * 7 + DIFFICULTIES.index(diff))
    spb = beat_sec(spec)
    bs = bar_sec(spec)
    step_s = spb / 4.0
    gap = GAP[diff]
    duration = target_duration(spec)
    playable_end = 44 * bs  # end of bar 43
    special_bars, double_plan, hold_bars, slide_bars = _build_plans(spec, diff, rng)
    hold_quota = TYPE_QUOTAS[diff]["hold"]
    slide_quota = TYPE_QUOTAS[diff]["slide"]
    hold_done = 0
    slide_done = 0
    free_at = [0.0, 0.0, 0.0, 0.0]
    state = {"prev": 1, "dir": 1}
    notes: list[dict] = []
    hold_beats = {"easy": 2.0, "normal": 1.6, "hard": 1.1, "expert": 0.8}[diff]
    slide_beats = {"easy": 0.95, "normal": 0.75, "hard": 0.6, "expert": 0.55}[diff]

    for bar in range(4, 44):
        sec = section_of_bar(bar)
        t_bar = bar * bs
        n = _slots_for_bar(spec, diff, bar)
        if n <= 0:
            continue
        steps = _pick_steps(spec, diff, bar, n, rng)
        # ensure planned steps are present
        planned: dict[int, str] = {}
        if bar in special_bars:
            if 0 not in steps:
                steps = sorted(set(steps[:-1] + [0])) if steps else [0]
            planned[0] = "special"
        if bar in double_plan:
            ds = double_plan[bar]
            if ds in planned:
                ds = 8
            if ds == 0 or ds >= 8:
                if ds not in steps:
                    if len(steps) >= 2:
                        steps = sorted(set(steps[:-1] + [ds]))
                    else:
                        # only one slot: use step 0 if free, otherwise skip double
                        if 0 not in planned:
                            ds = 0
                            steps = [0]
                        else:
                            ds = -1
                if ds >= 0 and ds not in planned and len(steps) >= 1 and (ds in steps):
                    planned[ds] = "double"
        want_hold = bar in hold_bars and hold_done < hold_quota
        want_slide = bar in slide_bars and slide_done < slide_quota
        hold_step_limit = 12  # start hold early enough to fit in the bar
        for step in sorted(steps):
            t = t_bar + step * step_s
            if t < 8 * spb - 1e-6 or t > playable_end - 0.05:
                continue
            kind = planned.get(step)
            if kind == "special":
                pad = _next_pad(state, diff, rng, free_at, t)
                if pad is None:
                    continue
                notes.append({"type": "special", "time": round(t, 3), "pad": pad})
                free_at[pad] = round(t + gap + 0.004, 3)
                continue
            if kind == "double":
                pr = _choose_double_pads(state, rng, free_at, t)
                if pr is None:
                    continue
                a, b = pr
                notes.append({"type": "double", "time": round(t, 3), "pads": sorted([a, b])})
                val = round(t + gap + 0.004, 3)
                free_at[a] = max(free_at[a], val)
                free_at[b] = max(free_at[b], val)
                continue
            if want_hold and hold_done < hold_quota and step <= hold_step_limit:
                end_raw = min(t + hold_beats * spb, t_bar + bs - 0.03, playable_end)
                if end_raw > t + 0.27:
                    pad = _next_pad(state, diff, rng, free_at, t)
                    if pad is not None:
                        end = round(end_raw, 3)
                        if end > round(t, 3) + 0.25:
                            notes.append({"type": "hold", "time": round(t, 3), "end": end, "pad": pad})
                            free_at[pad] = round(end + gap + 0.004, 3)
                            hold_done += 1
                            want_hold = False
                            continue
            if want_slide and slide_done < slide_quota:
                dur_s = min(0.90, max(0.35, slide_beats * spb))
                end_raw = t + dur_s
                if end_raw > playable_end - 0.02:
                    continue
                # source pad free now
                src = _next_pad(state, diff, rng, free_at, t)
                placed = False
                if src is not None:
                    # choose destination: adjacent first, then others
                    prefs = {0: [1, 2, 3], 1: [2, 0, 3], 2: [1, 3, 0], 3: [2, 1, 0]}[src]
                    for dest in prefs:
                        if free_at[dest] <= t + 1e-6:
                            end = round(end_raw, 3)
                            if end <= round(t, 3) + 0.20:
                                continue
                            notes.append({"type": "slide", "time": round(t, 3), "end": end, "pad": src, "to": dest})
                            val = round(end + gap + 0.004, 3)
                            free_at[src] = max(free_at[src], val)
                            free_at[dest] = max(free_at[dest], val)
                            slide_done += 1
                            want_slide = False
                            placed = True
                            break
                if placed:
                    continue
                # if slide could not be placed, continue with a tap on this slot
            # default: tap
            pad = _next_pad(state, diff, rng, free_at, t)
            if pad is None:
                continue
            notes.append({"type": "tap", "time": round(t, 3), "pad": pad})
            free_at[pad] = round(t + gap + 0.004, 3)

    notes.sort(key=lambda nt: (nt["time"], nt.get("pad", nt.get("pads", [0])[0])))
    for i, nt in enumerate(notes, 1):
        nt["id"] = f"n{i:04d}"
    # reorder keys as contract (id first)
    ordered = []
    for nt in notes:
        item = {"id": nt["id"], "type": nt["type"], "time": nt["time"]}
        if nt["type"] == "double":
            item["pads"] = nt["pads"]
        else:
            item["pad"] = nt["pad"]
            if nt["type"] in ("hold", "slide"):
                item["end"] = nt["end"]
            if nt["type"] == "slide":
                item["to"] = nt["to"]
        ordered.append(item)
    counts = {"tap": 0, "hold": 0, "slide": 0, "double": 0, "special": 0}
    for nt in ordered:
        counts[nt["type"]] += 1
    note_count = counts["tap"] + counts["hold"] + counts["slide"] + counts["special"] + 2 * counts["double"]
    return {
        "version": 1,
        "songId": sid,
        "difficulty": diff,
        "level": level if level is not None else LEVEL_BASE[diff],
        "bpm": spec["bpm"],
        "duration": round(duration, 3),
        "offset": CHART_OFFSET,
        "approachTime": APPROACH[diff],
        "noteCount": note_count,
        "counts": counts,
        "sections": build_sections(spec),
        "notes": ordered,
    }


def build_tutorial_chart() -> dict:
    spec = TUTORIAL_SPEC
    spb = beat_sec(spec)  # 0.6667 s
    def T(beat: float) -> float:
        return round(beat * spb, 3)
    notes = [
        {"id": "n0001", "type": "tap", "time": T(3), "pad": 1},
        {"id": "n0002", "type": "tap", "time": T(5), "pad": 2},
        {"id": "n0003", "type": "hold", "time": T(8), "end": T(10), "pad": 1},
        {"id": "n0004", "type": "slide", "time": T(12), "end": round(T(12) + 0.6, 3), "pad": 2, "to": 3},
        {"id": "n0005", "type": "double", "time": T(16), "pads": [0, 2]},
        {"id": "n0006", "type": "special", "time": T(19), "pad": 1},
        {"id": "n0007", "type": "tap", "time": T(22), "pad": 2},
        {"id": "n0008", "type": "tap", "time": T(24), "pad": 3},
    ]
    counts = {"tap": 4, "hold": 1, "slide": 1, "double": 1, "special": 1}
    steps = [
        {"at": T(2), "noteType": "tap", "fr": "Touche l'anneau quand l'orbe l'atteint", "en": "Tap the ring when the orb reaches it"},
        {"at": T(7), "noteType": "hold", "fr": "Maintiens le doigt jusqu'à la fin de la traînée", "en": "Hold your finger until the ribbon ends"},
        {"at": T(11), "noteType": "slide", "fr": "Glisse ton doigt le long de la piste vers l'anneau voisin", "en": "Slide your finger along the track to the next ring"},
        {"at": T(14.5), "noteType": "double", "fr": "Deux orbes en même temps : utilise deux doigts", "en": "Two orbs at once: use two fingers"},
        {"at": T(17.8), "noteType": "special", "fr": "Les orbes spéciales déclenchent une onde de choc et un bonus", "en": "Special orbs trigger a shockwave and a bonus"},
        {"at": T(21), "noteType": "tap", "fr": "Termine en rythme : tu es prêt !", "en": "Finish on beat: you are ready!"},
    ]
    return {
        "version": 1,
        "songId": "tutorial",
        "difficulty": "tutorial",
        "level": 1,
        "bpm": spec["bpm"],
        "duration": spec["duration"],
        "offset": CHART_OFFSET,
        "approachTime": 2.8,
        "noteCount": 9,
        "counts": counts,
        "sections": [{"id": "tutorial", "name": {"fr": "Apprentissage", "en": "Learning"},
                      "startBar": 0, "endBar": 9, "start": 0.0, "end": spec["duration"]}],
        "tutorialSteps": steps,
        "notes": notes,
    }
