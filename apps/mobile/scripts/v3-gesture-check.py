"""Real-touch CDP gesture & performance verification for Qalart v3 foundation.

Serves `apps/mobile/out` (production build with NEXT_PUBLIC_ENABLE_V3_LAB=1)
plus read-only `/lab-pics/*` from `E:/code/Qalart/docs/website-v3/kit/pics`.
Uses Playwright (channel="msedge") + CDP Input.dispatchTouchEvent only.
"""

from __future__ import annotations

import functools
import http.server
import json
import math
import mimetypes
import os
import re
import socketserver
import sys
import threading
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright

OUT_HTML_DIR = Path(os.environ.get("V3_PROD_DIR", "apps/mobile/out")).resolve()
LAB_PICS_DIR = Path(os.environ.get("V3_LAB_PICS_DIR", "E:/code/Qalart/docs/website-v3/kit/pics"))
SHOT_DIR = Path(os.environ.get("V3_OUT_DIR", "apps/mobile/scripts/v3-out"))


class LabStaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass

    def translate_path(self, path: str) -> str:
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/lab-pics/"):
            rel = clean[len("/lab-pics/"):]
            candidate = (LAB_PICS_DIR / rel).resolve()
            if str(candidate).startswith(str(LAB_PICS_DIR.resolve())) and candidate.is_file():
                return str(candidate)
        return super().translate_path(path)


def start_static_server() -> tuple[socketserver.TCPServer, int]:
    mimetypes.add_type("image/webp", ".webp")
    handler = functools.partial(LabStaticHandler, directory=str(OUT_HTML_DIR))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def parse_tx(transform: str) -> float:
    if not transform or transform == "none":
        return 0.0
    m3 = re.search(r"matrix3d\(([^)]+)\)", transform)
    if m3:
        return float(m3.group(1).split(",")[12].strip())
    m2 = re.search(r"matrix\(([^)]+)\)", transform)
    if m2:
        return float(m2.group(1).split(",")[4].strip())
    return 0.0


def parse_ty(transform: str) -> float:
    if not transform or transform == "none":
        return 0.0
    m3 = re.search(r"matrix3d\(([^)]+)\)", transform)
    if m3:
        return float(m3.group(1).split(",")[13].strip())
    m2 = re.search(r"matrix\(([^)]+)\)", transform)
    if m2:
        return float(m2.group(1).split(",")[5].strip())
    return 0.0


def touch(cdp, kind: str, x: float, y: float, tid: int = 1) -> None:
    pts = [] if kind == "touchEnd" else [{"x": float(x), "y": float(y), "id": tid}]
    cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": pts})


