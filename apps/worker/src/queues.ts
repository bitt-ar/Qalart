import {
  INPUT_LIMITS,
  QUEUE_CODE_ALPHABET,
  QUEUE_CODE_LENGTH,
  STREAM_TOKEN_TTL_MS,
  TICKET_TOKEN_TTL_MS,
  constantTimeEqual,
  formatTicketCode,
  normalizeQueueCode,
  sanitizeText,
  signToken,
  validateCreateQueueInput,
  validateGuestJoinInput,
  validateQueueUpdateInput,
  verifyToken,
  type GuestTicketStateResponse,
  type LocaleCode,
  type MainQueue,
  type PublicQueue,
  type PublicTicket,
  type QueueStateResponse,
  type QueueStatus,
  type StreamTokenPayload,
  type StreamTokenResponse,
  type Ticket,
  type TicketMutationResponse,
  type TicketStatus,
  type TicketTokenPayload,
} from '@qalart/shared';
import type { VerifiedFirebaseUser } from './auth.js';
import { scheduleDispatch, type QueueDeltaDispatcher } from './dispatch.js';
import { errorResponse, isJsonContentType, jsonResponse } from './http.js';
import type { PublicQueueRow, QueueRow, TicketRow, WorkerEnv } from './types.js';

export interface QueueHandlerContext {
  ctx?: Pick<ExecutionContext, 'waitUntil'>;
  dispatch: QueueDeltaDispatcher;
}

const MAX_BODY_BYTES = 16 * 1024;
export const MAX_ACTIVE_TICKETS_PER_QUEUE = 1000;
const TERMINAL_HISTORY_LIMIT = 50;
const textEncoder = new TextEncoder();

function rowToQueue(row: QueueRow): MainQueue {
  const queue: MainQueue = {
    id: row.id,
    operatorId: row.operator_id,
    teamId: row.team_id,
    name: row.name,
    code: row.code,
    inviteToken: row.invite_token,
    status: row.status as QueueStatus,
    capacity: row.capacity,
    version: row.version,
    nextTicketSeq: row.next_ticket_seq,
    nowServingSeq: row.now_serving_seq,
    createdAtMs: row.created_at,
    closedAtMs: row.closed_at,
  };
  if (typeof row.waiting_count === 'number') {
    queue.waitingCount = row.waiting_count;
  }
  if (typeof row.serving_count === 'number') {
    queue.servingCount = row.serving_count;
  }
  return queue;
}

function rowToPublicQueue(row: PublicQueueRow): PublicQueue {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    status: row.status as QueueStatus,
    capacity: row.capacity,
    version: row.version,
    nowServingSeq: row.now_serving_seq,
    createdAtMs: row.created_at,
  };
}

function rowToTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    queueId: row.queue_id,
    subQueueId: row.sub_queue_id,
    ticketSeq: row.ticket_seq,
    eventSeq: row.event_seq,
    code: row.code,
    status: row.status as TicketStatus,
    guestDeviceId: row.guest_device_id,
    guestName: row.guest_name,
    locale: row.locale as LocaleCode,
    alarmMode: row.alarm_mode === 1,
    calledByIdentity: row.called_by_identity,
    orderTotalMinor: row.order_total,
    sortOrder: row.sort_order,
    createdAtMs: row.created_at,
    calledAtMs: row.called_at,
    enRouteAtMs: row.en_route_at,
    completedAtMs: row.completed_at,
    cancelledAtMs: row.cancelled_at,
  };
}

function rowToPublicTicket(row: TicketRow): PublicTicket {
  return {
    id: row.id,
    queueId: row.queue_id,
    subQueueId: row.sub_queue_id,
    ticketSeq: row.ticket_seq,
    eventSeq: row.event_seq,
    code: row.code,
    status: row.status as TicketStatus,
    guestName: row.guest_name,
    locale: row.locale as LocaleCode,
    calledByIdentity: row.called_by_identity,
    sortOrder: row.sort_order,
    createdAtMs: row.created_at,
    calledAtMs: row.called_at,
    enRouteAtMs: row.en_route_at,
    completedAtMs: row.completed_at,
    cancelledAtMs: row.cancelled_at,
  };
}

