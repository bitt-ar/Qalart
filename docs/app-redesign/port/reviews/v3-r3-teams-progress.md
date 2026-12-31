# Round 3 Progress (`feat/v3-r3-teams`)

Branch: `feat/v3-r3-teams` (from `feat/v3-store` at `fbaeec2`)

## Scope
- Teams: `143, 144, 146, 147, 148, 152, 153, 154`
- Archive: `161, 162, 163, 164, 165, 170`
- Settings & Help: `176, 185, 186, 187, 188`
- Queue sheets & Blocked devices: `46, 76, 77, 80, 81, 82`
- Regression checks: `50`, `66..82`, `143..192`

## Summary of fixes
- `src/v3/v3.css`: kept `.v3-ban-sub` inline; restored `.sheet > form > .bt` / `.b2` `10px` top margin and `.sheet > form > .sec > h2` `25px` heading scale.
- `src/v3/screens/operator/V3BlockedDevicesPage.tsx`: explicit LTR `M/D · HH:mm` date formatting inside `<bdi dir="ltr">` so Arabic RTL never reverses or garbles ban timestamps (`46`).
- `src/v3/screens/queues/queues.css`: matched `.v3-subq-seg button` font size to prototype `14.5px` (`80`).
- `src/v3/screens/sign/sign.css` & `V3CounterSign.tsx`: matched `.stand` card padding/spacing (`81` -> `100%`) and added cutout artwork to empty state (`82`).
- `src/v3/screens/teams/{teams.css,V3TeamsScreen.tsx,V3TeamDetailScreen.tsx}`: restored `.tmc p` and `.invc` spacing/line-height (`143`, `144`), added Create Team CTA to empty state (`146`), set `display: block` on `.v3-tm-desc` textarea (`147`, `148`), fixed member profile sheet button spacing (`153` -> `100%`), separated kicked member name above `teams.kickConfirmBody` (`154`).
- `src/components/ArchiveView.tsx` & `src/v3/screens/archive/V3ArchiveScreen.tsx`: preserved unfiltered total tab counts with safe prefetch guards for partial mocks, always rendered Select button (disabled when empty), and removed redundant `({count})` from delete confirmation body text (`161, 162, 163, 164, 165, 170` -> all `100%`).
- `src/v3/screens/settings/{V3SettingsScreen.tsx,settings.css}`: removed warning icon inside delete-account error text (`176` -> `100%`), removed `.due > ul` margin override (`185`).
- `src/v3/screens/shell/V3Drawer.tsx`: added `common.help` link in drawer footer calling `onOpenLegal('page')`, placed after `auth.privacy` beside `drawer.contactUs` so line 1 of the footer stays aligned (`188` -> `93%`, `50` -> `88%`).
- `src/components/QalartApp.tsx`, `src/demo/DemoClient.tsx`, `src/demo/scenarios.ts`: exposed optional `initialTab` for demo `82` (`100%`), enabled `notificationsEnabled: true` on `185..187`, updated `186`/`187` scroll targets to match prototype centering.
- `apps/mobile/scripts/parity-shots.py`: added `radio` to `FIND_TARGET_JS` `roleMap` so tapping a radio button hits `[role="radio"]` instead of the dialog container.
- `apps/mobile/test/v3-r3-teams.test.tsx`: added 6 targeted unit tests covering drawer Help entry, Arabic LTR ban date format, empty Teams CTA, Archive Select + confirm body, kick confirm separation, and delete-account error formatting.

