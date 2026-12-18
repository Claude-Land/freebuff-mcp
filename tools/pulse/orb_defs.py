"""Catalogue definitions for PULSE orbs, material balls and cosmetic skins."""
from __future__ import annotations

from orb_engine import make_pal


def _p(primary, secondary, accent, warm, deep="#0A0620", tint=None, glow=None, pearl="#FFF6FF"):
    kw = dict(primary=primary, secondary=secondary, accent=accent, warm=warm, deep=deep, pearl=pearl)
    if tint:
        kw["tint"] = tint
    if glow:
        kw["glow"] = glow
    return make_pal(**kw)


CORE_ORBS = [
    # ---------------- GLASS ----------------
    dict(group="Glass", slug="glass_01_aurora_prism", title="Aurora Prism", material="glass", shape="sphere", seed=11,
         pal=_p("#6D4DFF", "#2DE2E6", "#FF5FA2", "#FFB547", deep="#080624", tint="#38CCFF"),
         description="Verre cyan-violet, rubans internes lumineux et caustique corail."),
    dict(group="Glass", slug="glass_02_rose_quartz", title="Rose Quartz", material="glass", shape="dewdrop", seed=23,
         pal=_p("#FF3F98", "#FF9A8B", "#FFD24A", "#FFD4E8", deep="#1B0620", tint="#FF6FB8"),
         description="Goutte de verre rose quartz, reflets corail et éclat doré."),
    dict(group="Glass", slug="glass_03_solar_amber", title="Solar Amber", material="glass", shape="pebble", seed=37,
         pal=_p("#FF8A2B", "#FFD84D", "#FF5A6E", "#FFE9A8", deep="#1B0C04", tint="#FFAE2B"),
         description="Ambre solaire translucide, forme galet et réfraction orangée."),
    dict(group="Glass", slug="glass_04_tidal_blue", title="Tidal Blue", material="glass", shape="tall", seed=41,
         pal=_p("#2F4DFF", "#24E0FF", "#7A7CFF", "#54F2D0", deep="#03102A", tint="#1E8CFF"),
         description="Verre océanique bleu profond, rubans cyan et caustique glacée."),
    dict(group="Glass", slug="glass_05_opaline_dream", title="Opaline Dream", material="glass", shape="mochi", seed=59,
         pal=_p("#A45BFF", "#7FE9FF", "#FF8FD8", "#FFE38A", deep="#0D0622", tint="#D8B4FF"),
         description="Verre opalin irisé, voile lavande et reflets nacrés."),

    # ---------------- CHROME ----------------
    dict(group="Chrome", slug="chrome_01_aurora_prime", title="Aurora Prime", material="chrome", shape="sphere", seed=101,
         pal=_p("#6D4DFF", "#2DE2E6", "#FF4F9E", "#FFB13D", deep="#09051E"), params={},
         description="Chrome signature violet et cyan, horizon miroir et reflets corail."),
    dict(group="Chrome", slug="chrome_02_solar_flare", title="Solar Flare", material="chrome", shape="sphere", seed=113,
         pal=_p("#FF4F2E", "#FFAE2B", "#FF2E78", "#FFE27A", deep="#190612"), params={"pattern": "stripe"},
         description="Chrome solaire corail-orangé avec bande gravée diagonale."),
    dict(group="Chrome", slug="chrome_03_bubblegum", title="Bubblegum", material="chrome", shape="squish", seed=127,
         pal=_p("#FF3F9E", "#2FE3EE", "#FF7AC8", "#FFE066", deep="#17051C"), params={"pattern": "dots"},
         description="Chrome bonbon rose et cyan, mouchetures holographiques."),
    dict(group="Chrome", slug="chrome_04_abyssal_tide", title="Abyssal Tide", material="chrome", shape="sphere", seed=139,
         pal=_p("#2D4DFF", "#16D9E8", "#5F6CFF", "#3AF2C8", deep="#03081C"), params={"pattern": "waves"},
         description="Chrome abyssal bleu électrique, vagues gravées et lueurs turquoise."),
    dict(group="Chrome", slug="chrome_05_prism_core", title="Prism Core", material="chrome", shape="sphere", seed=151,
         pal=_p("#8145FF", "#1FE7F2", "#FF4FB0", "#FFD748", deep="#0C0524"), params={"pattern": "meridian"},
         description="Chrome prisme à méridiens colorés, reflets cyan, rose et or."),

    # ---------------- JELLY ----------------
    dict(group="Jelly", slug="jelly_01_strawberry_pop", title="Strawberry Pop", material="jelly", shape="squish", seed=201,
         pal=_p("#FF2E88", "#FFB13D", "#FF5C7A", "#FFE06A", deep="#30072C"),
         description="Gelée fraise brillante, écrasée et juteuse, cœur framboise."),
    dict(group="Jelly", slug="jelly_02_blueberry_bounce", title="Blueberry Bounce", material="jelly", shape="mochi", seed=213,
         pal=_p("#5A45FF", "#45D6FF", "#B45BFF", "#FF9EDB", deep="#0E0832"),
         description="Gelée myrtille moelleuse, reflets cyan et transparence violette."),
    dict(group="Jelly", slug="jelly_03_citrus_splash", title="Citrus Splash", material="jelly", shape="gummy", seed=227,
         pal=_p("#FF9A1A", "#FFE84D", "#FF6A3D", "#C8FF5A", deep="#2B1805"),
         description="Gelée agrumes orange et citron vert, éclat zébré de lumière."),
    dict(group="Jelly", slug="jelly_04_mint_drop", title="Mint Drop", material="jelly", shape="dewdrop", seed=241,
         pal=_p("#12CDA6", "#9DFFEA", "#3F8CFF", "#FFF07A", deep="#04282A"),
         description="Goutte de gelée menthe fraîche, cœur turquoise et reflets glacier."),
    dict(group="Jelly", slug="jelly_05_grape_glow", title="Grape Glow", material="jelly", shape="cloud", seed=257,
         pal=_p("#8F35FF", "#FF4FC8", "#5C7CFF", "#FFD28A", deep="#1D0636"),
         description="Gelée raisin nuage, lueur rose néon et éclat lilas."),

    # ---------------- ENERGY ----------------
    dict(group="Energy", slug="energy_01_nova_violet", title="Nova Violet", material="energy", shape="sphere", seed=301,
         pal=_p("#6B35FF", "#2FE4FF", "#FF3F9C", "#FFD24A", deep="#09031F", glow="#5C6CFF"),
         description="Noyau plasma violet, bras spiraux cyan et éclat rose."),
    dict(group="Energy", slug="energy_02_volt_cyan", title="Volt Cyan", material="energy", shape="sphere", seed=313,
         pal=_p("#1E6BFF", "#4CF4FF", "#5F7CFF", "#C8FF6A", deep="#030E24", glow="#2FC8FF"),
         description="Énergie électrique cyan, plasma bleu glacier et étincelles lime."),
    dict(group="Energy", slug="energy_03_solar_flare", title="Solar Flare", material="energy", shape="sphere", seed=331,
         pal=_p("#FF5A2E", "#FFD34A", "#FF3D8C", "#FFF2A8", deep="#1C0512", glow="#FF7A3D"),
         description="Plasma solaire corail et or, filaments incandescents."),
    dict(group="Energy", slug="energy_04_rose_storm", title="Rose Storm", material="energy", shape="sphere", seed=347,
         pal=_p("#D92BFF", "#FF5DAE", "#FF8A4C", "#FFE0A8", deep="#16051F", glow="#FF4FC8"),
         description="Tempête énergétique magenta, éclairs roses et cœur abricot."),
    dict(group="Energy", slug="energy_05_pearl_singularity", title="Pearl Singularity", material="energy", shape="sphere", seed=359,
         pal=_p("#3D6BFF", "#8AF6FF", "#FF7AC8", "#FFF4D6", deep="#060A22", glow="#9BDCFF"),
         description="Singularité nacrée bleu-blanc, éclats cyan et reflets perle."),
]

