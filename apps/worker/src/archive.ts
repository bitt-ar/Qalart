import {
  ARCHIVE_LIMITS,
  sanitizeArchiveSearch,
  validateArchiveDeleteIds,
  type ArchiveDeleteResponse,
  type ArchiveQueuesResponse,
  type ArchiveTicketsResponse,
  type ArchivedQueue,
  type ArchivedTicket,
} from '@qalart/shared';
import type { VerifiedFirebaseUser } from './auth.js';
import { errorResponse, isJsonContentType, jsonResponse } from './http.js';
import { parseTicketOrderJson, resolveLegacyOrderCost, toMinorUnits } from './orders.js';
import type { WorkerEnv } from './types.js';

const MAX_DELETE_BODY_BYTES = 16 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PRUNE_CHUNK_SIZE = 90;

export async function hasDailyQueueRollupsTable(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT 1 AS hit FROM sqlite_master WHERE type = 'table' AND name = 'daily_queue_rollups' LIMIT 1",
    )
    .first<{ hit: number }>();
  return Boolean(row);
}

async function hasTicketsNoShowColumn(db: D1Database): Promise<boolean> {
  const res = await db.prepare('PRAGMA table_info(tickets)').all<{ name: string }>();
  return (res.results ?? []).some((col) => col.name === 'no_show_count');
}

interface PruneTicketRow {
  id: string;
  queue_id: string;
  operator_id: string;
  status: string;
  order_total: number | null;
  order_json: string | null;
  order_cost_minor: number | null;
  costed_sales_minor: number;
  no_show_count: number | null;
  en_route_at: number | null;
  created_at: number;
  called_at: number | null;
  completed_at: number | null;
  cancelled_at: number | null;
}

interface RollupDelta {
  queueId: string;
  operatorId: string;
  dayUtc: string;
  servedCount: number;
  cancelledCount: number;
  noShowCount: number;
  enRouteCount: number;
  orderedTicketCount: number;
  emptyTicketCount: number;
  totalSalesMinor: number;
  totalProductCostMinor: number;
  totalCostedSalesMinor: number;
  waitSecSum: number;
  waitSamples: number;
  serviceSecSum: number;
  serviceSamples: number;
}

interface ArchivedQueueRow {
  id: string;
  operator_id: string;
  team_id: string | null;
  name: string;
  code: string;
  status: string;
  capacity: number | null;
  next_ticket_seq: number;
  now_serving_seq: number;
  created_at: number;
  closed_at: number | null;
  served_count: number | null;
  cancelled_count: number | null;
  issued_count: number | null;
  revenue_total: number | null;
}

interface ArchivedTicketRow {
  id: string;
  queue_id: string;
  queue_name: string;
  queue_code: string;
  sub_queue_id: string | null;
  sub_queue_name: string | null;
  ticket_seq: number;
  code: string;
  status: string;
  guest_name: string;
  called_by_identity: string | null;
  order_json: string | null;
  order_total: number | null;
  created_at: number;
  called_at: number | null;
  en_route_at: number | null;
  completed_at: number | null;
  cancelled_at: number | null;
}

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, '\\$&');
}

