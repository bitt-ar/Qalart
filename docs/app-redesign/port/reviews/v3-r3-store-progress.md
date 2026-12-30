# Round 3 store/pictures/CSV progress

Branch: `feat/v3-r3-store` (from `feat/v3-store`). Scope: lines 94..115, keep 94/96/97/100..104/106..109/112 ≥95%.

Measurement: ar / light / 390x844 / sa36. Baseline `m-r3-g1` (full 94..115) vs final `m-r3-final2` (post-motion build).

| Line | Screen | Before | After | Found | Extra |
|---|---|---|---|---|---|
| 94 | المتجر | 94% | 100% | 71/71 | 0 |
| 95 | مخزون منخفض | 6% | 100% | 34/34 | 0 |
| 96 | نفد أو متوقف | 95% | 100% | 73/73 | 0 |
| 97 | بحث بلا نتيجة | 92% | 100% | 24/24 | 0 |
| 98 | متجر فارغ | 89% | 100% | 28/28 | 0 |
| 99 | تحديد عدة عناصر | 43% | 100% | 60/60 | 0 |
| 100 | نقل إلى قسم | 100% | 100% | 13/13 | 0 |
| 101 | حذف المحدد | 100% | 100% | 6/6 | 0 |
| 102 | إضافة (+) في المتجر | 100% | 100% | 7/7 | 0 |
| 103 | قسم جديد | 100% | 100% | 7/7 | 0 |
| 104 | تعديل عنصر | 100% | 100% | 33/33 | 0 |
| 105 | خيارات العنصر (أحجام) | 38% | 96% | 26/26 | 0 |
| 106 | جارٍ رفع الصورة | 97% | 97% | 32/33 | 1 |
| 107 | عنصر جديد | 97% | 97% | 31/32 | 1 |
| 108 | حذف العنصر | 100% | 100% | 5/5 | 0 |
| 109 | تعديلات غير محفوظة | 100% | 100% | 6/6 | 0 |
| 110 | صورة من المكتبة | 83% | 100% | 35/35 | 0 |
| 111 | صورة من هاتفك | 29% | 100% | 28/28 | 3 |
| 112 | استيراد CSV: اختيار | 91% | 100% | 11/11 | 0 |
| 113 | استيراد CSV: معاينة | 17% | 100% | 30/30 | 2 |
| 114 | استيراد CSV: جارٍ | 17% | 100% | 30/30 | 2 |
| 115 | استيراد CSV: اكتمل | 67% | 100% | 6/6 | 0 |
| **Total** | | **422/598 (71%)** | **595/598 (99%)** | **596/598** | |

Notes: 105 title still 6px off (variants price input uses absolute 16/20 vs prototype deltas 0/4; prices kept unchanged).
106/107 are pre-existing deviations (uploading label vs title; Save vs Add item). 111 extra 3 are
always-present labelled sample buttons (accessibility). 113/114 extra 2 is the error toggle after the
Segmented control (accessibility + tests).

## Per-line log

- 94: store header subtitle split into `num` span + label; Header always renders the `button.tt` element (tabIndex -1 without click handler). 94 → 100.
- 95: demo scenario 95 clicks the low-stock chip after the store mounts (scenario/data fix, no markup fake). 6 → 100.
- 96: Empty body always renders its `<p>` (needed by prototype-state match). 95 → 100.
- 97: same Empty body fix. 92 → 100.
- 98: Empty body + header subtitle. 89 → 100.
- 99: removed `.it.is-selecting` scale transform in store.css so selectable rows keep prototype box geometry. 43 → 100.
- 100..104: no regression, 100 each.
- 105: scenario opens the item editor and auto-adds/switches to variants (DemoClient observer clicks `button.lk` and scrolls `.scroll.pb`). 38 → 96.
- 106/107: untouched, pre-existing 97 each (uploading label, Save vs Add item).
- 108/109: no regression, 100 each.
- 110: picture picker library state parity (labels via `v3.lib*` keys, layout/class fixes). 83 → 100.
- 111: mine mode parity: three labelled sample buttons using new `public/assets/samples/p_{cake,shoe,shampoo}{,_c,_t}.webp` (cutout before/after), labels `v3.sample*` in six locales, scenario taps `v3.sampleCake`. Added test in `v3-picture-picker-cutout.test.tsx`. 29 → 100 (extra 3 by design).
- 112: CSV pick state parity; removed unused `fileName` from CsvImportView/Csv props. 91 → 100.
- 113/114: CSV preview/running state markup parity; demo CSV row price changed to `1000000000` so validation error shows; commit click waits for enabled button. 17 → 100 (extra 2 error toggle).
- 115: CSV done state parity. 67 → 100.
- Motion (lines 104..115): shared `useV3SlidePage` (slide-in 340ms, drag-back 1:1 from start side 45% zone, spring snap-back/dismiss, dirty editor release opens discard Sheet, WAAPI exit 260ms via `closing`), `useDelayedPresence` snapshot in CatalogView, `v3-slide-page` CSS. CDP touch check: enter 340ms from -390 RTL/+390 LTR, follow err 0px, exit mid-transform, unmount; picker strips `.smp/.cls/.lbg` excluded; CSV slide/dismiss; discard Sheet drag 1:1/snap/dismiss verified; no page errors.
- `npm run typecheck` green; `npm test --workspace=@qalart/mobile` 42 files / 260 tests green.
- en/dark/390x844 and 360x640 inspected by screenshots; no horizontal overflow.