function generateQueueCode(): string {
  const bytes = new Uint8Array(QUEUE_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < QUEUE_CODE_LENGTH; i += 1) {
    out += QUEUE_CODE_ALPHABET[bytes[i]! % QUEUE_CODE_ALPHABET.length]!;
  }
  return out;
}

function generateInviteToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return `inv_${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

async function readJsonBody(
  request: Request,
  env: WorkerEnv,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  if (!isJsonContentType(request)) {
    return {
      ok: false,
      response: errorResponse(415, 'Content-Type must be application/json.', request, env),
    };
  }
  const text = await request.text();
  if (textEncoder.encode(text).byteLength > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: errorResponse(413, 'Request body is too large.', request, env),
    };
  }
  if (text.trim().length === 0) {
    return { ok: true, value: {} };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      response: errorResponse(400, 'Malformed JSON payload.', request, env),
    };
  }
}

async function readOptionalJsonObject(
  request: Request,
): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text || text.trim().length === 0 || textEncoder.encode(text).byteLength > MAX_BODY_BYTES) {
    return {};
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore malformed optional action body.
  }
  return {};
}

async function mintTicketToken(
  env: WorkerEnv,
  ticketId: string,
  queueId: string,
  guestDeviceId: string,
  nowMs = Date.now(),
): Promise<string> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    throw new Error('HMAC_SECRET is not configured.');
  }
  const payload: TicketTokenPayload = {
    typ: 'ticket',
    ticketId,
    queueId,
    guestDeviceId,
    iat: nowMs,
    exp: nowMs + TICKET_TOKEN_TTL_MS,
  };
  return signToken(payload, env.HMAC_SECRET);
}

async function verifyGuestTicketToken(
  request: Request,
  env: WorkerEnv,
  expectedTicketId: string,
): Promise<
  | { ok: true; payload: TicketTokenPayload }
  | { ok: false; response: Response }
> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    return {
      ok: false,
      response: errorResponse(500, 'Server token signing is not configured.', request, env),
    };
  }
  const auth = request.headers.get('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) {
    return {
      ok: false,
      response: errorResponse(401, 'Missing ticket token.', request, env),
    };
  }
  const rawToken = auth.slice('Bearer '.length).trim();
  const result = await verifyToken<TicketTokenPayload>(rawToken, {
    primary: env.HMAC_SECRET,
    previous: env.HMAC_SECRET_PREV,
  });
  if (!result.ok) {
    const status = result.reason === 'not_configured' ? 500 : 401;
    return {
      ok: false,
      response: errorResponse(status, `Invalid ticket token: ${result.reason}.`, request, env),
    };
  }
  if (result.payload.typ !== 'ticket' || typeof result.payload.ticketId !== 'string') {
    return {
      ok: false,
      response: errorResponse(401, 'Invalid ticket token payload.', request, env),
    };
  }
  if (result.payload.ticketId !== expectedTicketId) {
    return {
      ok: false,
      response: errorResponse(403, 'Ticket token does not match this ticket.', request, env),
    };
  }
  return { ok: true, payload: result.payload };
}

async function isDeviceBanned(
  db: D1Database,
  queueId: string,
  guestDeviceId: string,
): Promise<boolean> {
  const ban = await db
    .prepare(
      'SELECT 1 AS banned FROM queue_bans WHERE queue_id = ? AND guest_device_id = ? LIMIT 1',
    )
    .bind(queueId, guestDeviceId)
    .first<{ banned: number }>();
  return Boolean(ban);
}

async function computeAheadCount(
  db: D1Database,
  queueId: string,
  ticket: TicketRow,
): Promise<number> {
  if (
    ticket.status !== 'waiting' &&
    ticket.status !== 'called' &&
    ticket.status !== 'en_route'
  ) {
    return 0;
  }
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM tickets
       WHERE queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND sort_order < ?`,
    )
    .bind(queueId, ticket.sort_order)
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