function parseBoundedLimit(
  raw: string | null,
  defaultLimit: number,
  maxLimit: number,
): number {
  if (!raw) return defaultLimit;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return defaultLimit;
  return Math.min(parsed, maxLimit);
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function rowToArchivedQueue(row: ArchivedQueueRow): ArchivedQueue {
  return {
    id: row.id,
    operatorId: row.operator_id,
    teamId: row.team_id,
    name: row.name,
    code: row.code,
    status: 'closed',
    capacity: row.capacity,
    nextTicketSeq: row.next_ticket_seq,
    nowServingSeq: row.now_serving_seq,
    servedCount: Number(row.served_count ?? 0),
    cancelledCount: Number(row.cancelled_count ?? 0),
    issuedCount: Number(row.issued_count ?? 0),
    revenueTotalMinor: Number(row.revenue_total ?? 0),
    createdAtMs: row.created_at,
    closedAtMs: row.closed_at,
  };
}

function rowToArchivedTicket(row: ArchivedTicketRow): ArchivedTicket {
  return {
    id: row.id,
    queueId: row.queue_id,
    queueName: row.queue_name,
    queueCode: row.queue_code,
    subQueueId: row.sub_queue_id,
    subQueueName: row.sub_queue_name,
    ticketSeq: row.ticket_seq,
    code: row.code,
    status: row.status === 'cancelled' ? 'cancelled' : 'completed',
    guestName: row.guest_name ?? '',
    calledByIdentity: row.called_by_identity,
    orderItems: parseTicketOrderJson(row.order_json),
    orderTotalMinor: Number(row.order_total ?? 0),
    createdAtMs: row.created_at,
    calledAtMs: row.called_at,
    enRouteAtMs: row.en_route_at,
    completedAtMs: row.completed_at,
    cancelledAtMs: row.cancelled_at,
  };
}

/**
 * GET /api/archive/queues?q=...&limit=...
 * Lists strictly the authenticated operator's closed Main Queues with counts & totals.
 */
export async function handleListArchivedQueues(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  url: URL,
): Promise<Response> {
  const q = sanitizeArchiveSearch(url.searchParams.get('q'));
  const limit = parseBoundedLimit(
    url.searchParams.get('limit'),
    ARCHIVE_LIMITS.defaultQueueListLimit,
    ARCHIVE_LIMITS.maxQueueListLimit,
  );

  const params: Array<string | number> = [user.uid];
  let searchSql = '';
  if (q.length > 0) {
    const pattern = `%${escapeLikePattern(q.toLowerCase())}%`;
    searchSql = ` AND (lower(q.code) LIKE ? ESCAPE '\\' OR lower(q.name) LIKE ? ESCAPE '\\')`;
    params.push(pattern, pattern);
  }
  params.push(limit);

  const hasRollups = await hasDailyQueueRollupsTable(env.DB);
  const rollupJoinSql = hasRollups
    ? `LEFT JOIN (
       SELECT
         queue_id,
         SUM(served_count) AS served_count,
         SUM(cancelled_count) AS cancelled_count,
         SUM(served_count + cancelled_count) AS issued_count,
         SUM(total_sales_minor) AS revenue_total
       FROM daily_queue_rollups
       GROUP BY queue_id
     ) r_agg ON r_agg.queue_id = q.id`
    : '';
  const servedExpr = hasRollups
    ? 'COALESCE(t_agg.served_count, 0) + COALESCE(r_agg.served_count, 0)'
    : 'COALESCE(t_agg.served_count, 0)';
  const cancelledExpr = hasRollups
    ? 'COALESCE(t_agg.cancelled_count, 0) + COALESCE(r_agg.cancelled_count, 0)'
    : 'COALESCE(t_agg.cancelled_count, 0)';
  const issuedExpr = hasRollups
    ? 'COALESCE(t_agg.issued_count, 0) + COALESCE(r_agg.issued_count, 0)'
    : 'COALESCE(t_agg.issued_count, 0)';
  const revenueExpr = hasRollups
    ? 'COALESCE(t_agg.revenue_total, 0) + COALESCE(r_agg.revenue_total, 0)'
    : 'COALESCE(t_agg.revenue_total, 0)';

  const result = await env.DB.prepare(
    `SELECT
       q.id,
       q.operator_id,
       q.team_id,
       q.name,
       q.code,
       q.status,
       q.capacity,
       q.next_ticket_seq,
       q.now_serving_seq,
       q.created_at,
       q.closed_at,
       ${servedExpr} AS served_count,
       ${cancelledExpr} AS cancelled_count,
       ${issuedExpr} AS issued_count,
       ${revenueExpr} AS revenue_total
     FROM queues q
     LEFT JOIN (
       SELECT
         queue_id,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS served_count,
         SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
         COUNT(id) AS issued_count,
         SUM(CASE WHEN status = 'completed' THEN order_total ELSE 0 END) AS revenue_total
       FROM tickets
       GROUP BY queue_id
     ) t_agg ON t_agg.queue_id = q.id
     ${rollupJoinSql}
     WHERE q.operator_id = ?
       AND q.status = 'closed'${searchSql}
     ORDER BY COALESCE(q.closed_at, q.created_at) DESC, q.created_at DESC
     LIMIT ?`,
  )
    .bind(...params)
    .all<ArchivedQueueRow>();

  const payload: ArchiveQueuesResponse = {
    queues: (result.results ?? []).map(rowToArchivedQueue),
  };
  return jsonResponse(payload, 200, request, env);
}

/**
 * GET /api/archive/tickets?q=...&limit=...
 * Lists strictly the authenticated operator's read-only historical tickets (completed / cancelled).
 */
export async function handleListArchivedTickets(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  url: URL,
): Promise<Response> {
  const q = sanitizeArchiveSearch(url.searchParams.get('q'));
  const limit = parseBoundedLimit(
    url.searchParams.get('limit'),
    ARCHIVE_LIMITS.defaultTicketListLimit,
    ARCHIVE_LIMITS.maxTicketListLimit,
  );

  const params: Array<string | number> = [user.uid];
  let searchSql = '';
  if (q.length > 0) {
    const pattern = `%${escapeLikePattern(q.toLowerCase())}%`;
    searchSql =
      ` AND (lower(t.code) LIKE ? ESCAPE '\\' OR lower(t.guest_name) LIKE ? ESCAPE '\\'` +
      ` OR lower(q.code) LIKE ? ESCAPE '\\' OR lower(q.name) LIKE ? ESCAPE '\\')`;
    params.push(pattern, pattern, pattern, pattern);
  }
  params.push(limit);

  const result = await env.DB.prepare(
    `SELECT
       t.id,
       t.queue_id,
       q.name AS queue_name,
       q.code AS queue_code,
       t.sub_queue_id,
       sq.name AS sub_queue_name,
       t.ticket_seq,
       t.code,
       t.status,
       t.guest_name,
       t.called_by_identity,
       t.order_json,
       t.order_total,
       t.created_at,
       t.called_at,
       t.en_route_at,
       t.completed_at,
       t.cancelled_at
     FROM tickets t
     INNER JOIN queues q ON q.id = t.queue_id
     LEFT JOIN sub_queues sq ON sq.id = t.sub_queue_id
     WHERE q.operator_id = ?
       AND t.status IN ('completed', 'cancelled')${searchSql}
     ORDER BY COALESCE(t.completed_at, t.cancelled_at, t.created_at) DESC, t.ticket_seq DESC
     LIMIT ?`,
  )
    .bind(...params)
    .all<ArchivedTicketRow>();

  const payload: ArchiveTicketsResponse = {
    tickets: (result.results ?? []).map(rowToArchivedTicket),
  };
  return jsonResponse(payload, 200, request, env);
}

/**
 * GET /api/archive/queues/:queueId/tickets?q=...&limit=...
 * Lists read-only historical tickets (completed / cancelled) for one closed queue
 * belonging strictly to the authenticated operator.
 */
export async function handleListArchivedQueueTickets(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  url: URL,
): Promise<Response> {
  const hasRollups = await hasDailyQueueRollupsTable(env.DB);
  const rollupJoinSql = hasRollups
    ? `LEFT JOIN (
       SELECT
         queue_id,
         SUM(served_count) AS served_count,
         SUM(cancelled_count) AS cancelled_count,
         SUM(served_count + cancelled_count) AS issued_count,
         SUM(total_sales_minor) AS revenue_total
       FROM daily_queue_rollups
       WHERE queue_id = ?
       GROUP BY queue_id
     ) r_agg ON r_agg.queue_id = q.id`
    : '';
  const servedExpr = hasRollups
    ? 'COALESCE(t_agg.served_count, 0) + COALESCE(r_agg.served_count, 0)'
    : 'COALESCE(t_agg.served_count, 0)';
  const cancelledExpr = hasRollups
    ? 'COALESCE(t_agg.cancelled_count, 0) + COALESCE(r_agg.cancelled_count, 0)'
    : 'COALESCE(t_agg.cancelled_count, 0)';
  const issuedExpr = hasRollups
    ? 'COALESCE(t_agg.issued_count, 0) + COALESCE(r_agg.issued_count, 0)'
    : 'COALESCE(t_agg.issued_count, 0)';
  const revenueExpr = hasRollups
    ? 'COALESCE(t_agg.revenue_total, 0) + COALESCE(r_agg.revenue_total, 0)'
    : 'COALESCE(t_agg.revenue_total, 0)';
  const headerBinds = hasRollups
    ? [queueId, queueId, queueId, user.uid]
    : [queueId, queueId, user.uid];

  const queueRow = await env.DB.prepare(
    `SELECT
       q.id,
       q.operator_id,
       q.team_id,
       q.name,
       q.code,
       q.status,
       q.capacity,
       q.next_ticket_seq,
       q.now_serving_seq,
       q.created_at,
       q.closed_at,
       ${servedExpr} AS served_count,
       ${cancelledExpr} AS cancelled_count,
       ${issuedExpr} AS issued_count,
       ${revenueExpr} AS revenue_total
     FROM queues q
     LEFT JOIN (
       SELECT
         queue_id,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS served_count,
         SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
         COUNT(id) AS issued_count,
         SUM(CASE WHEN status = 'completed' THEN order_total ELSE 0 END) AS revenue_total
       FROM tickets
       WHERE queue_id = ?
       GROUP BY queue_id
     ) t_agg ON t_agg.queue_id = q.id
     ${rollupJoinSql}
     WHERE q.id = ? AND q.operator_id = ? AND q.status = 'closed'
     LIMIT 1`,
  )
    .bind(...headerBinds)
    .first<ArchivedQueueRow>();

  if (!queueRow) {
    return errorResponse(404, 'Archived queue not found.', request, env);
  }

  const q = sanitizeArchiveSearch(url.searchParams.get('q'));
  const limit = parseBoundedLimit(
    url.searchParams.get('limit'),
    ARCHIVE_LIMITS.defaultTicketListLimit,
    ARCHIVE_LIMITS.maxTicketListLimit,
  );

  const params: Array<string | number> = [queueId, user.uid];
  let searchSql = '';
  if (q.length > 0) {
    const pattern = `%${escapeLikePattern(q.toLowerCase())}%`;
    searchSql = ` AND (lower(t.code) LIKE ? ESCAPE '\\' OR lower(t.guest_name) LIKE ? ESCAPE '\\')`;
    params.push(pattern, pattern);
  }
  params.push(limit);

  const result = await env.DB.prepare(
    `SELECT
       t.id,
       t.queue_id,
       q.name AS queue_name,
       q.code AS queue_code,
       t.sub_queue_id,
       sq.name AS sub_queue_name,
       t.ticket_seq,
       t.code,
       t.status,
       t.guest_name,
       t.called_by_identity,
       t.order_json,
       t.order_total,
       t.created_at,
       t.called_at,
       t.en_route_at,
       t.completed_at,
       t.cancelled_at
     FROM tickets t
     INNER JOIN queues q ON q.id = t.queue_id
     LEFT JOIN sub_queues sq ON sq.id = t.sub_queue_id
     WHERE t.queue_id = ?
       AND q.operator_id = ?
       AND q.status = 'closed'
       AND t.status IN ('completed', 'cancelled')${searchSql}
     ORDER BY COALESCE(t.completed_at, t.cancelled_at, t.created_at) DESC, t.ticket_seq DESC
     LIMIT ?`,
  )
    .bind(...params)
    .all<ArchivedTicketRow>();

  const payload: ArchiveTicketsResponse = {
    queue: rowToArchivedQueue(queueRow),
    tickets: (result.results ?? []).map(rowToArchivedTicket),
  };
  return jsonResponse(payload, 200, request, env);
}

/**
 * POST /api/archive/queues/delete
 * Multi-select permanent delete of strictly owned CLOSED queues (never open/paused queues).
 * Runs atomically in D1 batch() deleting dependent tickets/sub_queues/queue_bans/queues in FK-safe order.
 */
export async function handleDeleteArchivedQueues(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return errorResponse(415, 'Content-Type must be application/json.', request, env);
  }
  const rawText = await request.text();
  if (rawText.length > MAX_DELETE_BODY_BYTES) {
    return errorResponse(413, 'Request body is too large.', request, env);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return errorResponse(400, 'Malformed JSON payload.', request, env);
  }
  const validation = validateArchiveDeleteIds(parsed, ARCHIVE_LIMITS.maxQueueDeleteIds);
  if (!validation.ok) {
    return errorResponse(400, validation.error, request, env);
  }

  const requestedIds = validation.value;
  const chunks = chunkArray(requestedIds, ARCHIVE_LIMITS.sqlInChunkSize);
  const deletableIds: string[] = [];

  for (const chunk of chunks) {
    const placeholders = chunk.map(() => '?').join(', ');
    const ownedRows = await env.DB.prepare(
      `SELECT id, status FROM queues WHERE operator_id = ? AND id IN (${placeholders})`,
    )
      .bind(user.uid, ...chunk)
      .all<{ id: string; status: string }>();

    for (const row of ownedRows.results ?? []) {
      if (row.status !== 'closed') {
        return errorResponse(
          409,
          'Only closed queues can be deleted from Archive.',
          request,
          env,
        );
      }
      deletableIds.push(row.id);
    }
  }

  if (deletableIds.length === 0) {
    const emptyRes: ArchiveDeleteResponse = { deletedCount: 0, deletedIds: [] };
    return jsonResponse(emptyRes, 200, request, env);
  }

  const hasRollups = await hasDailyQueueRollupsTable(env.DB);
  const deleteChunks = chunkArray(deletableIds, ARCHIVE_LIMITS.sqlInChunkSize);
  const statements: D1PreparedStatement[] = [];
  const queueDeleteIndices: number[] = [];

  // FK-safe deletion order inside a single atomic D1 batch().
  for (const chunk of deleteChunks) {
    const placeholders = chunk.map(() => '?').join(', ');
    if (hasRollups) {
      statements.push(
        env.DB.prepare(
          `DELETE FROM daily_queue_rollups
           WHERE queue_id IN (${placeholders})
             AND operator_id = ?
             AND queue_id IN (SELECT id FROM queues WHERE operator_id = ? AND status = 'closed')`,
        ).bind(...chunk, user.uid, user.uid),
      );
    }
    statements.push(
      env.DB.prepare(
        `DELETE FROM tickets
         WHERE queue_id IN (${placeholders})
           AND queue_id IN (SELECT id FROM queues WHERE operator_id = ? AND status = 'closed')`,
      ).bind(...chunk, user.uid),
      env.DB.prepare(
        `DELETE FROM sub_queues
         WHERE queue_id IN (${placeholders})
           AND queue_id IN (SELECT id FROM queues WHERE operator_id = ? AND status = 'closed')`,
      ).bind(...chunk, user.uid),
      env.DB.prepare(
        `DELETE FROM queue_bans
         WHERE queue_id IN (${placeholders})
           AND queue_id IN (SELECT id FROM queues WHERE operator_id = ? AND status = 'closed')`,
      ).bind(...chunk, user.uid),
    );
    queueDeleteIndices.push(statements.length);
    statements.push(
      env.DB.prepare(
        `DELETE FROM queues
         WHERE id IN (${placeholders})
           AND operator_id = ?
           AND status = 'closed'`,
      ).bind(...chunk, user.uid),
    );
  }

  const batchResults = await env.DB.batch(statements);
  let deletedCount = 0;
  for (const idx of queueDeleteIndices) {
    deletedCount += Number(batchResults[idx]?.meta?.changes ?? 0);
  }

  const response: ArchiveDeleteResponse = {
    deletedCount,
    deletedIds: deletableIds,
  };
  return jsonResponse(response, 200, request, env);
}

