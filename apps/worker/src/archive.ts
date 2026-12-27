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
import { parseTicketOrderJson } from './orders.js';
import type { WorkerEnv } from './types.js';

const MAX_DELETE_BODY_BYTES = 16 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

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
       COALESCE(SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END), 0) AS served_count,
       COALESCE(SUM(CASE WHEN t.status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_count,
       COALESCE(COUNT(t.id), 0) AS issued_count,
       COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.order_total ELSE 0 END), 0) AS revenue_total
     FROM queues q
     LEFT JOIN tickets t ON t.queue_id = q.id
     WHERE q.operator_id = ?
       AND q.status = 'closed'${searchSql}
     GROUP BY q.id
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
       COALESCE(SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END), 0) AS served_count,
       COALESCE(SUM(CASE WHEN t.status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_count,
       COALESCE(COUNT(t.id), 0) AS issued_count,
       COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.order_total ELSE 0 END), 0) AS revenue_total
     FROM queues q
     LEFT JOIN tickets t ON t.queue_id = q.id
     WHERE q.id = ? AND q.operator_id = ? AND q.status = 'closed'
     GROUP BY q.id
     LIMIT 1`,
  )
    .bind(queueId, user.uid)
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

  const deleteChunks = chunkArray(deletableIds, ARCHIVE_LIMITS.sqlInChunkSize);
  const statements: D1PreparedStatement[] = [];

  // FK-safe deletion order inside a single atomic D1 batch().
  for (const chunk of deleteChunks) {
    const placeholders = chunk.map(() => '?').join(', ');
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
  // Every 4th statement (index 3, 7, ...) is the DELETE FROM queues statement.
  for (let i = 3; i < batchResults.length; i += 4) {
    deletedCount += Number(batchResults[i]?.meta?.changes ?? 0);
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
 * Deletes ONLY `completed` or `cancelled` tickets whose terminal timestamp is strictly older
 * than `nowMs - retentionDays * 86_400_000`. Never touches active tickets, recent tickets,
 * queues, burdens, or catalog records.
 */
export async function pruneExpiredClosedTickets(
  db: D1Database,
  nowMs: number,
  retentionDays: number = ARCHIVE_LIMITS.defaultRetentionDays,
  options: { chunkSize?: number; maxChunks?: number } = {},
): Promise<{ deletedCount: number; cutoffMs: number; chunksExecuted: number }> {
  const safeDays = Math.max(1, Math.floor(retentionDays));
  const chunkSize = Math.min(1000, Math.max(1, Math.floor(options.chunkSize ?? 500)));
  const maxChunks = Math.min(50, Math.max(1, Math.floor(options.maxChunks ?? 20)));
  const cutoffMs = Math.floor(nowMs) - safeDays * DAY_MS;

  let deletedCount = 0;
  let chunksExecuted = 0;

  for (let i = 0; i < maxChunks; i += 1) {
    const result = await db
      .prepare(
        `DELETE FROM tickets
         WHERE id IN (
           SELECT id FROM tickets
           WHERE status IN ('completed', 'cancelled')
             AND COALESCE(completed_at, cancelled_at) IS NOT NULL
             AND COALESCE(completed_at, cancelled_at) < ?
           LIMIT ?
         )`,
      )
      .bind(cutoffMs, chunkSize)
      .run();

    chunksExecuted += 1;
    const changes = Number(result?.meta?.changes ?? 0);
    deletedCount += changes;
    if (changes < chunkSize) {
      break;
    }
  }

  return { deletedCount, cutoffMs, chunksExecuted };
}