async function loadOwnedQueue(
  db: D1Database,
  queueId: string,
  operatorId: string,
): Promise<QueueRow | null> {
  return db
    .prepare('SELECT * FROM queues WHERE id = ? AND operator_id = ? LIMIT 1')
    .bind(queueId, operatorId)
    .first<QueueRow>();
}

async function loadPublicQueueById(
  db: D1Database,
  queueId: string,
): Promise<PublicQueueRow | null> {
  return db
    .prepare('SELECT * FROM v_public_queues WHERE id = ? LIMIT 1')
    .bind(queueId)
    .first<PublicQueueRow>();
}

async function buildGuestStateResponse(
  db: D1Database,
  env: WorkerEnv,
  ticketRow: TicketRow,
  reopened = false,
): Promise<GuestTicketStateResponse> {
  const [publicQueue, aheadCount, ticketToken] = await Promise.all([
    loadPublicQueueById(db, ticketRow.queue_id),
    computeAheadCount(db, ticketRow.queue_id, ticketRow),
    mintTicketToken(env, ticketRow.id, ticketRow.queue_id, ticketRow.guest_device_id),
  ]);
  if (!publicQueue) {
    throw new Error('Queue not found for ticket.');
  }
  return {
    ticket: rowToPublicTicket(ticketRow),
    queue: rowToPublicQueue(publicQueue),
    aheadCount,
    ticketToken,
    reopened,
  };
}

// ---------------------------------------------------------------------------
// Operator Main Queue endpoints
// ---------------------------------------------------------------------------

export async function handleCreateQueue(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const validated = validateCreateQueueInput(body.value);
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  const nowMs = Date.now();
  const id = `q_${crypto.randomUUID().replace(/-/g, '')}`;
  const inviteToken = generateInviteToken();

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateQueueCode();
    try {
      await env.DB.prepare(
        `INSERT INTO queues (
          id, operator_id, team_id, name, code, invite_token,
          status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at
        ) VALUES (?, ?, NULL, ?, ?, ?, 'open', ?, 1, 0, 0, ?, NULL)`,
      )
        .bind(id, user.uid, validated.value.name, code, inviteToken, validated.value.capacity ?? null, nowMs)
        .run();

      const created = await loadOwnedQueue(env.DB, id, user.uid);
      if (!created) {
        return errorResponse(500, 'Failed to read created queue.', request, env);
      }
      return jsonResponse(rowToQueue(created), 201, request, env);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE') && msg.includes('code')) {
        continue;
      }
      return errorResponse(500, 'Failed to create queue.', request, env);
    }
  }

  return errorResponse(500, 'Could not allocate unique queue code.', request, env);
}