/**
 * POST /api/archive/tickets/delete
 * Multi-select permanent delete of strictly owned historical tickets (completed / cancelled).
 */
export async function handleDeleteArchivedTickets(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return errorResponse(415, 'Content-Type must be application/json.', request, env);
  }
  const rawText = await request.text();
  if (rawText.length > MAX_DELETE_BODY_BYTES) {
    return errorResponse(413, 'Request body is too large.', request, env);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return errorResponse(400, 'Malformed JSON payload.', request, env);
  }
  const validation = validateArchiveDeleteIds(parsed, ARCHIVE_LIMITS.maxTicketDeleteIds);
  if (!validation.ok) {
    return errorResponse(400, validation.error, request, env);
  }

  const requestedIds = validation.value;
  const chunks = chunkArray(requestedIds, ARCHIVE_LIMITS.sqlInChunkSize);
  const deletableIds: string[] = [];

  for (const chunk of chunks) {
    const placeholders = chunk.map(() => '?').join(', ');
    const ownedRows = await env.DB.prepare(
      `SELECT t.id, t.status
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       WHERE q.operator_id = ? AND t.id IN (${placeholders})`,
    )
      .bind(user.uid, ...chunk)
      .all<{ id: string; status: string }>();

    for (const row of ownedRows.results ?? []) {
      if (row.status !== 'completed' && row.status !== 'cancelled') {
        return errorResponse(
          409,
          'Only completed or cancelled tickets can be deleted from Archive.',
          request,
          env,
        );
      }
      deletableIds.push(row.id);
    }
  }

  if (deletableIds.length === 0) {
    const emptyRes: ArchiveDeleteResponse = { deletedCount: 0, deletedIds: [] };
    return jsonResponse(emptyRes, 200, request, env);
  }

  const deleteChunks = chunkArray(deletableIds, ARCHIVE_LIMITS.sqlInChunkSize);
  const statements = deleteChunks.map((chunk) => {
    const placeholders = chunk.map(() => '?').join(', ');
    return env.DB.prepare(
      `DELETE FROM tickets
       WHERE id IN (${placeholders})
         AND status IN ('completed', 'cancelled')
         AND queue_id IN (SELECT id FROM queues WHERE operator_id = ?)`,
    ).bind(...chunk, user.uid);
  });

  const batchResults = await env.DB.batch(statements);
  let deletedCount = 0;
  for (const res of batchResults) {
    deletedCount += Number(res?.meta?.changes ?? 0);
  }

  const response: ArchiveDeleteResponse = {
    deletedCount,
    deletedIds: deletableIds,
  };
  return jsonResponse(response, 200, request, env);
}