# Material library: six hero material balls rendered at 768 px
MATERIAL_BALLS = [
    dict(slug="material_glass_aurora", title="Glass — Aurora Prism", material="glass", shape="sphere", seed=11,
         pal=CORE_ORBS[0]["pal"], params={}, description="Verre translucide, réfraction, caustiques et rubans colorés."),
    dict(slug="material_chrome_aurora", title="Chrome — Aurora Prime", material="chrome", shape="sphere", seed=101,
         pal=CORE_ORBS[5]["pal"], params={}, description="Métal miroir, horizon contrasté et softbox studio."),
    dict(slug="material_jelly_strawberry", title="Jelly — Strawberry Pop", material="jelly", shape="squish", seed=201,
         pal=CORE_ORBS[10]["pal"], params={}, description="Gelée translucide, diffusion sous-surface et reflets mouillés."),
    dict(slug="material_holo_prism", title="Holographic — Prism Foil", material="holo", shape="sphere", seed=407,
         pal=_p("#7A4DFF", "#21DFF2", "#FF3F9E", "#FFD24A", deep="#0C0622"), params={},
         description="Feuille holographique, interférences irisées et reflets nacrés."),
    dict(slug="material_energy_nova", title="Energy — Nova Core", material="energy", shape="sphere", seed=301,
         pal=CORE_ORBS[15]["pal"], params={}, description="Plasma lumineux, filaments internes et coque de verre."),
    dict(slug="material_liquid_chrome", title="Liquid — Chrome Dream", material="liquid", shape="wavy", seed=431,
         pal=_p("#6A45FF", "#21DDEB", "#FF4C9A", "#FFB347", deep="#0A0520"), params={},
         description="Métal liquide, déformations organiques et reflets ondulants."),
]

