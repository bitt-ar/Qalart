# Library Updates, Security Advisories, Android 14–16 Notifications, and Engineering Quality Gates

> **Scope:** Qalart v2.0 monorepo (`package.json`, `apps/mobile`, `apps/worker`, `apps/oracle-edge`, `packages/shared`, `apps/mobile/android`, and `package-lock.json`).

---

## Executive Summary (Highest-Priority Findings)

1. **Immediate Production Security Fix (`apps/oracle-edge`):** `apps/oracle-edge/package.json` declares `"sharp": "^0.33.5"`, pinning a nested `apps/oracle-edge/node_modules/sharp@0.33.5` vulnerable to **`GHSA-f88m-g3jw-g9cj`** (bundled `libvips` GIF/TIFF/VIPS decoder CVEs). Upgrade to `"sharp": "^0.35.6"` immediately.
2. **Raise Vulnerable Semver Floors in `package.json`:** `package-lock.json` already resolves patched versions (`next 15.5.31`, `react 19.3.1`, `@capacitor/* 7.6.11`, `wrangler 3.114.17`, `vitest 3.2.7`, `typescript 5.9.3`), while `package.json` floors still declare older baselines (`^15.1.7`, `^19.0.0`, `^7.0.1`, `^3.109.2`). Raising floors prevents stale installs and SCA alerts.
3. **Google Play Android 16 (`targetSdkVersion = 36`) Mandate:** Required for new apps/updates starting August 31, 2026 (extension November 1, 2026). Plan a coordinated Capacitor 7 → 8 + `@capacitor-firebase/authentication` 7 → 8 + SDK 36 migration in a dedicated PR.
4. **Android 16 Promoted Live Updates vs. Multi-Queue (Up to 10) Grouping:** Android 16 Promoted Live Updates forbid `setGroupSummary(true)` and require `android.permission.POST_PROMOTED_NOTIFICATIONS`. Use a hybrid two-mode pattern: 1 active queue → promoted Live Update; 2–10 queues → `setGroupSummary(true)` + `InboxStyle` + up to 10 silent child notifications; Turn Alerts on separate high-priority channels outside the live group.

---

## 1. Dependency Audit & Recommended Updates