export async function handleListQueues(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT q.*,
       (SELECT COUNT(*) FROM tickets t WHERE t.queue_id = q.id AND t.status = 'waiting') AS waiting_count,
       (SELECT COUNT(*) FROM tickets t WHERE t.queue_id = q.id AND t.status IN ('called', 'en_route')) AS serving_count
     FROM queues q
     WHERE q.operator_id = ? AND q.status IN ('open', 'paused')
     ORDER BY q.created_at DESC`,
  )
    .bind(user.uid)
    .all<QueueRow>();

  const queues = (result.results ?? []).map(rowToQueue);
  return jsonResponse({ queues }, 200, request, env);
}

export async function handleGetQueueState(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
): Promise<Response> {
  const queue = await loadOwnedQueue(env.DB, queueId, user.uid);
  if (!queue) {
    return errorResponse(404, 'Queue not found.', request, env);
  }

  const [activeRes, recentTerminalRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT * FROM tickets
       WHERE queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
       ORDER BY
         CASE status WHEN 'called' THEN 0 WHEN 'en_route' THEN 0 ELSE 1 END ASC,
         sort_order ASC,
         created_at ASC`,
    ).bind(queueId),
    env.DB.prepare(
      `SELECT * FROM tickets
       WHERE queue_id = ?
         AND status IN ('completed', 'cancelled')
       ORDER BY COALESCE(completed_at, cancelled_at, created_at) DESC, sort_order DESC
       LIMIT ?`,
    ).bind(queueId, TERMINAL_HISTORY_LIMIT),
  ]);

  const activeTickets = ((activeRes?.results ?? []) as TicketRow[]).map(rowToTicket);
  const terminalTickets = ((recentTerminalRes?.results ?? []) as TicketRow[]).map(rowToTicket);
  const tickets = [...activeTickets, ...terminalTickets];
  const waitingCount = activeTickets.filter((t) => t.status === 'waiting').length;
  const servingCount = activeTickets.filter(
    (t) => t.status === 'called' || t.status === 'en_route',
  ).length;

  const response: QueueStateResponse = {
    queue: { ...rowToQueue(queue), waitingCount, servingCount },
    tickets,
    waitingCount,
    servingCount,
  };
  return jsonResponse(response, 200, request, env);
}

export async function handleMintStreamToken(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
): Promise<Response> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    return errorResponse(500, 'Server token signing is not configured.', request, env);
  }
  const queue = await loadOwnedQueue(env.DB, queueId, user.uid);
  if (!queue) {
    return errorResponse(404, 'Queue not found.', request, env);
  }
  const nowMs = Date.now();
  const expiresAtMs = nowMs + STREAM_TOKEN_TTL_MS;
  const payload: StreamTokenPayload = {
    typ: 'stream',
    scope: 'stream',
    queueId: queue.id,
    operatorId: user.uid,
    iat: nowMs,
    exp: expiresAtMs,
  };
  const streamToken = await signToken(payload, env.HMAC_SECRET);
  const response: StreamTokenResponse = {
    streamToken,
    expiresAtMs,
    queueId: queue.id,
  };
  return jsonResponse(response, 200, request, env);
}

export async function handleUpdateQueue(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const validated = validateQueueUpdateInput(body.value);
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  const existing = await loadOwnedQueue(env.DB, queueId, user.uid);
  if (!existing) {
    return errorResponse(404, 'Queue not found.', request, env);
  }
  if (existing.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }

  const patch = validated.value;
  const sets: string[] = ['version = version + 1'];
  const params: Array<string | number | null> = [];

  if (patch.name !== undefined) {
    sets.push('name = ?');
    params.push(patch.name);
  }
  if (patch.capacity !== undefined) {
    sets.push('capacity = ?');
    params.push(patch.capacity);
  }
  if (patch.status !== undefined) {
    sets.push('status = ?');
    params.push(patch.status);
    if (patch.status === 'closed') {
      sets.push('closed_at = ?');
      params.push(Date.now());
    } else {
      sets.push('closed_at = NULL');
    }
  }

  params.push(queueId, user.uid);

  const statements: D1PreparedStatement[] = [];
  if (patch.status === 'closed') {
    const nowMs = Date.now();
    statements.push(
      env.DB.prepare(
        `UPDATE tickets
         SET status = 'cancelled', event_seq = event_seq + 1, cancelled_at = ?
         WHERE queue_id = ?
           AND status IN ('waiting', 'called', 'en_route')
           AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')`,
      ).bind(nowMs, queueId),
    );
  }
  statements.push(
    env.DB.prepare(
      `UPDATE queues SET ${sets.join(', ')} WHERE id = ? AND operator_id = ? AND status != 'closed'`,
    ).bind(...params),
  );

  const batchResults = await env.DB.batch(statements);
  if ((batchResults[statements.length - 1]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }

  const updated = await loadOwnedQueue(env.DB, queueId, user.uid);
  if (!updated) {
    return errorResponse(500, 'Failed to read updated queue.', request, env);
  }
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: patch.status === 'closed' ? 'queue_closed' : 'queue_updated',
      queueId: updated.id,
      version: updated.version,
    });
  }
  return jsonResponse(rowToQueue(updated), 200, request, env);
}