# 20 cosmetic ball skins (512 px)
COSMETIC_SKINS = [
    dict(slug="skin_01_holo_dream", title="Holo Dream", material="holo", shape="sphere", seed=501,
         pal=_p("#7A4DFF", "#21DFF2", "#FF3F9E", "#FFD24A", deep="#0C0622"), params={}),
    dict(slug="skin_02_liquid_mercury", title="Liquid Mercury", material="liquid", shape="pebble", seed=513,
         pal=_p("#6D6F9F", "#B9F6FF", "#FF5FA2", "#FFD28A", deep="#0B0C1C"), params={}),
    dict(slug="skin_03_holo_sunset", title="Holo Sunset", material="holo", shape="squish", seed=527,
         pal=_p("#FF4A5E", "#FFD14A", "#B04DFF", "#2FE3EE", deep="#1B0620"), params={}),
    dict(slug="skin_04_liquid_lagoon", title="Liquid Lagoon", material="liquid", shape="gummy", seed=541,
         pal=_p("#1E6BFF", "#1FF0D6", "#7A5CFF", "#FFE06A", deep="#041426"), params={}),
    dict(slug="skin_05_holo_bubblegum", title="Holo Bubblegum", material="holo", shape="cloud", seed=557,
         pal=_p("#FF4FA8", "#4FE9F2", "#FFD85C", "#9B6BFF", deep="#1B0626"), params={}),
    dict(slug="skin_06_liquid_magma", title="Liquid Magma", material="liquid", shape="wavy", seed=569,
         pal=_p("#FF4A2E", "#FFC43D", "#FF2E8A", "#8B3DFF", deep="#1A0608"), params={}),
    dict(slug="skin_07_glass_glacier", title="Glass Glacier", material="glass", shape="cloud", seed=577,
         pal=_p("#3F6DFF", "#7FF0FF", "#B8B4FF", "#54F2D0", deep="#031026", tint="#5CD8FF"), params={}),
    dict(slug="skin_08_glass_rosewater", title="Glass Rosewater", material="glass", shape="squish", seed=587,
         pal=_p("#FF4F9E", "#FFB09A", "#FFE38A", "#FFD4E8", deep="#1B0620", tint="#FF8FC8"), params={}),
    dict(slug="skin_09_glass_citrine", title="Glass Citrine", material="glass", shape="tall", seed=599,
         pal=_p("#FFB52E", "#FFE36A", "#FF6B4A", "#FFF0B8", deep="#1A1004", tint="#FFC43D"), params={}),
    dict(slug="skin_10_glass_nebula", title="Glass Nebula", material="glass", shape="wavy", seed=607,
         pal=_p("#8B4DFF", "#FF5FC8", "#2FE4FF", "#FFD24A", deep="#080522", tint="#B06BFF"), params={}),
    dict(slug="skin_11_chrome_aurora", title="Chrome Aurora", material="chrome", shape="sphere", seed=617,
         pal=_p("#6D4DFF", "#2DE2E6", "#FF4F9E", "#FFB13D", deep="#09051E"), params={"pattern": "chevron"}),
    dict(slug="skin_12_chrome_royal", title="Chrome Royal", material="chrome", shape="sphere", seed=631,
         pal=_p("#2D4DFF", "#FFD24A", "#FF4F7A", "#5FE6FF", deep="#050820"), params={"pattern": "rings"}),
    dict(slug="skin_13_chrome_candy", title="Chrome Candy", material="chrome", shape="squish", seed=643,
         pal=_p("#FF3F9E", "#2FE3EE", "#FFE066", "#FF7AC8", deep="#17051C"), params={"pattern": "dots"}),
    dict(slug="skin_14_jelly_kiwi", title="Jelly Kiwi", material="jelly", shape="gummy", seed=653,
         pal=_p("#6FD62E", "#E8FF6A", "#1FD6A4", "#FFF07A", deep="#0A2608"), params={}),
    dict(slug="skin_15_jelly_peach", title="Jelly Peach", material="jelly", shape="dewdrop", seed=661,
         pal=_p("#FF7A5E", "#FFD26A", "#FF4F9E", "#FFE8C8", deep="#2B0C14"), params={}),
    dict(slug="skin_16_jelly_galaxy", title="Jelly Galaxy", material="jelly", shape="cloud", seed=673,
         pal=_p("#6B3DFF", "#36E6FF", "#FF4FC8", "#FFE06A", deep="#0C0628"), params={}),
    dict(slug="skin_17_energy_blizzard", title="Energy Blizzard", material="energy", shape="sphere", seed=683,
         pal=_p("#2F6BFF", "#9FF6FF", "#6F8CFF", "#FFFFFF", deep="#040B26", glow="#63D8FF"), params={}),
    dict(slug="skin_18_energy_inferno", title="Energy Inferno", material="energy", shape="sphere", seed=691,
         pal=_p("#FF3D1F", "#FFC43D", "#FF2E78", "#FFF0B8", deep="#1C0408", glow="#FF6A2E"), params={}),
    dict(slug="skin_19_energy_venom", title="Energy Venom", material="energy", shape="sphere", seed=701,
         pal=_p("#7A2EFF", "#B8FF3D", "#1FE6C8", "#F2FFB8", deep="#0C061A", glow="#8CFF3D"), params={}),
    dict(slug="skin_20_energy_aurora", title="Energy Aurora", material="energy", shape="sphere", seed=709,
         pal=_p("#5A3DFF", "#2FE4FF", "#FF4FB0", "#C8FF8A", deep="#060A22", glow="#38D8FF"), params={}),
]
