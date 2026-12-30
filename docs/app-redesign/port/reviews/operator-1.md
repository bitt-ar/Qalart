# Review 1 of the shell and shop home (commit ac4eb2c, merged with feat/redesign-v3 at ac4744a)

Production demo build, cafe, 390x844, real touch events. Typecheck and tests pass. The stage looks almost identical to the prototype, colours blend under the finger, 100 random drags in ar and de gave no page error. Keep that. But simple taps break it. My two scripts are next to this file (`operator-stage-try.py`, `operator-strip-try.py`, server on port 3179); run them before and after.

## Fixed by the reviewer since (do not redo, do not break)
Points 1, 3, 4, 5, 9 (sheets), 10, 11, 12, 13 and 15, plus the whole shop home geometry. How:
- `v3.css`, block "Shop home geometry": header hangs from the top, text, buttons, strip and tab bar stand on the bottom, only the picture zone absorbs the phone's height. Prototype pixels times `--su`, `--zu` or `--pu`. Do not add `vh`, `clamp` or max-height patches beside it.
- `motion/pressGuard.ts`: a sheet or menu ignores the click of the press that opened it. Test: `test/v3-opening-press.test.tsx`.
- `motion/overlayRoot.ts`: Sheet and PlusMenu render into the shell's `data-v3-overlay-root`, above the tab bar.
- Drawer: the invented CSS is gone, the prototype's own markup and rules are used.

## Rule from now on: measure, do not judge by eye
Your first delivery was up to 36 px off and I passed it by eye. For EVERY screen, print prototype against app, element by element, with `geo2.py` (extend `SEL` for your screen; `drw.py` is a small example):
- 390x844 with `--sa-top:36px`: every element within 2 px in x, y, width, height and the same font size.
- 412x915, 430x932, 360x800, 360x640 (`--sa-top:24px`): nothing overlaps, nothing is cut, no unexplained gap.
Paste the table into your report. A screen without its table is not reviewed. When a prototype rule for a class exists, use it; do not write a second look for it.

Use `apps/mobile/scripts/measure-parity.py` for this (`--repo . --app_url http://127.0.0.1:PORT/demo/ --lines 26..50 --out DIR`, production demo build). It finds every text, button and number of the prototype in the app and prints missing, moved and extra ones, with side by side pictures. Baseline: `operator-measured.txt` (59% close). Target per line: at least 95% close, nothing missing except the clock and wording the app's own i18n decides. Small known ones: quantity "2×" is bold in the item line; "انضمام" is the tab label. Wrong ticket on the stage: 30, 31 (the asked guest is centred, waiting, not called). No-store header (38) has only menu and scan. Search (40): band, heading and row geometry. 41 loses the shop. 43 opens by holding the thumb of 043, menu on the round button (…) for a waiting guest. 48 shows the closed queue, not the next one.

Still open: 2, 6, 7, 8, 14, 16, 17 and "Then".

## Critical
1. **Press and hold on a thumbnail deletes the guest.** Hold thumb 043 for 700 ms and lift: the options sheet opens under the finger, the release lands on "حذف", the ticket is removed ("تم حذف التذكرة · 043"). After a long press, the whole pointer sequence that opened a sheet must be swallowed (pointerup, click, contextmenu), and a sheet must ignore input until a NEW pointerdown starts on it. Fix it in the kit (Sheet), so that every long press in the app is safe, with a test that fails first. Also check: swiped rows, plus menu, header buttons.
2. **Removing a ticket from the sheet needs a second step or an undo**, whatever the app did before (check the old behaviour and keep its protection).
3. **The stage breaks after a thumb tap and after a delivery.** Tap 43 right after loading, or hold to deliver 042: the digits and pictures of 044 stand on the colour of 043, without name, chips or buttons, and it stays like that for good. The stage's index, its slides, its colour and the strip disagree. There must be ONE source of truth (position in guests); slides, colour, text opacity and strip derive from it in the same frame. It also explains parity lines 43, 53 and 57.
4. **The plus button does nothing on touch** (menu not visible 900 ms after a real tap; parity line 49 shows the same).
5. **Two thumbs stay half dark** after every settle (42 and 43, then 43 and 44, and so on), with unreadable numbers. At rest exactly one is selected, fully.

## Must fix
6. Lines 33, 35, 36, 44 to 47 do not open. The filter "الكل" is gone from the chips: put the sub-queue filter where the prototype has it, and keep the t-key names.
7. Line 32: the list view setting is not applied from the preference at start.
8. Line 41: offline shows "شباكك جاهز" and the name Qalart, as if there were no shop. Offline keeps the last known queue, plus the banner. The error banner with "تحديث" is missing.
9. Line 42 and every sheet: the tab bar floats above the sheet and covers "ربما لاحقًا". Sheets go above the bar. Behind the sheet the page is blank grey: it must show the stage.
10. Drawer: greeting cut at the edge, header too low in height, an empty gap under it, rows touch the end edge. Match the prototype: rows with a coloured icon tile, not full coloured bars.
11. Money in Arabic: "ر.س", not "SAR", through the app's formatter. Same in "المبيعات SAR 0.00".
12. Item line: "2× فلات وايت، كرواسون بالزبدة". The 1× is left out, comma instead of dot.
13. "16 د" becomes "16 دقيقة", with plurals in six languages.
14. List view and search: the black band with the queues is a white strip here; heading sizes and row heights differ.
15. Paused: the lower half turns grey-white with a hard edge. The whole floor drains evenly.
16. Queue chip says 6 while 7 guests are in the strip: count as the old app did, and be consistent.
17. Lines 30, 31, 34: open the state that is asked for (guest centred, not called). If the demo step is wrong, give me the corrected step, do not fake it.

## Then
Continue with SCOPE A, MOTION.md line by line. Add my two scripts' checks to your test suite as real assertions: after every tap, drag, hold, call and delivery, wait 1200 ms and assert that digits, name, floor colour and selected thumb belong to the same ticket.
