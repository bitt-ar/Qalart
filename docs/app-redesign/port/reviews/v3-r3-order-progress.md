# Round 3 — Order / queues / TV / guest / tours progress

Branch: `feat/v3-r3-order` (from `feat/v3-store`). Worktree: `C:\Users\dzyac\.t3\worktrees\Qalart\t3-239ffe70-efe2901ad859da45`.

## Target lines (before → after)

| Line | Before | After | Found | Extra | Note |
|------|--------|-------|-------|-------|------|
| 60 | 84% | 100% | 38/38 | 0 | initial order category from demo world |
| 62 | 0% | 100% | 7/7 | 0 | empty order tray scenario |
| 63 | 55% | 100% | 92/92 | 21 | split tablet pane/tray; scenario 1100x900 |
| 65 | 86% | 100% | 42/42 | 3 | sub-queue row single button + QR overlay |
| 89 | 50% | 100% | 30/30 | 2 | TV banner sizing, switch name, demo URL |
| 212 | 0% | 100% | 11/11 | 0 | guest paused join sheet via demo applier |
| 14 | 0% | 100% | 9/9 | 0 | guest tour highlight targets `.pss` |
| 15 | 0% | 100% | 9/9 | 0 | guest tour highlight targets `.pss` |
| 21 | 67% | 67% | 8/9 | 1 | copy intentionally differs (see below) |

## Log
- Baseline demo build completed (Next static export `/demo`).

- Line 60: initial active category plumbed from demo world (forceOrderCategoryId -> initialOrderCategoryId -> initialActiveCatId); scenario 60 no longer taps the offscreen chip; 100% (38/38, extra 0).
- Line 62: empty queue tray state via emptyQueueTray + initialMobileOrderOpen; 100% (7/7, extra 0).
- Line 63: split tablet pane/tray layout and strips; scenario 63 viewport 1100x900 to match proportion of prototype 980x802; 100% (92/92, extra 21 toolbar/tray items).
- Line 65: SubQueueRowV3 single row button with QR overlay; 100% (42/42, extra 3 QR buttons).
- Group 1 remeasure: m-g1b TOTAL 179/179 = 100%.

- Line 89: broadcast switch accessible name no longer overridden by aria-label (subtitle included), `.tvp .bnr` uses prototype 10px 14px / min-height 54px, demo TV fixture URL/port matches prototype (192.168.1.24:8080); 100% (30/30, extra 2).
- Line 212: added guestQueuePaused demo applier (paused queue, picker off, no active guest ticket) so the join submit reaches the paused error in GuestJoinSheetView; 100% (11/11, extra 0).
- Group 2 remeasure (89, 212): m-g2b TOTAL 41/41 = 100%. Protected 86..93, 205..228: old 508/542 -> new 539/542, no line dropped (86 80%->97%, 89 50%->100%, 212 0%->100%).

- Line 14/15: guest tour highlight target changed from `.guest-home .aui-stagger` (missing in app, matched whole screen) to `.pss` (actual pass bands list, same rect as prototype) and removed minH 306; 100% (9/9, extra 0) each.
- Line 21: highlight rect already matched prototype; app copy is longer because it documents the real app gesture (press and hold to complete, swipe rows to call/remove) instead of prototype swipe-to-complete. `test/demo-harness.test.tsx` explicitly requires the press-and-hold wording (updated operator tour step 4), so the copy was kept and the line stays 67% (8/9 found, 1 extra). Behaviour/copy divergence reported.
- Group 3 remeasure: 14 100%, 15 100%, 21 67%. Protected 13..25: old 72/109 -> new 93/109, no drops (14/15 0%->100%, 21 unchanged). Protected 205..228: 445/447, no drops vs baseline (212 0%->100%).
- Final build (`out-final`, port 8738) all targets: 244/247 = 99%. `npm run typecheck` green; `npm test --workspace=@qalart/mobile` 41 files / 258 tests green. Checked ar/en light/dark 390x844 and 360x640 screenshots of tour 14/21, order tray 62, queues 65, TV 89, paused join 212.
