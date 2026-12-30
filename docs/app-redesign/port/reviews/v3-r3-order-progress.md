# Round 3 — Order / queues / TV / guest / tours progress

Branch: `feat/v3-r3-order` (from `feat/v3-store`). Worktree: `C:\Users\dzyac\.t3\worktrees\Qalart\t3-239ffe70-efe2901ad859da45`.

## Target lines (before)

| Line | Before | Status |
|------|--------|--------|
| 60 | 84% | 100% |
| 62 | 0% | 100% |
| 63 | 55% | 100% |
| 65 | 86% | 100% |
| 89 | 50% | pending |
| 212 | 0% | pending |
| 14 | 0% | pending |
| 15 | 0% | pending |
| 21 | 67% | pending |

## Log
- Baseline demo build completed (Next static export `/demo`).

- Line 60: initial active category plumbed from demo world (orceOrderCategoryId -> initialOrderCategoryId -> initialActiveCatId); scenario 60 no longer taps the offscreen chip; 100% (38/38, extra 0).
- Line 62: empty queue tray state via emptyQueueTray + initialMobileOrderOpen; 100% (7/7, extra 0).
- Line 63: split tablet pane/tray layout and strips; scenario 63 viewport 1100x900 to match proportion of prototype 980x802; 100% (92/92, extra 21 toolbar/tray items).
- Line 65: SubQueueRowV3 single row button with QR overlay; 100% (42/42, extra 3 QR buttons).
- Group 1 remeasure: m-g1b TOTAL 179/179 = 100%.
