# PULSE — Content Generation Contract

This contract is the single source of truth between the content pipeline
(`tools/content/`) and the game runtime (`src/`). Do not change field names
without updating both sides.

## Outputs

```
PULSE_GAME/public/content/
├── songs.json
├── charts/
│   ├── <songId>_easy.json
│   ├── <songId>_normal.json
│   ├── <songId>_hard.json
│   ├── <songId>_expert.json   (all 6 songs)
│   └── tutorial.json
└── music/
    ├── <songId>.mp3           (all 6 songs)
    └── tutorial.mp3
```

All audio is original and synthesized by `tools/content/build_content.py`
(no samples, no commercial music). MP3, 44.1 kHz, stereo, 160 kbps.

## Song grid

Every song uses the same 46-bar structure (4/4, 16 beats = 4 bars):

| Bars  | Section  | Musical content |
|-------|----------|-----------------|
| 0–3   | Intro    | groove + pads, no lead |
| 4–11  | A        | full groove, lead hook |
| 12–19 | B        | variation, counter-melody |
| 20–23 | Build    | snare roll, riser, filter opening |
| 24–31 | Drop 1   | full energy, lead + hook |
| 32–35 | Break    | reduced drums, pad + melody |
| 36–43 | Drop 2   | full energy, hook variation |
| 44–45 | Outro    | groove + pads fade |

Absolute time of beat `b` is `b * 60 / bpm` seconds. Audio starts at time 0.
Chart note times are absolute seconds from the start of the audio file.

## Song specs

| id | Title | Environment (`background` key) | Theme | BPM | Key | Style |
|----|-------|-------------------------------|-------|-----|-----|-------|
| `aurora_drift` | Aurora Drift | `bg_01_liquid_dreams` | `theme_01_aurora_dream` | 112 | D major | Dreamy liquid future bass |
| `neon_orbit` | Neon Orbit | `bg_02_neon_galaxy` | `theme_02_neon_galaxy` | 124 | A minor | Synthwave electro |
| `crystal_echo` | Crystal Echo | `bg_03_crystal_world` | `theme_03_crystal_frost` | 100 | E major | Crystal ambient pop |
| `tidal_pulse` | Tidal Pulse | `bg_04_digital_ocean` | `theme_01_aurora_dream` | 128 | D minor | Tropical deep house |
| `sugar_rush` | Sugar Rush | `bg_05_candy_universe` | `theme_04_cyber_pulse` | 140 | C major | Kawaii future bass |
| `cyber_bloom` | Cyber Bloom | `bg_06_cyber_space` | `theme_04_cyber_pulse` | 132 | G minor | Cyberpunk trance |
| `tutorial` | First Pulse | `bg_04_digital_ocean` | `theme_01_aurora_dream` | 90 | A minor | Learning loop (~24 s) |

Accent colours: aurora `#7C4DFF`/`#22D3EE`, neon `#FF4FA8`/`#7C4DFF`,
crystal `#22D3EE`/`#B9F6FF`, tidal `#2F4DFF`/`#1FE7F2`, sugar `#FF3F9E`/`#FFD24A`,
cyber `#FF7A59`/`#22D3EE`, tutorial `#7C4DFF`/`#FF4FA8`.

Artist for all songs: `PULSE Sound Lab`. `offset` is `0`.

## `songs.json`

```json
{
  "version": 1,
  "songs": [
    {
      "id": "aurora_drift",
      "title": "Aurora Drift",
      "artist": "PULSE Sound Lab",
      "bpm": 112,
      "key": "D major",
      "duration": 98.57,
      "offset": 0.0,
      "previewStart": 26.0,
      "music": "music/aurora_drift.mp3",
      "background": "assets/pulse/Backgrounds/bg_01_liquid_dreams.webp",
      "environment": "bg_01_liquid_dreams",
      "environmentName": "Liquid Dreams",
      "themeId": "theme_01_aurora_dream",
      "accent": "#7C4DFF",
      "accent2": "#22D3EE",
      "tagline": {"fr": "Future bass liquide et vaporeux", "en": "Dreamy liquid future bass"},
      "description": {"fr": "...", "en": "..."},
      "charts": {
        "easy":   {"file": "charts/aurora_drift_easy.json",   "level": 2,  "noteCount": 0, "approachTime": 2.6},
        "normal": {"file": "charts/aurora_drift_normal.json", "level": 5,  "noteCount": 0, "approachTime": 2.3},
        "hard":   {"file": "charts/aurora_drift_hard.json",   "level": 8,  "noteCount": 0, "approachTime": 2.0},
        "expert": {"file": "charts/aurora_drift_expert.json", "level": 10, "noteCount": 0, "approachTime": 1.8}
      }
    }
  ],
  "tutorial": {
    "id": "tutorial",
    "title": "First Pulse",
    "music": "music/tutorial.mp3",
    "chart": "charts/tutorial.json",
    "background": "assets/pulse/Backgrounds/bg_04_digital_ocean.webp",
    "accent": "#7C4DFF",
    "accent2": "#FF4FA8"
  }
}
```

`duration` must equal the real audio length (±0.05 s). `previewStart` is near
the start of Drop 1. `noteCount` is the number of **judged** notes:
tap = 1, hold = 1, slide = 1, special = 1, double = 2.

## Chart format

