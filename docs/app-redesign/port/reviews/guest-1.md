# Review 1 of the guest port (commit 938209c)

Checked by the supervisor with parity-shots.py, cafe/ar/light/390x844, lines 0..17 and 206..248: 41 pictures compared by eye, 20 lines FAILED to open. Typecheck and 209 tests pass. Onboarding, sign-in and the ticket bands are close to the prototype. Keep them. Fix the rest, in this order.

## Measured on 2026-12-30: 16% close, this is not accepted
`feat/v3-operator-home` is merged into this branch: v3 header, tab bar, drawer, sheets and plus menu now come from the shell. Sheets render above the tab bar by themselves (`useOverlayRoot`), a long press no longer clicks what opens under the finger. Read "Fixed by the reviewer" in `operator-1.md` and do not touch those parts.

Measure every line with `apps/mobile/scripts/measure-parity.py --repo . --app_url http://127.0.0.1:PORT/demo/ --lines 206..248 --out DIR` on a production demo build. It looks up every text, button and number of the prototype in the app and prints missing, moved and extra ones, plus side by side pictures. Baseline: `guest-measured.txt`. Target per line: at least 95% close (4 px), nothing missing except the clock. Paste the summary lines in your report; no table, no review.

Work in this order: 226 first until it is at 95%, because 227 to 243 are the same page. Then 236, 209 to 216, 217 to 219, 220 and 232 to 234, 221 to 225, 206 and 244 to 248, 0 to 12. Use the prototype's own classes and rules (`v3.css`), not new ones: most differences are your extra CSS (smaller number, picture, paddings) and different markup.

## Must fix
1. **The giant number is gone from the pass** (#226 to #242). Only a tiny "044" of about 14 px stands in the corner. It must be the full-width photo number behind the picture, as in the prototype. This is the signature of the whole design.
2. **Full-screen layers are trapped inside the old shell** (#209, #217 to #219, #236, #243). The old header cuts off "حان دورك!" and the old tab bar covers the join button and "أنا في طريقي". Render sheets, turn screen and scanner through one portal on `document.body` with its own `.v3` root, above both shells.
3. **Now serving is wrong** (#226 to #234, #242). It shows the guest's own 044 with the label "تذكرة مباشرة". It must show the number being served (042) with "قيد الخدمة الآن". If the app does not know that number, hide the block; never show the guest's own number there.
4. **Sub-queue choice** (#217, #220, #232, #233). Prototype: a page with coloured tiles, each with picture, name and state (available, full). A full sub-queue must be visibly closed and not selectable. Now: plain tiles in a sheet, no state.
5. **Ticket code row** shows 044 instead of the queue code RB7K42. The label "اسمك (اختياري)" belongs to the form, not to this row: use "اسمك".
6. **Change request on the pass** (#231) is a plain text list. Use the prototype's rows: quantity, picture, name, "كان ×1" mark.
7. **Lines that do not open**: 13 to 17, 210 to 216, 221 to 225, 230, 240, 247. The code field is now six boxes: give it one accessible textbox name and update the demo steps. 228, 229, 232, 233, 234 say PASSED but show the wrong state: the step must scroll or tap to the state, and wait for a text that exists only there.

## Fix as well
8. Onboarding: the page dots appear twice, one row above the other.
9. Sign-in: the Google mark and the spinner sit above their text instead of beside it (#6, #9). Header as in the prototype: name centred, help at the end side; the back arrow only if there is somewhere to go back to.
10. Sign-in errors: the title itself changes to "تعذر تسجيل الدخول" or "انتهت الجلسة", the text below explains, button text as in the prototype.
11. Money shows "SAR" in Arabic. Use the app's own money formatter, as on the other screens ("ر.س").
12. "2 د" becomes "وقت الانتظار 2 دقيقة", with correct plurals in all six languages through i18n. "0 د" when next: "وقت الانتظار جاهز" as in the prototype.
13. Progress line: while waiting, two of three segments are filled.
14. Turn screen: up to three products of the order, as in the prototype, and larger digits (full width).
15. Deep link: the explaining sentence is missing (only "الطابور" is there). Checking and invalid states have no dead "confirm" button.
16. Empty screen: the explaining sentence is missing under the title, and the button touches the title.
17. Cancel sheet: the coloured card with the number, main button "keep" above "leave", as in the prototype.
18. En route: the same sentence appears twice. Completed: title, item names and the button "join another queue".
19. Band title: shop name only; the sub-queue goes into the small line above.
20. A focus ring is visible on "إلغاء" right after a touch. Rings only for keyboard focus (`:focus-visible`), and do not focus a button by script after a touch.
21. Order lines on the pass: the pass header needs the "⋯" menu.
22. Demo seed: the guest needs a second active ticket (clinic 012) and a completed one (salon 073), so that the list can be compared.

## Tests
23. standard-queues.test.tsx lost the check that the waiting time is shown. Put it back for the new markup.
24. Changing class names in tests is fine. Removing what they prove is not.

Then continue with the original task: MOTION.md rows line by line, 360x640, clinic/en dark, salon/de, 100 random gestures, emulator-5556. Take comparison pictures from a production build, not from `next dev` (its badge covers the corner).
