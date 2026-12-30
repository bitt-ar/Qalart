"""Real-touch CDP gesture verification & screenshots for Qalart v3 foundation.

Uses Playwright (Edge channel="msedge") + CDP Input.dispatchTouchEvent against
a running `next dev` server. Never uses synthesizeScrollGesture.
"""

from __future__ import annotations

import json
import math
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("V3_BASE_URL", "http://127.0.0.1:3000")
OUT_DIR = Path(os.environ.get("V3_OUT_DIR", "apps/mobile/scripts/v3-out"))


def parse_translate_x(transform: str) -> float:
    if not transform or transform == "none":
        return 0.0
    m3 = re.search(r"matrix3d\(([^)]+)\)", transform)
    if m3:
        vals = [float(v.strip()) for v in m3.group(1).split(",")]
        return vals[12]
    m2 = re.search(r"matrix\(([^)]+)\)", transform)
    if m2:
        vals = [float(v.strip()) for v in m2.group(1).split(",")]
        return vals[4]
    t3 = re.search(r"translate3d\(\s*([-0-9.]+)px", transform)
    if t3:
        return float(t3.group(1))
    return 0.0


def parse_translate_y(transform: str) -> float:
    if not transform or transform == "none":
        return 0.0
    m3 = re.search(r"matrix3d\(([^)]+)\)", transform)
    if m3:
        vals = [float(v.strip()) for v in m3.group(1).split(",")]
        return vals[13]
    m2 = re.search(r"matrix\(([^)]+)\)", transform)
    if m2:
        vals = [float(v.strip()) for v in m2.group(1).split(",")]
        return vals[5]
    t3 = re.search(r"translate3d\([^,]+,\s*([-0-9.]+)px", transform)
    if t3:
        return float(t3.group(1))
    return 0.0


def touch(cdp, kind: str, x: float, y: float, tid: int = 1) -> None:
    pts = [] if kind == "touchEnd" else [{"x": float(x), "y": float(y), "id": tid}]
    cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": pts})


def get_slide_x(page, index: int = 0) -> float:
    return page.evaluate(
        f"""() => {{
          const el = document.querySelector('.v3-stage .sl[data-index="{index}"]');
          return el ? getComputedStyle(el).transform : 'none';
        }}"""
    )


def drag_and_sample(cdp, page, x0: float, y0: float, dx: float, dy: float, steps: int = 12, step_ms: float = 14.0):
    touch(cdp, "touchStart", x0, y0)
    samples = []
    for i in range(1, steps + 1):
        cx = x0 + dx * (i / steps)
        cy = y0 + dy * (i / steps)
        touch(cdp, "touchMove", cx, cy)
        time.sleep(step_ms / 1000.0)
        # Wait one rAF so batched write lands
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
        tr = page.evaluate(
            """() => {
              const s = document.querySelector('.v3-stage .sl[data-index="0"]');
              return s ? getComputedStyle(s).transform : 'none';
            }"""
        )
        samples.append((dx * (i / steps), parse_translate_x(tr)))
    return samples


def attach_dev_csp_bypass(context) -> None:
    """In `next dev`, layout.tsx's STATIC_CSP meta blocks Next's inline/eval dev hydration."""
    def handle(route):
        if route.request.resource_type == "document":
            resp = route.fetch()
            body = resp.text()
            body = re.sub(
                r'<meta[^>]*http-equiv=["\']Content-Security-Policy["\'][^>]*>',
                "",
                body,
                flags=re.I,
            )
            route.fulfill(response=resp, body=body)
        else:
            route.continue_()
    context.route(f"{BASE_URL}/**", handle)


