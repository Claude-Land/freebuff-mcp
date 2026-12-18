"""PULSE original music synthesiser.

Pure NumPy/SciPy/LAME synthesis. Every track is built from the same 46-bar
arrangement grid so the chart generator can stay locked to the music.
"""
from __future__ import annotations

import math
from pathlib import Path

import lameenc
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
BEATS_PER_BAR = 4
TOTAL_BARS = 46
PLAYABLE_START_BAR = 4
PLAYABLE_END_BAR = 44  # exclusive (bar 43 is the last playable bar)

# ---------------------------------------------------------------------------
# Song data
# ---------------------------------------------------------------------------
# Chords are (semitone offset from tonic, quality).
PROGS = {
    "aurora_drift": (
        [(0, "add9"), (7, "maj"), (9, "min7"), (5, "maj7"), (0, "add9"), (7, "maj"), (4, "min7"), (5, "maj7")],
        [(5, "maj7"), (2, "min7"), (0, "add9"), (7, "maj"), (9, "min7"), (5, "maj7"), (4, "min7"), (7, "sus4")],
    ),
    "neon_orbit": (
        [(0, "min"), (8, "maj"), (3, "maj"), (10, "maj"), (0, "min"), (8, "maj"), (5, "min"), (7, "maj")],
        [(8, "maj7"), (3, "maj"), (10, "maj"), (0, "min"), (5, "min"), (8, "maj"), (10, "maj"), (7, "sus4")],
    ),
    "crystal_echo": (
        [(0, "maj7"), (7, "maj"), (9, "min7"), (5, "maj7"), (0, "maj7"), (7, "add9"), (2, "min7"), (5, "maj7")],
        [(9, "min7"), (5, "maj7"), (0, "maj7"), (7, "maj"), (4, "min7"), (9, "min7"), (5, "maj7"), (7, "sus4")],
    ),
    "tidal_pulse": (
        [(0, "min7"), (8, "maj7"), (3, "maj"), (10, "maj"), (0, "min7"), (8, "maj7"), (5, "min7"), (7, "maj")],
        [(8, "maj7"), (10, "maj"), (3, "maj7"), (0, "min7"), (8, "maj7"), (5, "min7"), (10, "maj"), (7, "sus4")],
    ),
    "sugar_rush": (
        [(0, "maj"), (9, "min7"), (5, "maj7"), (7, "maj"), (0, "add9"), (9, "min7"), (4, "min7"), (5, "maj7")],
        [(5, "maj7"), (7, "maj"), (4, "min7"), (9, "min7"), (5, "maj7"), (0, "add9"), (9, "min7"), (7, "maj")],
    ),
    "cyber_bloom": (
        [(0, "min"), (10, "maj"), (8, "maj"), (3, "maj"), (0, "min"), (10, "maj"), (5, "min"), (7, "maj")],
        [(3, "maj7"), (8, "maj"), (10, "maj"), (0, "min"), (5, "min"), (3, "maj"), (8, "maj"), (7, "sus4")],
    ),
    "tutorial": (
        [(0, "min7"), (8, "maj7"), (3, "maj"), (10, "maj")],
        [(0, "min7"), (8, "maj7"), (3, "maj"), (10, "maj")],
    ),
}

HOOKS = {
    "aurora_drift": [(0, 0, 1.5), (2, 1.5, 1.5), (4, 3, 1.0), (5, 4, 1.5), (4, 5.5, 1.5), (2, 7, 1.0),
                     (4, 8, 1.5), (5, 9.5, 1.5), (7, 11, 1.0), (5, 12, 2.0), (4, 14, 2.0)],
    "neon_orbit": [(0, 0, 0.75), (0, 0.75, 0.75), (2, 1.5, 0.5), (4, 2, 1.0), (2, 3, 1.0), (7, 4, 1.5),
                   (5, 5.5, 0.5), (4, 6, 2.0), (0, 8, 0.75), (0, 8.75, 0.75), (2, 9.5, 0.5), (4, 10, 1.0),
                   (5, 11, 1.0), (7, 12, 2.0), (4, 14, 1.0), (2, 15, 1.0)],
    "crystal_echo": [(7, 0, 2.0), (4, 2, 2.0), (2, 4, 2.0), (0, 6, 2.0), (2, 8, 2.0), (4, 10, 2.0),
                     (7, 12, 2.0), (9, 14, 2.0)],
    "tidal_pulse": [(0, 0, 1.0), (2, 1.5, 0.5), (4, 2, 1.0), (2, 3, 1.0), (0, 4, 1.0), (5, 5.5, 0.5),
                    (4, 6, 1.0), (2, 7, 1.0), (4, 8, 1.0), (5, 9, 1.0), (7, 10, 1.0), (4, 11, 1.0),
                    (2, 12, 1.5), (0, 13.5, 0.5), (2, 14, 2.0)],
    "sugar_rush": [(4, 0, 0.5), (4, 0.75, 0.5), (2, 1.5, 0.5), (4, 2, 0.5), (5, 3, 1.0), (7, 4, 0.5),
                   (5, 4.75, 0.5), (4, 5.5, 0.5), (2, 6, 2.0), (4, 8, 0.5), (4, 8.75, 0.5), (5, 9.5, 0.5),
                   (7, 10, 0.5), (9, 11, 1.0), (7, 12, 1.0), (5, 13, 1.0), (4, 14, 2.0)],
    "cyber_bloom": [(0, 0, 0.5), (0, 0.5, 0.5), (2, 1, 0.5), (4, 1.5, 0.5), (5, 2, 1.0), (4, 3, 1.0),
                    (7, 4, 1.0), (5, 5, 1.0), (4, 6, 1.0), (2, 7, 1.0), (0, 8, 0.5), (2, 8.5, 0.5),
                    (4, 9, 0.5), (5, 9.5, 0.5), (7, 10, 1.0), (9, 11, 1.0), (7, 12, 1.5), (4, 13.5, 0.5),
                    (2, 14, 2.0)],
    "tutorial": [(0, 0, 1.5), (2, 1.5, 1.5), (4, 3, 1.0), (2, 4, 1.5), (5, 5.5, 1.5), (4, 7, 1.0),
                 (2, 8, 1.5), (0, 9.5, 1.5), (2, 11, 1.0), (4, 12, 1.5), (0, 13.5, 2.5)],
}

GROOVES = {
    "future_bass": dict(kick=[0, 3, 6, 10], kick_drop=[0, 3, 6, 10, 14], snare=[8], clap=[8, 15],
                        hat=[0, 2, 4, 6, 8, 10, 12, 14], open_hat=[6, 14], shaker=[1, 3, 5, 7, 9, 11, 13, 15],
                        perc=[12]),
    "synthwave": dict(kick=[0, 4, 8, 12], kick_drop=[0, 4, 8, 12], snare=[4, 12], clap=[4, 12],
                      hat=[0, 2, 4, 6, 8, 10, 12, 14], open_hat=[2, 6, 10, 14], shaker=[],
                      perc=[7, 15]),
    "ambient_pop": dict(kick=[0, 8], kick_drop=[0, 8, 11], snare=[12], clap=[4, 12],
                        hat=[2, 6, 10, 14], open_hat=[10], shaker=[1, 3, 5, 7, 9, 11, 13, 15],
                        perc=[6, 14]),
    "deephouse": dict(kick=[0, 4, 8, 12], kick_drop=[0, 4, 8, 12], snare=[4, 12], clap=[4, 12],
                      hat=[0, 2, 4, 6, 8, 10, 12, 14], open_hat=[2, 6, 10, 14],
                      shaker=[1, 3, 5, 7, 9, 11, 13, 15], perc=[3, 7, 11, 15]),
    "kawaii": dict(kick=[0, 6, 8, 14], kick_drop=[0, 6, 8, 12, 14], snare=[4, 12], clap=[4, 12],
                   hat=[0, 2, 4, 6, 8, 10, 12, 14], open_hat=[2, 10],
                   shaker=[1, 3, 5, 7, 9, 11, 13, 15], perc=[5, 13]),
    "trance": dict(kick=[0, 4, 8, 12], kick_drop=[0, 4, 8, 12], snare=[4, 12], clap=[4, 12],
                   hat=[0, 2, 4, 6, 8, 10, 12, 14], open_hat=[2, 6, 10, 14],
                   shaker=[1, 3, 5, 7, 9, 11, 13, 15], perc=[7, 15]),
    "tutorial": dict(kick=[0, 4, 8, 12], kick_drop=[0, 4, 8, 12], snare=[], clap=[4, 12],
                     hat=[0, 2, 4, 6, 8, 10, 12, 14], open_hat=[], shaker=[1, 5, 9, 13], perc=[]),
}

