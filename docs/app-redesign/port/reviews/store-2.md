# Review 2 of the store branch (part C), finished by the supervisor on 2026-12-30

Measured at this commit, cafe/ar 390x844: lines 51..81 86%, 94..112 80%, 26..30 95%. 231 tests pass.

## Done, do not redo
- C1: a real finger tap right after the slide always opened the order (48 of 48, at 0 to 900 ms). The driver tapped a stale place on a moving slide; `parity-shots.py` now waits until the target stands still.
- C2: queue name keeps clear of the pictures (`.v3-qcm-txt:has(+ .fan ...)`), prototype sizes and places.
- C3: 58 and 59 are 100%. C5, C6, C9, C10 (94%), C8 with real numbers in the TV preview (87%).
- C4: rounded QR. ZXing reads it 30 of 30 (half size, blurred, turned 12 degrees, dimmed, light and dark). OpenCV's weak reader does not.
- C7: tablet pane lists EVERY waiting guest (it was cut at four), keeps menu, queue switch, search, QR and the tab bar, calls a waiting guest instead of handing over. Empty, paused and closed queues use OperatorStageHome. Lower percentage on 63 comes from that bar; accepted.

## Still open
1. C11: the picture page shows no before and after once a cut-out exists, and the demo cannot open that state.
2. C12: the cut-out has never run on a device. emulator-5556, `com.qalart.demo` only.
3. The rounded QR on printed PDFs and through the app's own scanner (ML Kit) on the emulator.
4. 74: content 10 to 14 px too low. 69: number of blocked devices is missing at the end of its row.
5. `V3TabletLeftPane`: swipe, hold and drag on a row with real touch events.
Then part D: TV 86..93, CSV 113..115, reports 116..142.