| Workspace(s) | Package | Declared | Locked | Safe Floor Update | Deferred Major Track |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `apps/oracle-edge` | `sharp` | `^0.33.5` | `0.33.5` (nested) | **`^0.35.6`** *(Urgent CVE fix)* | Aligns with Node 20 target ([Sharp Releases](https://sharp.pixelplumbing.com/releases)) |
| `apps/mobile` | `next` | `^15.1.7` | `15.5.31` | **`^15.5.31`** | `16.x` (Turbopack default, async Request APIs — [Next.js 16 Upgrade](https://nextjs.org/docs/app/guides/upgrading/version-16)) |
| `apps/mobile` | `react`, `react-dom` | `^19.0.0` | `19.3.1` | **`^19.3.1`** | Same major (`19.x`) |
| `apps/mobile` | `@capacitor/core`, `android`, `cli` | `^7.0.1` | `7.6.11` | **`^7.6.11`** | `8.x` (SDK 36, Node 22+, `SystemBars` — [Cap 8 Guide](https://capacitorjs.com/docs/updating/8-0)) |
| `apps/mobile` | `@capacitor/preferences` | `^7.0.0` | `7.0.4` | **`^7.0.4`** | `8.x` (pair with Cap 8) |
| `apps/mobile` | `@capacitor-firebase/authentication` | `^7.1.0` | `7.5.0` | **`^7.5.0`** | `8.x` (pair with Cap 8) |
| `apps/mobile` | `@fontsource/nunito`, `@fontsource/plus-jakarta-sans` | `^6.0.0` | `6.0.0` | **`^6.0.1`** | Patch update |
| `apps/worker` | `wrangler` | `^3.109.2` | `3.114.17` | **`^3.114.17`** | `4.x` (dedicated PR — [Wrangler v3→v4](https://developers.cloudflare.com/workers/wrangler/migration/update-v3-to-v4/)) |
| `apps/worker` | `miniflare` | `^3.20250214.0` | `3.20250718.3` | **`^3.20250718.3`** | `4.x` (pair with Wrangler v4) |
| `apps/worker` | `@cloudflare/workers-types` | `^4.20250214.0` | `4.20260702.1` | **`^4.20260702.1`** | Same major (`4.x`) |
| All workspaces | `vitest` | `^3.0.5` | `3.2.7` | **`^3.2.7`** | `4.x`/`5.x` ([Vitest Migration](https://vitest.dev/guide/migration)) |
| All workspaces | `typescript` | `^5.7.3` | `5.9.3` | **`^5.9.3`** | `6.x`/`7.x` (defer) |

---

## 2. Security Advisories (CVEs)

- **`sharp` `0.33.5` (`GHSA-f88m-g3jw-g9cj`)**: Bundled `libvips` decoder CVEs (`CVE-2026-33327`, `CVE-2026-33328`, `CVE-2026-35590`, `CVE-2026-35591`). Directly affects `apps/oracle-edge/src/images.ts`. Fixed in `sharp >= 0.35.0` ([Advisory](https://github.com/lovell/sharp/security/advisories/GHSA-f88m-g3jw-g9cj)).
- **`next` `^15.1.7` (`CVE-2025-29927`, `CVE-2025-49826`, `CVE-2025-66478`)**: Mitigated in production by `output: 'export'` static build, but raise floor to `^15.5.31` ([Next.js Advisories](https://github.com/vercel/next.js/security/advisories)).
- **`react` `^19.0.0` (`CVE-2025-55182`, `CVE-2025-55183`, `CVE-2025-55184`)**: Pure CSR not runtime-exploitable; raise floor to `^19.3.1` ([React Advisory](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components)).

---

## 3. Android 14–16 Multi-Queue Notification & Turn Alarm Best Practices

1. **Keep `foregroundServiceType="specialUse"`** (avoids Android 15 `dataSync` 6-hour/24h timeout).
2. **Add `<uses-permission android:name="android.permission.POST_PROMOTED_NOTIFICATIONS" />`** and `.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)`.
3. **Hybrid Two-Mode Live Tracking Notification**:
   - **1 active queue**: Single non-grouped FGS notification (`LIVE_NOTIFICATION_ID = 4001`) with `setRequestPromotedOngoing(true)` on API 36.
   - **2–10 active queues**: FGS summary (`4001`) with `setGroup(GROUP_KEY_LIVE)`, `setGroupSummary(true)`, `setGroupAlertBehavior(GROUP_ALERT_SUMMARY)`, `InboxStyle` (≤5 lines sorted by `aheadCount` + `"+N more"`), plus 1 silent ongoing child notification per active queue (`tag = "qalart_live_<ticketId>"`).
4. **Turn Arrival Alerts**: Posted outside `GROUP_KEY_LIVE` on `qalart_turn_alert_v2` / `qalart_turn_alarm_v2`, with per-ticket `(ticketId, eventSeq)` deduplication and `canUseFullScreenIntent()` gating for lock-screen `TurnAlertActivity`.

---

## 4. Engineering Quality Gates (`addyosmani/agent-skills`)

1. **Spec before code** (`spec-driven-development`)
2. **Thin vertical slices** (`incremental-implementation`)
3. **Tests & live runtime verification as proof** (`test-driven-development`, `source-driven-development`, `doubt-driven-development`)
4. **Severity-classified pre-merge review gates** (`code-review-and-quality`, `security-and-hardening`)

---

## Primary Sources

- [Sharp GHSA-f88m-g3jw-g9cj](https://github.com/lovell/sharp/security/advisories/GHSA-f88m-g3jw-g9cj) · [Sharp Releases](https://sharp.pixelplumbing.com/releases)
- [Next.js Advisories](https://github.com/vercel/next.js/security/advisories) · [Next.js 16 Upgrade](https://nextjs.org/docs/app/guides/upgrading/version-16)
- [React RSC Security Advisories](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components)
- [Capacitor 8 Upgrade](https://capacitorjs.com/docs/updating/8-0) · [Wrangler v3→v4](https://developers.cloudflare.com/workers/wrangler/migration/update-v3-to-v4/)
- [Android 15 FGS Changes](https://developer.android.com/about/versions/15/changes/foreground-service-types) · [Android 16 Live Updates](https://developer.android.com/develop/ui/views/notifications/live-updates) · [Android Notification Groups](https://developer.android.com/develop/ui/views/notifications/group) · [Time-Sensitive Notifications](https://developer.android.com/develop/ui/views/notifications/time-sensitive)
- [`addyosmani/agent-skills`](https://github.com/addyosmani/agent-skills)
