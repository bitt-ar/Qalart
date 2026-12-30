# Round 3: bring every remaining screen to 95% or better

Read first: `docs/app-redesign/port/PORT_GUIDE.md`, `MOTION.md`, `DEMO.md`, `KIT.md`, then `reviews/rest-progress.md`
(a worker who reached 98% this way: same method, same honesty).

## Start
1. In your own worktree: `git fetch . && git checkout -B <your branch> feat/v3-store`. Never work on another worktree.
2. `npm ci` if `node_modules` is missing.

## Method, for each line of your list
1. Find it in the prototype: `docs/app-redesign/full-source/map.js` (how the state is reached) and the screen function in `op*.js` / `gu.js` / `full.css`.
2. Build once: `NEXT_PUBLIC_QALART_DEMO=1 npm run build --workspace=@qalart/mobile`, copy `apps/mobile/out` to a NEW folder outside the repo,
   serve it on a free port that you checked with `netstat -ano` (two servers can share a port on Windows: a stale server gives false numbers).
3. `python apps/mobile/scripts/measure-parity.py --repo . --app_url http://127.0.0.1:PORT/demo/ --lines A..B --out DIR` (PYTHONIOENCODING=utf-8).
4. OPEN the side-by-side picture it writes and look at it. Then fix the markup and CSS in `apps/mobile/src/v3/`, not the measuring script.
5. If a number is low only because the demo data or scenario differs from the prototype, fix `src/demo/` so the same state is shown. Never fake markup to please the script.
6. If behaviour of the real app contradicts the prototype, keep the app's behaviour and write it in your report.

Goal: every line in your list >= 95%, and the lines around it do not drop. Behaviour, permissions, validation, limits and accessibility stay.
Everything a finger can move must follow the finger (sheets drag down to close, rows swipe, strips scroll).
Dialogs and pages must animate in and out. Nothing may appear or vanish flat.

## Finish
- `npm run typecheck`, `npm test --workspace=@qalart/mobile`: all green, with tests for behaviour you touched. Never delete a behaviour check.
- Check ar and en, light and dark, 390x844 and 360x640 by looking at pictures.
- Small commits on your branch, clean `git status`. Kill your server. Do not merge, push, deploy or publish. Do not touch versions, keys, `.env*`, `google-services.json`, `apps/worker`.
- Keep a progress file `docs/app-redesign/port/reviews/<your branch name after the slash>-progress.md`, updated after every line, so work survives a cut. Never print whole big files to the terminal.
- Report: table (line, before, after, found, extra), what stays below 95% and exactly why, what you did not check. The supervisor measures everything again with the same script; a false claim is returned.