export async function handleRotateInvite(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const existing = await loadOwnedQueue(env.DB, queueId, user.uid);
  if (!existing) {
    return errorResponse(404, 'Queue not found.', request, env);
  }

  const nextInviteToken = generateInviteToken();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE queues
       SET invite_token = ?, version = version + 1
       WHERE id = ? AND operator_id = ?`,
    ).bind(nextInviteToken, queueId, user.uid),
  ]);

  const updated = await loadOwnedQueue(env.DB, queueId, user.uid);
  if (!updated) {
    return errorResponse(500, 'Failed to read updated queue.', request, env);
  }
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'queue_updated',
      queueId: updated.id,
      version: updated.version,
    });
  }
  return jsonResponse(rowToQueue(updated), 200, request, env);
}

// ---------------------------------------------------------------------------
// Operator Ticket actions (atomic batch() with queues.version bump)
// ---------------------------------------------------------------------------

async function loadQueueAndTicket(
  db: D1Database,
  queueId: string,
  ticketId: string,
  operatorId: string,
): Promise<{ queue: QueueRow; ticket: TicketRow } | null> {
  const queue = await loadOwnedQueue(db, queueId, operatorId);
  if (!queue) return null;
  const ticket = await db
    .prepare('SELECT * FROM tickets WHERE id = ? AND queue_id = ? LIMIT 1')
    .bind(ticketId, queueId)
    .first<TicketRow>();
  if (!ticket) return null;
  return { queue, ticket };
}

export async function handleCallTicket(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!found) {
    return errorResponse(404, 'Queue or ticket not found.', request, env);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Cannot call a closed ticket.', request, env);
  }

  const payload = await readOptionalJsonObject(request);
  const callerIdentityRaw =
    typeof payload.callerIdentity === 'string'
      ? sanitizeText(payload.callerIdentity, INPUT_LIMITS.callerIdentity)
      : '';
  const callerIdentity = callerIdentityRaw.length > 0 ? callerIdentityRaw : null;
  const nowMs = Date.now();

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'called', event_seq = event_seq + 1, called_at = ?, called_by_identity = ?
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')`,
    ).bind(nowMs, callerIdentity, ticketId, queueId),
    env.DB.prepare(
      `UPDATE queues
       SET now_serving_seq = ?, version = version + 1
       WHERE id = ? AND operator_id = ? AND changes() > 0`,
    ).bind(found.ticket.ticket_seq, queueId, user.uid),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed) {
    return errorResponse(500, 'Failed to read updated ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: rowToTicket(refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_called',
      queueId: refreshed.queue.id,
      ticketId: refreshed.ticket.id,
      version: refreshed.queue.version,
      eventSeq: refreshed.ticket.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}

export async function handleCompleteTicket(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!found) {
    return errorResponse(404, 'Queue or ticket not found.', request, env);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Ticket is already closed.', request, env);
  }

  const nowMs = Date.now();
  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'completed', event_seq = event_seq + 1, completed_at = ?
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')`,
    ).bind(nowMs, ticketId, queueId),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND operator_id = ? AND changes() > 0`,
    ).bind(queueId, user.uid),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed) {
    return errorResponse(500, 'Failed to read completed ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: rowToTicket(refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_completed',
      queueId: refreshed.queue.id,
      ticketId: refreshed.ticket.id,
      version: refreshed.queue.version,
      eventSeq: refreshed.ticket.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}

export async function handleMoveTicketToBack(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!found) {
    return errorResponse(404, 'Queue or ticket not found.', request, env);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Cannot move a closed ticket to back.', request, env);
  }

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'waiting',
           called_at = NULL,
           en_route_at = NULL,
           called_by_identity = NULL,
           event_seq = event_seq + 1,
           sort_order = COALESCE((SELECT MAX(sort_order) FROM tickets WHERE queue_id = ?), 0) + 1
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')`,
    ).bind(queueId, ticketId, queueId),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND operator_id = ? AND changes() > 0`,
    ).bind(queueId, user.uid),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed) {
    return errorResponse(500, 'Failed to read updated ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: rowToTicket(refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_moved_to_back',
      queueId: refreshed.queue.id,
      ticketId: refreshed.ticket.id,
      version: refreshed.queue.version,
      eventSeq: refreshed.ticket.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}

export async function handleBanTicketDevice(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!found) {
    return errorResponse(404, 'Queue or ticket not found.', request, env);
  }

  const payload = await readOptionalJsonObject(request);
  const reason =
    typeof payload.reason === 'string'
      ? sanitizeText(payload.reason, INPUT_LIMITS.banReason)
      : '';
  const nowMs = Date.now();

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'cancelled', event_seq = event_seq + 1, cancelled_at = ?
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')`,
    ).bind(nowMs, ticketId, queueId),
    env.DB.prepare(
      `INSERT OR REPLACE INTO queue_bans (queue_id, guest_device_id, reason, created_at)
       VALUES (?, ?, ?, ?)`,
    ).bind(queueId, found.ticket.guest_device_id, reason, nowMs),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND operator_id = ?`,
    ).bind(queueId, user.uid),
  ]);

  const refreshed = await loadQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed) {
    return errorResponse(500, 'Failed to read banned ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: rowToTicket(refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_banned',
      queueId: refreshed.queue.id,
      ticketId: refreshed.ticket.id,
      version: refreshed.queue.version,
      eventSeq: refreshed.ticket.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}

// ---------------------------------------------------------------------------
// Public & Guest endpoints (zero account required)
// ---------------------------------------------------------------------------

export async function handlePublicQueueLookup(
  request: Request,
  env: WorkerEnv,
  url: URL,
): Promise<Response> {
  const code = normalizeQueueCode(url.searchParams.get('code'));
  if (!code) {
    return errorResponse(400, 'code must be 6 alphanumeric characters.', request, env);
  }

  const row = await env.DB.prepare(
    'SELECT * FROM v_public_queues WHERE code = ? LIMIT 1',
  )
    .bind(code)
    .first<PublicQueueRow>();

  if (!row) {
    return errorResponse(404, 'Queue not found.', request, env);
  }

  return jsonResponse({ queue: rowToPublicQueue(row) }, 200, request, env);
}

export async function handleGuestJoinQueue(
  request: Request,
  env: WorkerEnv,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    return errorResponse(500, 'Server token signing is not configured.', request, env);
  }

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const validated = validateGuestJoinInput(body.value);
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }
  const { code, guestDeviceId, guestName, inviteToken, locale } = validated.value;

  const queue = await env.DB.prepare('SELECT * FROM queues WHERE code = ? LIMIT 1')
    .bind(code)
    .first<QueueRow>();
  if (!queue) {
    return errorResponse(404, 'Queue not found.', request, env);
  }

  // Check ordering (F5): closed -> banned -> existingActive reopen -> paused -> inviteToken -> atomic insert.
  if (queue.status === 'closed') {
    return errorResponse(409, 'This queue is closed.', request, env);
  }

  if (await isDeviceBanned(env.DB, queue.id, guestDeviceId)) {
    return errorResponse(403, 'This device is banned from this queue.', request, env);
  }

  // Idempotent reopen of existing active ticket (works even if queue is paused or invite_token was rotated).
  const existingActive = await env.DB.prepare(
    `SELECT * FROM tickets
     WHERE queue_id = ?
       AND guest_device_id = ?
       AND status IN ('waiting', 'called', 'en_route')
     LIMIT 1`,
  )
    .bind(queue.id, guestDeviceId)
    .first<TicketRow>();

  if (existingActive) {
    const payload = await buildGuestStateResponse(env.DB, env, existingActive, true);
    return jsonResponse(payload, 200, request, env);
  }

  if (queue.status === 'paused') {
    return errorResponse(409, 'This queue is currently paused.', request, env);
  }

  if (inviteToken !== undefined) {
    const provided = textEncoder.encode(inviteToken);
    const expected = textEncoder.encode(queue.invite_token);
    if (!constantTimeEqual(provided, expected)) {
      return errorResponse(403, 'Invalid or rotated invite token.', request, env);
    }
  }

  const nowMs = Date.now();
  const ticketId = `tk_${crypto.randomUUID().replace(/-/g, '')}`;
  const safeName = guestName ?? '';
  const safeLocale: LocaleCode = locale ?? 'en';

  try {
    // Atomically bump next_ticket_seq + version AND insert ticket guarded by open status, ban table, and capacity ceiling.
    const batchResults = await env.DB.batch([
      env.DB.prepare(
        `UPDATE queues
         SET next_ticket_seq = next_ticket_seq + 1,
             version = version + 1
         WHERE id = ?
           AND status = 'open'
           AND NOT EXISTS (
             SELECT 1 FROM queue_bans b
             WHERE b.queue_id = queues.id AND b.guest_device_id = ?
           )
           AND (
             SELECT COUNT(*) FROM tickets
             WHERE queue_id = queues.id AND status IN ('waiting', 'called', 'en_route')
           ) < COALESCE(capacity, ?)`,
      ).bind(queue.id, guestDeviceId, MAX_ACTIVE_TICKETS_PER_QUEUE),
      env.DB.prepare(
        `INSERT INTO tickets (
           id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
           guest_device_id, guest_name, locale, fcm_token, alarm_mode,
           called_by_identity, order_json, pending_change_json, order_total,
           created_at, called_at, en_route_at, completed_at, cancelled_at, sort_order
         )
         SELECT
           ?, q.id, NULL, q.next_ticket_seq, 1,
           '#' || CASE
             WHEN q.next_ticket_seq < 10 THEN '00' || q.next_ticket_seq
             WHEN q.next_ticket_seq < 100 THEN '0' || q.next_ticket_seq
             ELSE CAST(q.next_ticket_seq AS TEXT)
           END,
           'waiting', ?, ?, ?, NULL, 0, NULL, NULL, NULL, 0,
           ?, NULL, NULL, NULL, NULL,
           COALESCE((SELECT MAX(sort_order) FROM tickets WHERE queue_id = q.id), 0) + 1
         FROM queues q
         WHERE q.id = ?
           AND q.status = 'open'
           AND NOT EXISTS (
             SELECT 1 FROM queue_bans b
             WHERE b.queue_id = q.id AND b.guest_device_id = ?
           )
           AND (
             SELECT COUNT(*) FROM tickets
             WHERE queue_id = q.id AND status IN ('waiting', 'called', 'en_route')
           ) < COALESCE(q.capacity, ?)`,
      ).bind(
        ticketId,
        guestDeviceId,
        safeName,
        safeLocale,
        nowMs,
        queue.id,
        guestDeviceId,
        MAX_ACTIVE_TICKETS_PER_QUEUE,
      ),
    ]);

    const insertedChanges = batchResults[1]?.meta?.changes ?? 0;
    if (insertedChanges === 0) {
      // Check ban first, then queue status, then capacity.
      if (await isDeviceBanned(env.DB, queue.id, guestDeviceId)) {
        return errorResponse(403, 'This device is banned from this queue.', request, env);
      }
      const current = await loadPublicQueueById(env.DB, queue.id);
      if (!current || current.status !== 'open') {
        return errorResponse(409, 'This queue is not accepting new tickets.', request, env);
      }
      return errorResponse(409, 'This queue has reached capacity.', request, env);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('UNIQUE')) {
      // Concurrent double-join by same device: reopen the winning ticket cleanly.
      const winner = await env.DB.prepare(
        `SELECT * FROM tickets
         WHERE queue_id = ?
           AND guest_device_id = ?
           AND status IN ('waiting', 'called', 'en_route')
         LIMIT 1`,
      )
        .bind(queue.id, guestDeviceId)
        .first<TicketRow>();
      if (winner) {
        const payload = await buildGuestStateResponse(env.DB, env, winner, true);
        return jsonResponse(payload, 200, request, env);
      }
    }
    return errorResponse(500, 'Failed to join queue.', request, env);
  }

  const inserted = await env.DB.prepare('SELECT * FROM tickets WHERE id = ? LIMIT 1')
    .bind(ticketId)
    .first<TicketRow>();
  if (!inserted) {
    return errorResponse(500, 'Failed to load created ticket.', request, env);
  }

  // Ensure canonical display code formatting matches shared helper.
  if (inserted.code !== formatTicketCode(inserted.ticket_seq)) {
    inserted.code = formatTicketCode(inserted.ticket_seq);
  }
  const response = await buildGuestStateResponse(env.DB, env, inserted, false);
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_joined',
      queueId: inserted.queue_id,
      ticketId: inserted.id,
      version: response.queue.version,
      eventSeq: inserted.event_seq,
    });
  }
  return jsonResponse(response, 201, request, env);
}

export async function handleGuestGetTicketState(
  request: Request,
  env: WorkerEnv,
  ticketId: string,
): Promise<Response> {
  const verified = await verifyGuestTicketToken(request, env, ticketId);
  if (!verified.ok) return verified.response;

  if (await isDeviceBanned(env.DB, verified.payload.queueId, verified.payload.guestDeviceId)) {
    return errorResponse(403, 'This device is banned from this queue.', request, env);
  }

  const ticket = await env.DB.prepare(
    'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
  )
    .bind(ticketId, verified.payload.queueId, verified.payload.guestDeviceId)
    .first<TicketRow>();

  if (!ticket) {
    return errorResponse(404, 'Ticket not found.', request, env);
  }

  const response = await buildGuestStateResponse(env.DB, env, ticket, false);
  return jsonResponse(response, 200, request, env);
}

export async function handleGuestCancelTicket(
  request: Request,
  env: WorkerEnv,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const verified = await verifyGuestTicketToken(request, env, ticketId);
  if (!verified.ok) return verified.response;

  if (await isDeviceBanned(env.DB, verified.payload.queueId, verified.payload.guestDeviceId)) {
    return errorResponse(403, 'This device is banned from this queue.', request, env);
  }

  const ticket = await env.DB.prepare(
    'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
  )
    .bind(ticketId, verified.payload.queueId, verified.payload.guestDeviceId)
    .first<TicketRow>();

  if (!ticket) {
    return errorResponse(404, 'Ticket not found.', request, env);
  }

  const nowMs = Date.now();
  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'cancelled', event_seq = event_seq + 1, cancelled_at = ?
       WHERE id = ? AND queue_id = ? AND guest_device_id = ?
         AND status IN ('waiting', 'called', 'en_route')`,
    ).bind(nowMs, ticket.id, ticket.queue_id, verified.payload.guestDeviceId),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(ticket.queue_id),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const updated = await env.DB.prepare('SELECT * FROM tickets WHERE id = ? LIMIT 1')
    .bind(ticket.id)
    .first<TicketRow>();
  if (!updated) {
    return errorResponse(500, 'Failed to read cancelled ticket.', request, env);
  }

  const response = await buildGuestStateResponse(env.DB, env, updated, false);
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_cancelled',
      queueId: updated.queue_id,
      ticketId: updated.id,
      version: response.queue.version,
      eventSeq: updated.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}