SONGS = [
    dict(id="aurora_drift", title="Aurora Drift", bpm=112, root_pc=2, scale="major", tonic_midi=62, key="D major",
         style="future_bass", lead_timbre="supersaw", arp_timbre="pluck", pad_timbre="warm", bass_timbre="soft",
         stab_timbre=None, var_mode=0, seed=1121,
         environment="bg_01_liquid_dreams", environmentName="Liquid Dreams", themeId="theme_01_aurora_dream",
         accent="#7C4DFF", accent2="#22D3EE",
         tagline={"fr": "Future bass liquide et vaporeux", "en": "Dreamy liquid future bass"},
         description={"fr": "Des nappes irisées, des basses rondes et un hook aérien pour un voyage liquide au cœur des aurores.",
                      "en": "Iridescent pads, round bass and an airy hook for a liquid journey through the aurora."}),
    dict(id="neon_orbit", title="Neon Orbit", bpm=124, root_pc=9, scale="minor", tonic_midi=69, key="A minor",
         style="synthwave", lead_timbre="saw", arp_timbre="chip", pad_timbre="supersaw", bass_timbre="synthwave",
         stab_timbre="saw", var_mode=1, seed=1242,
         environment="bg_02_neon_galaxy", environmentName="Neon Galaxy", themeId="theme_02_neon_galaxy",
         accent="#FF4FA8", accent2="#7C4DFF",
         tagline={"fr": "Synthwave orbital et rétro-futuriste", "en": "Orbital retro-futurist synthwave"},
         description={"fr": "Basse octavée, arpèges cristallins et mélodie néon : un classique synthwave taillé pour les étoiles.",
                      "en": "Octave bass, crystal arpeggios and a neon melody: a synthwave classic built for the stars."}),
    dict(id="crystal_echo", title="Crystal Echo", bpm=100, root_pc=4, scale="major", tonic_midi=64, key="E major",
         style="ambient_pop", lead_timbre="bell", arp_timbre="glass", pad_timbre="glass", bass_timbre="deep",
         stab_timbre=None, var_mode=2, seed=1003,
         environment="bg_03_crystal_world", environmentName="Crystal World", themeId="theme_03_crystal_frost",
         accent="#22D3EE", accent2="#B9F6FF",
         tagline={"fr": "Pop cristalline et lumineuse", "en": "Bright crystalline pop"},
         description={"fr": "Des carillons de verre, des accords ouverts et une pulsation douce qui font scintiller la glace.",
                      "en": "Glass chimes, open chords and a gentle pulse that make the ice shimmer."}),
    dict(id="tidal_pulse", title="Tidal Pulse", bpm=128, root_pc=2, scale="minor", tonic_midi=62, key="D minor",
         style="deephouse", lead_timbre="flute", arp_timbre="marimba", pad_timbre="warm", bass_timbre="deephouse",
         stab_timbre="pluck", var_mode=3, seed=1284,
         environment="bg_04_digital_ocean", environmentName="Digital Ocean", themeId="theme_01_aurora_dream",
         accent="#2F4DFF", accent2="#1FE7F2",
         tagline={"fr": "Deep house tropicale et saline", "en": "Salty tropical deep house"},
         description={"fr": "Basse offbeat, stabs ensoleillés et marimba : une houle chaude et dansante comme une marée numérique.",
                      "en": "Offbeat bass, sunlit stabs and marimba: a warm dancing swell like a digital tide."}),
    dict(id="sugar_rush", title="Sugar Rush", bpm=140, root_pc=0, scale="major", tonic_midi=60, key="C major",
         style="kawaii", lead_timbre="square", arp_timbre="chip", pad_timbre="organ", bass_timbre="kawaii",
         stab_timbre="pluck", var_mode=0, seed=1405,
         environment="bg_05_candy_universe", environmentName="Candy Universe", themeId="theme_04_cyber_pulse",
         accent="#FF3F9E", accent2="#FFD24A",
         tagline={"fr": "Future bass kawaii et pétillante", "en": "Sparkling kawaii future bass"},
         description={"fr": "Des synthés bondissants, des claps sucrés et une mélodie acidulée qui file à 140 BPM.",
                      "en": "Bouncy synths, sugar claps and a tangy melody flying at 140 BPM."}),
    dict(id="cyber_bloom", title="Cyber Bloom", bpm=132, root_pc=7, scale="minor", tonic_midi=67, key="G minor",
         style="trance", lead_timbre="glide", arp_timbre="pluck", pad_timbre="supersaw", bass_timbre="trance",
         stab_timbre="saw", var_mode=3, seed=1326,
         environment="bg_06_cyber_space", environmentName="Cyber Space", themeId="theme_04_cyber_pulse",
         accent="#FF7A59", accent2="#22D3EE",
         tagline={"fr": "Trance cybernétique et florale", "en": "Cyberpunk floral trance"},
         description={"fr": "Basse roulante en doubles croches, supersaw et arpèges lumineux : la fleur électronique s'ouvre à pleine vitesse.",
                      "en": "Rolling sixteenth bass, supersaws and luminous arpeggios: the electronic flower blooms at full speed."}),
]

TUTORIAL_SPEC = dict(
    id="tutorial", title="First Pulse", bpm=90, root_pc=9, scale="minor", tonic_midi=69, key="A minor",
    style="tutorial", lead_timbre="bell", arp_timbre="bell", pad_timbre="warm", bass_timbre="soft",
    stab_timbre=None, var_mode=0, seed=904,
    environment="bg_04_digital_ocean", environmentName="Digital Ocean", themeId="theme_01_aurora_dream",
    accent="#7C4DFF", accent2="#FF4FA8",
    bars=9, duration=24.0,
)

SCALES = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10]}
QUALITIES = {
    "maj": [0, 4, 7], "min": [0, 3, 7], "maj7": [0, 4, 7, 11], "min7": [0, 3, 7, 10],
    "add9": [0, 4, 7, 14], "min9": [0, 3, 7, 10, 14], "maj9": [0, 4, 7, 11, 14],
    "sus2": [0, 2, 7], "sus4": [0, 5, 7], "dom7": [0, 4, 7, 10],
}
ARP_PATTERNS = {
    "aurora_drift": [0, 2, 1, 3, 2, 4, 3, 2],
    "neon_orbit": [0, 1, 2, 3, 2, 1, 0, 2],
    "crystal_echo": [0, 2, 4, 2, 1, 3, 5, 3],
    "tidal_pulse": [0, 1, 2, 3, 4, 3, 2, 1],
    "sugar_rush": [0, 2, 4, 1, 3, 5, 4, 2],
    "cyber_bloom": [0, 3, 1, 4, 2, 5, 3, 1],
    "tutorial": [0, 2, 1, 2],
}


def song_by_id(sid: str) -> dict:
    for s in SONGS:
        if s["id"] == sid:
            return s
    if sid == "tutorial":
        return TUTORIAL_SPEC
    raise KeyError(sid)


def beat_sec(spec: dict) -> float:
    return 60.0 / spec["bpm"]


def bar_sec(spec: dict) -> float:
    return 4.0 * beat_sec(spec)


def target_duration(spec: dict) -> float:
    if spec["id"] == "tutorial":
        return 24.0
    return TOTAL_BARS * 4 * beat_sec(spec)


def section_of_bar(bar: int) -> str:
    if bar < 4:
        return "intro"
    if bar < 12:
        return "A"
    if bar < 20:
        return "B"
    if bar < 24:
        return "build"
    if bar < 32:
        return "drop1"
    if bar < 36:
        return "break"
    if bar < 44:
        return "drop2"
    return "outro"


def chord_for_bar(spec: dict, bar: int) -> tuple[list[int], int, str]:
    """Return (chord midi notes, bass midi, quality) for a bar."""
    prog_a, prog_b = PROGS[spec["id"]]
    if spec["id"] == "tutorial":
        idx = bar % 4
        off, q = prog_a[idx]
    else:
        sec = section_of_bar(bar)
        if sec in ("B", "build", "break"):
            prog = prog_b
            if sec == "build":
                off, q = prog[(bar - 20) % 8]
            elif sec == "break":
                off, q = prog[(bar - 32) % 8]
            else:
                off, q = prog[(bar - 12) % 8]
        elif sec == "intro":
            off, q = prog_a[bar % 8]
        elif sec == "drop2":
            off, q = prog_a[(bar - 36) % 8]
        elif sec == "outro":
            off, q = prog_a[(bar - 44) % 8]
        else:
            off, q = prog_a[(bar - 4) % 8]
    root_pc = (spec["root_pc"] + off) % 12
    root_midi = 48 + root_pc
    notes = [root_midi + i for i in QUALITIES[q]]
    bass_midi = 36 + root_pc
    return notes, bass_midi, q