def test_stage_for_lang(browser, lang: str) -> dict[str, Any]:
    is_rtl = lang == "ar"
    # Direction to advance from slide 0 -> slide 1:
    # LTR: drag LEFT (-dx). RTL: drag RIGHT (+dx).
    adv_sign = 1 if is_rtl else -1
    W, H = 390, 844

    ctx = browser.new_context(viewport={"width": W, "height": H}, has_touch=True, is_mobile=True)
    attach_dev_csp_bypass(ctx)
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    url = f"{BASE_URL}/lab/?view=stage&lang={lang}&dark={'1' if lang == 'en' else '0'}"
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector(".v3-stage .sl[data-index='0']")
    page.wait_for_timeout(200)

    # 1. Sample drag follow (1:1 with finger after 6px slop)
    samples = drag_and_sample(cdp, page, 195, 360, adv_sign * 140, 0, steps=10, step_ms=14)
    # Check linearity after slop crossed (skip first 2 tiny steps)
    max_err = max(abs(actual - finger) for finger, actual in samples[2:])
    touch(cdp, "touchEnd", 195 + adv_sign * 140, 360)
    page.wait_for_timeout(450)
    after_140_idx = int(page.get_attribute(".v3-stage", "data-active-index") or "-1")

    # Reset cleanly via reload for clean measurements
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector(".v3-stage .sl[data-index='0']")
    page.wait_for_timeout(150)

    # 2. Release slowly at 20% (78px of 390px) -> must snap back to index 0
    dx20 = adv_sign * (W * 0.20)
    drag_and_sample(cdp, page, 195, 360, dx20, 0, steps=12, step_ms=20)
    time.sleep(0.12)  # pause so velocity -> 0
    touch(cdp, "touchEnd", 195 + dx20, 360)
    page.wait_for_timeout(450)
    idx_20 = int(page.get_attribute(".v3-stage", "data-active-index") or "-1")

    # 3. Release slowly at 60% (234px of 390px) -> must advance to index 1
    dx60 = adv_sign * (W * 0.60)
    drag_and_sample(cdp, page, 195, 360, dx60, 0, steps=16, step_ms=18)
    time.sleep(0.12)
    touch(cdp, "touchEnd", 195 + dx60, 360)
    page.wait_for_timeout(500)
    idx_60 = int(page.get_attribute(".v3-stage", "data-active-index") or "-1")

    # 4. Flick back from index 1 -> 0 (short fast 70px move over 4 steps @ 6ms)
    flick_dx = -adv_sign * 78
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 5):
        touch(cdp, "touchMove", 195 + flick_dx * (i / 4), 360)
        time.sleep(0.006)
    touch(cdp, "touchEnd", 195 + flick_dx, 360)
    page.wait_for_timeout(500)
    idx_flick = int(page.get_attribute(".v3-stage", "data-active-index") or "-1")

    # 5. Re-grab during settle: release at 60%, wait 50ms mid-spring, grab & drag back
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 9):
        touch(cdp, "touchMove", 195 + adv_sign * 210 * (i / 8), 360)
        time.sleep(0.010)
    touch(cdp, "touchEnd", 195 + adv_sign * 210, 360)
    time.sleep(0.05)
    mid_tr = parse_translate_x(get_slide_x(page, 0))
    touch(cdp, "touchStart", 195, 360)
    time.sleep(0.04)
    caught_tr = parse_translate_x(get_slide_x(page, 0))
    # Drag back toward 0 by 20px
    touch(cdp, "touchMove", 195 - adv_sign * 30, 360)
    time.sleep(0.02)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
    after_grab_tr = parse_translate_x(get_slide_x(page, 0))
    touch(cdp, "touchEnd", 195 - adv_sign * 30, 360)
    page.wait_for_timeout(400)

    # 6. Rubber-band test at start edge (index 0, drag wrong way by 100px)
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector(".v3-stage .sl[data-index='0']")
    page.wait_for_timeout(150)
    drag_and_sample(cdp, page, 195, 360, -adv_sign * 100, 0, steps=8, step_ms=14)
    rb_x = parse_translate_x(get_slide_x(page, 0))
    touch(cdp, "touchEnd", 195 - adv_sign * 100, 360)
    page.wait_for_timeout(350)

    # 7. Frame times under 4x CPU throttle during stage drag
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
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
    touch(cdp, "touchStart", 195, 360)
    for i in range(1, 28):
        touch(cdp, "touchMove", 195 + adv_sign * (i * 9), 360)
        time.sleep(0.016)
    touch(cdp, "touchEnd", 195 + adv_sign * (27 * 9), 360)
    time.sleep(0.45)
    frame_times: list[float] = page.evaluate(
        """() => { window.__ftRun = false; return window.__ft.slice(1); }"""
    )
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    ft_sorted = sorted(frame_times)
    p95 = ft_sorted[min(len(ft_sorted) - 1, int(math.floor(len(ft_sorted) * 0.95)))] if ft_sorted else 0.0
    p50 = ft_sorted[len(ft_sorted) // 2] if ft_sorted else 0.0

    ctx.close()
    return {
        "lang": lang,
        "follow_samples": [(round(f, 1), round(a, 1)) for f, a in samples],
        "follow_max_error_px": round(max_err, 2),
        "release_20pct_active_index": idx_20,
        "release_60pct_active_index": idx_60,
        "after_140px_active_index": after_140_idx,
        "flick_back_active_index": idx_flick,
        "regrab_mid_x": round(mid_tr, 1),
        "regrab_caught_x": round(caught_tr, 1),
        "regrab_after_drag_x": round(after_grab_tr, 1),
        "rubber_band_at_100px_x": round(rb_x, 1),
        "cpu_4x_frames": len(ft_sorted),
        "cpu_4x_p50_ms": round(p50, 2),
        "cpu_4x_p95_ms": round(p95, 2),
    }


def test_sheet_and_swipe_row(browser) -> dict[str, Any]:
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    attach_dev_csp_bypass(ctx)
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)

    # Sheet drag down test (multi-step real touch drag)
    page.goto(f"{BASE_URL}/lab/?view=stage&lang=ar&sheet=1", wait_until="networkidle")
    page.wait_for_selector(".v3-sheet")
    page.wait_for_timeout(450)
    touch(cdp, "touchStart", 195, 260)
    for i in range(1, 7):
        touch(cdp, "touchMove", 195, 260 + i * (100 / 6))
        time.sleep(0.016)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
    sheet_y = parse_translate_y(page.evaluate("() => getComputedStyle(document.querySelector('.v3-sheet')).transform"))
    time.sleep(0.12)
    touch(cdp, "touchEnd", 195, 360)
    page.wait_for_timeout(350)
    sheet_still_open = page.locator(".v3-sheet").count() > 0

    # SwipeRow drag right (RTL remove) & drag left (RTL call)
    page.goto(f"{BASE_URL}/lab/?view=list&lang=ar", wait_until="networkidle")
    page.wait_for_selector(".swr .swi")
    page.wait_for_timeout(200)
    row_box = page.locator(".swr .swi").first.bounding_box()
    rx, ry = row_box["x"] + row_box["width"] / 2, row_box["y"] + row_box["height"] / 2
    touch(cdp, "touchStart", rx, ry)
    for i in range(1, 7):
        touch(cdp, "touchMove", rx - i * 18, ry)
        time.sleep(0.014)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
    sw_x = parse_translate_x(page.evaluate("() => getComputedStyle(document.querySelector('.swr .swi')).transform"))
    touch(cdp, "touchEnd", rx - 108, ry)
    page.wait_for_timeout(350)
    toast_text = page.locator(".v3-toast").text_content() if page.locator(".v3-toast").count() > 0 else ""

    ctx.close()
    return {
        "sheet_drag_100px_y": round(sheet_y, 1),
        "sheet_after_short_release_open": sheet_still_open,
        "swiperow_rtl_drag_x": round(sw_x, 1),
        "swiperow_call_toast": (toast_text or "").strip(),
    }


