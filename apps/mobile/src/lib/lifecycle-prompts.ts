/**
 * Pure, deterministic, non-stacking lifecycle prompt scheduling state machine.
 * - External Support banner is disabled for Google Play Payments Policy compliance.
 * - In-App Rating prompt: starts at session 4+ after >= 1 completed Ticket; recurs every 12 days (10–14d) on Maybe later; stops permanently once rated.
 * - Strict MAX 1 prompt per app session.
 * - Never interrupts QR scanning, joining, sub-queue picker, turn alerts, deep-link modals, or open sheets/drawers.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

export const LIFECYCLE_CADENCE = {
  supportMinSession: 2,
  supportSessionInterval: 4,
  supportCooldownDays: 6, // within 5–7 days
  ratingMinSession: 4,
  ratingMinCompletedTickets: 1,
  ratingCooldownDays: 12, // within 10–14 days
} as const;

export type LifecyclePromptKind = 'support' | 'rating';

export interface LifecycleState {
  sessionCount: number;
  firstSeenAt: number | null;
  lastSessionAt: number | null;
  completedTicketsCount: number;
  lastSupportPromptAt: number | null;
  lastSupportSession: number | null;
  lastRatingPromptAt: number | null;
  hasRated: boolean;
}

export interface LifecycleInterruptionContext {
  isIdleHome: boolean;
  isScanning?: boolean;
  isJoining?: boolean;
  hasActiveSubQueuePicker?: boolean;
  hasTurnAlert?: boolean;
  hasDeepLinkModal?: boolean;
  hasOpenOverlay?: boolean;
  promptShownThisSession: boolean;
}

export const INITIAL_LIFECYCLE_STATE: LifecycleState = {
  sessionCount: 0,
  firstSeenAt: null,
  lastSessionAt: null,
  completedTicketsCount: 0,
  lastSupportPromptAt: null,
  lastSupportSession: null,
  lastRatingPromptAt: null,
  hasRated: false,
};

export function normalizeLifecycleState(raw: unknown): LifecycleState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...INITIAL_LIFECYCLE_STATE };
  }
  const r = raw as Record<string, unknown>;
  const safeCount = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  const safeTime = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : null;

  return {
    sessionCount: safeCount(r.sessionCount),
    firstSeenAt: safeTime(r.firstSeenAt),
    lastSessionAt: safeTime(r.lastSessionAt),
    completedTicketsCount: safeCount(r.completedTicketsCount),
    lastSupportPromptAt: safeTime(r.lastSupportPromptAt),
    lastSupportSession:
      typeof r.lastSupportSession === 'number' &&
      Number.isFinite(r.lastSupportSession) &&
      r.lastSupportSession >= 0
        ? Math.floor(r.lastSupportSession)
        : null,
    lastRatingPromptAt: safeTime(r.lastRatingPromptAt),
    hasRated: r.hasRated === true,
  };
}

export function recordAppLaunch(
  state: LifecycleState,
  nowMs: number,
): LifecycleState {
  const ts = Math.floor(nowMs);
  return {
    ...state,
    sessionCount: state.sessionCount + 1,
    firstSeenAt: state.firstSeenAt ?? ts,
    lastSessionAt: ts,
  };
}

export function recordCompletedTicket(
  state: LifecycleState,
  delta = 1,
): LifecycleState {
  const inc = Number.isFinite(delta) && delta > 0 ? Math.floor(delta) : 0;
  return {
    ...state,
    completedTicketsCount: state.completedTicketsCount + inc,
  };
}

export function isRatingPromptDue(state: LifecycleState, nowMs: number): boolean {
  if (state.hasRated) return false;
  if (state.sessionCount < LIFECYCLE_CADENCE.ratingMinSession) return false;
  if (state.completedTicketsCount < LIFECYCLE_CADENCE.ratingMinCompletedTickets) return false;
  if (state.lastRatingPromptAt === null) return true;
  return nowMs - state.lastRatingPromptAt >= LIFECYCLE_CADENCE.ratingCooldownDays * DAY_MS;
}

export function isSupportBannerDue(_state: LifecycleState, _nowMs: number): boolean {
  return false;
}

/**
 * Returns at most one eligible lifecycle prompt (`'rating'`), or `null` if blocked
 * by cadence, session cap (`promptShownThisSession`), or any active user interaction/overlay.
 */
export function getEligibleLifecyclePrompt(
  state: LifecycleState,
  nowMs: number,
  ctx: LifecycleInterruptionContext,
): LifecyclePromptKind | null {
  if (ctx.promptShownThisSession) return null;
  if (!ctx.isIdleHome) return null;
  if (
    ctx.isScanning ||
    ctx.isJoining ||
    ctx.hasActiveSubQueuePicker ||
    ctx.hasTurnAlert ||
    ctx.hasDeepLinkModal ||
    ctx.hasOpenOverlay
  ) {
    return null;
  }

  if (isRatingPromptDue(state, nowMs)) {
    return 'rating';
  }
  return null;
}

export function dismissSupportBanner(
  state: LifecycleState,
  nowMs: number,
): LifecycleState {
  return {
    ...state,
    lastSupportPromptAt: Math.floor(nowMs),
    lastSupportSession: state.sessionCount,
  };
}

export function acceptSupportBanner(
  state: LifecycleState,
  nowMs: number,
): LifecycleState {
  return {
    ...state,
    lastSupportPromptAt: Math.floor(nowMs),
    lastSupportSession: state.sessionCount,
  };
}

export function dismissRatingPrompt(
  state: LifecycleState,
  nowMs: number,
): LifecycleState {
  return {
    ...state,
    lastRatingPromptAt: Math.floor(nowMs),
  };
}

export function markAppRated(
  state: LifecycleState,
  nowMs: number,
): LifecycleState {
  return {
    ...state,
    hasRated: true,
    lastRatingPromptAt: Math.floor(nowMs),
  };
}
