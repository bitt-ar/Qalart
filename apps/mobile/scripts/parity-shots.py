#!/usr/bin/env python3
"""
Side-by-side parity screenshot & audit runner for Qalart v3.

Opens each requested PARITY.md line in BOTH:
  - the approved prototype (docs/app-redesign/qalart-full.html)
  - the real app's build-time-gated /demo route

Writes a side-by-side PNG per state plus a report.txt listing console errors,
page errors, horizontal overflow, and tap targets smaller than 44x44px.

Example:
  python apps/mobile/scripts/parity-shots.py \\
    --lines 26,27,28,29,34,37,38,39,54,205,226,236 \\
    --spec cafe --locale ar --dark 0 --size 390x844 \\
    --app-url http://127.0.0.1:3100/demo/ \\
    --out parity-out/cafe-ar-light
"""

from __future__ import annotations

import argparse
import io
import json
import sys
from pathlib import Path
from urllib.parse import urlencode

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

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


def parse_size(raw: str) -> tuple[int, int]:
    parts = raw.lower().split("x")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError(f"Invalid --size '{raw}', expected WxH (e.g. 390x844)")
    w, h = int(parts[0]), int(parts[1])
    if w < 240 or h < 320:
        raise argparse.ArgumentTypeError(f"Size too small: {raw}")
    return w, h


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Capture side-by-side prototype vs /demo screenshots and DOM audits.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    p.add_argument(
        "--lines",
        required=True,
        help="Comma-separated PARITY.md line indices (0..248) or exact prototype titles.",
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
    p.add_argument("--wait-ms", type=int, default=700, help="Settle wait per screen in ms (default: 700).")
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
    requested = [x.strip() for x in args.lines.split(",") if x.strip()]

    report_lines = [
        f"spec={args.spec} locale={args.locale} dark={args.dark} theme={args.theme} standard={args.standard} size={vw}x{vh}",
        f"app_url={args.app_url}",
        f"proto_url={proto_url}",
        "=" * 72,
    ]

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        proto_page = browser.new_page(viewport={"width": 1360, "height": 1000})
        proto_errs: list[str] = []
        proto_page.on("pageerror", lambda e: proto_errs.append(f"PAGEERROR: {e}"))
        proto_page.on("console", lambda m: proto_errs.append(f"CONSOLE: {m.text}") if m.type == "error" else None)
        proto_page.goto(proto_url)
        proto_page.wait_for_timeout(800)
        proto_page.evaluate(
            f"G.loc={json.dumps(args.locale)};G.dark={args.dark};G.theme={json.dumps(args.theme)};STD={args.standard};fresh({json.dumps(args.spec)});redraw()"
        )

        app_page = browser.new_page(viewport={"width": vw, "height": vh})
        for token in requested:
            info = proto_page.evaluate(
                "(n) => { const i = /^\\d+$/.test(n) ? +n : FLAT.findIndex(f => f.t === n); "
                "if (i < 0) return null; return { i, t: FLAT[i].t, p: FLAT[i].p }; }",
                token,
            )
            if not info:
                msg = f"[SKIP] '{token}' not found in prototype FLAT"
                print(msg)
                report_lines.append(msg)
                continue

            idx = info["i"]
            proto_page.evaluate(
                f"fresh({json.dumps(args.spec)});G.loc={json.dumps(args.locale)};G.dark={args.dark};"
                f"G.theme={json.dumps(args.theme)};STD={args.standard};run({idx})"
            )
            proto_page.wait_for_timeout(args.wait_ms)
            sel = ".fh .dv" if info["p"] == "h" else ".fg .dv" if info["p"] == "g" else ".wf"
            proto_bytes = proto_page.locator(sel).screenshot()
            proto_img = Image.open(io.BytesIO(proto_bytes))

            app_console_errs: list[str] = []
            app_page_errs: list[str] = []
            on_console = lambda m: app_console_errs.append(m.text) if m.type == "error" else None
            on_pageerr = lambda e: app_page_errs.append(str(e))
            app_page.on("console", on_console)
            app_page.on("pageerror", on_pageerr)

            query = urlencode(
                {
                    "spec": args.spec,
                    "locale": args.locale,
                    "dark": args.dark,
                    "theme": args.theme,
                    "standard": args.standard,
                    "state": idx,
                }
            )
            sep = "&" if "?" in args.app_url else "?"
            target_url = f"{args.app_url}{sep}{query}"
            app_page.goto(target_url, wait_until="networkidle")
            app_page.wait_for_timeout(args.wait_ms)

            audit = app_page.evaluate(AUDIT_JS)
            app_bytes = app_page.screenshot(full_page=False)
            app_img = Image.open(io.BytesIO(app_bytes))

            app_page.remove_listener("console", on_console)
            app_page.remove_listener("pageerror", on_pageerr)

            combined = make_side_by_side(proto_img, app_img, f"#{idx} ({args.spec}/{args.locale})", target_h=vh)
            out_png = out_dir / f"{idx:03d}_{args.spec}_{args.locale}_{'dark' if args.dark else 'light'}.png"
            combined.save(out_png)

            entry_report = [
                f"\n[#{idx}] {info['t']} -> {out_png.name}",
                f"  url: {target_url}",
                f"  page_errors: {len(app_page_errs)}",
                *[f"    - {e}" for e in app_page_errs],
                f"  console_errors: {len(app_console_errs)}",
                *[f"    - {e}" for e in app_console_errs],
                f"  horizontal_overflow: {len(audit['overflow'])}",
                *[f"    - {e}" for e in audit["overflow"]],
                f"  tap_targets_below_44px: {audit['smallTargetCount']}",
                *[f"    - {e}" for e in audit["smallTargets"]],
            ]
            report_lines.extend(entry_report)
            print(
                f"#{idx:03d} saved {out_png.name} "
                f"(errs={len(app_console_errs)+len(app_page_errs)}, ov={len(audit['overflow'])}, small44={audit['smallTargetCount']})"
            )

        if proto_errs:
            report_lines.append("\nPROTOTYPE ERRORS:")
            report_lines.extend([f"  - {e}" for e in proto_errs])

        browser.close()

    report_path = out_dir / "report.txt"
    report_path.write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    print(f"Report written to {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