```json
{
  "version": 1,
  "songId": "aurora_drift",
  "difficulty": "normal",
  "level": 5,
  "bpm": 112,
  "duration": 98.57,
  "offset": 0.0,
  "approachTime": 2.3,
  "noteCount": 300,
  "counts": {"tap": 200, "hold": 20, "slide": 30, "double": 20, "special": 5},
  "sections": [
    {"id": "intro", "name": {"fr": "Intro", "en": "Intro"},       "startBar": 0,  "endBar": 4,  "start": 0.0,   "end": 8.571},
    {"id": "a",     "name": {"fr": "Couplet A", "en": "Verse A"}, "startBar": 4,  "endBar": 12, "start": 8.571, "end": 25.714},
    {"id": "b",     "name": {"fr": "Couplet B", "en": "Verse B"}, "startBar": 12, "endBar": 20, "start": 25.714, "end": 42.857},
    {"id": "build", "name": {"fr": "Montée", "en": "Build"},     "startBar": 20, "endBar": 24, "start": 42.857, "end": 51.429},
    {"id": "drop1", "name": {"fr": "Drop 1", "en": "Drop 1"},     "startBar": 24, "endBar": 32, "start": 51.429, "end": 68.571},
    {"id": "break", "name": {"fr": "Pont", "en": "Break"},       "startBar": 32, "endBar": 36, "start": 68.571, "end": 77.143},
    {"id": "drop2", "name": {"fr": "Drop 2", "en": "Drop 2"},     "startBar": 36, "endBar": 44, "start": 77.143, "end": 94.286},
    {"id": "outro", "name": {"fr": "Outro", "en": "Outro"},       "startBar": 44, "endBar": 46, "start": 94.286, "end": 98.571}
  ],
  "notes": [
    {"id": "n0001", "type": "tap",     "time": 4.285, "pad": 0},
    {"id": "n0002", "type": "hold",    "time": 6.428, "end": 8.571, "pad": 1},
    {"id": "n0003", "type": "slide",   "time": 10.0,  "end": 10.7,  "pad": 2, "to": 3},
    {"id": "n0004", "type": "double",  "time": 12.0,  "pads": [0, 2]},
    {"id": "n0005", "type": "special", "time": 14.0,  "pad": 1}
  ]
}
```

Rules:

- `offset` : décalage initial du chart en secondes (0.0 par défaut). Une valeur positive retarde les notes ; le jeu ajoute cet offset à l'offset joueur (`offsetMs / 1000`).
- `sections` : informations de progression. Les morceaux ont 8 sections couvrant les mesures 0 à 46 (intro, a, b, build, drop1, break, drop2, outro), chacune avec `id`, `name` (FR/EN), `startBar`, `endBar`, `start` et `end` en secondes, contiguës et sans trou. Le tutoriel a une seule section `tutorial` (mesures 0 à 9, 0 à 24 s).
- `notes` sorted by `time` ascending, unique `id`, times rounded to 3 decimals.
- `pad` in `0..3`; `double.pads` = two distinct pads; `slide.to != pad` and
  `to` in `0..3`.
- `hold.end > time + 0.25`. `slide.end > time + 0.20` (duration 0.35–0.90 s).
- No note may overlap another note on the same pad (including double parts),
  with a minimum head gap per difficulty:
  easy 0.30 s, normal 0.24 s, hard 0.19 s, expert 0.14 s.
  Holds reserve `[time, end + gap]`, slides reserve `[time, end + gap]`.
- First note at or after beat 8 (2 bars), last note ends at or before the end
  of bar 43. Nothing in the intro, and nothing in the outro (bars 44–45).
- `counts` counts source note objects by type; `noteCount` counts judged notes
  (double = 2) and must equal `tap + hold + slide + special + 2 * double`.
- `tutorial.json` has one difficulty key `tutorial`, generous spacing
  (≥ 1.2 s between stages), only pads 0–3 and the five note types, plus:
  `"tutorialSteps": [{"at": seconds, "noteType": "tap", "fr": "...", "en": "..."}]`,
  ainsi que `offset` et `sections`.
  Tutorial notes must appear in this order: 2 taps, 1 hold, 1 slide, 1 double,
  1 special, then 2 taps to finish. Duration ~24 s.

## Target density (judged notes, starting point, adapt musically)

| Difficulty | Easy | Normal | Hard | Expert |
|---|---|---|---|---|
| notes | 90–150 | 200–300 | 340–460 | 480–650 |
| types | taps, holds, 2–4 slides, 2 doubles, 2–3 specials | + more slides/doubles/specials | + 8th/16th patterns, slide chains | dense 16ths, doubles, holds, slides |

Charts must follow the music: place notes on kick/snare accents and section
boundaries; build intensity with the arrangement (intro sparse, drop dense,
break calm, drop 2 climax). Do not just increase speed between difficulties:
vary pattern density, simultaneous notes, slide count, hold length and
syncopation. Vary pad movement; avoid repetitive single-pad patterns.

## Audio quality requirements

- Original synthesis only (numpy/scipy/lameenc). No samples.
- Rich arrangement: kick, snare/clap, hats, shaker/percussion, sub bass and
  mid bass, chord pads, arpeggio/plucks, lead hook, counter-melody, risers and
  impacts at bars 20/24/32/36, fills, crashes, delay/reverb, sidechain pump.
- Each song has a distinct key, tempo, chord progression, lead melody, groove
  and sound palette. Peak ≤ −1 dBFS, no clipping, clean start (small fade-in)
  and clean end fade over bars 44–45. Target RMS around −15 to −12 dBFS.
- LAME settings: 44100 Hz, stereo, 160 kbps, quality 2.

## Build script

`PULSE_GAME/tools/content/build_content.py` must regenerate all audio, charts
and `songs.json` deterministically from one command, print a summary table and
support `--only <songId>` (skip others; keeps existing). It writes only under
`PULSE_GAME/public/content/` and a small `build_report.json` there.
