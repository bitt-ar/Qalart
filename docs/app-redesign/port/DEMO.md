# Qalart v3 Demo Harness & Parity Tools

The demo harness lets you open any seeded business state of the real app locally with zero network calls, zero persistence, and optional live sync between an operator tab and a guest tab.

## Production build gate

The `/demo` route is gated at build time on `NEXT_PUBLIC_QALART_DEMO=1`:

- **Demo build:**
  ```powershell
  $env:NEXT_PUBLIC_QALART_DEMO='1'
  npm run build --workspace=@qalart/mobile
  ```
- **Production build (demo excluded):**
  ```powershell
  $env:NEXT_PUBLIC_QALART_DEMO='0'
  npm run build --workspace=@qalart/mobile
  ```
  Verified with `Get-ChildItem apps/mobile/out -Recurse -File -Include *.js,*.html | Select-String "qalart-demo-world-v1|RB7K42|QM2X8D|DemoClient|__QALART_DEMO__|Corner Coffee"` — **0 matches**, `/demo` drops to 277 B (`notFound()`).

> **Note for `next.config.mjs` owner:** In Next.js 15, when `NEXT_PUBLIC_QALART_DEMO` is completely **unset** (neither `'0'` nor `'1'`), Next keeps `process.env.NEXT_PUBLIC_QALART_DEMO` as a runtime lookup inside the client `DemoGate` chunk, causing webpack to emit an unreachable async chunk (`432.*.js`). Adding this line to `apps/mobile/next.config.mjs` guarantees zero demo chunks even when the env var is omitted:
> ```js
> env: {
>   NEXT_PUBLIC_QALART_DEMO: process.env.NEXT_PUBLIC_QALART_DEMO ?? '0',
> },
> ```

## Query parameters (`/demo/`)

| Param | Values | Default | Notes |
| --- | --- | --- | --- |
| `role` | `operator` \| `guest` \| `signed_out` | Scenario role or `operator` | Active app role |
| `spec` | `cafe` \| `restaurant` \| `clinic` \| `salon` \| `office` \| `retail` | `cafe` | Business seed matching `docs/app-redesign/full-source/data.js` |
| `locale` | `ar` \| `en` \| `fr` \| `es` \| `de` \| `tr` | `ar` | App language and RTL/LTR direction |
| `dark` | `0` \| `1` | `0` | Dark mode |
| `theme` | `forest` \| `ocean` \| `lavender` \| `rose` \| `clay` \| `graphite` | `clay` | Theme palette |
| `bg` | Any `BgPattern` | Spec business pattern | Background pattern |
| `standard` | `0` \| `1` | `0` | No-store numbers-only mode (`queueMode: 'standard'`) |
| `state` | Scenario ID or PARITY index `0..248` | Default seeded state | See `apps/mobile/src/demo/scenarios.ts` |
| `latency` | Milliseconds | `0` | Artificial async delay on all repository methods |
| `fail` | `0` \| `1` | `0` | Simulates HTTP 503 errors on repository calls |
| `offline` | `0` \| `1` | `0` | Simulates offline failures on repository calls |

## Seeded world & server-equivalent rules

`apps/mobile/src/demo/seed.ts` and `apps/mobile/src/demo/world.ts` mirror the approved prototype:

- Six businesses (`cafe`, `restaurant`, `clinic`, `salon`, `office`, `retail`), 2 main queues (`RB7K42`, `PB3M9X`), 3 sub-queues (`JX4N7P`, `CR9T2M`, `TW6H3K`).
- 7 tickets on the main queue: `042` serving, `043` waiting, `044` guest's active pass, `045` pending change request, `046` nameless guest, `047` big order (with variants), `048` empty order.
- 2 bans, 3 archived queues, 5 archived tickets, 2 teams + incoming invitation, 5 ledger entries + custom category + 3 presets + monthly goal.
- Rules enforced in memory: one ticket called/en_route per queue, `queue.version` & `ticket.eventSeq` bumps, queue/sub-queue capacity, paused/closed rejection, ban/unban enforcement, stock decrement on complete & replenish on stock purchase, change request submit/approve/decline, and late detection using `NO_SHOW_LATE_MS` (`120_000` ms / 2 minutes).
- **Zero persistence:** `DemoClient` swaps `window.localStorage` with a RAM-only `Storage` while mounted so preferences and guest ticket sessions are never written to disk.
- **Cross-tab sync:** Opening `/demo?role=operator` and `/demo?role=guest` in two tabs/frames syncs mutations live via `BroadcastChannel('qalart-demo-world-v1')`.

## Scenario mapping (`scenarios.ts`)

`apps/mobile/src/demo/scenarios.ts` contains one entry per line of `docs/app-redesign/PARITY.md` (**249 entries**, indices `0..248`):

- `direct`: reachable immediately via query params & world seed (38 entries).
- `taps`: starting seed + ordered `taps` list for states that require user interaction (193 entries).
- `unmapped`: **18 entries** exported as `UNMAPPED_SCENARIOS`:
  - `lib/printer` (5 lines): thermal/PDF output templates.
  - `TvBoardAssets.kt` (4 lines): native Android Kotlin TV board WebView.
  - `qr-scanner` (3 lines): native Kotlin camera scanner plugin.
  - `جديد` (2 lines): new v3 picture picker screen (not yet ported).
  - `AppShell + views` (2 lines): prototype-only toast reference gallery.
  - `LifecyclePromptCard` (2 lines): requires persisted launch/completed-ticket thresholds.

## Running parity screenshots

Serve the demo export locally, then run `apps/mobile/scripts/parity-shots.py` (uses Playwright with Microsoft Edge `channel="msedge"`):

```powershell
# Terminal 1
python -m http.server 3100 --bind 127.0.0.1 --directory apps/mobile/out

# Terminal 2
python apps/mobile/scripts/parity-shots.py `
  --lines 26,28,29,34,37,226 `
  --spec cafe --locale ar --dark 0 --size 390x844 `
  --app-url http://127.0.0.1:3100/demo/ `
  --out parity-out/cafe-ar-light
```

Run `python apps/mobile/scripts/parity-shots.py --help` for full options. Each run produces side-by-side PNGs (prototype left, `/demo` right) and a `report.txt` listing page errors, console errors, horizontal overflow, and tap targets smaller than `44x44px`.

## Picture library (`apps/mobile/src/v3/look/index.ts`)

- 72 WebP files (36 transparent cutouts up to 640px + 36 textures up to 480px) in `apps/mobile/public/assets/library/`, **2.34 MB** total (under 3.5 MB budget).
- Pure resolvers: `lookForItem(item, specialty)`, `lookForTicket(ticket, items, specialty, { standard })`, `getAbstractLook(ticketSeq)`, `normalizeLookText(input)`.
- Uses `resolveSafeImageUrl` first for owner-uploaded photos, then multilingual keyword matching with Arabic normalization (alef forms, taa marbuta, diacritics, tatweel, leading `ال`), then deterministic FNV-1a fallback per business and item id.
- Includes the six exact `ABS` abstract textures from `core.js` for no-store mode.