def frame_stats(times: list[float]) -> dict[str, Any]:
    if not times:
        return {"frames": 0, "p50_ms": 0.0, "p95_ms": 0.0, "pct_gt_16_7": 0.0, "pct_gt_33": 0.0}
    s = sorted(times)
    n = len(s)
    p50 = s[n // 2]
    p95 = s[min(n - 1, int(math.floor(n * 0.95)))]
    gt16 = sum(1 for v in s if v > 16.7) * 100.0 / n
    gt33 = sum(1 for v in s if v > 33.0) * 100.0 / n
    return {
        "frames": n,
        "p50_ms": round(p50, 2),
        "p95_ms": round(p95, 2),
        "pct_gt_16_7": round(gt16, 1),
        "pct_gt_33": round(gt33, 1),
    }


def start_ft(page) -> None:
    page.evaluate(
        """() => {
          window.__ft = [];
          let last = performance.now();
          window.__ftRun = true;
          const step = (t) => {
            window.__ft.push(t - last);
            last = t;
            if (window.__ftRun) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }"""
    )


def stop_ft(page) -> dict[str, Any]:
    times = page.evaluate("() => { window.__ftRun = false; return window.__ft.slice(1); }")
    return frame_stats(times)


def check_stage(browser, base: str, lang: str) -> dict[str, Any]:
    is_rtl = lang == "ar"
    adv = 1 if is_rtl else -1
    W, H = 390, 844
    ctx = browser.new_context(viewport={"width": W, "height": H}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    url = f"{base}/lab/?view=stage&lang={lang}&dark={'1' if lang == 'en' else '0'}"
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector(".v3-stage .sl[data-index='0']")
    page.wait_for_timeout(200)

    # 1. Exact 1:1 follow
    touch(cdp, "touchStart", 195, 360)
    samples = []
    for i in range(1, 11):
        dx = adv * i * 14
        touch(cdp, "touchMove", 195 + dx, 360)
        time.sleep(0.012)
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
        tr = page.evaluate("() => getComputedStyle(document.querySelector('.v3-stage .sl[data-index=\"0\"]')).transform")
        samples.append((dx, parse_tx(tr)))
    max_err = max(abs(a - f) for f, a in samples[1:])
    touch(cdp, "touchEnd", 195 + adv * 140, 360)
    page.wait_for_timeout(420)

    # 2. Release slowly at 20% -> snap back to 0
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector(".v3-stage .sl[data-index='0']")
    page.wait_for_timeout(120)
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 11):
        touch(cdp, "touchMove", 195 + adv * 78 * (i / 10), 360)
        time.sleep(0.016)
    time.sleep(0.12)
    touch(cdp, "touchEnd", 195 + adv * 78, 360)
    page.wait_for_timeout(420)
    idx_20 = int(page.get_attribute(".v3-stage", "data-active-index") or "-1")

    # 3. Release slowly at 60% -> advance to 1
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 15):
        touch(cdp, "touchMove", 195 + adv * 234 * (i / 14), 360)
        time.sleep(0.016)
    time.sleep(0.12)
    touch(cdp, "touchEnd", 195 + adv * 234, 360)
    page.wait_for_timeout(450)
    idx_60 = int(page.get_attribute(".v3-stage", "data-active-index") or "-1")

    # 4. Flick back from 1 -> 0
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 5):
        touch(cdp, "touchMove", 195 - adv * 80 * (i / 4), 360)
        time.sleep(0.005)
    touch(cdp, "touchEnd", 195 - adv * 80, 360)
    page.wait_for_timeout(450)
    idx_flick = int(page.get_attribute(".v3-stage", "data-active-index") or "-1")

    # 5. Defect A: tap-and-lift mid-settle must settle cleanly to an integer index!
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 6):
        touch(cdp, "touchMove", 195 + adv * 190 * (i / 5), 360)
        time.sleep(0.008)
    touch(cdp, "touchEnd", 195 + adv * 190, 360)
    time.sleep(0.055)
    # Tap without moving mid-settle
    touch(cdp, "touchStart", 195, 360)
    time.sleep(0.025)
    touch(cdp, "touchEnd", 195, 360)
    page.wait_for_timeout(550)
    prog_after_tap = float(page.get_attribute(".v3-stage", "data-progress") or "99")
    settled_after_tap = abs(prog_after_tap - round(prog_after_tap)) < 0.01

    # 6. Defect A: vertical scroll abort mid-settle must settle cleanly to an integer index!
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 5):
        touch(cdp, "touchMove", 195 - adv * 120 * (i / 4), 360)
        time.sleep(0.008)
    touch(cdp, "touchEnd", 195 - adv * 120, 360)
    time.sleep(0.05)
    touch(cdp, "touchStart", 195, 360)
    touch(cdp, "touchMove", 195, 420)
    time.sleep(0.02)
    touch(cdp, "touchEnd", 195, 420)
    page.wait_for_timeout(550)
    prog_after_vabort = float(page.get_attribute(".v3-stage", "data-progress") or "99")
    settled_after_vabort = abs(prog_after_vabort - round(prog_after_vabort)) < 0.01

    # 7. Rubber band at start edge
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector(".v3-stage .sl[data-index='0']")
    page.wait_for_timeout(120)
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 8):
        touch(cdp, "touchMove", 195 - adv * 100 * (i / 7), 360)
        time.sleep(0.012)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
    rb_x = parse_tx(page.evaluate("() => getComputedStyle(document.querySelector('.v3-stage .sl[data-index=\"0\"]')).transform"))
    touch(cdp, "touchEnd", 195 - adv * 100, 360)
    page.wait_for_timeout(350)

    # 8. 4x CPU throttle perf (production build!)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    start_ft(page)
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 28):
        touch(cdp, "touchMove", 195 + adv * (i * 9), 360)
        time.sleep(0.016)
    touch(cdp, "touchEnd", 195 + adv * (27 * 9), 360)
    time.sleep(0.45)
    perf = stop_ft(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})

    ctx.close()
    return {
        "lang": lang,
        "follow_max_error_px": round(max_err, 2),
        "idx_20pct": idx_20,
        "idx_60pct": idx_60,
        "idx_flick": idx_flick,
        "settled_after_tap_mid_settle": settled_after_tap,
        "prog_after_tap": round(prog_after_tap, 3),
        "settled_after_vabort_mid_settle": settled_after_vabort,
        "prog_after_vabort": round(prog_after_vabort, 3),
        "rubber_band_100px_x": round(rb_x, 1),
        "cpu_4x_perf": perf,
    }