def degree_to_midi(deg: int, spec: dict) -> int:
    scale = SCALES[spec["scale"]]
    octv, idx = divmod(deg, 7)
    return spec["tonic_midi"] + 12 * octv + scale[idx]


def vary_hook(hook, mode: int):
    out = []
    n = len(hook)
    for i, (d, t, dur) in enumerate(hook):
        nd = d
        if mode == 0:
            nd = d + (2 if (i >= int(n * 0.6) and d <= 6) else 0)
        elif mode == 1:
            nd = d + (2 if (i in (1, 4, 7, 10) and d <= 6) else 0)
        elif mode == 2:
            nd = d + (2 if i >= n - 4 and d <= 6 else 0)
        else:
            nd = d + (2 if (i % 3 == 1 and d <= 6) else 0)
        out.append((min(nd, 10), t, dur))
    # cadence on the last note: settle on scale degree 4 (fifth) or 0 (tonic)
    d, t, dur = out[-1]
    out[-1] = (0 if mode % 2 == 0 else 4, t, dur)
    return out


# ---------------------------------------------------------------------------
# DSP helpers
# ---------------------------------------------------------------------------
def midi_to_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def _sos(kind: str, cutoff, order: int = 2):
    return butter(order, cutoff, btype=kind, fs=SR, output="sos")


def filt(x: np.ndarray, kind: str, cutoff, order: int = 2) -> np.ndarray:
    return sosfilt(_sos(kind, cutoff, order), x).astype(np.float32)


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64))) + 1e-12)


def rms_db(x: np.ndarray) -> float:
    return 20.0 * math.log10(max(rms(x), 1e-9))


def gain_to_rms(x: np.ndarray, target_db: float) -> np.ndarray:
    cur = rms_db(x)
    g = 10.0 ** ((target_db - cur) / 20.0)
    return (x * g).astype(np.float32)


def adsr(n: int, a: float, d: float, s: float, r: float, peak: float = 1.0) -> np.ndarray:
    a_n = min(int(a * SR), n)
    d_n = min(int(d * SR), max(0, n - a_n))
    r_n = min(int(r * SR), max(0, n - a_n - d_n))
    s_n = max(0, n - a_n - d_n - r_n)
    parts = []
    if a_n:
        parts.append(np.linspace(0.0, peak, a_n, endpoint=False, dtype=np.float32))
    if d_n:
        parts.append(np.linspace(peak, peak * s, d_n, endpoint=False, dtype=np.float32))
    if s_n:
        parts.append(np.full(s_n, peak * s, dtype=np.float32))
    if r_n:
        parts.append(np.linspace(peak * s, 0.0, r_n, dtype=np.float32))
    env = np.concatenate(parts) if parts else np.zeros(1, dtype=np.float32)
    if len(env) < n:
        env = np.concatenate([env, np.zeros(n - len(env), dtype=np.float32)])
    return env[:n]


def add(buf: np.ndarray, start_s: float, sig: np.ndarray, gain: float = 1.0, pan: float = 0.0) -> None:
    if len(sig) == 0 or gain == 0.0:
        return
    i0 = int(round(start_s * SR))
    if i0 >= len(buf):
        return
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    m = min(len(sig), len(buf) - i0)
    if m <= 0:
        return
    if buf.ndim == 2 and sig.ndim == 1:
        ang = (pan + 1.0) * math.pi / 4.0
        gl, gr = math.cos(ang) * gain, math.sin(ang) * gain
        buf[i0:i0 + m, 0] += sig[:m] * gl
        buf[i0:i0 + m, 1] += sig[:m] * gr
    else:
        buf[i0:i0 + m] += sig[:m] * gain


