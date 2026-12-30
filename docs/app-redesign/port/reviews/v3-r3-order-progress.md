# Round 3 — Order / queues / TV / guest / tours progress

Branch: `feat/v3-r3-order` (from `feat/v3-store`). Worktree: `C:\Users\dzyac\.t3\worktrees\Qalart\t3-239ffe70-efe2901ad859da45`.

## Target lines (before)

| Line | Before | Status |
|------|--------|--------|
| 60 | 84% | 100% |
| 62 | 0% | 100% |
| 63 | 55% | 100% |
| 65 | 86% | 100% |
| 89 | 50% | 100% |
| 212 | 0% | 100% |
| 14 | 0% | pending |
| 15 | 0% | pending |
| 21 | 67% | pending |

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