def check_sheet_list_stack_drawer_controls(browser, base: str) -> dict[str, Any]:
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)

    # --- Sheet drag + 4x perf ---
    page.goto(f"{base}/lab/?view=stage&lang=ar&sheet=1", wait_until="networkidle")
    page.wait_for_selector(".v3-sheet")
    page.wait_for_timeout(450)
    touch(cdp, "touchStart", 195, 260)
    for i in range(1, 7):
        touch(cdp, "touchMove", 195, 260 + i * (100 / 6))
        time.sleep(0.016)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
    sheet_y = parse_ty(page.evaluate("() => getComputedStyle(document.querySelector('.v3-sheet')).transform"))
    touch(cdp, "touchEnd", 195, 360)
    page.wait_for_timeout(350)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    start_ft(page)
    touch(cdp, "touchStart", 195, 260)
    for i in range(1, 16):
        touch(cdp, "touchMove", 195, 260 + i * 8)
        time.sleep(0.016)
    touch(cdp, "touchEnd", 195, 380)
    time.sleep(0.35)
    sheet_perf = stop_ft(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})

    # --- List SwipeRow + 4x perf ---
    page.goto(f"{base}/lab/?view=list&lang=ar", wait_until="networkidle")
    page.wait_for_selector(".swr .swi")
    page.wait_for_timeout(200)
    box = page.locator(".swr .swi").first.bounding_box()
    rx, ry = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    touch(cdp, "touchStart", rx, ry)
    for i in range(1, 7):
        touch(cdp, "touchMove", rx - i * 18, ry)
        time.sleep(0.014)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
    sw_x = parse_tx(page.evaluate("() => getComputedStyle(document.querySelector('.swr .swi')).transform"))
    touch(cdp, "touchEnd", rx - 108, ry)
    page.wait_for_timeout(350)
    sw_toast = (page.locator(".v3-toast").text_content() or "").strip() if page.locator(".v3-toast").count() else ""

    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    start_ft(page)
    touch(cdp, "touchStart", rx, ry)
    for i in range(1, 18):
        touch(cdp, "touchMove", rx - i * 5, ry)
        time.sleep(0.016)
    touch(cdp, "touchEnd", rx - 85, ry)
    time.sleep(0.35)
    list_perf = stop_ft(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})

    # --- PageStack push shared-element frames (AR & EN) + drag-back from start-side 45% + 4x perf ---
    shared_frames: list[str] = []
    push_perf: dict[str, Any] = {}
    dragback_results: dict[str, Any] = {}
    for lang in ("ar", "en"):
        is_rtl = lang == "ar"
        page.goto(f"{base}/lab/?view=stage&lang={lang}&dark={'1' if lang == 'en' else '0'}", wait_until="networkidle")
        page.wait_for_selector(".v3-stage .tap")
        page.wait_for_timeout(220)
        if lang == "ar":
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
            start_ft(page)
        page.locator(".v3-stage .sl[data-index='0'] .tap").click()
        page.wait_for_timeout(120)
        p_push = SHOT_DIR / f"shared-{lang}-push.png"
        page.screenshot(path=str(p_push))
        shared_frames.append(str(p_push))
        page.wait_for_timeout(420)
        if lang == "ar":
            push_perf = stop_ft(page)
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
            page.wait_for_timeout(200)

        # Drag-back from ~30% inside the start-side 45% zone (NOT edge!)
        start_x = 390 * 0.70 if is_rtl else 390 * 0.30
        dir_sign = -1 if is_rtl else 1
        touch(cdp, "touchStart", start_x, 420)
        for i in range(1, 8):
            touch(cdp, "touchMove", start_x + dir_sign * i * 18, 420)
            time.sleep(0.016)
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
        top_x = parse_tx(page.evaluate("() => getComputedStyle(document.querySelector('.v3-stack-top')).transform"))
        p_back = SHOT_DIR / f"shared-{lang}-back.png"
        page.screenshot(path=str(p_back))
        shared_frames.append(str(p_back))
        # Continue drag past 35% to commit pop
        for i in range(8, 16):
            touch(cdp, "touchMove", start_x + dir_sign * i * 18, 420)
            time.sleep(0.014)
        touch(cdp, "touchEnd", start_x + dir_sign * 270, 420)
        page.wait_for_timeout(550)
        depth_after = int(page.get_attribute(".v3-stack", "data-stack-depth") or "0")
        dragback_results[lang] = {"mid_drag_top_x": round(top_x, 1), "depth_after_pop": depth_after}

    # --- Drawer open by edge drag + close by drag ---
    page.goto(f"{base}/lab/?view=stage&lang=en", wait_until="networkidle")
    page.wait_for_selector(".v3-drawer-edge")
    page.wait_for_timeout(200)
    touch(cdp, "touchStart", 10, 400)
    for i in range(1, 8):
        touch(cdp, "touchMove", 10 + i * 24, 400)
        time.sleep(0.012)
    touch(cdp, "touchEnd", 178, 400)
    page.wait_for_timeout(450)
    drawer_opened = page.locator(".v3-drw").count() > 0
    drawer_closed = False
    if drawer_opened:
        touch(cdp, "touchStart", 200, 400)
        for i in range(1, 10):
            touch(cdp, "touchMove", 200 - i * 22, 400)
            time.sleep(0.012)
        touch(cdp, "touchEnd", 2, 400)
        page.wait_for_timeout(850)
        drawer_closed = page.locator(".v3-drw").count() == 0

    # --- Toggle drag, Segmented drag, PlusMenu slide-to-action ---
    page.goto(f"{base}/lab/?view=kit&lang=en&dark=1", wait_until="networkidle")
    page.wait_for_selector(".v3-seg")
    page.wait_for_timeout(200)
    # Toggle drag off (starts checked=true -> drag left)
    tg = page.locator("button[role='switch']").first
    tg_box = tg.bounding_box()
    tg_before = tg.get_attribute("aria-checked")
    sx = tg_box["x"] + tg_box["width"] - 24
    sy = tg_box["y"] + tg_box["height"] / 2
    touch(cdp, "touchStart", sx, sy)
    for i in range(1, 5):
        touch(cdp, "touchMove", sx - i * 14, sy)
        time.sleep(0.014)
    touch(cdp, "touchEnd", sx - 56, sy)
    page.wait_for_timeout(150)
    tg_after = tg.get_attribute("aria-checked")

    # Segmented drag A4 -> A5
    seg = page.locator(".v3-seg").nth(1)
    seg_box = seg.bounding_box()
    seg_before = seg.locator("[aria-pressed='true']").text_content()
    touch(cdp, "touchStart", seg_box["x"] + 30, seg_box["y"] + seg_box["height"] / 2)
    for i in range(1, 8):
        touch(cdp, "touchMove", seg_box["x"] + 30 + i * (seg_box["width"] * 0.42 / 7), seg_box["y"] + seg_box["height"] / 2)
        time.sleep(0.014)
    touch(cdp, "touchEnd", seg_box["x"] + 30 + seg_box["width"] * 0.42, seg_box["y"] + seg_box["height"] / 2)
    page.wait_for_timeout(180)
    seg_after = seg.locator("[aria-pressed='true']").text_content()

    # PlusMenu slide-to-action
    page.goto(f"{base}/lab/?view=stage&lang=en", wait_until="networkidle")
    page.wait_for_selector(".v3-add")
    page.wait_for_timeout(200)
    add_box = page.locator(".v3-add").bounding_box()
    ax, ay = add_box["x"] + add_box["width"] / 2, add_box["y"] + add_box["height"] / 2
    touch(cdp, "touchStart", ax, ay)
    page.wait_for_timeout(180)
    menu_items = page.locator(".v3-arc [role='menuitem']")
    plus_triggered = False
    if menu_items.count() > 0:
        item_box = menu_items.last.bounding_box()
        touch(cdp, "touchMove", item_box["x"] + item_box["width"] / 2, item_box["y"] + item_box["height"] / 2)
        page.wait_for_timeout(80)
        touch(cdp, "touchEnd", item_box["x"] + item_box["width"] / 2, item_box["y"] + item_box["height"] / 2)
        page.wait_for_timeout(200)
        plus_triggered = page.locator(".v3-arc").count() == 0

    ctx.close()
    return {
        "sheet_drag_100px_y": round(sheet_y, 1),
        "sheet_cpu_4x_perf": sheet_perf,
        "swiperow_rtl_drag_x": round(sw_x, 1),
        "swiperow_call_toast": sw_toast,
        "list_cpu_4x_perf": list_perf,
        "pagestack_dragback": dragback_results,
        "pagestack_push_cpu_4x_perf": push_perf,
        "drawer_edge_open": drawer_opened,
        "drawer_drag_close": drawer_closed,
        "toggle_drag": f"{tg_before} -> {tg_after}",
        "segmented_drag": f"{seg_before} -> {seg_after}",
        "plus_menu_slide_release_closed": plus_triggered,
        "shared_frames": shared_frames,
    }