/**
 * Bounded 90-day raw closed-ticket housekeeping helper.
 * Atomically materializes per-(queue_id, day_utc) aggregate deltas into `daily_queue_rollups`
 * and deletes ONLY `completed` or `cancelled` tickets whose terminal timestamp is strictly
 * older than `nowMs - retentionDays * 86_400_000` inside ONE `db.batch()` per chunk.
 * Chunk size is capped <= 90 so D1 parameter count stays safely below D1's 100-param limit.
 * Never touches active tickets, recent tickets, queues, burdens, or catalog records.
 */
export async function pruneExpiredClosedTickets(
  db: D1Database,
  nowMs: number,
  retentionDays: number = ARCHIVE_LIMITS.defaultRetentionDays,
  options: { chunkSize?: number; maxChunks?: number } = {},
): Promise<{ deletedCount: number; cutoffMs: number; chunksExecuted: number }> {
  const safeDays = Math.max(1, Math.floor(retentionDays));
  const chunkSize = Math.min(
    MAX_PRUNE_CHUNK_SIZE,
    Math.max(1, Math.floor(options.chunkSize ?? MAX_PRUNE_CHUNK_SIZE)),
  );
  const maxChunks = Math.min(50, Math.max(1, Math.floor(options.maxChunks ?? 20)));
  const cutoffMs = Math.floor(nowMs) - safeDays * DAY_MS;

  const [hasRollups, hasNoShow] = await Promise.all([
    hasDailyQueueRollupsTable(db),
    hasTicketsNoShowColumn(db),
  ]);
  const noShowSelect = hasNoShow ? 't.no_show_count' : '0 AS no_show_count';

  let deletedCount = 0;
  let chunksExecuted = 0;

  for (let i = 0; i < maxChunks; i += 1) {
    const selected = await db
      .prepare(
        `SELECT t.id, t.queue_id, q.operator_id, t.status, t.order_total, t.order_json,
                t.order_cost_minor, t.costed_sales_minor,
                ${noShowSelect}, t.en_route_at, t.created_at, t.called_at, t.completed_at, t.cancelled_at
         FROM tickets t
         INNER JOIN queues q ON q.id = t.queue_id
         WHERE t.status IN ('completed', 'cancelled')
           AND COALESCE(t.completed_at, t.cancelled_at) IS NOT NULL
           AND COALESCE(t.completed_at, t.cancelled_at) < ?
         ORDER BY t.id ASC
         LIMIT ?`,
      )
      .bind(cutoffMs, chunkSize)
      .all<PruneTicketRow>();

    const rows = selected.results ?? [];
    if (rows.length === 0) {
      break;
    }

    const statements: D1PreparedStatement[] = [];
    if (hasRollups) {
      const legacyOperatorIds = Array.from(
        new Set(
          rows
            .filter((r) => r.status === 'completed' && r.order_cost_minor === null && r.order_json)
            .map((r) => r.operator_id),
        ),
      );
      const legacyCostMapByOperator = new Map<string, Map<string, number | null>>();
      if (legacyOperatorIds.length > 0) {
        const opPlaceholders = legacyOperatorIds.map(() => '?').join(', ');
        const catRows = await db
          .prepare(
            `SELECT operator_id, id, cost_price
             FROM catalog_items
             WHERE operator_id IN (${opPlaceholders})`,
          )
          .bind(...legacyOperatorIds)
          .all<{ operator_id: string; id: string; cost_price: number | null }>();
        for (const c of catRows.results ?? []) {
          let opMap = legacyCostMapByOperator.get(c.operator_id);
          if (!opMap) {
            opMap = new Map<string, number | null>();
            legacyCostMapByOperator.set(c.operator_id, opMap);
          }
          opMap.set(
            c.id,
            c.cost_price !== null && Number.isFinite(c.cost_price)
              ? toMinorUnits(c.cost_price)
              : null,
          );
        }
      }

      const rollupMap = new Map<string, RollupDelta>();
      for (const row of rows) {
        const terminalMs = row.completed_at ?? row.cancelled_at ?? row.created_at;
        const dayUtc = new Date(terminalMs).toISOString().slice(0, 10);
        const key = `${row.queue_id}::${dayUtc}`;
        let delta = rollupMap.get(key);
        if (!delta) {
          delta = {
            queueId: row.queue_id,
            operatorId: row.operator_id,
            dayUtc,
            servedCount: 0,
            cancelledCount: 0,
            noShowCount: 0,
            enRouteCount: 0,
            orderedTicketCount: 0,
            emptyTicketCount: 0,
            totalSalesMinor: 0,
            totalProductCostMinor: 0,
            totalCostedSalesMinor: 0,
            waitSecSum: 0,
            waitSamples: 0,
            serviceSecSum: 0,
            serviceSamples: 0,
          };
          rollupMap.set(key, delta);
        }

        const isCompleted = row.status === 'completed';
        const isCancelled = row.status === 'cancelled';
        const orderTotal = Math.max(0, Math.round(Number(row.order_total ?? 0)));

        if (isCompleted) {
          delta.servedCount += 1;
          if (orderTotal > 0) {
            delta.orderedTicketCount += 1;
            delta.totalSalesMinor += orderTotal;
          } else {
            delta.emptyTicketCount += 1;
          }
          if (row.order_cost_minor !== null) {
            delta.totalProductCostMinor += Math.max(0, Math.round(Number(row.order_cost_minor)));
            delta.totalCostedSalesMinor += Math.max(0, Math.round(Number(row.costed_sales_minor ?? 0)));
          } else if (row.order_json) {
            const lines = parseTicketOrderJson(row.order_json, { includeCost: true });
            const opCostMap =
              legacyCostMapByOperator.get(row.operator_id) ?? new Map<string, number | null>();
            const legacyCost = resolveLegacyOrderCost(lines, opCostMap);
            delta.totalProductCostMinor += legacyCost.orderCostMinor;
            delta.totalCostedSalesMinor += legacyCost.costedSalesMinor;
          }
        } else if (isCancelled) {
          delta.cancelledCount += 1;
        }

        delta.noShowCount += Math.max(0, Math.round(Number(row.no_show_count ?? 0)));
        if (row.en_route_at !== null && row.en_route_at !== undefined) {
          delta.enRouteCount += 1;
        }
        if (row.called_at !== null && row.called_at !== undefined && row.called_at >= row.created_at) {
          delta.waitSecSum += (row.called_at - row.created_at) / 1000;
          delta.waitSamples += 1;
        }
        if (
          isCompleted &&
          row.completed_at !== null &&
          row.completed_at !== undefined &&
          row.called_at !== null &&
          row.called_at !== undefined &&
          row.completed_at >= row.called_at
        ) {
          delta.serviceSecSum += (row.completed_at - row.called_at) / 1000;
          delta.serviceSamples += 1;
        }
      }

      for (const delta of rollupMap.values()) {
        statements.push(
          db
            .prepare(
              `INSERT INTO daily_queue_rollups (
                 queue_id, operator_id, day_utc,
                 served_count, cancelled_count, no_show_count, en_route_count,
                 ordered_ticket_count, empty_ticket_count, total_sales_minor,
                 total_product_cost_minor, total_costed_sales_minor,
                 total_wait_sec, wait_samples, total_service_sec, service_samples
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(queue_id, day_utc) DO UPDATE SET
                 served_count = served_count + excluded.served_count,
                 cancelled_count = cancelled_count + excluded.cancelled_count,
                 no_show_count = no_show_count + excluded.no_show_count,
                 en_route_count = en_route_count + excluded.en_route_count,
                 ordered_ticket_count = ordered_ticket_count + excluded.ordered_ticket_count,
                 empty_ticket_count = empty_ticket_count + excluded.empty_ticket_count,
                 total_sales_minor = total_sales_minor + excluded.total_sales_minor,
                 total_product_cost_minor = total_product_cost_minor + excluded.total_product_cost_minor,
                 total_costed_sales_minor = total_costed_sales_minor + excluded.total_costed_sales_minor,
                 total_wait_sec = total_wait_sec + excluded.total_wait_sec,
                 wait_samples = wait_samples + excluded.wait_samples,
                 total_service_sec = total_service_sec + excluded.total_service_sec,
                 service_samples = service_samples + excluded.service_samples`,
            )
            .bind(
              delta.queueId,
              delta.operatorId,
              delta.dayUtc,
              delta.servedCount,
              delta.cancelledCount,
              delta.noShowCount,
              delta.enRouteCount,
              delta.orderedTicketCount,
              delta.emptyTicketCount,
              delta.totalSalesMinor,
              delta.totalProductCostMinor,
              delta.totalCostedSalesMinor,
              Math.round(delta.waitSecSum),
              delta.waitSamples,
              Math.round(delta.serviceSecSum),
              delta.serviceSamples,
            ),
        );
      }
    }

    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(', ');
    statements.push(
      db
        .prepare(
          `DELETE FROM tickets
           WHERE id IN (${placeholders})
             AND status IN ('completed', 'cancelled')`,
        )
        .bind(...ids),
    );

    const batchResults = await db.batch(statements);
    chunksExecuted += 1;
    const changes = Number(batchResults[batchResults.length - 1]?.meta?.changes ?? 0);
    deletedCount += changes;
    if (rows.length < chunkSize || changes < chunkSize) {
      break;
    }
  }

  return { deletedCount, cutoffMs, chunksExecuted };
}
