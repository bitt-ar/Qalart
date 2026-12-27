/**
 * Clean eviction hook for Ticket #26 (`QalartTvBoard`).
 * Called synchronously whenever an Operator is kicked from or leaves a Team,
 * or receives a `403` / `team_kicked` SSE frame.
 */

export type LocalTvBoardStopHandler = (teamId: string) => void;

const handlers = new Set<LocalTvBoardStopHandler>();

export function registerLocalTvBoardStopHandler(
  handler: LocalTvBoardStopHandler,
): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

export function stopLocalTvBoardIfHosting(teamId: string): void {
  if (!teamId) return;
  for (const handler of [...handlers]) {
    try {
      handler(teamId);
    } catch {
      // Never block eviction cleanup if a TV board listener throws.
    }
  }
}