def capture_screenshots_and_rects(browser, base: str) -> tuple[list[str], dict[str, Any]]:
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    saved: list[str] = []
    rects: dict[str, Any] = {}
    specs = [
        ("lab-ar-light-390x844.png", 390, 844, "/lab/?view=stage&lang=ar&dark=0"),
        ("lab-en-dark-390x844.png", 390, 844, "/lab/?view=stage&lang=en&dark=1"),
        ("lab-ar-light-360x640.png", 360, 640, "/lab/?view=stage&lang=ar&dark=0"),
        ("lab-ar-light-430x932.png", 430, 932, "/lab/?view=stage&lang=ar&dark=0"),
        ("lab-ar-list-390x844.png", 390, 844, "/lab/?view=list&lang=ar&dark=0"),
        ("lab-en-kit-390x844.png", 390, 844, "/lab/?view=kit&lang=en&dark=1"),
        ("lab-ar-wide-1280x800.png", 1280, 800, "/lab/?view=stage&lang=ar&dark=0"),
    ]
    for name, w, h, path in specs:
        ctx = browser.new_context(viewport={"width": w, "height": h}, has_touch=True, is_mobile=(w < 600))
        page = ctx.new_page()
        page.goto(f"{base}{path}", wait_until="networkidle")
        page.wait_for_timeout(450)
        if name == "lab-ar-light-390x844.png":
            rects = page.evaluate(
                """() => {
                  const pick = (sel) => {
                    const el = document.querySelector(sel);
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    return { top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
                  };
                  return {
                    hd: pick('.hd'),
                    qch: pick('.qch'),
                    gh: pick('.v3-stage .sl[data-index="0"] .gh'),
                    pr: pick('.v3-stage .sl[data-index="0"] .pr'),
                    cut: pick('.v3-stage .sl[data-index="0"] .pr .cut'),
                    lbt: pick('.v3-stage .sl[data-index="0"] .lbt'),
                    tx: pick('.v3-stage .sl[data-index="0"] .tx'),
                    dots: pick('.v3-thumbs'),
                    nb: pick('.nb'),
                  };
                }"""
            )
        dest = SHOT_DIR / name
        page.screenshot(path=str(dest))
        saved.append(str(dest))
        ctx.close()
    return saved, rects


def main() -> int:
    httpd, port = start_static_server()
    base = f"http://127.0.0.1:{port}"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="msedge", headless=True)
            ar = check_stage(browser, base, "ar")
            en = check_stage(browser, base, "en")
            others = check_sheet_list_stack_drawer_controls(browser, base)
            shots, rects = capture_screenshots_and_rects(browser, base)
            browser.close()
    finally:
        httpd.shutdown()

    report = {
        "ar_stage": ar,
        "en_stage": en,
        "gestures_and_perf": others,
        "rects_390x844": rects,
        "screenshots": shots,
    }
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
