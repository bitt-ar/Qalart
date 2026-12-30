# Qalart v3 port: rules every worker follows

You are moving an approved HTML prototype into the real app (Capacitor + Next.js static export + React 19, `apps/mobile`).
The owner approved the look screen by screen. Your job is to make the app look the same AND feel alive under a finger.
Do not redesign. Do not simplify. Do not drop a feature or a state.

## Sources of truth, in this order
1. `docs/app-redesign/qalart-full.html`: the approved prototype (249 screens and states, listed on its side panel). Its readable source is `docs/app-redesign/full-source/`:
   `core.js` (kit, gestures), `op.js` `op2.js` `op3.js` (shop phone), `gu.js` (guest phone), `map.js` (how to reach every state), `data.js`, `full.css`.
2. `docs/app-redesign/PARITY.md`: checklist, new wording in six languages, intentional changes, new functions.
3. `docs/app-redesign/port/MOTION.md`: how things must move. The prototype is flat in many places. MOTION.md wins over the prototype for movement.
4. The existing app code: wins for behaviour, data, permissions, limits, validation, errors, accessibility and security. Example: a called guest is late after `NO_SHOW_LATE_MS` (2 minutes), not the 3 minutes drawn in the prototype.

If the sources disagree in a way this file does not settle, keep the app's behaviour, keep the prototype's look, and write the question in your report.

## Architecture
- New code lives in `apps/mobile/src/v3/`: `v3.css`, `ui/` (kit), `motion/` (gestures and transitions), `look/` (picture library), `screens/`.
- Existing files in `src/components/*View.tsx` keep owning data, effects and handlers. Move markup out of them into `src/v3/screens/`, pass data and callbacks as props. Never duplicate business logic. When a file ends up as a thin container, that is the goal.
- `v3.css` comes from `full.css` with the same class names, so prototype markup can be copied into JSX almost verbatim. Every rule is scoped under `.v3`. A ported screen or sheet has `v3` on its root element. Old screens never get `v3`, so both can live side by side until the old CSS is deleted.
- No new npm dependency. No Tailwind, no animation library, no web fonts from a CDN. Fonts: Cairo and Barlow Condensed (local `@fontsource`).
- All text goes through `t(locale, key)` in `packages/shared/src/i18n.ts`, in ar, en, fr, es, de, tr. Never hard-code a visible word.
- RTL and LTR are equal. Use logical properties. Every horizontal gesture mirrors in Arabic.
- Sizes: the prototype is 390x844. The app must work from 360x640 to 430x932, plus tablets, with `env(safe-area-inset-*)`, a gesture bar, a 3-button bar, and font size at 130%. Stage positions scale with the unit `--u` from v3.css; do not paste fixed pixel tops into screens.
- `100dvh`, never `100vh`.

## Things the owner has rejected. Do not bring them back
- The bell button in the middle of a queue row. Rows have no buttons: swipe calls or removes, tap opens the order, press and hold opens options.
- An X button on bottom sheets. Sheets close by dragging down, tapping outside, or system back.
- Sign-in as a rounded sheet over a picture. It is one full screen.
- Long content inside a sheet. Long things are full pages.
- Whole screen in one flat colour; green badges; big +/- buttons; round text seals instead of pictures; cartoon or childish art; anything that looks like a generic card grid.
- The poster layout on the shop home. Shop home is the stage. The coloured-band list is for the guest's tickets. The shop's own list is a switch in Settings.
- Food-only wording. Qalart serves cafes, restaurants, clinics, salons, offices and shops. Check at least cafe, clinic and "no store" mode for every screen.
- A guest name is optional. Every screen must look finished without one.

## Working rules
- You own only the files named in your task. If you need a change elsewhere, describe it in your report; do not make it.
- AGENTS.md applies: use `graphify` lookups before broad reads if `graphify-out/` exists; run `graphify update .` after code changes.
- Never touch: `apps/worker/wrangler.toml`, keys, `key.properties`, `google-services.json`, `.env*`, version numbers. Never deploy, publish, push, open a PR, or call the production API.
- On an emulator never uninstall or clear `com.qalart`; it may hold the owner's data. Use only the `com.qalart.demo` build.
- Commit on your own branch in small commits. English messages, prefixed `feat(v3):`, `fix(v3):` or `test(v3):`.
- No placeholders, no `TODO`, no commented-out code, no `any`, no `@ts-ignore`, no disabled tests, no `eslint-disable`.
- A test that fails because the design changed on purpose (see PARITY "ما تغيّر عمدًا") may be updated to check the same behaviour through the new UI. Never delete a behaviour check. List every test you changed and why.

## Proof required in your report
A claim without proof counts as not done.
1. `git log --oneline` of your commits and `git status --short` (clean).
2. The last lines of `npm run typecheck`, `npm test`, and `npm run build --workspace=@qalart/mobile`.
3. Paths of screenshots you took and opened: Arabic light, English dark, 360x640, and one state per screen you touched, each next to the prototype's version of it. List the differences you can see. "Looks the same" is not an answer.
4. For each gesture: how you tested it (real pointer or touch events, not a click), and the measured result: did the element follow the finger, what happens when released half way, when grabbed again mid-animation, when flicked fast.
5. The PARITY.md lines you finished, and what is NOT finished or not verified. Being honest about gaps is required; hiding one fails the task.
