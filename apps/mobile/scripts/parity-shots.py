#!/usr/bin/env python3
"""
Side-by-side parity screenshot, executable-step runner, and DOM audit for Qalart v3.

Opens each requested PARITY.md line in BOTH:
  - the approved prototype (docs/app-redesign/qalart-full.html)
  - the real app's build-time-gated /demo route

Executes typed steps from scenarios.ts using real CDP touch events
(Input.dispatchTouchEvent) for tap, hold, and swipe. Any step that cannot find
its target or times out is marked FAILED — never silently screenshotted.

Writes a side-by-side PNG per passing/direct state, a report.txt listing console
errors, page errors, horizontal overflow, and tap targets smaller than 44x44px,
and optionally a Markdown reachability table via --report-md.

Example:
  python apps/mobile/scripts/parity-shots.py \\
    --lines 0..248 --spec cafe --locale ar --dark 0 --size 390x844 \\
    --app-url http://127.0.0.1:3100/demo/ \\
    --out parity-out/cafe-ar --no-shots \\
    --report-md docs/app-redesign/port/baseline-reachability.md
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import time
from pathlib import Path
from urllib.parse import urlencode

from PIL import Image, ImageDraw
from playwright.sync_api import Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_PROTO = REPO_ROOT / "docs" / "app-redesign" / "qalart-full.html"

AUDIT_JS = """() => {
  const root = document.documentElement;
  const vw = window.innerWidth;
  const overflow = [];
  if (root.scrollWidth > vw + 1) {
    overflow.push(`document scrollWidth=${root.scrollWidth} > viewport=${vw}`);
  }
  const smallTargets = [];
  const seen = new Set();
  document.querySelectorAll('button, [role="button"], a[href], input, select').forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    if (r.width < 44 || r.height < 44) {
      const label = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
      const key = `${el.tagName}|${label}|${Math.round(r.width)}x${Math.round(r.height)}`;
      if (!seen.has(key)) {
        seen.add(key);
        smallTargets.push(`${el.tagName} "${label}" ${Math.round(r.width)}x${Math.round(r.height)}px`);
      }
    }
  });
  return {
    overflow,
    smallTargets: smallTargets.slice(0, 60),
    smallTargetCount: smallTargets.length,
  };
}"""

FIND_TARGET_JS = """({ name, role, nth, exact }) => {
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const needle = norm(name);
  const roleMap = {
    button: 'button, [role="button"]',
    tab: '[role="tab"]',
    menuitem: '[role="menuitem"]',
    checkbox: 'input[type="checkbox"], [role="checkbox"]',
    radio: '[role="radio"], input[type="radio"]',
    switch: '[role="switch"]',
    textbox: 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, [role="textbox"]',
    link: 'a, [role="link"]',
    heading: 'h1, h2, h3, h4, [role="heading"]',
    dialog: '[role="dialog"]',
    region: '[role="region"], section',
  };
  const sel = role && roleMap[role]
    ? roleMap[role]
    : 'button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], input, textarea, a, [role="dialog"], h1, h2, h3, span, div';
  const els = [...document.querySelectorAll(sel)].filter((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const acc = [
      el.getAttribute('aria-label'),
      el.getAttribute('placeholder'),
      el.getAttribute('title'),
      el.textContent,
    ].map(norm);
    return acc.some((v) => exact ? v === needle : (v && v.includes(needle)));
  });
  // Prefer interactive/smaller innermost matching elements when no role narrows it.
  if (!role && els.length > 1) {
    els.sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      return (ar.width * ar.height) - (br.width * br.height);
    });
  }
  let el = els[nth || 0];
  if (!el) return null;
  const bring = (x) => x.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  // A finger can only tap what is on top: a page below may hold a button with the same name.
  const onTop = (x) => {
    const b = x.getBoundingClientRect();
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return !!top && (x.contains(top) || top.contains(x) || top.closest('label')?.contains(x));
  };
  bring(el);
  if (!onTop(el)) {
    const other = els.find((x) => { if (x === el) return false; bring(x); return onTop(x); });
    if (other) el = other;
    else bring(el);
  }
  const r = el.getBoundingClientRect();
  return {
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    w: r.width,
    h: r.height,
    tag: el.tagName,
    count: els.length,
  };
}"""


def parse_size(raw: str) -> tuple[int, int]:
    parts = raw.lower().split("x")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError(f"Invalid --size '{raw}', expected WxH (e.g. 390x844)")
    w, h = int(parts[0]), int(parts[1])
    if w < 240 or h < 320:
        raise argparse.ArgumentTypeError(f"Size too small: {raw}")
    return w, h


def expand_lines(raw: str) -> list[str]:
    out: list[str] = []
    for part in raw.split(","):
        tok = part.strip()
        if not tok:
            continue
        if ".." in tok and all(x.isdigit() for x in tok.split("..", 1)):
            a, b = tok.split("..", 1)
            out.extend(str(i) for i in range(int(a), int(b) + 1))
        else:
            out.append(tok)
    return out


def cdp_touch_tap(cdp, x: float, y: float) -> None:
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    time.sleep(0.05)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


def cdp_touch_hold(cdp, x: float, y: float, ms: int) -> None:
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    time.sleep(max(0.1, ms / 1000.0))
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


def cdp_touch_swipe(cdp, x: float, y: float, direction: str, px: int) -> None:
    dx, dy = {"left": (-px, 0), "right": (px, 0), "up": (0, -px), "down": (0, px)}[direction]
    steps = 8
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    for i in range(1, steps + 1):
        cx = x + dx * (i / steps)
        cy = y + dy * (i / steps)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": cx, "y": cy}]})
        time.sleep(0.02)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


def find_target_with_wait(page: Page, name: str, role: str | None, nth: int, exact: bool, timeout_ms: int = 1800):
    # A target that is still sliding must not be tapped at a stale place: a finger taps what it sees.
    # Accept it once it has kept the same centre for two looks in a row.
    deadline = time.monotonic() + (timeout_ms / 1000.0)
    last = None
    while time.monotonic() < deadline:
        hit = page.evaluate(FIND_TARGET_JS, {"name": name, "role": role, "nth": nth, "exact": exact})
        if hit and last and abs(hit["x"] - last["x"]) < 0.5 and abs(hit["y"] - last["y"]) < 0.5:
            return hit
        last = hit
        time.sleep(0.08)
    return last


def execute_steps(page: Page, cdp, steps: list[dict]) -> tuple[bool, str | None]:
    for i, step in enumerate(steps):
        action = step.get("do")
        if action == "tap":
            hit = find_target_with_wait(
                page,
                step["name"],
                step.get("role"),
                step.get("nth", 0),
                bool(step.get("exact", False)),
            )
            if not hit:
                return False, f"step {i}: tap could not find {step.get('role') or 'any'} '{step['name']}'"
            cdp_touch_tap(cdp, hit["x"], hit["y"])
            time.sleep(0.28)
        elif action == "hold":
            hit = find_target_with_wait(
                page,
                step["name"],
                step.get("role"),
                step.get("nth", 0),
                False,
            )
            if not hit:
                return False, f"step {i}: hold could not find {step.get('role') or 'any'} '{step['name']}'"
            cdp_touch_hold(cdp, hit["x"], hit["y"], int(step.get("ms", 650)))
            time.sleep(0.28)
        elif action == "swipe":
            hit = find_target_with_wait(page, step["from"], step.get("role"), 0, False)
            if not hit:
                return False, f"step {i}: swipe could not find '{step['from']}'"
            cdp_touch_swipe(cdp, hit["x"], hit["y"], step["dir"], int(step.get("px", 160)))
            time.sleep(0.32)
        elif action == "type":
            hit = find_target_with_wait(page, step["name"], step.get("role", "textbox"), 0, False)
            if not hit:
                return False, f"step {i}: type could not find {step.get('role', 'textbox')} '{step['name']}'"
            cdp_touch_tap(cdp, hit["x"], hit["y"])
            time.sleep(0.1)
            if step.get("clear"):
                page.keyboard.press("Control+A")
            page.keyboard.insert_text(step["text"])
            time.sleep(0.2)
        elif action == "wait":
            hit = find_target_with_wait(
                page,
                step["name"],
                step.get("role"),
                0,
                False,
                int(step.get("timeoutMs", 2500)),
            )
            if not hit:
                return False, f"step {i}: wait timed out for '{step['name']}'"
        elif action == "back":
            page.keyboard.press("Escape")
            time.sleep(0.25)
        elif action == "scroll":
            target_text = step.get("to") or step.get("name") or ""
            found = False
            for _ in range(15):
                found = page.evaluate(
                    """(txt) => {
                      const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
                      const want = norm(txt);
                      if (!want) return false;
                      const nodes = [...document.querySelectorAll('h1,h2,h3,h4,button,label,p,span')];
                      const hit = nodes.find((el) => {
                        if (el.children.length > 2) return false;
                        const r = el.getBoundingClientRect();
                        return r.width > 0 && r.height > 0 && norm(el.textContent).includes(want);
                      });
                      if (!hit) return false;
                      let sc = hit.parentElement;
                      while (sc) {
                        const cs = getComputedStyle(sc);
                        if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && sc.scrollHeight > sc.clientHeight + 4) {
                          break;
                        }
                        sc = sc.parentElement;
                      }
                      if (sc) {
                        const sr = sc.getBoundingClientRect();
                        const hr = hit.getBoundingClientRect();
                        sc.scrollTop += (hr.top - sr.top) - Math.max(0, (sr.height - hr.height) * 0.42);
                      } else {
                        hit.scrollIntoView({ block: 'center', behavior: 'instant' });
                      }
                      return true;
                    }""",
                    target_text,
                )
                if found:
                    page.wait_for_timeout(160)
                    break
                page.wait_for_timeout(200)
            if not found:
                return False, f"step {i}: scroll could not find '{target_text}'"
            time.sleep(0.25)
        elif action == "resize":
            page.set_viewport_size({"width": int(step["width"]), "height": int(step["height"])})
            time.sleep(0.2)
        else:
            return False, f"step {i}: unknown action '{action}'"
    return True, None


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Capture side-by-side prototype vs /demo screenshots, execute scenario steps via CDP touch, and audit DOM.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    p.add_argument(
        "--lines",
        required=True,
        help="Comma-separated PARITY.md indices (0..248), ranges (e.g. 0..248), or exact prototype titles.",
    )
    p.add_argument(
        "--spec",
        default="cafe",
        choices=["cafe", "restaurant", "clinic", "salon", "office", "retail"],
        help="Business preset (default: cafe).",
    )
    p.add_argument(
        "--locale",
        default="ar",
        choices=["ar", "en", "fr", "es", "de", "tr"],
        help="Locale code (default: ar).",
    )
    p.add_argument("--dark", type=int, choices=[0, 1], default=0, help="Dark mode 0 or 1 (default: 0).")
    p.add_argument("--theme", default="clay", help="Theme palette id (default: clay).")
    p.add_argument("--standard", type=int, choices=[0, 1], default=0, help="No-store standard mode 0 or 1.")
    p.add_argument("--size", default="390x844", type=parse_size, help="Viewport WxH (default: 390x844).")
    p.add_argument(
        "--app-url",
        default="http://127.0.0.1:3100/demo/",
        help="URL of the running /demo route (default: http://127.0.0.1:3100/demo/).",
    )
    p.add_argument(
        "--proto",
        default=str(DEFAULT_PROTO),
        help="Path to docs/app-redesign/qalart-full.html.",
    )
    p.add_argument("--out", default="parity-shots", help="Output directory for PNGs and report.txt.")
    p.add_argument("--wait-ms", type=int, default=450, help="Settle wait per screen in ms (default: 450).")
    p.add_argument("--no-shots", action="store_true", help="Skip saving side-by-side PNGs (reachability audit only).")
    p.add_argument("--report-md", default="", help="Optional path to write a Markdown reachability table.")
    return p


def make_side_by_side(proto_img: Image.Image, app_img: Image.Image, title: str, target_h: int) -> Image.Image:
    def fit(im: Image.Image) -> Image.Image:
        im = im.convert("RGB")
        ratio = target_h / max(1, im.height)
        return im.resize((max(1, round(im.width * ratio)), target_h), Image.Resampling.LANCZOS)

    left = fit(proto_img)
    right = fit(app_img)
    gap = 16
    header = 34
    canvas = Image.new("RGB", (left.width + right.width + gap * 3, target_h + header + gap), (244, 242, 238))
    draw = ImageDraw.Draw(canvas)
    draw.text((gap, 10), f"PROTOTYPE  |  {title}", fill=(24, 24, 24))
    draw.text((gap * 2 + left.width, 10), "APP (/demo)", fill=(24, 24, 24))
    canvas.paste(left, (gap, header))
    canvas.paste(right, (gap * 2 + left.width, header))
    return canvas


def main() -> int:
    args = build_parser().parse_args()
    vw, vh = args.size
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    proto_path = Path(args.proto).resolve()
    if not proto_path.exists():
        print(f"ERROR: prototype not found at {proto_path}", file=sys.stderr)
        return 1
    proto_url = proto_path.as_uri()
    requested = expand_lines(args.lines)

    report_lines = [
        f"spec={args.spec} locale={args.locale} dark={args.dark} theme={args.theme} standard={args.standard} size={vw}x{vh}",
        f"app_url={args.app_url}",
        f"proto_url={proto_url}",
        "=" * 72,
    ]
    md_rows: list[tuple[int, str, str, str, str]] = []
    passed = 0
    failed = 0
    unmapped = 0

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        proto_page = browser.new_page(viewport={"width": 1360, "height": 1000}) if not args.no_shots else None
        proto_errs: list[str] = []
        if proto_page:
            proto_page.on("pageerror", lambda e: proto_errs.append(f"PAGEERROR: {e}"))
            proto_page.on("console", lambda m: proto_errs.append(f"CONSOLE: {m.text}") if m.type == "error" else None)
            proto_page.goto(proto_url)
            proto_page.wait_for_timeout(800)
            proto_page.evaluate(
                f"G.loc={json.dumps(args.locale)};G.dark={args.dark};G.theme={json.dumps(args.theme)};STD={args.standard};fresh({json.dumps(args.spec)});redraw()"
            )

        ctx = browser.new_context(viewport={"width": vw, "height": vh}, has_touch=True)
        app_page = ctx.new_page()
        cdp = ctx.new_cdp_session(app_page)

        for token in requested:
            info = None
            if proto_page:
                info = proto_page.evaluate(
                    "(n) => { const i = /^\\d+$/.test(n) ? +n : FLAT.findIndex(f => f.t === n); "
                    "if (i < 0) return null; return { i, t: FLAT[i].t, p: FLAT[i].p }; }",
                    token,
                )

            query = urlencode(
                {
                    "spec": args.spec,
                    "locale": args.locale,
                    "dark": args.dark,
                    "theme": args.theme,
                    "standard": args.standard,
                    "state": info["i"] if info else token,
                }
            )
            sep = "&" if "?" in args.app_url else "?"
            target_url = f"{args.app_url}{sep}{query}"

            app_console_errs: list[str] = []
            app_page_errs: list[str] = []
            on_console = lambda m: app_console_errs.append(m.text) if m.type == "error" else None
            on_pageerr = lambda e: app_page_errs.append(str(e))
            app_page.on("console", on_console)
            app_page.on("pageerror", on_pageerr)

            app_page.set_viewport_size({"width": vw, "height": vh})
            app_page.goto(target_url, wait_until="networkidle")
            try:
                app_page.wait_for_function("() => Boolean(window.__QALART_DEMO__)", timeout=8000)
            except Exception:
                pass
            app_page.wait_for_timeout(args.wait_ms)

            meta = app_page.evaluate(
                "() => window.__QALART_DEMO__ ? { "
                "scenario: window.__QALART_DEMO__.scenario ? { "
                "index: window.__QALART_DEMO__.scenario.index, "
                "id: window.__QALART_DEMO__.scenario.id, "
                "mode: window.__QALART_DEMO__.scenario.mode, "
                "parityTitle: window.__QALART_DEMO__.scenario.parityTitle, "
                "component: window.__QALART_DEMO__.scenario.component, "
                "unmappedReason: window.__QALART_DEMO__.scenario.unmappedReason || '' "
                "} : null, "
                "steps: window.__QALART_DEMO__.steps || [] } : null"
            )

            sc = meta["scenario"] if meta else None
            idx = sc["index"] if sc else (info["i"] if info else -1)
            title = sc["parityTitle"] if sc else (info["t"] if info else token)
            comp = sc["component"] if sc else ""
            mode = sc["mode"] if sc else "unknown"

            if not sc:
                failed += 1
                reason = "scenario not found on window.__QALART_DEMO__"
                print(f"#{token} FAILED: {reason}")
                md_rows.append((idx, title, comp, "FAILED", reason))
                report_lines.append(f"\n[#{token}] FAILED: {reason}")
                app_page.remove_listener("console", on_console)
                app_page.remove_listener("pageerror", on_pageerr)
                continue

            if mode == "unmapped":
                unmapped += 1
                reason = sc.get("unmappedReason") or "unmapped"
                print(f"#{idx:03d} UNMAPPED: {reason}")
                md_rows.append((idx, title, comp, "UNMAPPED", reason))
                report_lines.append(f"\n[#{idx}] {title} -> UNMAPPED ({reason})")
                app_page.remove_listener("console", on_console)
                app_page.remove_listener("pageerror", on_pageerr)
                continue

            steps = meta.get("steps") or []
            ok, fail_reason = execute_steps(app_page, cdp, steps)
            app_page.wait_for_timeout(args.wait_ms)

            audit = app_page.evaluate(AUDIT_JS)
            app_page.remove_listener("console", on_console)
            app_page.remove_listener("pageerror", on_pageerr)

            if not ok:
                failed += 1
                print(f"#{idx:03d} FAILED ({comp}): {fail_reason}")
                md_rows.append((idx, title, comp, "FAILED", fail_reason or ""))
                report_lines.append(f"\n[#{idx}] {title} -> FAILED: {fail_reason}")
                continue

            passed += 1
            note = f"{len(steps)} step(s), errs={len(app_console_errs)+len(app_page_errs)}, ov={len(audit['overflow'])}, small44={audit['smallTargetCount']}"
            md_rows.append((idx, title, comp, "PASSED", note))

            if not args.no_shots and proto_page and info:
                proto_page.evaluate(
                    f"fresh({json.dumps(args.spec)});G.loc={json.dumps(args.locale)};G.dark={args.dark};"
                    f"G.theme={json.dumps(args.theme)};STD={args.standard};run({info['i']})"
                )
                proto_page.wait_for_timeout(args.wait_ms)
                sel = ".fh .dv" if info["p"] == "h" else ".fg .dv" if info["p"] == "g" else ".wf"
                proto_bytes = proto_page.locator(sel).screenshot()
                proto_img = Image.open(io.BytesIO(proto_bytes))
                app_bytes = app_page.screenshot(full_page=False)
                app_img = Image.open(io.BytesIO(app_bytes))
                combined = make_side_by_side(proto_img, app_img, f"#{idx} ({args.spec}/{args.locale})", target_h=vh)
                out_png = out_dir / f"{idx:03d}_{args.spec}_{args.locale}_{'dark' if args.dark else 'light'}_{vw}x{vh}.png"
                combined.save(out_png)
                print(f"#{idx:03d} PASSED -> {out_png.name} ({note})")
            else:
                print(f"#{idx:03d} PASSED ({note})")

            report_lines.extend([
                f"\n[#{idx}] {title} -> PASSED",
                f"  url: {target_url}",
                f"  steps: {len(steps)}",
                f"  page_errors: {len(app_page_errs)}",
                *[f"    - {e}" for e in app_page_errs],
                f"  console_errors: {len(app_console_errs)}",
                *[f"    - {e}" for e in app_console_errs],
                f"  horizontal_overflow: {len(audit['overflow'])}",
                *[f"    - {e}" for e in audit["overflow"]],
                f"  tap_targets_below_44px: {audit['smallTargetCount']}",
                *[f"    - {e}" for e in audit["smallTargets"]],
            ])

        if proto_errs:
            report_lines.append("\nPROTOTYPE ERRORS:")
            report_lines.extend([f"  - {e}" for e in proto_errs])

        browser.close()

    summary = f"TOTAL={passed + failed + unmapped} PASSED={passed} FAILED={failed} UNMAPPED={unmapped}"
    report_lines.append("\n" + summary)
    report_path = out_dir / "report.txt"
    report_path.write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    print(summary)
    print(f"Report written to {report_path}")

    if args.report_md:
        md_path = Path(args.report_md)
        md_path.parent.mkdir(parents=True, exist_ok=True)
        lines_md = [
            f"# Baseline Reachability ({args.spec} / {args.locale} / {vw}x{vh})",
            "",
            f"- **Total:** {passed + failed + unmapped}",
            f"- **Passed:** {passed}",
            f"- **Failed:** {failed}",
            f"- **Unmapped:** {unmapped}",
            "",
            "| # | PARITY State | Component | Status | Detail |",
            "| ---: | --- | --- | --- | --- |",
            *[
                f"| {i} | {t} | `{c}` | **{st}** | {d.replace('|', '/')} |"
                for i, t, c, st, d in md_rows
            ],
            "",
        ]
        md_path.write_text("\n".join(lines_md), encoding="utf-8")
        print(f"Markdown reachability report written to {md_path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
