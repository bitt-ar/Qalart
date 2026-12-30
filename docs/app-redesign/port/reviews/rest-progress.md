# V3 Rest Port Progress

Branch: `feat/v3-rest` (from `feat/v3-store` at `c86aa1e`)

## Scope
- Group A (guest ticket list and around it): `205, 206, 244, 245, 246, 247, 248`
- Group B (shop without a store): `193, 194, 195, 196, 197, 199, 200, 201, 202` (`198` native TV board already done)
- Group C (toasts): `203, 204` (prototype-only toast reference galleries; verified real `V3ToastHost` / `ToastHost` instead)

## Done
- Rebuilt `GuestPassBandsView` with v3 `.vw.gho.gls` markup, v3 `Header` + search header (`.hd.sr`), combined single-node `status · subqueue` text, shop-name-only band titles, prototype `126px/88px` textured digits, empty-state body text, and operator join dual buttons (`SC.ojoin`).
- Added `V3GuestHubView` using v3 `Page` + `Row` matching `SC.ghub` (signed-out guest with Log in chevron; signed-in operator browsing as guest with Back to store + Log out without chevron). Forwarded `testId` on `Row` so `guest-back-to-store-btn` stays on the DOM.
- Updated `AppShell` to drop the legacy `.top-bar` on guest home and operator join tabs, mount `V3GuestHubView`, wire `onOpenDrawer` / `onSearchQueryChange`, pass active guest ticket surface color + cutout (or specialty fallback) into `V3Drawer`, and pass localized `dismissLabel` to `V3ToastHost`.
- Added strictly demo-only `createExtraGuestPassStates` (`clinic 012` waiting ahead 4, `salon 073` completed) in `src/demo/seed.ts` + `world.ts` + `repositories.ts` + `DemoClient.tsx` (keeping photo mode for other shops even when current shop is standard).
- Updated `src/demo/scenarios.ts`: `194` sets `listView: true`; `196` holds `role: "tab"` (`043` thumbnail); `244` taps `common.search`; `247` sets `role: "guest"` + `guestSignedInHub` + taps `nav.hub`.
- Added `test/v3-rest.test.tsx`; updated `test/app.test.tsx` line 197 for `SC.ojoin`'s dual Scan QR buttons (header + empty-state CTA).

## Measured (ar/light/390x844, sa=36)
- Group A: `138/141 = 98%` (baseline `35%`)
  - 205: 26% -> 97% (34/35, extra 0)
  - 206: 41% -> 94% (16/17, extra 0)
  - 244: 29% -> 100% (31/31, extra 0)
  - 245: 0% -> 100% (9/9, extra 0)
  - 246: 94% -> 100% (17/17, extra 0)
  - 247: 0% -> 100% (11/11, extra 0)
  - 248: 38% -> 95% (20/21, extra 0)
- Group B (`--standard 1`): `269/272 = 99%` (baseline `74%`)
  - 193: 100% (43/43, extra 0)
  - 194: 34% -> 98% (40/41, extra 3 — rolling digit spans `0`, `4`, `2`)
  - 195: 100% (42/42, extra 0)
  - 196: 0% -> 100% (16/16, extra 0)
  - 197: 98% (42/43, extra 0)
  - 199: 100% (10/10, extra 0)
  - 200: 100% (34/34, extra 0)
  - 201: 100% (8/8, extra 0)
  - 202: 26% -> 97% (34/35, extra 0)
- Group C: `203, 204` remain `NOT IN DEMO` (prototype-only toast reference galleries).

## Cross-locale, dark mode & width checks (fresh final build)
- `en / light / 390x844`: 205 97% (extra 0), 206 94% (extra 0), 244 100% (extra 0), 245 100% (extra 0), 246 94% (extra 0), 247 100% (extra 0), 248 95% (extra 0) — total `137/141 = 97%`.
- `en / dark / 390x844`: 205 97% (extra 0), 206 94% (extra 0), 245 100% (extra 0), 246 94% (extra 0), 248 95% (extra 0) — total `95/99 = 96%`.
- `ar / light / 360x640`: visually checked (`205.png`) — zero overlap, zero clipping, digits scale smoothly.
- `ar / light / 412x915`: visually checked (`205.png`) — zero overlap, zero clipping, crisp layout.

## Verification
- `npm run typecheck --workspace=@qalart/mobile`: passed.
- `npm test --workspace=@qalart/mobile`: 41/41 files, 258/258 tests passed.
- `graphify update .`: rebuilt cleanly (`4334` nodes, `13205` edges, `180` communities).

