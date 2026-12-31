import type { MainQueue } from '@qalart/shared';

/**
 * Brings a freshly read queue list into the one on screen.
 * The open queue keeps its live entry; a queue created or closed on this phone
 * while the list was on its way is left as it is.
 */
export function mergeQueueCounts(
  before: MainQueue[],
  current: MainQueue[],
  fresh: MainQueue[],
  activeId: string | null,
): MainQueue[] {
  const known = new Set(before.map((q) => q.id));
  const byId = new Map(fresh.map((q) => [q.id, q]));
  const kept = current
    .filter((q) => q.id === activeId || byId.has(q.id) || !known.has(q.id))
    .map((q) => {
      const next = byId.get(q.id);
      return next && q.id !== activeId && next.version >= q.version ? next : q;
    });
  const shown = new Set(current.map((q) => q.id));
  return [...kept, ...fresh.filter((q) => !shown.has(q.id) && !known.has(q.id))];
}