def wave_from_phase(ph: np.ndarray, style: str, harmonics: int = 10, bright: float = 1.0) -> np.ndarray:
    if style == "sine":
        return np.sin(ph).astype(np.float32)
    if style == "tri":
        out = np.zeros_like(ph, dtype=np.float32)
        for k in range(1, harmonics * 2, 2):
            out += (np.sin(ph * k) * (((-1) ** ((k - 1) // 2)) / (k * k))).astype(np.float32)
        return out
    if style == "square":
        out = np.zeros_like(ph, dtype=np.float32)
        for k in range(1, harmonics * 2, 2):
            out += (np.sin(ph * k) / k).astype(np.float32)
        return out * (4.0 / math.pi)
    out = np.zeros_like(ph, dtype=np.float32)
    for k in range(1, harmonics + 1):
        out += (np.sin(ph * k) / (k ** (1.15 - 0.35 * bright))).astype(np.float32)
    return out


def saw_phase(freq: float, n: int, harmonics: int = 8, detune_cents: float = 0.0, bright: float = 0.8) -> np.ndarray:
    f = freq * (2.0 ** (detune_cents / 1200.0))
    t = np.arange(n, dtype=np.float32) / SR
    ph = (2.0 * math.pi * f * t).astype(np.float32)
    return wave_from_phase(ph, "saw", min(harmonics, max(1, int(0.45 * SR / f))), bright)


# ---------------------------------------------------------------------------
# Drum & FX one-shots
# ---------------------------------------------------------------------------
def make_kick(kind: str = "punch") -> np.ndarray:
    params = {
        "punch": dict(length=0.38, f0=165, f1=47, pitch_tau=0.038, amp_tau=0.14, click=0.55, drive=1.8),
        "deep": dict(length=0.46, f0=140, f1=43, pitch_tau=0.045, amp_tau=0.19, click=0.35, drive=1.5),
        "trance": dict(length=0.36, f0=185, f1=49, pitch_tau=0.032, amp_tau=0.13, click=0.70, drive=2.1),
        "soft": dict(length=0.34, f0=120, f1=47, pitch_tau=0.04, amp_tau=0.12, click=0.16, drive=1.2),
        "bounce": dict(length=0.33, f0=170, f1=52, pitch_tau=0.03, amp_tau=0.105, click=0.50, drive=1.7),
    }[kind]
    n = int(params["length"] * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = params["f1"] + (params["f0"] - params["f1"]) * np.exp(-t / params["pitch_tau"])
    ph = (2.0 * math.pi * np.cumsum(f, dtype=np.float32) / SR).astype(np.float32)
    body = np.sin(ph) * np.exp(-t / params["amp_tau"]) * (1.0 - np.exp(-t / 0.0018))
    rng = np.random.default_rng(7)
    click = rng.standard_normal(n).astype(np.float32) * np.exp(-t / 0.0028) * params["click"] * 0.35
    sig = np.tanh((body + click) * params["drive"]) / math.tanh(params["drive"])
    tail = int(0.012 * SR)
    sig[-tail:] *= np.linspace(1.0, 0.0, tail, dtype=np.float32)
    return sig.astype(np.float32)


def make_snare(rng, kind: str = "tight") -> np.ndarray:
    p = {
        "tight": dict(length=0.24, decay=0.075, tone=190, gated=0.0),
        "big": dict(length=0.34, decay=0.115, tone=178, gated=0.09),
        "clap": dict(length=0.26, decay=0.095, tone=205, gated=0.03),
        "soft": dict(length=0.20, decay=0.055, tone=210, gated=0.0),
    }[kind]
    n = int(p["length"] * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    noise = filt(noise, "bandpass", (1300, 7600), 2) * np.exp(-t / p["decay"])
    if p["gated"] > 0:
        g = int(p["gated"] * SR)
        noise[g:] *= np.exp(-np.arange(n - g, dtype=np.float32) / (0.035 * SR))
    if kind == "clap":
        for delay, amp in ((0.0, 0.65), (0.012, 0.75), (0.024, 0.9), (0.037, 1.0)):
            d0 = int(delay * SR)
            burst = rng.standard_normal(n).astype(np.float32)
            burst = filt(burst, "bandpass", (1100, 5200), 2) * np.exp(-t / 0.022) * amp
            noise[d0:] += 0.55 * burst[:n - d0]
    tone = np.sin(2.0 * math.pi * p["tone"] * t) * np.exp(-t / 0.05) * 0.55
    tone += np.sin(2.0 * math.pi * p["tone"] * 0.62 * t) * np.exp(-t / 0.07) * 0.25
    sig = np.tanh((noise * 0.95 + tone) * 1.15)
    tail = int(0.008 * SR)
    sig[-tail:] *= np.linspace(1.0, 0.0, tail, dtype=np.float32)
    return sig.astype(np.float32)


def make_hat(rng, open_: bool = False) -> np.ndarray:
    length = 0.24 if open_ else 0.06
    n = int(length * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = filt(rng.standard_normal(n).astype(np.float32), "highpass", 6500, 2)
    env = np.exp(-t / (0.085 if open_ else 0.016)) * (1.0 - np.exp(-t / 0.001))
    # inharmonic metallic partials
    metal = sum(np.sin(2.0 * math.pi * f * t) for f in (8100, 10300, 12600)) * 0.12
    sig = (noise + metal.astype(np.float32)) * env
    tail = int(0.006 * SR)
    sig[-tail:] *= np.linspace(1.0, 0.0, tail, dtype=np.float32)
    return sig.astype(np.float32)


def make_shaker(rng) -> np.ndarray:
    n = int(0.08 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = filt(rng.standard_normal(n).astype(np.float32), "bandpass", (4200, 9500), 2)
    env = (1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.028)
    return (noise * env).astype(np.float32)


def make_rim(rng) -> np.ndarray:
    n = int(0.07 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    tone = np.sin(2.0 * math.pi * 920.0 * t) * np.exp(-t / 0.010) * 0.7
    noise = filt(rng.standard_normal(n).astype(np.float32), "highpass", 3500, 2) * np.exp(-t / 0.014) * 0.55
    return np.tanh((tone + noise) * 1.4).astype(np.float32)


def make_tom(freq: float = 110.0, length: float = 0.24) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = freq * (1.0 + 0.7 * np.exp(-t / 0.035))
    ph = (2.0 * math.pi * np.cumsum(f, dtype=np.float32) / SR).astype(np.float32)
    sig = np.sin(ph) * np.exp(-t / 0.10) * (1.0 - np.exp(-t / 0.002))
    return np.tanh(sig * 1.3).astype(np.float32)


def make_perc(rng, freq: float = 310.0) -> np.ndarray:
    n = int(0.16 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = freq * (1.0 + 0.35 * np.exp(-t / 0.018))
    ph = (2.0 * math.pi * np.cumsum(f, dtype=np.float32) / SR).astype(np.float32)
    tone = np.sin(ph) * np.exp(-t / 0.038) * 0.75
    noise = filt(rng.standard_normal(n).astype(np.float32), "bandpass", (900, 3000), 2) * np.exp(-t / 0.012) * 0.3
    return np.tanh((tone + noise) * 1.2).astype(np.float32)


def make_crash(rng, length: float = 1.8) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n, dtype=np.float32) / SR
    l = filt(rng.standard_normal(n).astype(np.float32), "highpass", 4200, 2) * np.exp(-t / 0.42)
    r = filt(rng.standard_normal(n).astype(np.float32), "highpass", 4200, 2) * np.exp(-t / 0.42)
    metal = sum(np.sin(2.0 * math.pi * f * t + i) for i, f in enumerate((5300, 6800, 8400))) * 0.08
    l = l + metal.astype(np.float32)
    r = r - metal.astype(np.float32) * 0.7
    stereo = np.stack([l, r], axis=1).astype(np.float32)
    fade = int(0.05 * SR)
    stereo[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)[:, None]
    return stereo


def make_riser(rng, length: float, stereo: bool = True) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n, dtype=np.float32) / SR
    u = t / max(length, 1e-6)
    env = (u ** 2.4).astype(np.float32)
    # bright noise sweep with rising density
    l = rng.standard_normal(n).astype(np.float32)
    r = rng.standard_normal(n).astype(np.float32)
    low = filt(l, "bandpass", (350, 1600), 2)
    high = filt(l, "highpass", 2600, 2)
    low_r = filt(r, "bandpass", (350, 1600), 2)
    high_r = filt(r, "highpass", 2600, 2)
    sweep = (low * (1.0 - u) + high * u * 0.9).astype(np.float32) * env
    sweep_r = (low_r * (1.0 - u) + high_r * u * 0.9).astype(np.float32) * env
    # rising sine
    f = 180.0 * (2.0 ** (2.0 * u))
    ph = (2.0 * math.pi * np.cumsum(f, dtype=np.float32) / SR).astype(np.float32)
    sine = np.sin(ph) * env * 0.22
    sweep += sine
    sweep_r += sine
    # tremolo accelerating
    trem = 0.65 + 0.35 * np.sin(2.0 * math.pi * (2.0 + 6.0 * u) * t)
    sweep *= trem.astype(np.float32)
    sweep_r *= trem.astype(np.float32)
    out = np.stack([sweep, sweep_r], axis=1).astype(np.float32)
    fade = int(0.015 * SR)
    out[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)[:, None]
    return out


def make_reverse_swell(rng, length: float) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n, dtype=np.float32) / SR
    u = t / max(length, 1e-6)
    env = (u ** 3.0).astype(np.float32)
    l = filt(rng.standard_normal(n).astype(np.float32), "highpass", 1800, 2) * env
    r = filt(rng.standard_normal(n).astype(np.float32), "highpass", 1800, 2) * env
    out = np.stack([l, r], axis=1).astype(np.float32)
    out[-int(0.006 * SR):] *= np.linspace(1.0, 0.0, int(0.006 * SR), dtype=np.float32)[:, None]
    return out


def make_impact(rng, length: float = 1.4, size: float = 1.0) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = 38.0 + 60.0 * np.exp(-t / 0.07)
    ph = (2.0 * math.pi * np.cumsum(f, dtype=np.float32) / SR).astype(np.float32)
    boom = np.tanh(np.sin(ph) * np.exp(-t / 0.33) * 1.6) * 0.9
    low_noise = filt(rng.standard_normal(n).astype(np.float32), "lowpass", 320, 2) * np.exp(-t / 0.22) * 0.35
    crash_l = filt(rng.standard_normal(n).astype(np.float32), "highpass", 3800, 2) * np.exp(-t / 0.34) * 0.26
    crash_r = filt(rng.standard_normal(n).astype(np.float32), "highpass", 3800, 2) * np.exp(-t / 0.34) * 0.26
    l = (boom + low_noise + crash_l) * size
    r = (boom + low_noise + crash_r) * size
    out = np.stack([l, r], axis=1).astype(np.float32)
    fade = int(0.08 * SR)
    out[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)[:, None]
    return out


def make_reverb_ir(rng, decay: float = 1.9, lp: float = 5200.0) -> np.ndarray:
    n = int(decay * SR)
    t = np.arange(n, dtype=np.float32) / SR
    env = np.exp(-t * 3.0 / decay).astype(np.float32)
    ir = np.stack([rng.standard_normal(n), rng.standard_normal(n)], axis=1).astype(np.float32) * env[:, None]
    ir[:, 0] = filt(ir[:, 0], "lowpass", lp, 2)
    ir[:, 1] = filt(ir[:, 1], "lowpass", lp, 2)
    pre = int(0.018 * SR)
    ir[:pre] *= np.linspace(0.0, 1.0, pre, dtype=np.float32)[:, None]
    ir /= np.sqrt(np.sum(ir * ir, axis=0, keepdims=True)) + 1e-9
    return ir.astype(np.float32)


# ---------------------------------------------------------------------------
# Synths
# ---------------------------------------------------------------------------
def synth_pad(freqs, dur: float, timbre: str, bright: float = 0.6) -> np.ndarray:
    n = int(dur * SR)
    if n < 32:
        return np.zeros((1, 2), dtype=np.float32)
    atk, rel = (0.28, 0.55) if timbre != "organ" else (0.06, 0.25)
    env = adsr(n, atk, 0.25, 0.82, rel)
    harmonics = max(3, int(3 + 5 * bright))
    left = np.zeros(n, dtype=np.float32)
    right = np.zeros(n, dtype=np.float32)
    for f in freqs:
        hz = midi_to_hz(f)
        if timbre in ("glass", "bell"):
            left += np.sin(2.0 * math.pi * hz * np.arange(n, dtype=np.float32) / SR).astype(np.float32) * 0.6
            left += (np.sin(2.0 * math.pi * hz * 2.0 * np.arange(n, dtype=np.float32) / SR) * np.exp(-np.arange(n, dtype=np.float32) / (0.8 * SR))).astype(np.float32) * 0.25
            right += (saw_phase(hz, n, harmonics=4, detune_cents=5) * 0.55).astype(np.float32)
        else:
            left += saw_phase(hz, n, harmonics=harmonics, detune_cents=-6, bright=bright)
            right += saw_phase(hz, n, harmonics=harmonics, detune_cents=6, bright=bright)
            if timbre == "organ":
                sq = wave_from_phase((2.0 * math.pi * hz * np.arange(n, dtype=np.float32) / SR).astype(np.float32), "square", harmonics=5)
                left += sq * 0.25
                right += sq * 0.25
    gain = 1.0 / max(len(freqs), 1)
    stereo = np.stack([left * env * gain, right * env * gain], axis=1).astype(np.float32)
    stereo[:, 0] = filt(stereo[:, 0], "lowpass", 1600 + 4200 * bright, 2)
    stereo[:, 1] = filt(stereo[:, 1], "lowpass", 1600 + 4200 * bright, 2)
    return stereo


def synth_lead(freq: float, dur: float, timbre: str, velocity: float = 1.0) -> np.ndarray:
    n = int(dur * SR)
    if n < 16:
        return np.zeros((1, 2), dtype=np.float32)
    t = np.arange(n, dtype=np.float32) / SR
    base = (2.0 * math.pi * freq * t).astype(np.float32)
    vibrato = (0.008 + 0.012 * np.clip((t - 0.14) / 0.25, 0.0, 1.0)) * np.sin(2.0 * math.pi * 5.4 * t).astype(np.float32)
    env = adsr(n, 0.012, 0.07, 0.78, min(0.09, dur * 0.3))
    if timbre in ("supersaw", "saw", "glide"):
        l = saw_phase(freq, n, harmonics=9, detune_cents=-7, bright=0.9)
        r = saw_phase(freq, n, harmonics=9, detune_cents=7, bright=0.9)
        if timbre == "supersaw":
            l2 = wave_from_phase(base + vibrato, "square", harmonics=5, bright=0.8)
            l = l * 0.72 + l2 * 0.28
            r = r * 0.72 + l2 * 0.28
        elif timbre == "glide":
            l = l * 0.7 + np.sin(base * 1.0 + vibrato).astype(np.float32) * 0.5
            r = r * 0.7 + np.sin(base * 1.005 + vibrato).astype(np.float32) * 0.5
    elif timbre == "square":
        l = wave_from_phase(base + vibrato, "square", harmonics=7, bright=0.8)
        r = wave_from_phase(base * 1.004 + vibrato, "square", harmonics=7, bright=0.7)
    elif timbre == "bell":
        idx = 2.4 * np.exp(-t / 0.22).astype(np.float32)
        l = (np.sin(base * 1.003 + idx * np.sin(base * 2.01)) * 0.8 + np.sin(base * 2.0) * np.exp(-t / 0.12) * 0.25).astype(np.float32)
        r = (np.sin(base * 0.997 + idx * np.sin(base * 2.0)) * 0.8 + np.sin(base * 2.02) * np.exp(-t / 0.12) * 0.22).astype(np.float32)
    else:  # flute
        breath = filt(np.random.default_rng(int(freq)).standard_normal(n).astype(np.float32), "bandpass", (1800, 5200), 2) * 0.08
        l = (np.sin(base + vibrato) * 0.8 + np.sin(base * 2.0 + vibrato) * 0.18 + breath).astype(np.float32)
        r = (np.sin(base * 1.003 + vibrato) * 0.8 + np.sin(base * 2.005) * 0.18 + breath * 0.8).astype(np.float32)
    stereo = np.stack([l * env, r * env], axis=1).astype(np.float32) * velocity
    return stereo


def synth_pluck(freq: float, dur: float, timbre: str, velocity: float = 1.0) -> np.ndarray:
    n = int(dur * SR)
    if n < 16:
        return np.zeros(1, dtype=np.float32)
    t = np.arange(n, dtype=np.float32) / SR
    base = (2.0 * math.pi * freq * t).astype(np.float32)
    if timbre == "bell":
        mod = (2.2 * np.exp(-t / 0.08).astype(np.float32)) * np.sin(base * 2.76)
        sig = np.sin(base + mod) * np.exp(-t / 0.22) * 0.8 + np.sin(base * 2.0) * np.exp(-t / 0.09) * 0.2
    elif timbre == "glass":
        sig = (np.sin(base) * np.exp(-t / 0.20) * 0.65 + np.sin(base * 2.01) * np.exp(-t / 0.11) * 0.25
               + np.sin(base * 4.02) * np.exp(-t / 0.05) * 0.14)
    elif timbre == "chip":
        sig = wave_from_phase(base, "square", harmonics=5, bright=0.8) * np.exp(-t / 0.10)
    elif timbre == "marimba":
        sig = np.sin(base) * np.exp(-t / 0.16) + np.sin(base * 3.93) * np.exp(-t / 0.05) * 0.3
    else:  # pluck
        sig = saw_phase(freq, n, harmonics=7, bright=0.75) * np.exp(-t / 0.12)
        sig = sig + np.sin(base) * np.exp(-t / 0.16) * 0.35
    attack = 1.0 - np.exp(-t / 0.002)
    tail = min(n, int(0.012 * SR))
    sig = (sig * attack).astype(np.float32)
    sig[-tail:] *= np.linspace(1.0, 0.0, tail, dtype=np.float32)
    return (sig * velocity).astype(np.float32)


def synth_bass(freq: float, dur: float, timbre: str) -> np.ndarray:
    n = int(dur * SR)
    if n < 16:
        return np.zeros(1, dtype=np.float32)
    t = np.arange(n, dtype=np.float32) / SR
    base = (2.0 * math.pi * freq * t).astype(np.float32)
    env = adsr(n, 0.006, 0.07, 0.82, min(0.06, dur * 0.3))
    sub = np.sin(base).astype(np.float32)
    if timbre in ("soft", "deep"):
        mid = saw_phase(freq * 2.0, n, harmonics=4, bright=0.35) * 0.28
        mid += np.sin(base * 2.0).astype(np.float32) * 0.18
    elif timbre == "deephouse":
        mid = saw_phase(freq * 2.0, n, harmonics=6, bright=0.55) * np.exp(-t / (dur * 0.5 + 0.05)) * 0.42
        mid += np.sin(base * 2.0).astype(np.float32) * 0.2
    elif timbre == "trance":
        mid = wave_from_phase(base * 2.0, "square", harmonics=5, bright=0.7) * 0.24
        mid += saw_phase(freq * 2.0, n, harmonics=7, bright=0.7) * 0.34
    elif timbre == "synthwave":
        mid = saw_phase(freq * 2.0, n, harmonics=8, bright=0.65) * 0.42
        mid += wave_from_phase(base * 2.0, "square", harmonics=4) * 0.14
    else:  # kawaii / bouncy
        mid = saw_phase(freq * 2.0, n, harmonics=6, bright=0.6) * np.exp(-t / 0.18) * 0.34
        mid += np.sin(base * 2.0).astype(np.float32) * 0.16
    sig = np.tanh((sub * 0.95 + mid) * 1.15).astype(np.float32) * env
    tail = min(n, int(0.01 * SR))
    sig[-tail:] *= np.linspace(1.0, 0.0, tail, dtype=np.float32)
    return sig.astype(np.float32)


# ---------------------------------------------------------------------------
# Song renderer
# ---------------------------------------------------------------------------
def _schedule_drums(spec, bar, sec, t_bar, kick_times, drums, fx, rng, one, style_params):
    gr = GROOVES[spec["style"]]
    spb = beat_sec(spec)
    step_s = spb / 4.0

    def kick(step, gain=1.0, kind=None):
        ts = t_bar + step * step_s
        add(drums, ts, one["kicks"][kind or one["kick_kind"]], 0.95 * gain)
        kick_times.append(ts)

    def snare(step, gain=1.0, kind=None):
        add(drums, t_bar + step * step_s, one["snares"][kind or one["snare_kind"]], 0.72 * gain, pan=0.05)

    def clap(step, gain=1.0):
        add(drums, t_bar + step * step_s, one["claps"], 0.58 * gain, pan=-0.08)

    def hat(step, gain=1.0, open_=False):
        pan = 0.28 if int(step) % 2 else -0.22
        add(drums, t_bar + step * step_s, one["hat_open"] if open_ else one["hat"], (0.34 if open_ else 0.27) * gain, pan=pan)

    def shaker(step, gain=1.0):
        pan = -0.32 if int(step) % 2 else 0.30
        add(drums, t_bar + step * step_s, one["shaker"], 0.18 * gain, pan=pan)

    def perc(step, gain=1.0):
        freq = 300.0 + 45.0 * ((int(step) * 7) % 4)
        add(drums, t_bar + step * step_s, one["perc"][int(step) % 4], 0.34 * gain, pan=0.35 if int(step) % 2 else -0.35)

    def roll(start_step, end_step, subdiv, gain0, gain1, snare_kind=None):
        steps = np.arange(start_step * subdiv // 1, end_step * subdiv // 1)
        total = max(len(steps) - 1, 1)
        for i, s in enumerate(steps):
            step = s / subdiv
            g = gain0 + (gain1 - gain0) * (i / total)
            add(drums, t_bar + step * step_s, one["snares"][snare_kind or "tight"], 0.52 * g, pan=0.04 * math.sin(i))

    if sec == "intro":
        ksteps = gr["kick"][:2] if bar < 2 else gr["kick"][:3]
        for s in ksteps:
            kick(s, 0.72, "soft" if spec["style"] == "ambient_pop" else None)
        for s in gr["hat"][::2]:
            hat(s, 0.55)
        if bar >= 2:
            for s in gr["clap"][:1]:
                clap(s, 0.55)
            if gr["shaker"]:
                for s in gr["shaker"]:
                    shaker(s, 0.35)
        if bar == 3:
            add(fx, t_bar, make_reverse_swell(rng, bar_sec(spec) * 0.95), 0.35)
        return

    if sec in ("A", "B", "drop1", "drop2", "outro"):
        drop = sec in ("drop1", "drop2")
        ksteps = gr["kick_drop"] if drop else gr["kick"]
        if sec == "outro":
            ksteps = gr["kick"][:2]
        for s in ksteps:
            kick(s, 0.95 if drop else (0.62 if sec == "outro" else 0.86))
        for s in gr["snare"]:
            if not (sec == "outro"):
                snare(s, 0.86 if drop else 0.78)
        for s in gr["clap"]:
            if not (sec == "outro"):
                clap(s, 0.8 if drop else 0.62)
        for s in gr["hat"]:
            hat(s, 0.95 if drop else 0.78)
        for s in gr["open_hat"]:
            if drop or sec == "B":
                hat(s, 0.9, open_=True)
        if gr["shaker"] and (drop or sec == "B"):
            for s in gr["shaker"]:
                shaker(s, 0.95 if drop else 0.65)
        if gr["perc"] and (drop or sec == "B"):
            for s in gr["perc"]:
                perc(s, 0.8 if drop else 0.5)
        if drop and spec["style"] in ("deephouse", "kawaii", "trance"):
            for s in (3, 7, 11, 15):
                shaker(s, 0.7)
        # phrase fills
        if bar in (11, 19, 43):
            roll(12, 16, 2, 0.55, 0.9, "clap")
        if bar in (31, 35, 39):
            roll(14, 16, 4, 0.45, 0.8, "tight")
        if bar in (19, 31, 43):
            add(drums, t_bar + 14 * step_s, one["toms"][0], 0.5, pan=-0.25)
            add(drums, t_bar + 15 * step_s, one["toms"][1], 0.55, pan=0.25)
        return

    if sec == "build":
        bi = bar - 20
        if bi < 3:
            for s in gr["kick"]:
                kick(s, 0.82)
        elif bi == 3:
            kick(0, 0.8)
        # accelerating snare roll
        for s in range(0, 16, 2):
            snare(s, 0.42 + 0.08 * bi, "tight")
        if bi >= 1:
            for s in range(1, 16, 2):
                snare(s, 0.22 + 0.10 * bi, "tight")
        if bi >= 2:
            roll(0, 16, 4, 0.22 + 0.12 * bi, 0.5 + 0.12 * bi, "tight")
        if bi == 3:
            roll(8, 16, 8, 0.55, 1.0, "clap")
        for s in gr["hat"]:
            hat(s, 0.55 + 0.08 * bi)
        return

    if sec == "break":
        bj = bar - 32
        if bj in (0, 2):
            kick(0, 0.48, "soft")
        if bj in (1, 3):
            clap(8, 0.34)
        for s in gr["open_hat"][:2]:
            hat(s, 0.42, open_=True)
        if bj == 3:
            add(fx, t_bar, make_reverse_swell(rng, bar_sec(spec) * 0.98), 0.5)
        return


def render_tutorial(spec: dict = TUTORIAL_SPEC) -> tuple[np.ndarray, dict]:
    rng = np.random.default_rng(spec["seed"])
    n = int(round(spec["duration"] * SR))
    spb = beat_sec(spec)
    bs = bar_sec(spec)
    drums = np.zeros((n, 2), dtype=np.float32)
    bass = np.zeros(n, dtype=np.float32)
    chords = np.zeros((n, 2), dtype=np.float32)
    arp = np.zeros((n, 2), dtype=np.float32)
    lead = np.zeros((n, 2), dtype=np.float32)
    fx = np.zeros((n, 2), dtype=np.float32)
    kick_times = []
    one = dict(kicks={k: make_kick(k) for k in ("punch", "deep", "trance", "soft", "bounce")}, kick_kind="soft",
               snares={k: make_snare(rng, k) for k in ("tight", "big", "clap", "soft")}, snare_kind="soft",
               claps=make_snare(rng, "clap"), hat=make_hat(rng), hat_open=make_hat(rng, True),
               shaker=make_shaker(rng), perc=[make_perc(rng, 280 + 35 * i) for i in range(4)],
               toms=[make_tom(140), make_tom(105)])
    gr = GROOVES["tutorial"]
    step_s = spb / 4.0
    for bar in range(9):
        t_bar = bar * bs
        notes, bass_midi, _ = chord_for_bar(spec, bar)
        if bar < 8:
            for s in gr["kick"]:
                add(drums, t_bar + s * step_s, one["kicks"]["soft"], 0.62)
                kick_times.append(t_bar + s * step_s)
            for s in gr["clap"]:
                add(drums, t_bar + s * step_s, one["claps"], 0.42, pan=-0.05)
            for s in gr["hat"]:
                add(drums, t_bar + s * step_s, one["hat"], 0.24, pan=0.2 if s % 4 == 2 else -0.18)
            for s in gr["shaker"]:
                add(drums, t_bar + s * step_s, one["shaker"], 0.14, pan=0.25)
        bright = 0.45 + 0.1 * (bar // 3)
        add(chords, t_bar, synth_pad(notes, bs * 1.02, "warm", bright), 0.7 if bar > 0 else 0.5)
        if bar < 8:
            add(bass, t_bar, synth_bass(midi_to_hz(bass_midi), 2.5 * spb, "soft"), 0.8)
            add(bass, t_bar + 2.0 * spb, synth_bass(midi_to_hz(bass_midi), 1.4 * spb, "deep"), 0.72)
        if bar < 2:
            for e, (st, du, off) in enumerate([(0, 0.8, 0), (6, 0.5, 0), (10, 0.7, 0)]):
                add(bass, t_bar + st * step_s, synth_bass(midi_to_hz(bass_midi + off), du * spb, "soft"), 0.55)
        if bar >= 1:
            pool = [notes[0] + 24, notes[1] + 24, notes[2] + 24, notes[-1] + 24, notes[0] + 36, notes[2] + 36]
            pat = ARP_PATTERNS["tutorial"]
            steps = range(0, 16, 2) if bar < 4 else range(16)
            for s in steps:
                f = midi_to_hz(pool[pat[s % len(pat)] % len(pool)])
                add(arp, t_bar + s * step_s, synth_pluck(f, 0.42, "bell", 0.6 + 0.3 * (s % 4 == 0)), 0.55, pan=0.32 if s % 4 < 2 else -0.32)
        if bar == 8:
            add(fx, t_bar, make_impact(rng, 1.6, 0.5), 0.5)
    # gentle lead melody in second half
    hook = HOOKS["tutorial"]
    for rep, start_bar in enumerate((4, 6)):
        for i, (deg, bt, du) in enumerate(hook[:8] if rep == 0 else hook[8:]):
            if start_bar * 4 + bt >= 32:
                break
            m = degree_to_midi(deg, spec)
            add(lead, start_bar * bs + bt * spb, synth_lead(midi_to_hz(m), du * spb * 0.92, "bell", 0.55), 0.8, pan=0.08)
    # mix
    bass_st = np.stack([bass, bass], axis=1)
    ir = make_reverb_ir(rng, 1.7, 4800)
    wet_bus = chords * 0.5 + arp * 0.55 + lead * 0.55 + fx * 0.3
    wet = np.stack([fftconvolve(wet_bus[:, 0], ir[:, 0])[:n], fftconvolve(wet_bus[:, 1], ir[:, 1])[:n]], axis=1).astype(np.float32)
    # sidechain
    impulses = np.zeros(n, dtype=np.float32)
    for kt in kick_times:
        i = int(round(kt * SR))
        if 0 <= i < n:
            impulses[i] = 1.0
    L = int(0.34 * SR)
    kern = (0.32 * np.exp(-np.arange(L, dtype=np.float32) / (0.11 * SR))).astype(np.float32)
    duck = np.clip(fftconvolve(impulses, kern)[:n], 0, 0.8)
    sc = 1.0 - duck
    drums = gain_to_rms(drums, -12.0)
    bass_st = gain_to_rms(bass_st, -16.0) * sc[:, None]
    chords = gain_to_rms(chords, -19.0) * (1.0 - duck * 0.5)[:, None]
    arp = gain_to_rms(arp, -23.0) * (1.0 - duck * 0.35)[:, None]
    lead = gain_to_rms(lead, -18.0) * (1.0 - duck * 0.25)[:, None]
    wet = gain_to_rms(wet, -24.0)
    fx = gain_to_rms(fx, -19.0)
    mix = drums + bass_st + chords + arp + lead + wet + fx
    fade = int(2.2 * SR)
    mix[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)[:, None]
    mix[:int(0.03 * SR)] *= np.linspace(0.0, 1.0, int(0.03 * SR), dtype=np.float32)[:, None]
    mix = finalize_mix(mix, target_rms=-15.0)
    meta = dict(peak=float(np.abs(mix).max()), rms=float(rms_db(mix)))
    return mix, meta


def render_song(spec: dict) -> tuple[np.ndarray, dict]:
    if spec["id"] == "tutorial":
        return render_tutorial(spec)
    rng = np.random.default_rng(spec["seed"])
    bars = TOTAL_BARS
    spb = beat_sec(spec)
    bs = bar_sec(spec)
    duration = bars * bs
    n = int(round(duration * SR))
    drums = np.zeros((n, 2), dtype=np.float32)
    bass = np.zeros(n, dtype=np.float32)
    chords = np.zeros((n, 2), dtype=np.float32)
    arp = np.zeros((n, 2), dtype=np.float32)
    lead = np.zeros((n, 2), dtype=np.float32)
    stabs = np.zeros((n, 2), dtype=np.float32)
    fx = np.zeros((n, 2), dtype=np.float32)
    kick_times: list[float] = []
    gr = GROOVES[spec["style"]]
    step_s = spb / 4.0

    kick_kind = {"future_bass": "punch", "synthwave": "punch", "ambient_pop": "soft",
                 "deephouse": "deep", "kawaii": "bounce", "trance": "trance", "tutorial": "soft"}[spec["style"]]
    snare_kind = {"future_bass": "clap", "synthwave": "big", "ambient_pop": "soft",
                  "deephouse": "clap", "kawaii": "clap", "trance": "big", "tutorial": "soft"}[spec["style"]]
    one = dict(
        kicks={k: make_kick(k) for k in ("punch", "deep", "trance", "soft", "bounce")},
        kick_kind=kick_kind,
        snares={k: make_snare(rng, k) for k in ("tight", "big", "clap", "soft")},
        snare_kind=snare_kind,
        claps=make_snare(rng, "clap"),
        hat=make_hat(rng),
        hat_open=make_hat(rng, True),
        shaker=make_shaker(rng),
        perc=[make_perc(rng, 270 + 40 * i) for i in range(4)],
        toms=[make_tom(150), make_tom(105)],
    )

    bass_events = {
        "future_bass": [(0, 0.6, 0), (3, 0.4, 0), (6, 0.6, 0), (10, 0.8, 0), (14, 0.42, 0)],
        "synthwave": [(s, 0.42, 12 if i % 2 else 0) for i, s in enumerate(range(0, 16, 2))],
        "ambient_pop": [(0, 2.2, 0), (10, 1.3, 0)],
        "deephouse": [(0, 0.65, 0), (2, 0.42, 0), (6, 0.42, 0), (10, 0.42, 0), (14, 0.42, 0)],
        "kawaii": [(0, 0.5, 0), (3, 0.38, 0), (6, 0.5, 0), (8, 0.45, 0), (11, 0.38, 12), (14, 0.42, 0)],
        "trance": [(s, 0.22, 12 if s in (2, 6, 10, 14) else 0) for s in range(16)],
        "tutorial": [(0, 1.6, 0), (8, 1.6, 0)],
    }[spec["style"]]
    stab_steps = {
        "future_bass": [], "ambient_pop": [], "deephouse": [2, 6, 10, 14],
        "kawaii": [2, 6, 10, 14], "synthwave": [6, 14], "trance": [4, 12], "tutorial": [],
    }[spec["style"]]

    hook = HOOKS[spec["id"]]
    hook_b = vary_hook(hook, spec["var_mode"])
    hook_a2 = vary_hook(hook, (spec["var_mode"] + 1) % 4)
    hook_b2 = vary_hook(hook_b, (spec["var_mode"] + 2) % 4)

    def schedule_hook(start_bar: int, phrase, timbre: str, gain: float, octave: int = 0, velocity: float = 0.9):
        base_t = start_bar * bs
        for i, (deg, bt, du) in enumerate(phrase):
            m = degree_to_midi(deg, spec) + 12 * octave
            d = max(0.09, du * spb * 0.93)
            sig = synth_lead(midi_to_hz(m), d, timbre, velocity * (1.0 if i == 0 else 0.9))
            add(lead, base_t + bt * spb, sig, gain, pan=0.06 if octave == 0 else -0.15)

    def schedule_arp_bar(bar: int, notes: list[int], gain: float, mode: str = "16"):
        t_bar = bar * bs
        pool = [notes[0] + 24, notes[1] + 24, notes[2] + 24, notes[-1] + 24, notes[0] + 36, notes[2] + 36]
        pat = ARP_PATTERNS[spec["id"]]
        if mode == "8":
            steps = range(0, 16, 2)
        elif mode == "4":
            steps = range(0, 16, 4)
        else:
            steps = range(16)
        for s in steps:
            idx = pat[s % len(pat)] % len(pool)
            f = midi_to_hz(pool[idx])
            vel = 0.72 + 0.28 * (s % 4 == 0)
            sig = synth_pluck(f, 0.44, spec["arp_timbre"], vel)
            pan = 0.36 if (s // 2) % 2 == 0 else -0.36
            add(arp, t_bar + s * step_s, sig, gain * 0.62, pan=pan)

    for bar in range(bars):
        sec = section_of_bar(bar)
        t_bar = bar * bs
        notes, bass_midi, _ = chord_for_bar(spec, bar)
        bar_end = t_bar + bs
        # ---- FX & section markers ----
        if bar == 0:
            add(fx, 0.0, make_crash(rng, 2.2), 0.35)
        if bar in (4, 12):
            add(fx, t_bar, make_crash(rng, 1.6), 0.32)
        if bar == 20:
            add(fx, t_bar, make_riser(rng, 4 * bs), 0.55)
        if bar in (24, 36):
            add(fx, t_bar, make_impact(rng, 1.5, 1.0), 0.85)
            add(fx, t_bar, make_crash(rng, 2.0), 0.7)
        if bar in (31, 43):
            add(fx, t_bar, make_reverse_swell(rng, bs * 0.95), 0.42)
        if bar == 44:
            add(fx, t_bar, make_crash(rng, 2.0), 0.5)
            add(fx, t_bar, make_impact(rng, 1.2, 0.6), 0.55)

        # ---- Drums ----
        _schedule_drums(spec, bar, sec, t_bar, kick_times, drums, fx, rng, one, None)

        # ---- Chords / pads ----
        pad_gain = {"intro": 0.72, "A": 0.74, "B": 0.78, "build": 0.8, "drop1": 0.86,
                    "break": 1.0, "drop2": 0.9, "outro": 0.65}[sec]
        bright_map = {"intro": 0.35, "A": 0.55, "B": 0.6, "build": 0.55, "drop1": 0.8,
                      "break": 0.45, "drop2": 0.9, "outro": 0.4}
        bright = bright_map[sec]
        if sec == "build":
            bright = 0.35 + 0.18 * (bar - 20)
        if sec == "outro":
            bright = 0.4 - 0.12 * (bar - 44)
        pad = synth_pad(notes, bs * 1.03, spec["pad_timbre"], max(0.15, min(1.0, bright)))
        add(chords, t_bar, pad, pad_gain * 0.9)

        # ---- Bass ----
        bass_gain = {"intro": 0.0, "A": 0.86, "B": 0.9, "build": 0.78, "drop1": 1.0,
                     "break": 0.62, "drop2": 1.0, "outro": 0.68}[sec]
        if sec == "intro":
            bass_gain = 0.0 if bar < 2 else 0.55
        if sec == "outro":
            bass_gain = 0.68 - 0.2 * (bar - 44)
        for st, du, off in bass_events:
            dur = du * spb
            if sec == "break":
                dur = min(dur * 1.6, 2.6 * spb)
            add(bass, t_bar + st * step_s, synth_bass(midi_to_hz(bass_midi + off), dur, spec["bass_timbre"]), bass_gain)

        # ---- Arp ----
        if sec == "intro":
            if bar >= 1:
                schedule_arp_bar(bar, notes, 0.5 + 0.18 * (bar - 1), "8")
        elif sec in ("A", "B"):
            schedule_arp_bar(bar, notes, 0.82 if sec == "A" else 0.92, "16")
        elif sec == "build":
            schedule_arp_bar(bar, notes, 0.5 + 0.16 * (bar - 20), "8" if bar < 22 else "16")
        elif sec in ("drop1", "drop2"):
            schedule_arp_bar(bar, notes, 1.08 if sec == "drop1" else 1.18, "16")
        elif sec == "break":
            schedule_arp_bar(bar, notes, 0.85, "4")
        elif sec == "outro":
            schedule_arp_bar(bar, notes, 0.55 - 0.18 * (bar - 44), "8")

        # ---- Stabs ----
        if stab_steps and sec in ("A", "B", "drop1", "drop2"):
            sg = 0.7 if sec in ("A", "B") else 1.0
            for s in stab_steps:
                for k, mnote in enumerate(notes[:3]):
                    f = midi_to_hz(mnote + 12)
                    add(stabs, t_bar + s * step_s + k * 0.004, synth_pluck(f, 0.22 * spb + 0.12, spec["stab_timbre"] or "pluck", 0.85), 0.36 * sg, pan=-0.25 + 0.25 * k)

        # ---- Lead ----
        if sec == "A":
            if bar in (4, 8):
                phrase = hook if bar == 4 else hook_a2
                schedule_hook(bar, phrase, spec["lead_timbre"], 0.7)
        elif sec == "B":
            if bar in (12, 16):
                phrase = hook_b if bar == 12 else hook_b2
                schedule_hook(bar, phrase, spec["lead_timbre"], 0.76)
        elif sec == "drop1":
            if bar in (24, 28):
                phrase = hook if bar == 24 else hook_a2
                schedule_hook(bar, phrase, spec["lead_timbre"], 0.95, octave=0)
                schedule_hook(bar, phrase, spec["lead_timbre"], 0.34, octave=1, velocity=0.6)
        elif sec == "drop2":
            if bar in (36, 40):
                phrase = hook if bar == 36 else hook_b2
                schedule_hook(bar, phrase, spec["lead_timbre"], 1.0, octave=0)
                schedule_hook(bar, phrase, spec["lead_timbre"], 0.4, octave=1, velocity=0.62)
        elif sec == "break":
            if bar == 32:
                for deg, bt, du in hook_b:
                    m = degree_to_midi(deg, spec) - 12
                    add(lead, t_bar + bt * spb, synth_lead(midi_to_hz(m), du * spb * 0.96, "bell", 0.66), 0.72, pan=0.1)
            elif bar == 34:
                for deg, bt, du in hook_b[:6]:
                    m = degree_to_midi(deg, spec)
                    add(lead, t_bar + bt * spb, synth_lead(midi_to_hz(m), du * spb * 0.96, "bell", 0.55), 0.55, pan=-0.1)
        elif sec == "outro":
            if bar == 44:
                for deg, bt, du in hook[:4]:
                    add(lead, t_bar + bt * spb, synth_lead(midi_to_hz(degree_to_midi(deg, spec)), du * spb * 0.9, "bell", 0.5), 0.42)

    # ------------------------------------------------------------------
    # Mix
    # ------------------------------------------------------------------
    bass_st = np.stack([bass, bass], axis=1)
    impulses = np.zeros(n, dtype=np.float32)
    for kt in kick_times:
        i = int(round(kt * SR))
        if 0 <= i < n:
            impulses[i] = 1.0
    L = int(0.38 * SR)
    kern = (0.46 * np.exp(-np.arange(L, dtype=np.float32) / (0.12 * SR))).astype(np.float32)
    duck = np.clip(fftconvolve(impulses, kern)[:n], 0.0, 0.82).astype(np.float32)
    sc = 1.0 - duck

    # balance buses to target RMS, then sidechain
    drums = gain_to_rms(drums, -11.5)
    bass_st = gain_to_rms(bass_st, -15.0)
    chords = gain_to_rms(chords, -18.5)
    arp = gain_to_rms(arp, -22.5)
    lead = gain_to_rms(lead, -16.0)
    stabs = gain_to_rms(stabs, -23.0) if np.any(stabs) else stabs
    fx = gain_to_rms(fx, -18.0)

    bass_st *= (1.0 - duck * 0.55)[:, None]
    chords *= (1.0 - duck * 0.42)[:, None]
    arp *= (1.0 - duck * 0.32)[:, None]
    lead *= (1.0 - duck * 0.18)[:, None]
    stabs *= (1.0 - duck * 0.45)[:, None]

    # ping-pong delay on arp + lead
    delay = int(round(0.75 * spb * SR))
    echo_src = arp * 0.5 + lead * 0.4
    echo = np.zeros_like(echo_src)
    for k, (dg, swap) in enumerate(((0.26, True), (0.10, False))):
        d = delay * (k + 1)
        if d < n:
            src = echo_src[: n - d]
            if swap:
                echo[d:, 0] += src[:, 1] * dg
                echo[d:, 1] += src[:, 0] * dg
            else:
                echo[d:] += src * dg

    # reverb send
    ir = make_reverb_ir(rng, 2.0, 5400)
    wet_send = chords * 0.45 + arp * 0.55 + lead * 0.6 + stabs * 0.4 + fx * 0.35 + echo * 0.5
    wet_send = gain_to_rms(wet_send, -24.0)
    wet = np.stack([fftconvolve(wet_send[:, 0], ir[:, 0])[:n], fftconvolve(wet_send[:, 1], ir[:, 1])[:n]], axis=1).astype(np.float32)
    wet = gain_to_rms(wet, -25.0)

    mix = drums + bass_st + chords + arp + lead + stabs + fx + echo + wet

    # fades: tiny fade-in, fade over the last 2 bars (outro/fade-out)
    fi = int(0.03 * SR)
    mix[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
    fade_start = int((44 * bs) * SR)
    fade_start = max(0, min(n, fade_start))
    fade_len = n - fade_start
    if fade_len > 0:
        # gentle 0.82 at bar 44 down to 0 at the end
        env = np.linspace(0.86, 0.0, fade_len, dtype=np.float32) ** 1.35
        mix[fade_start:] *= env[:, None]
    end_fade = min(n, int(0.05 * SR))
    mix[-end_fade:] *= np.linspace(1.0, 0.0, end_fade, dtype=np.float32)[:, None]

    target_rms = {"future_bass": -13.6, "synthwave": -13.0, "ambient_pop": -14.2,
                  "deephouse": -13.4, "kawaii": -13.2, "trance": -12.8}[spec["style"]]
    mix = finalize_mix(mix, target_rms=target_rms)

    # section RMS report
    sec_rms = {}
    for name, b0, b1 in (("intro", 0, 4), ("A", 4, 12), ("B", 12, 20), ("build", 20, 24),
                         ("drop1", 24, 32), ("break", 32, 36), ("drop2", 36, 44), ("outro", 44, 46)):
        seg = mix[int(b0 * bs * SR): int(b1 * bs * SR)]
        sec_rms[name] = round(rms_db(seg), 1)
    meta = dict(peak=round(float(np.abs(mix).max()), 4), rms=round(float(rms_db(mix)), 2), sections=sec_rms)
    return mix, meta


def finalize_mix(mix: np.ndarray, target_rms: float = -13.5) -> np.ndarray:
    x = mix.astype(np.float32)
    x = x - x.mean(axis=0, keepdims=True)
    ceil = 0.889  # -1 dBFS
    knee = 0.70
    for _ in range(3):
        cur = rms_db(x)
        x *= 10.0 ** ((target_rms - cur) / 20.0)
        ax = np.abs(x)
        over = ax > knee
        if np.any(over):
            y = np.sign(x) * (knee + (ceil - knee) * np.tanh((ax - knee) / (ceil - knee)))
            y = np.where(over, y, x)
            x = y.astype(np.float32)
        x = np.clip(x, -ceil, ceil)
    return x.astype(np.float32)


def encode_mp3(samples: np.ndarray, path: Path, bitrate: int = 160, quality: int = 2) -> None:
    enc = lameenc.Encoder()
    enc.set_bit_rate(bitrate)
    enc.set_in_sample_rate(SR)
    enc.set_out_sample_rate(SR)
    enc.set_channels(2)
    enc.set_quality(quality)
    enc.set_vbr(lameenc.VBR_OFF)
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()
    data = enc.encode(pcm)
    data += enc.flush()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bytes(data))


def render_and_encode(spec: dict, out_dir: Path) -> dict:
    mix, meta = render_song(spec)
    mp3_path = out_dir / "music" / f"{spec['id']}.mp3"
    encode_mp3(mix, mp3_path)
    expected = target_duration(spec)
    size = mp3_path.stat().st_size
    est_duration = size * 8.0 / 160000.0
    meta.update(
        file=mp3_path.relative_to(out_dir).as_posix(),
        bytes=size,
        duration=round(expected, 3),
        est_mp3_duration=round(est_duration, 3),
        samples=int(len(mix)),
    )
    return meta


if __name__ == "__main__":
    import json
    import sys
    import time

    sid = sys.argv[1] if len(sys.argv) > 1 else "aurora_drift"
    t0 = time.time()
    m, info = render_song(song_by_id(sid))
    print(sid, "render", round(time.time() - t0, 1), "s", info)