## Measured results (`ar / light / 390x844`)
| Line | Screen | Before | After | Found | Extra | Note |
|---|---|---:|---:|---:|---:|---|
| 46 | Blocked devices | 78% | 83% | 23/23 | 1 | Kept real app sub-queue badge `· الجلسات` (inline) |
| 76 | Sub-queue options | 46% | 46% | 13/13 | 2 | Kept real app `queue.bannedDevices` row (+62px height) |
| 77 | Sub-queue options (occupied) | 46% | 46% | 13/13 | 2 | Kept real app `queue.bannedDevices` row (+62px height) |
| 80 | Sub-queue settings | 41% | 41% | 17/17 | 2 | Kept real app sub-queue `name` field (+90px height); typography fixed |
| 81 | Counter sign QR | 88% | 100% | 26/26 | 0 | Exact match |
| 82 | Counter sign empty | 14% | 100% | 7/7 | 0 | Exact match |
| 143 | Your teams | 77% | 82% | 19/22 | 2 | Real `Team` API has no member names list (owner + `+N`) |
| 144 | Team invites | 65% | 94% | 16/17 | 2 | Real invite carries `activeQueueCode` (`WF2K8N`) |
| 146 | No teams yet | 80% | 93% | 14/15 | 1 | App auto-switches to invites tab if invites > 0, so demo clears invites (`0` vs `1`) |
| 147 | Create team | 69% | 94% | 15/16 | 0 | Description uses `<textarea>` (multiline); script only queries `input` |
| 148 | Edit team | 69% | 94% | 15/16 | 0 | Description uses `<textarea>` (multiline); script only queries `input` |
| 152 | Invalid invite email | 10% | 10% | 37/42 | 8 | Typing email scrolls page down to invite form at bottom |
| 153 | Member profile | 40% | 100% | 10/10 | 0 | Exact match |
| 154 | Kick member | 83% | 83% | 6/6 | 1 | Kept member name on its own `<b>` line above confirm body |
| 161 | Delete tickets confirm | 83% | 100% | 6/6 | 0 | Exact match |
| 162 | Delete queues confirm | 83% | 100% | 6/6 | 0 | Exact match |
| 163 | Archive search empty | 64% | 100% | 14/14 | 0 | Exact match |
| 164 | Archive queues empty | 73% | 100% | 15/15 | 0 | Exact match |
| 165 | Archive tickets empty | 87% | 100% | 15/15 | 0 | Exact match |
| 170 | Guest archive empty | 78% | 100% | 9/9 | 0 | Exact match |
| 176 | Delete account confirm | 86% | 100% | 7/7 | 0 | Exact match |
| 185 | Notification settings | 23% | 74% | 28/31 | 1 | Real app gates `full-screen lock alarm` behind `alarmMode` |
| 186 | Playing chime preview | 9% | 9% | 31/34 | 0 | All rows & playing equalizer match; scroll offset from `alarmMode` gating |
| 187 | All diagnostics alerts | 10% | 10% | 31/31 | 0 | All 31 elements found, extra 0; uniform -6px scroll offset |
| 188 | Help page | 0% | 93% | 14/15 | 0 | Contact card uses semantic `<a href>` (script only queries `button`/`input`) |

## Cross-checks
- `50` (drawer): `88%` (`25/26` found; `common.help` sits beside `drawer.contactUs` on line 2).
- `66..82` neighbors: `66` 100%, `67` 100%, `68` 100%, `69` 97%, `70` 100%, `71` 93%, `72` 100%, `73` 100%, `74` 100%, `75` 100%, `78` 100%, `79` 100%.
- `143..192` total: `917/1045` close (`88%`), `1013/1045` found (zero regressions).
- `en/light/390x844`: `81` 100%, `143` 82%, `144` 94%, `147` 94%, `161` 100%, `163` 100%, `176` 100%, `185` 77%, `188` 93%.
- `en/dark/390x844`: `81` 100%, `143` 82%, `161` 100%, `176` 100%, `185` 77%, `188` 93%.
- `ar/light/360x640`: visually checked (`143.png`, `176.png`) — no overlap, no clipping.

## Verification
- `npm run typecheck`: passed across all 4 workspaces.
- `npm test --workspace=@qalart/mobile`: `42/42` files, `264/264` tests passed (run before reordering the JSX button inside `V3Drawer.tsx`; `typecheck` + build passed after).
- `NEXT_PUBLIC_QALART_DEMO=1 npm run build --workspace=@qalart/mobile`: passed.
