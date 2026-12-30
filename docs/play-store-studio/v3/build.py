"""Build Google Play Store listing assets (v3, English) for Qalart.

Writes ONLY inside docs/play-store-studio/v3/.
Does NOT modify qalart-full.html or any file outside v3/.
Uses Playwright + Microsoft Edge (channel='msedge') and Pillow.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

V3 = Path(__file__).resolve().parent
REPO = V3.parents[2]
PROTO = REPO / "docs" / "app-redesign" / "qalart-full.html"
LOGOS = REPO / "docs" / "app-redesign" / "logos" / "13-final"
WEB_FONTS = REPO / "apps" / "website" / "src" / "assets" / "fonts"
CAFE_HI = REPO / "docs" / "app-redesign" / "full-source" / "deps" / "q" / "a"
BIZ_HI = REPO / "docs" / "app-redesign" / "full-source" / "a"

ASSETS = V3 / "assets"
FONTS_OUT = ASSETS / "fonts"
LOGO_OUT = ASSETS / "logo"
PICS_OUT = ASSETS / "pics"
SHOTS_OUT = ASSETS / "shots"
HTML_OUT = V3 / "html"

ARABIC_RE = re.compile(
    r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFC]"
)
FORBIDDEN_WORDS = ["free", "best", "#1", "download", "new"]
FORBIDDEN_RE = re.compile(
    r"(?<!\w)(?:free|best|#1|download|new)(?!\w)", re.IGNORECASE
)

# Exact Qalart website palette (apps/website/src/styles.css)
PALETTE = {
    "k-a": ("#F6E4C8", "#2A1608"),  # cream
    "k-b": ("#F9C6D0", "#3A0E1B"),  # blush
    "k-c": ("#45132C", "#FFE9CF"),  # burgundy
    "k-d": ("#FF6A3A", "#2A0C02"),  # orange
    "k-e": ("#BDE4C6", "#0F2E19"),  # mint
    "k-f": ("#2340E8", "#FFFFFF"),  # cobalt
    "k-g": ("#FFC73A", "#40140A"),  # gold
    "k-n": ("#1C130C", "#FFF9EF"),  # ink
    "k-w": ("#FFF9EF", "#1C130C"),  # paper
}

# Screens captured natively from qalart-full.html in English (LTR)
CAPTURES = [
    {
        "name": "stage-cafe",
        "kind": "phone",
        "role": "op",
        "js": """() => {
            fresh('cafe');
            OP.st = [{id:'home'}]; OP.sh = []; OP.at = 0;
            redraw();
        }""",
    },
    {
        "name": "pass-cafe",
        "kind": "phone",
        "role": "gu",
        "js": """() => {
            fresh('cafe');
            GU.st = [{id:'gpass'}]; GU.sh = [];
            redraw();
        }""",
    },
    {
        "name": "turn-cafe",
        "kind": "phone",
        "role": "gu",
        "js": """() => {
            fresh('cafe');
            const q = S.qs[0];
            q.t = q.t.filter(t => t.n > 43);
            const t44 = q.t.find(t => t.n === 44);
            t44.s = 'called'; t44.by = 1;
            GU.st = [{id:'turn'}]; GU.sh = [];
            redraw();
        }""",
    },
    {
        "name": "menu-cafe",
        "kind": "phone",
        "role": "gu",
        "js": """() => {
            fresh('cafe');
            GU.d.gm = 'j'; GU.d.gl = []; GU.d.gc = -1;
            GU.st = [{id:'gmenu'}]; GU.sh = [];
            redraw();
        }""",
    },
    {
        "name": "sign-cafe",
        "kind": "phone",
        "role": "op",
        "js": """() => {
            fresh('cafe');
            OP.st = [{id:'home'}, {id:'sign'}]; OP.sh = [];
            redraw();
        }""",
    },
    {
        "name": "tv-cafe",
        "kind": "tv",
        "role": "tv",
        "js": """() => {
            fresh('cafe');
            W.k = 'tv';
            redraw();
        }""",
    },
    {
        "name": "reports-cafe",
        "kind": "phone",
        "role": "op",
        "js": """() => {
            fresh('cafe');
            OP.st = [{id:'reports'}]; OP.sh = [];
            redraw();
        }""",
    },
    {
        "name": "stage-clinic",
        "kind": "phone",
        "role": "op",
        "js": """() => {
            fresh('clinic');
            OP.st = [{id:'home'}]; OP.sh = []; OP.at = 0;
            redraw();
        }""",
    },
    {
        "name": "stage-salon",
        "kind": "phone",
        "role": "op",
        "js": """() => {
            fresh('salon');
            OP.st = [{id:'home'}]; OP.sh = []; OP.at = 0;
            redraw();
        }""",
    },
    {
        "name": "stage-retail",
        "kind": "phone",
        "role": "op",
        "js": """() => {
            fresh('retail');
            OP.st = [{id:'home'}]; OP.sh = []; OP.at = 0;
            redraw();
        }""",
    },
]

# 8 Google Play phone posters (1080x1920, all distinct surfaces from palette)
POSTERS = [
    {
        "id": "01-shop-stage",
        "surface": "k-f",
        "headline": "The whole shop\nfrom one phone",
        "headline_px": 92,
        "sub": "See who is next and what they ordered.",
        "num": "042",
        "num_size": 580,
        "num_top": 12,
        "tex": "tex-cof.png",
        "layout": "phone",
        "shot": "stage-cafe.png",
        "phone_w": 632,
        "phone_top": 182,
    },
    {
        "id": "02-guest-ticket",
        "surface": "k-a",
        "headline": "Your place\nin line",
        "headline_px": 100,
        "sub": "Live countdown and wait time.",
        "num": "044",
        "num_size": 580,
        "num_top": 10,
        "tex": "tex-toa.png",
        "layout": "phone",
        "shot": "pass-cafe.png",
        "phone_w": 632,
        "phone_top": 182,
    },
    {
        "id": "03-turn-alert",
        "surface": "k-b",
        "headline": "It rings even\nwhen locked",
        "headline_px": 96,
        "sub": "One tap to say you are on your way.",
        "num": "044",
        "num_size": 580,
        "num_top": 12,
        "tex": "tex-mat.png",
        "layout": "phone",
        "shot": "turn-cafe.png",
        "phone_w": 632,
        "phone_top": 182,
    },
    {
        "id": "04-menu-preorder",
        "surface": "k-d",
        "headline": "Orders before\nthey arrive",
        "headline_px": 96,
        "sub": "Guests pick from your menu while waiting.",
        "num": "045",
        "num_size": 580,
        "num_top": 12,
        "tex": "tex-burger.png",
        "layout": "phone",
        "shot": "menu-cafe.png",
        "phone_w": 632,
        "phone_top": 182,
    },
    {
        "id": "05-qr-sign",
        "surface": "k-c",
        "headline": "Scan to join",
        "headline_px": 116,
        "sub": "Print a counter sign or share the code.",
        "num": "046",
        "num_size": 610,
        "num_top": 36,
        "tex": "tex-cof.png",
        "layout": "phone",
        "shot": "sign-cafe.png",
        "phone_w": 646,
        "phone_top": 244,
    },
    {
        "id": "06-tv-board",
        "surface": "k-e",
        "headline": "A screen that\ncalls with you",
        "headline_px": 92,
        "sub": "Show the queue on any lobby TV.",
        "num": "047",
        "num_size": 660,
        "num_top": 12,
        "tex": "tex-cro.png",
        "layout": "tv",
        "shot": "tv-cafe.png",
        "tv_w": 1000,
        "tv_top": 330,
        "cut": "cut-cro.png",
        "cut_w": 540,
    },
    {
        "id": "07-reports",
        "surface": "k-g",
        "headline": "Know what you\nmade today",
        "headline_px": 94,
        "sub": "Sales, costs and target on one page.",
        "num": "048",
        "num_size": 580,
        "num_top": 12,
        "tex": "tex-jui.png",
        "layout": "phone",
        "shot": "reports-cafe.png",
        "phone_w": 632,
        "phone_top": 182,
    },
    {
        "id": "08-business-types",
        "surface": "k-w",
        "headline": "Any counter,\nany queue",
        "headline_px": 100,
        "sub": "Clinics, salons, cafes and shops.",
        "num": "049",
        "num_size": 600,
        "num_top": 12,
        "tex": "tex-salon.png",
        "layout": "trio",
        "shots": ["stage-clinic.png", "stage-salon.png", "stage-retail.png"],
    },
]


def luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    rgb = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    rgb = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def contrast_ratio(c1: str, c2: str) -> float:
    l1, l2 = sorted([luminance(c1), luminance(c2)], reverse=True)
    return (l1 + 0.05) / (l2 + 0.05)


def copy_assets() -> None:
    for d in (FONTS_OUT, LOGO_OUT, PICS_OUT, SHOTS_OUT, HTML_OUT):
        d.mkdir(parents=True, exist_ok=True)

    # Local fonts (same files as apps/website/src/assets/fonts)
    for fname in [
        "cairo-latin-wght-normal.woff2",
        "cairo-latin-ext-wght-normal.woff2",
        "barlow-condensed-latin-900-normal.woff2",
    ]:
        shutil.copy2(WEB_FONTS / fname, FONTS_OUT / fname)

    # Official logo lockup (never redrawn)
    shutil.copy2(LOGOS / "lockup-dark.svg", LOGO_OUT / "lockup-dark.svg")

    # High-resolution photo textures and cutouts from full-source
    pic_map = {
        "tex-cof.png": CAFE_HI / "m_cof.png",
        "tex-mat.png": CAFE_HI / "m_mat.png",
        "tex-cro.png": CAFE_HI / "m_cro.png",
        "tex-toa.png": CAFE_HI / "m_toa.png",
        "tex-jui.png": CAFE_HI / "m_jui.png",
        "tex-burger.png": BIZ_HI / "m_restaurant1.png",
        "tex-salon.png": BIZ_HI / "m_salon0.png",
        "cut-cof.png": CAFE_HI / "c_cof.png",
        "cut-cro.png": CAFE_HI / "c_cro.png",
    }
    for dst_name, src in pic_map.items():
        if not src.exists():
            raise FileNotFoundError(f"Missing asset: {src}")
        shutil.copy2(src, PICS_OUT / dst_name)

    # Approved Play Store icon (exact byte-for-byte copy)
    shutil.copy2(LOGOS / "play-store-512.png", V3 / "icon-512.png")


def capture_screens(browser) -> dict[str, Any]:
    """Render prototype screens natively in English at high device scale."""
    proto_url = PROTO.resolve().as_uri()
    report: dict[str, Any] = {}

    # Context for phone screens: 390x844 @3x => 1170x2532
    ctx_phone = browser.new_context(
        viewport={"width": 1440, "height": 1200},
        device_scale_factor=3,
    )
    page_p = ctx_phone.new_page()
    errs_p: list[str] = []
    page_p.on("pageerror", lambda e: errs_p.append(str(e)))
    page_p.goto(proto_url, wait_until="load")
    page_p.evaluate("document.fonts.ready")
    # Force English LTR & hide status bar clutter (.sb) cleanly (keep top padding)
    page_p.evaluate(
        """() => {
            G.loc = 'en'; G.dark = 0; G.theme = 'clay';
            document.documentElement.lang = 'en';
            document.documentElement.dir = 'ltr';
            const st = document.createElement('style');
            st.textContent = `
                .sb { visibility: hidden !important; }
                .trn .dw { font-size: 58px !important; }
                .ph, .ph * { animation: none !important; transition: none !important; }
                body { background: #FFF9EF !important; }
                .two { --z: 1 !important; display: block !important; padding: 0 !important; gap: 0 !important; }
                .side, .bar, .mb, .wide { display: none !important; }
                body, body > * { overflow: visible !important; }
                body, .app, .lay, .shell { display: block !important; }
                .main { padding: 0 !important; margin: 0 !important; width: auto !important; }
                .fh, .fg { display: block !important; position: static !important; transform: none !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; border: 0 !important; background: transparent !important; }
                .fh .dv, .fg .dv { width: 390px !important; height: 844px !important; padding: 0 !important; margin: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: transparent !important; }
                .fh .dv::before, .fg .dv::before, .fh .dv::after, .fg .dv::after { display: none !important; }
                .fh > figcaption, .fg > figcaption, .fh > header, .fg > header { display: none !important; }
                .ph { width: 390px !important; height: 844px !important; border-radius: 0 !important; box-shadow: none !important; }
            `;
            document.head.appendChild(st);
        }"""
    )

    # Context for TV board: 1280x720 @2x => 2560x1440
    ctx_tv = browser.new_context(
        viewport={"width": 1600, "height": 1000},
        device_scale_factor=2,
    )
    page_t = ctx_tv.new_page()
    errs_t: list[str] = []
    page_t.on("pageerror", lambda e: errs_t.append(str(e)))
    page_t.goto(proto_url, wait_until="load")
    page_t.evaluate("document.fonts.ready")
    page_t.evaluate(
        """() => {
            G.loc = 'en'; G.dark = 0; G.theme = 'clay';
            document.documentElement.lang = 'en';
            document.documentElement.dir = 'ltr';
            document.body.dataset.w = '1';
            const st = document.createElement('style');
            st.textContent = `
                .TV, .TV * { animation: none !important; transition: none !important; }
                .side, .bar, .mb, .fh, .fg, .wide > nav, .wide > header, .wide > h2, .wide > p { display: none !important; }
                body, .app, .lay, .shell { display: block !important; overflow: visible !important; }
                .main, .wide { padding: 0 !important; margin: 0 !important; display: block !important; width: auto !important; }
                .wf { width: 1280px !important; height: 720px !important; overflow: hidden !important; transform: none !important; border-radius: 0 !important; box-shadow: none !important; }
                .wf > div { width: 1280px !important; height: 720px !important; transform: none !important; }
            `;
            document.head.appendChild(st);
        }"""
    )

    for cap in CAPTURES:
        name = cap["name"]
        role = cap["role"]
        out_path = SHOTS_OUT / f"{name}.png"
        if role == "tv":
            pg = page_t
            pg.evaluate(cap["js"])
            pg.evaluate(
                """() => {
                    const el = document.querySelector('.wf > div');
                    if (el) el.style.transform = 'none';
                    const wf = document.querySelector('.wf');
                    if (wf) { wf.style.width = '1280px'; wf.style.height = '720px'; }
                }"""
            )
            pg.evaluate("document.fonts.ready")
            pg.wait_for_timeout(250)
            target = pg.locator(".TV")
        else:
            pg = page_p
            pg.evaluate(cap["js"])
            pg.evaluate("document.fonts.ready")
            pg.wait_for_timeout(250)
            sel = ".fh .ph" if role == "op" else ".fg .ph"
            target = pg.locator(sel)
            # Ensure ONLY the active phone is visible so nothing overlaps
            pg.evaluate(
                """(active) => {
                    document.querySelector('.fh').style.display = active === 'op' ? 'block' : 'none';
                    document.querySelector('.fg').style.display = active === 'gu' ? 'block' : 'none';
                }""",
                role,
            )

        # Wait for all images inside the target to decode
        target.evaluate(
            """async (el) => {
                const imgs = Array.from(el.querySelectorAll('img'));
                await Promise.all(imgs.map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
            }"""
        )
        pg.wait_for_timeout(150)

        # Check rendered DOM text for Arabic codepoints & forbidden words
        dom_text = target.evaluate("el => el.innerText || el.textContent || ''")
        ar_hits = ARABIC_RE.findall(dom_text)
        box = target.bounding_box()
        target.screenshot(path=str(out_path))

        # Force RGB (no alpha)
        im = Image.open(out_path).convert("RGB")
        im.save(out_path, "PNG", optimize=True)

        report[name] = {
            "path": str(out_path),
            "size": list(im.size),
            "css_box": [round(box["width"], 2), round(box["height"], 2)] if box else None,
            "arabic_chars": len(ar_hits),
            "arabic_sample": "".join(ar_hits[:10]),
            "forbidden_in_ui": sorted({m.group(0).lower() for m in FORBIDDEN_RE.finditer(dom_text)}),
        }
        print(
            f"  captured {name}.png -> {im.size[0]}x{im.size[1]} "
            f"(arabic={len(ar_hits)}, ui_forbidden={report[name]['forbidden_in_ui']})"
        )

    report["_page_errors"] = {"phone": errs_p, "tv": errs_t}
    ctx_phone.close()
    ctx_tv.close()
    return report


def font_css(prefix: str = "../assets/fonts") -> str:
    return f"""
@font-face {{
  font-family: "Cairo";
  font-weight: 200 1000;
  font-display: block;
  src: url("{prefix}/cairo-latin-ext-wght-normal.woff2") format("woff2");
  unicode-range: U+0100-02BA, U+1E00-1E9F;
}}
@font-face {{
  font-family: "Cairo";
  font-weight: 200 1000;
  font-display: block;
  src: url("{prefix}/cairo-latin-wght-normal.woff2") format("woff2");
  unicode-range: U+0000-00FF, U+2000-206F, U+20AC, U+2122, U+2212;
}}
@font-face {{
  font-family: "Barlow Condensed";
  font-weight: 900;
  font-display: block;
  src: url("{prefix}/barlow-condensed-latin-900-normal.woff2") format("woff2");
}}
"""


def build_poster_html(p: dict[str, Any]) -> str:
    bg, fg = PALETTE[p["surface"]]
    hl_html = "<br>".join(p["headline"].split("\n"))
    sub_html = p["sub"]
    num = p["num"]
    num_size = p["num_size"]
    num_top = p["num_top"]
    tex_url = f"../assets/pics/{p['tex']}"

    if p["layout"] == "phone":
        pw = p["phone_w"]
        ph = round(pw * 844 / 390)
        br = round(pw * 46 / 390)
        bz = max(10, round(pw * 9 / 390))
        stage_html = f"""
        <div class="stage">
          <div class="dg" aria-hidden="true" style="font-size:{num_size}px;top:{num_top}px;background-image:url('{tex_url}')">{num}</div>
          <figure class="phone" style="width:{pw}px;height:{ph}px;top:{p['phone_top']}px;border-radius:{br}px;box-shadow:0 34px 60px -20px #0006">
            <img class="screen" src="../assets/shots/{p['shot']}" alt="{p['id']}">
          </figure>
        </div>"""
    elif p["layout"] == "tv":
        tw = p["tv_w"]
        th = round(tw * 720 / 1280)
        cut_w = p["cut_w"]
        stage_html = f"""
        <div class="stage">
          <div class="dg" aria-hidden="true" style="font-size:{num_size}px;top:{num_top}px;background-image:url('{tex_url}')">{num}</div>
          <div class="tvset" style="width:{tw}px;height:{th}px;top:{p['tv_top']}px;border-radius:14px;box-shadow:0 34px 60px -20px #0006">
            <img class="screen" src="../assets/shots/{p['shot']}" alt="{p['id']}">
          </div>
          <figure class="phone" style="width:{cut_w}px;height:{round(cut_w * 844 / 390)}px;top:{p['tv_top'] + th + 48}px;border-radius:{round(cut_w * 46 / 390)}px;box-shadow:0 34px 70px -10px #0008;z-index:4">
            <img class="screen" src="../assets/shots/turn-cafe.png" alt="Turn alert">
          </figure>
        </div>"""
    elif p["layout"] == "trio":
        s_left, s_mid, s_right = p["shots"]
        side_w = 420
        side_h = round(side_w * 844 / 390)
        side_br = round(side_w * 46 / 390)
        side_bz = max(9, round(side_w * 9 / 390))

        mid_w = 500
        mid_h = round(mid_w * 844 / 390)
        mid_br = round(mid_w * 46 / 390)
        mid_bz = max(10, round(mid_w * 9 / 390))
        stage_html = f"""
        <div class="stage">
          <div class="dg" aria-hidden="true" style="font-size:{num_size}px;top:{num_top}px;background-image:url('{tex_url}')">{num}</div>
          <figure class="phone trio-side" style="width:{side_w}px;height:{side_h}px;top:360px;left:18px;border-radius:{side_br}px;box-shadow:0 34px 60px -20px #0006;z-index:1">
            <img class="screen" src="../assets/shots/{s_left}" alt="Clinic stage">
          </figure>
          <figure class="phone trio-side" style="width:{side_w}px;height:{side_h}px;top:360px;right:18px;border-radius:{side_br}px;box-shadow:0 34px 60px -20px #0006;z-index:1">
            <img class="screen" src="../assets/shots/{s_right}" alt="Shop stage">
          </figure>
          <figure class="phone trio-mid" style="width:{mid_w}px;height:{mid_h}px;top:270px;left:50%;transform:translateX(-50%);border-radius:{mid_br}px;box-shadow:0 40px 80px -10px #0009;z-index:3">
            <img class="screen" src="../assets/shots/{s_mid}" alt="Salon stage">
          </figure>
        </div>"""
    else:
        raise ValueError(f"Unknown layout: {p['layout']}")

    return f"""<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<title>{p['id']}</title>
<style>
{font_css()}
* {{ box-sizing: border-box; }}
html, body {{
  margin: 0;
  padding: 0;
  width: 1080px;
  height: 1920px;
  overflow: hidden;
  background: {bg};
  color: {fg};
  font-family: "Cairo", sans-serif;
}}
.poster {{
  position: relative;
  width: 1080px;
  height: 1920px;
  background: {bg};
  color: {fg};
  overflow: hidden;
  display: flex;
  flex-direction: column;
}}
.copy {{
  position: relative;
  z-index: 5;
  padding: 86px 72px 0;
  text-align: center;
  flex: none;
}}
h1 {{
  margin: 0;
  font-weight: 900;
  font-size: {p['headline_px']}px;
  line-height: 1.05;
  letter-spacing: -0.025em;
  color: {fg};
}}
.sub {{
  margin: 18px auto 0;
  font-weight: 700;
  font-size: 32px;
  line-height: 1.3;
  letter-spacing: -0.005em;
  color: {fg};
  max-width: 900px;
  white-space: nowrap;
}}
.stage {{
  position: relative;
  flex: 1 1 auto;
  width: 1080px;
  margin-top: 16px;
  overflow: hidden;
}}
.dg {{
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  z-index: 0;
  font: 900 580px/0.78 "Barlow Condensed", sans-serif;
  letter-spacing: -0.018em;
  direction: ltr;
  white-space: nowrap;
  background-size: cover;
  background-position: center;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  pointer-events: none;
}}
.phone {{
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  overflow: hidden;
  background: #101214;
  z-index: 2;
}}
.phone.trio-side {{
  left: auto;
  transform: none;
}}
.phone.trio-mid {{
  left: 50%;
  transform: translateX(-50%);
}}
.tvset {{
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  overflow: hidden;
  background: #101214;
  z-index: 2;
}}
.screen {{
  display: block;
  width: 100%;
  height: 100%;
  object-fit: fill;
}}
.cut {{
  position: absolute;
  height: auto;
  z-index: 3;
  object-fit: contain;
  filter: drop-shadow(0 22px 16px #0004);
}}
</style>
</head>
<body>
<div class="poster" data-surface="{p['surface']}">
  <div class="copy">
    <h1>{hl_html}</h1>
    <p class="sub">{sub_html}</p>
  </div>
  {stage_html}
</div>
</body>
</html>
"""


def build_feature_graphic_html() -> str:
    bg, fg = PALETTE["k-a"]
    return f"""<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<title>feature-graphic</title>
<style>
{font_css()}
* {{ box-sizing: border-box; }}
html, body {{
  margin: 0;
  padding: 0;
  width: 1024px;
  height: 500px;
  overflow: hidden;
  background: {bg};
  color: {fg};
  font-family: "Cairo", sans-serif;
}}
.fg {{
  position: relative;
  width: 1024px;
  height: 500px;
  background: {bg};
  color: {fg};
  overflow: hidden;
}}
.copy {{
  position: relative;
  z-index: 3;
  height: 100%;
  width: 540px;
  padding: 66px 0 66px 68px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-start;
}}
.lockup {{
  display: block;
  height: 62px;
  width: auto;
}}
.textblock {{
  display: flex;
  flex-direction: column;
  gap: 14px;
}}
h1 {{
  margin: 0;
  font-weight: 900;
  font-size: 68px;
  line-height: 1.04;
  letter-spacing: -0.025em;
  color: {fg};
}}
.sub {{
  margin: 0;
  font-weight: 700;
  font-size: 22px;
  line-height: 1.3;
  color: {fg};
}}
.art {{
  position: absolute;
  top: 0;
  right: 0;
  width: 520px;
  height: 500px;
  pointer-events: none;
  z-index: 1;
}}
.dg {{
  position: absolute;
  right: 42px;
  top: 46px;
  font: 900 340px/0.8 "Barlow Condensed", sans-serif;
  letter-spacing: -0.018em;
  direction: ltr;
  white-space: nowrap;
  background-image: url('../assets/pics/tex-cof.png');
  background-size: cover;
  background-position: center;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}}
.cut {{
  position: absolute;
  right: 118px;
  bottom: 42px;
  width: 268px;
  height: auto;
  object-fit: contain;
  filter: drop-shadow(0 22px 16px #0004);
  z-index: 2;
}}
</style>
</head>
<body>
<div class="fg" data-surface="k-a">
  <div class="copy">
    <img class="lockup" src="../assets/logo/lockup-dark.svg" alt="Qalart">
    <div class="textblock">
      <h1>Your turn<br>comes to you.</h1>
      <p class="sub">Queue management for cafes, clinics and shops.</p>
    </div>
  </div>
  <div class="art" aria-hidden="true">
    <b class="dg">042</b>
    <img class="cut" src="../assets/pics/cut-cof.png" alt="">
  </div>
</div>
</body>
</html>
"""


def render_and_check_html(
    browser,
    html_path: Path,
    out_png: Path,
    width: int,
    height: int,
    safe_margin: int,
    expected_surface: str,
    check_headline_min: int | None,
) -> dict[str, Any]:
    ctx = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=1,
    )
    page = ctx.new_page()
    errs: list[str] = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(html_path.resolve().as_uri(), wait_until="load")
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(200)

    # Check fonts, images, text, headline bounds, and screen aspect ratios
    audit = page.evaluate(
        """(cfg) => {
            const loadedFonts = Array.from(document.fonts)
                .filter(f => f.status === 'loaded')
                .map(f => `${f.family}:${f.weight}`);
            const h1 = document.querySelector('h1');
            const sub = document.querySelector('.sub');
            const h1Style = h1 ? getComputedStyle(h1) : null;
            const subStyle = sub ? getComputedStyle(sub) : null;
            const h1Rect = h1 ? h1.getBoundingClientRect() : null;
            const subRect = sub ? sub.getBoundingClientRect() : null;

            const imgs = Array.from(document.querySelectorAll('img')).map(img => {
                const r = img.getBoundingClientRect();
                return {
                    src: img.getAttribute('src'),
                    cls: img.className,
                    natW: img.naturalWidth,
                    natH: img.naturalHeight,
                    renW: r.width,
                    renH: r.height,
                    natRatio: img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0,
                    renRatio: r.height ? r.width / r.height : 0,
                    upscaled: (img.naturalWidth < r.width - 0.5) || (img.naturalHeight < r.height - 0.5),
                    complete: img.complete,
                };
            });

            const text = document.body.innerText || '';
            const h1Overflow = h1 ? (h1.scrollWidth > h1.clientWidth + 1) : false;
            const subOverflow = sub ? (sub.scrollWidth > sub.clientWidth + 1) : false;

            const lockup = document.querySelector('.lockup');
            const lockupRect = lockup ? lockup.getBoundingClientRect() : null;
            const cut = document.querySelector('.cut');
            const cutRect = cut ? cut.getBoundingClientRect() : null;

            return {
                loadedFonts: Array.from(new Set(loadedFonts)),
                text,
                h1FontPx: h1Style ? parseFloat(h1Style.fontSize) : 0,
                h1Rect: h1Rect ? {x: h1Rect.x, y: h1Rect.y, w: h1Rect.width, h: h1Rect.height, r: h1Rect.right, b: h1Rect.bottom} : null,
                h1Overflow,
                subFontPx: subStyle ? parseFloat(subStyle.fontSize) : 0,
                subRect: subRect ? {x: subRect.x, y: subRect.y, w: subRect.width, h: subRect.height, r: subRect.right, b: subRect.bottom} : null,
                subOverflow,
                lockupRect: lockupRect ? {x: lockupRect.x, y: lockupRect.y, w: lockupRect.width, h: lockupRect.height, r: lockupRect.right, b: lockupRect.bottom} : null,
                cutRect: cutRect ? {x: cutRect.x, y: cutRect.y, w: cutRect.width, h: cutRect.height, r: cutRect.right, b: cutRect.bottom} : null,
                imgs,
            };
        }""",
        {"w": width, "h": height},
    )

    page.screenshot(path=str(out_png), omit_background=False)
    ctx.close()

    # Convert to strict 24-bit RGB PNG (no alpha channel)
    raw_im = Image.open(out_png)
    had_alpha = raw_im.mode in ("RGBA", "LA", "PA")
    rgb_im = raw_im.convert("RGB")
    rgb_im.save(out_png, "PNG", optimize=True)

    bg, fg = PALETTE[expected_surface]
    cr = contrast_ratio(bg, fg)
    ar_hits = ARABIC_RE.findall(audit["text"])
    forbidden_hits = sorted({m.group(0).lower() for m in FORBIDDEN_RE.finditer(audit["text"])})

    screen_checks = []
    for im_info in audit["imgs"]:
        if "screen" in im_info["cls"]:
            diff_pct = (
                abs(im_info["renRatio"] - im_info["natRatio"]) / im_info["natRatio"] * 100.0
                if im_info["natRatio"]
                else 999.0
            )
            screen_checks.append(
                {
                    "src": im_info["src"],
                    "nat": [im_info["natW"], im_info["natH"]],
                    "ren": [round(im_info["renW"], 2), round(im_info["renH"], 2)],
                    "ratio_diff_pct": round(diff_pct, 4),
                    "upscaled": im_info["upscaled"],
                    "ok": (diff_pct <= 1.0) and (not im_info["upscaled"]) and im_info["complete"],
                }
            )

    h1r = audit["h1Rect"]
    h1_safe = (
        h1r is not None
        and h1r["x"] >= safe_margin
        and h1r["y"] >= safe_margin
        and h1r["r"] <= width - safe_margin
        and h1r["b"] <= height - safe_margin
    )
    hl_size_ok = True if check_headline_min is None else (audit["h1FontPx"] >= check_headline_min)

    return {
        "file": out_png.name,
        "path": str(out_png),
        "dimensions": list(rgb_im.size),
        "exact_size_ok": list(rgb_im.size) == [width, height],
        "mode": rgb_im.mode,
        "had_alpha_before_convert": had_alpha,
        "no_alpha_ok": rgb_im.mode == "RGB",
        "bytes": out_png.stat().st_size,
        "surface": expected_surface,
        "contrast_ratio": round(cr, 2),
        "contrast_ok": cr >= 4.5,
        "headline_px": audit["h1FontPx"],
        "headline_size_ok": hl_size_ok,
        "headline_safe_ok": h1_safe,
        "headline_overflow": audit["h1Overflow"],
        "sub_overflow": audit["subOverflow"],
        "h1_rect": h1r,
        "sub_rect": audit["subRect"],
        "arabic_chars": len(ar_hits),
        "forbidden_words": forbidden_hits,
        "loaded_fonts": audit["loadedFonts"],
        "screens": screen_checks,
        "page_errors": errs,
    }


def check_icon() -> dict[str, Any]:
    src = LOGOS / "play-store-512.png"
    dst = V3 / "icon-512.png"
    same_bytes = src.read_bytes() == dst.read_bytes()
    im = Image.open(dst)
    size_bytes = dst.stat().st_size
    has_alpha = im.mode in ("RGBA", "LA", "PA") or ("transparency" in im.info)
    w, h = im.size
    corners = [
        im.getpixel((0, 0)),
        im.getpixel((w - 1, 0)),
        im.getpixel((0, h - 1)),
        im.getpixel((w - 1, h - 1)),
    ]
    all_corners_equal = len(set(corners)) == 1
    return {
        "file": dst.name,
        "path": str(dst),
        "copied_byte_for_byte": same_bytes,
        "dimensions": [w, h],
        "exact_512_ok": [w, h] == [512, 512],
        "mode": im.mode,
        "has_alpha_or_transparency": has_alpha,
        "bytes": size_bytes,
        "under_1mb_ok": size_bytes < 1024 * 1024,
        "corners": corners,
        "solid_full_square_ok": all_corners_equal and not has_alpha,
    }


def make_contact_sheet() -> Path:
    """Create docs/play-store-studio/v3/contact.png showing everything side by side."""
    pad = 36
    bg = (243, 233, 216)  # --sand
    ink = (28, 19, 12)
    muted = (95, 80, 68)

    try:
        font_title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 28)
        font_lbl = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 18)
    except Exception:
        font_title = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    # Row 1: 8 phone screenshots scaled to 270x480 each (exact 9:16)
    pw, ph = 270, 480
    gap = 20
    header_h = 84
    row1_w = 8 * pw + 7 * gap
    W = row1_w + 2 * pad

    # Row 2: feature-graphic (1024x500 -> 680x332) + icon-512 (332x332) + specs summary
    fg_w, fg_h = 680, round(680 * 500 / 1024)
    ic_w = fg_h
    H = header_h + ph + 44 + fg_h + 72

    sheet = Image.new("RGB", (W, H), bg)
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (pad, 26),
        "Qalart — Google Play Listing Assets (v3, English)",
        fill=ink,
        font=font_title,
    )

    y1 = header_h
    for i, p in enumerate(POSTERS):
        img_path = V3 / f"{p['id']}.png"
        im = Image.open(img_path).resize((pw, ph), Image.LANCZOS)
        x = pad + i * (pw + gap)
        sheet.paste(im, (x, y1))
        draw.rectangle([x, y1, x + pw - 1, y1 + ph - 1], outline=(28, 19, 12), width=1)
        draw.text((x, y1 + ph + 8), f"{p['id']}  (1080×1920)", fill=muted, font=font_lbl)

    y2 = y1 + ph + 56
    fg_im = Image.open(V3 / "feature-graphic.png").resize((fg_w, fg_h), Image.LANCZOS)
    sheet.paste(fg_im, (pad, y2))
    draw.rectangle([pad, y2, pad + fg_w - 1, y2 + fg_h - 1], outline=ink, width=1)
    draw.text((pad, y2 + fg_h + 8), "feature-graphic.png  (1024×500)", fill=muted, font=font_lbl)

    ic_x = pad + fg_w + 40
    ic_im = Image.open(V3 / "icon-512.png").resize((ic_w, ic_w), Image.LANCZOS)
    sheet.paste(ic_im, (ic_x, y2))
    draw.rectangle([ic_x, y2, ic_x + ic_w - 1, y2 + ic_w - 1], outline=ink, width=1)
    draw.text((ic_x, y2 + ic_w + 8), "icon-512.png  (512×512)", fill=muted, font=font_lbl)

    out_x = ic_x + ic_w + 48
    notes = [
        "Deliverables & Specs:",
        "• 8 phone posters: 1080×1920 (9:16), 24-bit RGB PNG",
        "• Feature graphic: 1024×500, 24-bit RGB PNG",
        "• App icon: 512×512, 24-bit RGB PNG (exact copy)",
        "• Tablet 16:9 set: SKIPPED (prototype only has",
        "  one 1100×900 split-pane layout; no tablet",
        "  layouts for reports, TV or store)",
        "• Fonts: Cairo (wght) + Barlow Condensed 900 (local)",
        "• Source: docs/app-redesign/qalart-full.html (EN)",
    ]
    for j, line in enumerate(notes):
        draw.text((out_x, y2 + 12 + j * 32), line, fill=ink if j == 0 else muted, font=font_title if j == 0 else font_lbl)

    out_path = V3 / "contact.png"
    sheet.save(out_path, "PNG", optimize=True)
    return out_path


def main() -> int:
    print("1) Preparing local assets in", ASSETS)
    copy_assets()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        try:
            print("2) Capturing native English screens from qalart-full.html")
            cap_report = capture_screens(browser)

            print("3) Generating & rendering HTML posters + feature graphic")
            results = []
            for p in POSTERS:
                html_path = HTML_OUT / f"{p['id']}.html"
                html_path.write_text(build_poster_html(p), encoding="utf-8")
                out_png = V3 / f"{p['id']}.png"
                r = render_and_check_html(
                    browser,
                    html_path,
                    out_png,
                    1080,
                    1920,
                    safe_margin=60,
                    expected_surface=p["surface"],
                    check_headline_min=84,
                )
                results.append(r)
                print(
                    f"  {r['file']}: {r['dimensions']} {r['mode']} "
                    f"cr={r['contrast_ratio']} h1={r['headline_px']}px "
                    f"safe={r['headline_safe_ok']} ar={r['arabic_chars']} "
                    f"forb={r['forbidden_words']} screens_ok={all(s['ok'] for s in r['screens'])}"
                )

            fg_html = HTML_OUT / "feature-graphic.html"
            fg_html.write_text(build_feature_graphic_html(), encoding="utf-8")
            fg_res = render_and_check_html(
                browser,
                fg_html,
                V3 / "feature-graphic.png",
                1024,
                500,
                safe_margin=60,
                expected_surface="k-a",
                check_headline_min=None,
            )
            results.append(fg_res)
            print(
                f"  {fg_res['file']}: {fg_res['dimensions']} {fg_res['mode']} "
                f"cr={fg_res['contrast_ratio']} safe={fg_res['headline_safe_ok']} "
                f"ar={fg_res['arabic_chars']} forb={fg_res['forbidden_words']}"
            )
        finally:
            browser.close()

    print("4) Verifying icon-512.png")
    icon_res = check_icon()
    print(" ", icon_res)

    print("5) Building contact sheet")
    contact_path = make_contact_sheet()
    print("  contact sheet:", contact_path)

    full_report = {
        "captures": cap_report,
        "outputs": results,
        "icon": icon_res,
        "contact": str(contact_path),
    }
    (V3 / "checks.json").write_text(
        json.dumps(full_report, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # Strict validation summary
    failures: list[str] = []
    for name, c in cap_report.items():
        if name.startswith("_"):
            continue
        if c["arabic_chars"] > 0:
            failures.append(f"capture {name}: arabic chars={c['arabic_chars']} ({c['arabic_sample']})")
    for r in results:
        if not r["exact_size_ok"]:
            failures.append(f"{r['file']}: wrong size {r['dimensions']}")
        if not r["no_alpha_ok"]:
            failures.append(f"{r['file']}: has alpha ({r['mode']})")
        if not r["contrast_ok"]:
            failures.append(f"{r['file']}: low contrast {r['contrast_ratio']}")
        if not r["headline_size_ok"]:
            failures.append(f"{r['file']}: headline too small {r['headline_px']}px")
        if not r["headline_safe_ok"]:
            failures.append(f"{r['file']}: headline outside safe area {r['h1_rect']}")
        if r["headline_overflow"]:
            failures.append(f"{r['file']}: headline overflow")
        if r["sub_overflow"]:
            failures.append(f"{r['file']}: subtitle overflow")
        if r["arabic_chars"] > 0:
            failures.append(f"{r['file']}: arabic chars={r['arabic_chars']}")
        if r["forbidden_words"]:
            failures.append(f"{r['file']}: forbidden words {r['forbidden_words']}")
        for s in r["screens"]:
            if not s["ok"]:
                failures.append(f"{r['file']} screen {s['src']}: ratio_diff={s['ratio_diff_pct']}% upscaled={s['upscaled']}")
        if r["page_errors"]:
            failures.append(f"{r['file']}: page errors {r['page_errors']}")
    if not (icon_res["copied_byte_for_byte"] and icon_res["exact_512_ok"] and icon_res["under_1mb_ok"] and icon_res["solid_full_square_ok"]):
        failures.append(f"icon-512.png failed check: {icon_res}")

    if failures:
        print("\nFAILURES:")
        for f in failures:
            print("  -", f)
        return 1

    print("\nALL CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