def take_screenshots(browser) -> list[str]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    saved: list[str] = []
    specs = [
        ("lab-ar-light-390x844.png", 390, 844, "/lab/?view=stage&lang=ar&dark=0"),
        ("lab-en-dark-390x844.png", 390, 844, "/lab/?view=stage&lang=en&dark=1"),
        ("lab-ar-light-360x640.png", 360, 640, "/lab/?view=stage&lang=ar&dark=0"),
        ("lab-ar-light-430x932.png", 430, 932, "/lab/?view=stage&lang=ar&dark=0"),
        ("lab-ar-list-390x844.png", 390, 844, "/lab/?view=list&lang=ar&dark=0"),
        ("lab-en-kit-390x844.png", 390, 844, "/lab/?view=kit&lang=en&dark=1"),
        ("lab-ar-wide-1280x800.png", 1280, 800, "/lab/?view=stage&lang=ar&dark=0"),
        ("old-home-390x844.png", 390, 844, "/"),
    ]
    for name, w, h, path in specs:
        ctx = browser.new_context(viewport={"width": w, "height": h}, has_touch=True, is_mobile=(w < 600))
        attach_dev_csp_bypass(ctx)
        page = ctx.new_page()
        page.goto(f"{BASE_URL}{path}", wait_until="networkidle")
        page.wait_for_timeout(450)
        dest = OUT_DIR / name
        page.screenshot(path=str(dest))
        saved.append(str(dest))
        ctx.close()
    return saved


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        ar = test_stage_for_lang(browser, "ar")
        en = test_stage_for_lang(browser, "en")
        other = test_sheet_and_swipe_row(browser)
        shots = take_screenshots(browser)
        browser.close()

    report = {"ar_stage": ar, "en_stage": en, "sheet_and_swiperow": other, "screenshots": shots}
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
