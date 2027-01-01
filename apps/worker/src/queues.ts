import {
  DEFAULT_TEAM_MEMBER_PERMISSIONS,
  DEVICE_ID_RE,
  INPUT_LIMITS,
  QUEUE_CODE_ALPHABET,
  QUEUE_CODE_LENGTH,
  STREAM_TOKEN_TTL_MS,
  SUPPORTED_LOCALES,
  TEAM_PERMISSION_DENIED_CODE,
  TICKET_TOKEN_TTL_MS,
  UNDO_SUB_QUEUE_TOKEN_TTL_MS,
  WALK_IN_DEVICE_PREFIX,
  constantTimeEqual,
  formatTicketCode,
  isWalkInDeviceId,
  normalizeQueueCode,
  sanitizeText,
  signToken,
  validateAlertPrefsInput,
  validateCreateQueueInput,
  validateCreateSubQueueInput,
  validateFcmToken,
  validateGuestJoinInput,
  validateOperatorDeviceInput,
  validateQueueUpdateInput,
  validateSwitchSubQueueInput,
  validateUpdateSubQueueInput,
  validateWalkInTicketInput,
  verifyToken,
  type CurrencyCode,
  type DeleteSubQueueResponse,
  type GuestTicketStateResponse,
  type LocaleCode,
  type MainQueue,
  type OperatorDevice,
  type OrderItemInput,
  type PublicQueue,
  type PublicQueueLookupResponse,
  type PublicStore,
  type PublicSubQueue,
  type PublicTicket,
  type QueueBanRecord,
  type QueueBansResponse,
  type QueueMode,
  type QueueStateResponse,
  type QueueStatus,
  type Store,
  type StoreSpecialty,
  type StreamTokenPayload,
  type StreamTokenResponse,
  type SubQueue,
  type SubQueueAvailability,
  type TeamMemberPermissions,
  type TeamPermission,
  type Ticket,
  type TicketMutationResponse,
  type TicketStatus,
  type TicketTokenPayload,
  type UnbanDeviceResponse,
  type UndoSubQueueTokenPayload,
} from '@qalart/shared';
import type { VerifiedFirebaseUser } from './auth.js';
import { scheduleDispatch, type QueueDeltaDispatcher } from './dispatch.js';
import { scheduleFcmNotification, type FcmDispatcher } from './fcm.js';
import { createGuestDeviceMasker, maskGuestDeviceId } from './guest-device.js';
import { errorResponse, isJsonContentType, jsonResponse } from './http.js';
import {
  hasCatalogItemsTable,
  parsePendingChangeJson,
  parseTicketOrderJson,
  resolveAuthoritativeOrder,
} from './orders.js';
import {
  deleteWebPushSubscriptionsStmt,
  hasWebPushSubscriptionsTable,
  parseWebPushSubscriptionInput,
  scheduleWebPushToTicket,
  type WebPushDispatcher,
} from './web-push.js';
import type {
  OperatorDeviceRow,
  PublicQueueRow,
  PublicStoreRow,
  PublicSubQueueRow,
  QueueBanRow,
  QueueRow,
  SubQueueRow,
  TeamMemberRow,
  TicketRow,
  WorkerEnv,
} from './types.js';

export interface QueueHandlerContext {
  ctx?: Pick<ExecutionContext, 'waitUntil'>;
  dispatch: QueueDeltaDispatcher;
  fcm?: FcmDispatcher;
  webPush?: WebPushDispatcher;
}

const MAX_BODY_BYTES = 16 * 1024;
export const MAX_ACTIVE_TICKETS_PER_QUEUE = 1000;
const TERMINAL_HISTORY_LIMIT = 50;
const textEncoder = new TextEncoder();

export const TEAM_PERMISSION_COLUMNS: Record<TeamPermission, string> = {
  editOrders: 'can_edit_orders',
  removeGuests: 'can_remove_guests',
  manageQueue: 'can_manage_queue',
  manageSubQueues: 'can_manage_sub_queues',
  addGuests: 'can_add_guests',
};

export function teamMemberPermissionsFromRow(
  row: Pick<
    TeamMemberRow,
    | 'role'
    | 'can_edit_orders'
    | 'can_remove_guests'
    | 'can_manage_queue'
    | 'can_manage_sub_queues'
    | 'can_add_guests'
  >,
): TeamMemberPermissions {
  if (row.role === 'owner') {
    return { editOrders: true, removeGuests: true, manageQueue: true, manageSubQueues: true, addGuests: true };
  }
  const permissions = { ...DEFAULT_TEAM_MEMBER_PERMISSIONS };
  for (const permission of Object.keys(TEAM_PERMISSION_COLUMNS) as TeamPermission[]) {
    const column = TEAM_PERMISSION_COLUMNS[permission] as
      | 'can_edit_orders'
      | 'can_remove_guests'
      | 'can_manage_queue'
      | 'can_manage_sub_queues'
      | 'can_add_guests';
    const raw = row[column];
    if (typeof raw === 'number') permissions[permission] = raw === 1;
  }
  return permissions;
}

export function memberHasPermission(member: TeamMemberRow, permission: TeamPermission): boolean {
  return teamMemberPermissionsFromRow(member)[permission];
}

/** SQL guard bound to the caller uid; column names come only from TEAM_PERMISSION_COLUMNS. */
export function teamGuardSql(
  alias: string,
  options: { permission?: TeamPermission; ownerOnly?: boolean } = {},
): string {
  let sql = `EXISTS (SELECT 1 FROM team_members tm WHERE tm.team_id = ${alias}.team_id AND tm.member_uid = ?`;
  if (options.ownerOnly) {
    sql += ` AND tm.role = 'owner'`;
  } else if (options.permission) {
    sql += ` AND (tm.role = 'owner' OR tm.${TEAM_PERMISSION_COLUMNS[options.permission]} = 1)`;
  }
  return `${sql})`;
}

function teamGuardClause(
  alias: string,
  options: { permission?: TeamPermission; ownerOnly?: boolean } = {},
): string {
  return ` AND ${teamGuardSql(alias, options)}`;
}

export function rowToQueue(row: QueueRow): MainQueue {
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
  const pub: PublicQueue = {
    id: row.id,
    name: row.name,
    code: row.code,
    status: row.status as QueueStatus,
    capacity: row.capacity,
    version: row.version,
    nowServingSeq: row.now_serving_seq,
    createdAtMs: row.created_at,
  };
  if (typeof row.sub_queue_picker_enabled === 'number') {
    pub.subQueuePickerEnabled = row.sub_queue_picker_enabled === 1;
  }
  return pub;
}

function computeEffectiveAvailability(
  availability: string,
  capacity: number | null,
  activeCount: number,
): SubQueueAvailability {
  if (availability === 'hidden') return 'hidden';
  if (availability === 'occupied') return 'occupied';
  if (availability === 'full') return 'full';
  if (capacity !== null && activeCount >= capacity) return 'full';
  return 'open';
}

function rowToSubQueue(row: SubQueueRow): SubQueue {
  const activeCount = Number(row.active_count ?? 0);
  const waitingCount = Number(row.waiting_count ?? 0);
  const availability = row.availability as SubQueueAvailability;
  return {
    id: row.id,
    queueId: row.queue_id,
    operatorId: row.operator_id,
    name: row.name,
    code: row.code,
    capacity: row.capacity,
    manualRelease: row.manual_release === 1,
    availability,
    effectiveAvailability: computeEffectiveAvailability(availability, row.capacity, activeCount),
    activeCount,
    waitingCount,
    deletedAtMs: row.deleted_at,
    createdAtMs: row.created_at,
    updatedAtMs: row.updated_at,
  };
}

function rowToPublicSubQueue(row: PublicSubQueueRow): PublicSubQueue {
  const activeCount = Number(row.active_count ?? 0);
  const availability = row.availability as SubQueueAvailability;
  return {
    id: row.id,
    queueId: row.queue_id,
    name: row.name,
    code: row.code,
    capacity: row.capacity,
    manualRelease: row.manual_release === 1,
    availability,
    effectiveAvailability: computeEffectiveAvailability(availability, row.capacity, activeCount),
    activeCount,
    createdAtMs: row.created_at,
  };
}

export async function hasSubQueuesTable(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'sub_queues' LIMIT 1",
    )
    .first<{ ok: number }>();
  return Boolean(row);
}

async function hasTeamMembersTable(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'team_members' LIMIT 1",
    )
    .first<{ ok: number }>();
  return Boolean(row);
}

async function hasNoShowCountColumn(db: D1Database): Promise<boolean> {
  const res = await db.prepare('PRAGMA table_info(tickets)').all<{ name: string }>();
  return (res.results ?? []).some((col) => col.name === 'no_show_count');
}

async function isCodeTaken(db: D1Database, code: string, includeSubQueues: boolean): Promise<boolean> {
  const qHit = await db
    .prepare('SELECT 1 AS hit FROM queues WHERE code = ? LIMIT 1')
    .bind(code)
    .first<{ hit: number }>();
  if (qHit) return true;
  if (!includeSubQueues) return false;
  const sqHit = await db
    .prepare('SELECT 1 AS hit FROM sub_queues WHERE code = ? LIMIT 1')
    .bind(code)
    .first<{ hit: number }>();
  return Boolean(sqHit);
}

export async function loadSubQueuesWithCounts(db: D1Database, queueId: string): Promise<SubQueue[]> {
  const res = await db
    .prepare(
      `SELECT sq.*,
         (SELECT COUNT(*) FROM tickets t WHERE t.sub_queue_id = sq.id AND t.status IN ('waiting', 'called', 'en_route')) AS active_count,
         (SELECT COUNT(*) FROM tickets t WHERE t.sub_queue_id = sq.id AND t.status = 'waiting') AS waiting_count
       FROM sub_queues sq
       WHERE sq.queue_id = ? AND sq.deleted_at IS NULL
       ORDER BY sq.created_at ASC, sq.id ASC`,
    )
    .bind(queueId)
    .all<SubQueueRow>();
  return (res.results ?? []).map(rowToSubQueue);
}

async function loadPublicSubQueuesWithCounts(
  db: D1Database,
  queueId: string,
): Promise<PublicSubQueue[]> {
  const res = await db
    .prepare(
      `SELECT sq.*,
         (SELECT COUNT(*) FROM tickets t WHERE t.sub_queue_id = sq.id AND t.status IN ('waiting', 'called', 'en_route')) AS active_count
       FROM v_public_sub_queues sq
       WHERE sq.queue_id = ?
       ORDER BY sq.created_at ASC, sq.id ASC`,
    )
    .bind(queueId)
    .all<PublicSubQueueRow>();
  return (res.results ?? []).map(rowToPublicSubQueue);
}

async function loadSubQueueWithCounts(
  db: D1Database,
  subQueueId: string,
  queueId: string,
  includeDeleted = false,
): Promise<SubQueueRow | null> {
  const deletedClause = includeDeleted ? '' : 'AND sq.deleted_at IS NULL';
  return db
    .prepare(
      `SELECT sq.*,
         (SELECT COUNT(*) FROM tickets t WHERE t.sub_queue_id = sq.id AND t.status IN ('waiting', 'called', 'en_route')) AS active_count,
         (SELECT COUNT(*) FROM tickets t WHERE t.sub_queue_id = sq.id AND t.status = 'waiting') AS waiting_count
       FROM sub_queues sq
       WHERE sq.id = ? AND sq.queue_id = ? ${deletedClause}
       LIMIT 1`,
    )
    .bind(subQueueId, queueId)
    .first<SubQueueRow>();
}

async function mintUndoSubQueueToken(
  env: WorkerEnv,
  queueId: string,
  subQueueId: string,
  operatorId: string,
  nowMs = Date.now(),
): Promise<string> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    throw new Error('HMAC_SECRET is not configured.');
  }
  const payload: UndoSubQueueTokenPayload = {
    scope: 'undo_sub_queue',
    queueId,
    subQueueId,
    operatorId,
    exp: nowMs + UNDO_SUB_QUEUE_TOKEN_TTL_MS,
  };
  return signToken(payload, env.HMAC_SECRET);
}

export function rowToTicket(row: TicketRow, maskedGuestDeviceId: string): Ticket {
  return {
    id: row.id,
    queueId: row.queue_id,
    subQueueId: row.sub_queue_id,
    ticketSeq: row.ticket_seq,
    eventSeq: row.event_seq,
    code: row.code,
    status: row.status as TicketStatus,
    guestDeviceId: maskedGuestDeviceId,
    guestName: row.guest_name,
    locale: row.locale as LocaleCode,
    alarmMode: row.alarm_mode === 1,
    calledByIdentity: row.called_by_identity,
    orderItems: parseTicketOrderJson(row.order_json),
    orderTotalMinor: row.order_total,
    pendingChange: parsePendingChangeJson(row.pending_change_json),
    sortOrder: row.sort_order,
    createdAtMs: row.created_at,
    calledAtMs: row.called_at,
    enRouteAtMs: row.en_route_at,
    completedAtMs: row.completed_at,
    cancelledAtMs: row.cancelled_at,
    // Derived from the raw device id before masking: operators only ever see the masked id.
    ...(isWalkInDeviceId(row.guest_device_id) ? { walkIn: true } : {}),
  };
}

export async function rowToOperatorTicket(env: WorkerEnv, row: TicketRow): Promise<Ticket> {
  return rowToTicket(row, await maskGuestDeviceId(env, row.queue_id, row.guest_device_id));
}

export async function rowsToOperatorTickets(
  env: WorkerEnv,
  rows: readonly TicketRow[],
): Promise<Ticket[]> {
  const mask = await createGuestDeviceMasker(env.HMAC_SECRET);
  return Promise.all(
    rows.map(async (row) => rowToTicket(row, await mask(row.queue_id, row.guest_device_id))),
  );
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
    orderItems: parseTicketOrderJson(row.order_json),
    orderTotalMinor: row.order_total,
    pendingChange: parsePendingChangeJson(row.pending_change_json),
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

export async function readJsonBody(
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

export async function verifyGuestTicketToken(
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
    const message =
      result.reason === 'not_configured'
        ? 'Token signing is not configured.'
        : 'Invalid or expired ticket token.';
    return {
      ok: false,
      response: errorResponse(status, message, request, env),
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

export async function isDeviceBanned(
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
  if (ticket.status !== 'waiting') {
    return 0;
  }
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM tickets
       WHERE queue_id = ?
         AND status = 'waiting'
         AND sort_order < ?`,
    )
    .bind(queueId, ticket.sort_order)
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

export async function loadOwnedQueue(
  db: D1Database,
  queueId: string,
  operatorId: string,
): Promise<QueueRow | null> {
  return db
    .prepare('SELECT * FROM queues WHERE id = ? AND operator_id = ? LIMIT 1')
    .bind(queueId, operatorId)
    .first<QueueRow>();
}

type AuthorizedQueueResult =
  | { ok: true; queue: QueueRow; member: TeamMemberRow | null }
  | { ok: false; status: 403 | 404; error: string; code?: string };

/**
 * Loads a queue and enforces authorization on EVERY call:
 * - Solo queue (`team_id IS NULL`): owner only (`404` for other operators).
 * - Team queue (`team_id IS NOT NULL`): re-queries D1 `team_members` on every call
 *   (`403` immediately if kicked/left or not a member; owner-only when `requireOwner`).
 */
export async function loadAuthorizedQueue(
  db: D1Database,
  queueId: string,
  userId: string,
  options: { requireOwner?: boolean; permission?: TeamPermission } = {},
): Promise<AuthorizedQueueResult> {
  const queue = await db
    .prepare('SELECT * FROM queues WHERE id = ? LIMIT 1')
    .bind(queueId)
    .first<QueueRow>();
  if (!queue) {
    return { ok: false, status: 404, error: 'Queue not found.' };
  }

  if (!queue.team_id) {
    if (queue.operator_id !== userId) {
      return { ok: false, status: 404, error: 'Queue not found.' };
    }
    return { ok: true, queue, member: null };
  }

  const member = await db
    .prepare('SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1')
    .bind(queue.team_id, userId)
    .first<TeamMemberRow>();

  if (!member) {
    return { ok: false, status: 403, error: 'You are not a member of this team.' };
  }
  if (options.requireOwner && member.role !== 'owner') {
    return {
      ok: false,
      status: 403,
      error: 'Only the team owner can perform this action.',
    };
  }
  if (options.permission && !memberHasPermission(member, options.permission)) {
    return {
      ok: false,
      status: 403,
      error: 'You do not have permission for this action.',
      code: TEAM_PERMISSION_DENIED_CODE,
    };
  }
  return { ok: true, queue, member };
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

async function loadPublicStoreByQueueId(
  db: D1Database,
  queueId: string,
): Promise<PublicStore | null> {
  const storeRow = await db
    .prepare(
      `SELECT ps.*
       FROM v_public_stores ps
       INNER JOIN stores s ON s.id = ps.id
       INNER JOIN queues q ON q.operator_id = s.owner_uid
       WHERE q.id = ?
       LIMIT 1`,
    )
    .bind(queueId)
    .first<PublicStoreRow>();
  return storeRow ? rowToPublicStore(storeRow) : null;
}

export async function buildGuestStateResponse(
  db: D1Database,
  env: WorkerEnv,
  ticketRow: TicketRow,
  reopened = false,
): Promise<GuestTicketStateResponse> {
  const [publicQueue, publicStore, aheadCount, ticketToken, subQueuesSupported] = await Promise.all([
    loadPublicQueueById(db, ticketRow.queue_id),
    loadPublicStoreByQueueId(db, ticketRow.queue_id),
    computeAheadCount(db, ticketRow.queue_id, ticketRow),
    mintTicketToken(env, ticketRow.id, ticketRow.queue_id, ticketRow.guest_device_id),
    hasSubQueuesTable(db),
  ]);
  if (!publicQueue) {
    throw new Error('Queue not found for ticket.');
  }
  const pubQueue = rowToPublicQueue(publicQueue);
  const resp: GuestTicketStateResponse = {
    ticket: rowToPublicTicket(ticketRow),
    queue: pubQueue,
    store: publicStore,
    aheadCount,
    ticketToken,
    reopened,
  };
  if (subQueuesSupported) {
    const allPublicSubs = await loadPublicSubQueuesWithCounts(db, ticketRow.queue_id);
    resp.subQueuePickerEnabled = pubQueue.subQueuePickerEnabled ?? false;
    resp.subQueue = ticketRow.sub_queue_id
      ? (allPublicSubs.find((s) => s.id === ticketRow.sub_queue_id) ?? null)
      : null;
    resp.availableSubQueues = allPublicSubs.filter(
      (s) => s.effectiveAvailability === 'open' && s.id !== ticketRow.sub_queue_id,
    );
  }
  return resp;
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

  const teamId = validated.value.teamId ?? null;
  if (teamId) {
    const teamExists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
      .bind(teamId)
      .first<{ ok: number }>();
    if (!teamExists) {
      return errorResponse(404, 'Team not found.', request, env);
    }
    const member = await env.DB.prepare(
      'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
    )
      .bind(teamId, user.uid)
      .first<TeamMemberRow>();
    if (!member || member.role !== 'owner') {
      return errorResponse(403, 'Only the team owner can open a team queue.', request, env);
    }
    const existingActiveTeamQueue = await env.DB.prepare(
      "SELECT 1 AS ok FROM queues WHERE team_id = ? AND status IN ('open', 'paused') LIMIT 1",
    )
      .bind(teamId)
      .first<{ ok: number }>();
    if (existingActiveTeamQueue) {
      return errorResponse(409, 'This team already has an active queue.', request, env);
    }
  }

  const nowMs = Date.now();
  const id = `q_${crypto.randomUUID().replace(/-/g, '')}`;
  const inviteToken = generateInviteToken();
  const checkSubQueues = await hasSubQueuesTable(env.DB);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateQueueCode();
    if (await isCodeTaken(env.DB, code, checkSubQueues)) {
      continue;
    }
    try {
      if (teamId) {
        const res = await env.DB.prepare(
          `INSERT INTO queues (
            id, operator_id, team_id, name, code, invite_token,
            status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at
          )
          SELECT ?, ?, ?, ?, ?, ?, 'open', ?, 1, 0, 0, ?, NULL
          WHERE NOT EXISTS (
            SELECT 1 FROM queues q2 WHERE q2.team_id = ? AND q2.status IN ('open', 'paused')
          )
          AND EXISTS (
            SELECT 1 FROM teams t WHERE t.id = ?
          )
          AND EXISTS (
            SELECT 1 FROM team_members tm
            WHERE tm.team_id = ? AND tm.member_uid = ? AND tm.role = 'owner'
          )`,
        )
          .bind(
            id,
            user.uid,
            teamId,
            validated.value.name,
            code,
            inviteToken,
            validated.value.capacity ?? null,
            nowMs,
            teamId,
            teamId,
            teamId,
            user.uid,
          )
          .run();
        if ((res.meta?.changes ?? 0) === 0) {
          const teamStillExists = await env.DB.prepare(
            'SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1',
          )
            .bind(teamId)
            .first<{ ok: number }>();
          if (!teamStillExists) {
            return errorResponse(404, 'Team not found.', request, env);
          }
          return errorResponse(409, 'This team already has an active queue.', request, env);
        }
      } else {
        await env.DB.prepare(
          `INSERT INTO queues (
            id, operator_id, team_id, name, code, invite_token,
            status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at
          ) VALUES (?, ?, NULL, ?, ?, ?, 'open', ?, 1, 0, 0, ?, NULL)`,
        )
          .bind(id, user.uid, validated.value.name, code, inviteToken, validated.value.capacity ?? null, nowMs)
          .run();
      }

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
  const teamsEnabled = await hasTeamMembersTable(env.DB);
  const result = teamsEnabled
    ? await env.DB.prepare(
        `SELECT q.*,
           (SELECT COUNT(*) FROM tickets t WHERE t.queue_id = q.id AND t.status = 'waiting') AS waiting_count,
           (SELECT COUNT(*) FROM tickets t WHERE t.queue_id = q.id AND t.status IN ('called', 'en_route')) AS serving_count
         FROM queues q
         WHERE q.status IN ('open', 'paused')
           AND (
             (q.team_id IS NULL AND q.operator_id = ?)
             OR (q.team_id IS NOT NULL AND EXISTS (
               SELECT 1 FROM team_members tm WHERE tm.team_id = q.team_id AND tm.member_uid = ?
             ))
           )
         ORDER BY q.created_at DESC`,
      )
        .bind(user.uid, user.uid)
        .all<QueueRow>()
    : await env.DB.prepare(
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
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid);
  if (!auth.ok) {
    return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  }
  const queue = auth.queue;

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

  const activeTickets = await rowsToOperatorTickets(
    env,
    (activeRes?.results ?? []) as TicketRow[],
  );
  const terminalTickets = await rowsToOperatorTickets(
    env,
    (recentTerminalRes?.results ?? []) as TicketRow[],
  );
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
  if (await hasSubQueuesTable(env.DB)) {
    response.subQueues = await loadSubQueuesWithCounts(env.DB, queueId);
  }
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
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid);
  if (!auth.ok) {
    return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  }
  const queue = auth.queue;
  const nowMs = Date.now();
  const expiresAtMs = nowMs + STREAM_TOKEN_TTL_MS;
  const payload: StreamTokenPayload = {
    typ: 'stream',
    scope: 'stream',
    queueId: queue.id,
    operatorId: user.uid,
    ...(queue.team_id ? { memberUid: user.uid } : {}),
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
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid);
  if (!auth.ok) {
    return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  }
  const existing = auth.queue;

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const validated = validateQueueUpdateInput(body.value);
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  if (existing.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }

  const patch = validated.value;
  const isTeamQueue = Boolean(existing.team_id);
  const isOwnerMember = auth.member?.role === 'owner';
  if (isTeamQueue && patch.status === 'closed' && !isOwnerMember) {
    return errorResponse(
      403,
      'You do not have permission for this action.',
      request,
      env,
      undefined,
      TEAM_PERMISSION_DENIED_CODE,
    );
  }
  if (isTeamQueue && patch.status !== 'closed' && !isOwnerMember) {
    const permAuth = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
      permission: 'manageQueue',
    });
    if (!permAuth.ok) {
      return errorResponse(permAuth.status, permAuth.error, request, env, undefined, permAuth.code);
    }
  }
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

  const queueGuardOptions =
    patch.status === 'closed'
      ? { ownerOnly: true }
      : { permission: 'manageQueue' as TeamPermission };
  const queueGuard = isTeamQueue ? ` AND ${teamGuardSql('queues', queueGuardOptions)}` : '';
  params.push(queueId, existing.operator_id, ...(isTeamQueue ? [user.uid] : []));

  const statements: D1PreparedStatement[] = [];
  if (patch.status === 'closed') {
    const nowMs = Date.now();
    const closedGuard = isTeamQueue ? teamGuardClause('q', { ownerOnly: true }) : '';
    statements.push(
      env.DB.prepare(
        `UPDATE tickets
         SET status = 'cancelled', event_seq = event_seq + 1, cancelled_at = ?
         WHERE queue_id = ?
           AND status IN ('waiting', 'called', 'en_route')
           AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed'${closedGuard})`,
      ).bind(nowMs, queueId, ...(isTeamQueue ? [user.uid] : [])),
    );
  }
  statements.push(
    env.DB.prepare(
      `UPDATE queues SET ${sets.join(', ')} WHERE id = ? AND operator_id = ? AND status != 'closed'${queueGuard}`,
    ).bind(...params),
  );

  const batchResults = await env.DB.batch(statements);
  if ((batchResults[statements.length - 1]?.meta?.changes ?? 0) === 0) {
    if (isTeamQueue) {
      const recheck = await loadAuthorizedQueue(
        env.DB,
        queueId,
        user.uid,
        patch.status === 'closed' ? {} : { permission: 'manageQueue' },
      );
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
      if (patch.status === 'closed' && auth.member?.role !== 'owner') {
        return errorResponse(
          403,
          'You do not have permission for this action.',
          request,
          env,
          undefined,
          TEAM_PERMISSION_DENIED_CODE,
        );
      }
    }
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }

  const updated = await loadOwnedQueue(env.DB, queueId, existing.operator_id);
  if (!updated) {
    return errorResponse(500, 'Failed to read updated queue.', request, env);
  }
  if (patch.status === 'closed' && (await hasWebPushSubscriptionsTable(env.DB))) {
    await deleteWebPushSubscriptionsStmt(env.DB, { queueId }).run();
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
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid, { requireOwner: true });
  if (!auth.ok) {
    return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  }

  const nextInviteToken = generateInviteToken();
  const checkSubQueues = await hasSubQueuesTable(env.DB);
  const activeSubQueues = checkSubQueues
    ? ((
        await env.DB.prepare(
          `SELECT id, code FROM sub_queues WHERE queue_id = ? AND deleted_at IS NULL`,
        )
          .bind(queueId)
          .all<{ id: string; code: string }>()
      ).results ?? [])
    : [];

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const nextCode = generateQueueCode();
    if (nextCode === auth.queue.code) {
      continue;
    }
    if (await isCodeTaken(env.DB, nextCode, checkSubQueues)) {
      continue;
    }

    const allocatedCodes = new Set<string>([nextCode, auth.queue.code]);
    const subCodeAssignments: Array<{ id: string; code: string }> = [];
    let subAllocationFailed = false;

    for (const sq of activeSubQueues) {
      allocatedCodes.add(sq.code);
      let nextSubCode: string | null = null;
      for (let subTry = 0; subTry < 12; subTry += 1) {
        const candidate = generateQueueCode();
        if (allocatedCodes.has(candidate)) continue;
        if (await isCodeTaken(env.DB, candidate, true)) continue;
        nextSubCode = candidate;
        allocatedCodes.add(candidate);
        break;
      }
      if (!nextSubCode) {
        subAllocationFailed = true;
        break;
      }
      subCodeAssignments.push({ id: sq.id, code: nextSubCode });
    }
    if (subAllocationFailed) {
      continue;
    }

    try {
      const statements: D1PreparedStatement[] = [
        env.DB.prepare(
          `UPDATE queues
           SET code = ?, invite_token = ?, version = version + 1
           WHERE id = ? AND operator_id = ? AND version = ?`,
        ).bind(nextCode, nextInviteToken, queueId, user.uid, auth.queue.version),
      ];
      for (const assignment of subCodeAssignments) {
        statements.push(
          env.DB.prepare(
            `UPDATE sub_queues
             SET code = ?
             WHERE id = ? AND queue_id = ? AND deleted_at IS NULL
               AND EXISTS (SELECT 1 FROM queues q WHERE q.id = ? AND q.version = ?)`,
          ).bind(
            assignment.code,
            assignment.id,
            queueId,
            queueId,
            auth.queue.version + 1,
          ),
        );
      }

      const batchResults = await env.DB.batch(statements);
      if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
        return errorResponse(409, 'Queue was modified concurrently; please retry.', request, env);
      }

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
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE') && msg.includes('code')) {
        continue;
      }
      return errorResponse(500, 'Failed to rotate queue invite.', request, env);
    }
  }

  return errorResponse(500, 'Could not allocate unique queue code.', request, env);
}

// ---------------------------------------------------------------------------
// Operator Ticket actions (atomic batch() with queues.version bump)
// ---------------------------------------------------------------------------

export async function loadAuthorizedQueueAndTicket(
  db: D1Database,
  queueId: string,
  ticketId: string,
  userId: string,
  options: { permission?: TeamPermission } = {},
): Promise<
  | { ok: true; queue: QueueRow; ticket: TicketRow; member: TeamMemberRow | null }
  | { ok: false; status: 403 | 404; error: string; code?: string }
> {
  const auth = await loadAuthorizedQueue(db, queueId, userId, options);
  if (!auth.ok) return auth;
  const ticket = await db
    .prepare('SELECT * FROM tickets WHERE id = ? AND queue_id = ? LIMIT 1')
    .bind(ticketId, queueId)
    .first<TicketRow>();
  if (!ticket) {
    return { ok: false, status: 404, error: 'Queue or ticket not found.' };
  }
  return { ok: true, queue: auth.queue, ticket, member: auth.member };
}

export async function handleCallTicket(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Cannot call a closed ticket.', request, env);
  }

  const payload = await readOptionalJsonObject(request);
  const callerIdentityRaw =
    typeof payload.callerIdentity === 'string'
      ? sanitizeText(payload.callerIdentity, INPUT_LIMITS.callerIdentity)
      : '';

  // For Team queues, derive Caller Identity authoritatively from team_members (falling back to display_name).
  // For Solo queues without an explicit Caller Identity, leave called_by_identity = NULL.
  let callerIdentity: string | null = null;
  if (found.queue.team_id && found.member) {
    const memberCaller = found.member.caller_identity.trim();
    const memberDisplay = found.member.display_name.trim();
    const derived = memberCaller || memberDisplay || callerIdentityRaw;
    callerIdentity = derived.length > 0 ? sanitizeText(derived, INPUT_LIMITS.callerIdentity) : null;
  } else {
    callerIdentity = callerIdentityRaw.length > 0 ? callerIdentityRaw : null;
  }
  const nowMs = Date.now();

  const teamGuard = found.queue.team_id ? teamGuardClause('q') : '';
  const ticketBind: Array<string | number | null> = [
    nowMs,
    callerIdentity,
    ticketId,
    queueId,
    ...(found.queue.team_id ? [user.uid] : []),
  ];

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'called', event_seq = event_seq + 1, called_at = ?, called_by_identity = ?
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed'${teamGuard})`,
    ).bind(...ticketBind),
    env.DB.prepare(
      `UPDATE queues
       SET now_serving_seq = ?, version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(found.ticket.ticket_seq, queueId),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(500, 'Failed to read updated ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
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
    if (refreshed.ticket.fcm_token) {
      scheduleFcmNotification(hooks.ctx, hooks.fcm, {
        type: 'turn_called',
        ticketId: refreshed.ticket.id,
        queueId: refreshed.queue.id,
        eventSeq: refreshed.ticket.event_seq,
        ticketCode: refreshed.ticket.code,
        callerIdentity: refreshed.ticket.called_by_identity,
        fcmToken: refreshed.ticket.fcm_token,
        locale: refreshed.ticket.locale as LocaleCode,
        alarmMode: refreshed.ticket.alarm_mode === 1,
      });
    }
    scheduleWebPushToTicket(hooks.ctx, hooks.webPush, env.DB, refreshed.ticket.id, {
      type: 'turn_called',
      ticketId: refreshed.ticket.id,
      ticketCode: refreshed.ticket.code,
      queueName: refreshed.queue.name,
      queueCode: refreshed.queue.code,
      caller: refreshed.ticket.called_by_identity,
      locale: refreshed.ticket.locale as LocaleCode,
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
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Ticket is already closed.', request, env);
  }

  const nowMs = Date.now();
  const subQueuesSupported = await hasSubQueuesTable(env.DB);
  const catalogSupported = await hasCatalogItemsTable(env.DB);
  const webPushSupported = await hasWebPushSubscriptionsTable(env.DB);
  const teamGuard = found.queue.team_id ? teamGuardClause('q') : '';
  const teamGuardBind: Array<string> = found.queue.team_id ? [user.uid] : [];

  // Aggregate tracked-item qty decrements per itemId before running the atomic batch().
  // Every pre-completion UPDATE runs BEFORE setting status = 'completed' and checks
  // EXISTS(active ticket in non-closed queue) so multiple items never clobber changes(),
  // untracked items (track_stock = 0) stay untouched, and replays NEVER double-decrement.
  const orderItems = parseTicketOrderJson(found.ticket.order_json);
  const expectedEventSeq = found.ticket.event_seq;
  const qtyByItemId = new Map<string, number>();
  for (const line of orderItems) {
    qtyByItemId.set(line.itemId, (qtyByItemId.get(line.itemId) ?? 0) + line.qty);
  }

  const statements: D1PreparedStatement[] = [];
  if (catalogSupported && qtyByItemId.size > 0) {
    for (const [itemId, qty] of qtyByItemId.entries()) {
      if (qty <= 0) continue;
      statements.push(
        env.DB.prepare(
          `UPDATE catalog_items
           SET stock = MAX(0, stock - ?), updated_at = ?
           WHERE id = ? AND operator_id = ?
             AND track_stock = 1 AND stock IS NOT NULL
             AND EXISTS (
               SELECT 1 FROM tickets t
               WHERE t.id = ? AND t.queue_id = ?
                 AND t.event_seq = ?
                 AND t.status IN ('waiting', 'called', 'en_route')
                 AND EXISTS (SELECT 1 FROM queues q WHERE q.id = t.queue_id AND q.status != 'closed'${teamGuard})
             )`,
        ).bind(
          qty,
          nowMs,
          itemId,
          found.queue.operator_id,
          ticketId,
          queueId,
          expectedEventSeq,
          ...teamGuardBind,
        ),
      );
    }
  }
  if (subQueuesSupported) {
    statements.push(
      env.DB.prepare(
        `UPDATE sub_queues
         SET availability = 'occupied', updated_at = ?
         WHERE id = (SELECT sub_queue_id FROM tickets WHERE id = ? AND queue_id = ?)
           AND queue_id = ?
           AND manual_release = 1
           AND deleted_at IS NULL
           AND availability = 'open'
           AND EXISTS (
             SELECT 1 FROM tickets t
             WHERE t.id = ? AND t.queue_id = ?
               AND t.status IN ('waiting', 'called', 'en_route')
               AND EXISTS (SELECT 1 FROM queues q WHERE q.id = t.queue_id AND q.status != 'closed'${teamGuard})
           )`,
      ).bind(nowMs, ticketId, queueId, queueId, ticketId, queueId, ...teamGuardBind),
    );
  }
  const ticketUpdateIdx = statements.length;
  statements.push(
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'completed', event_seq = event_seq + 1, completed_at = ?
       WHERE id = ? AND queue_id = ?
         AND event_seq = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed'${teamGuard})`,
    ).bind(nowMs, ticketId, queueId, expectedEventSeq, ...teamGuardBind),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(queueId),
  );
  if (webPushSupported) {
    statements.push(
      deleteWebPushSubscriptionsStmt(env.DB, { ticketId }),
    );
  }
  const batchResults = await env.DB.batch(statements);

  if ((batchResults[ticketUpdateIdx]?.meta?.changes ?? 0) === 0) {
    if (found.queue.team_id) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid);
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(500, 'Failed to read completed ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (subQueuesSupported && refreshed.ticket.sub_queue_id) {
    const sqRow = await loadSubQueueWithCounts(env.DB, refreshed.ticket.sub_queue_id, queueId);
    response.subQueue = sqRow ? rowToSubQueue(sqRow) : null;
  }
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
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Cannot move a closed ticket to back.', request, env);
  }

  const teamGuard = found.queue.team_id ? teamGuardClause('q') : '';
  const ticketBind: Array<string | number> = [
    queueId,
    ticketId,
    queueId,
    ...(found.queue.team_id ? [user.uid] : []),
  ];
  const trackNoShow = await hasNoShowCountColumn(env.DB);
  const noShowSetClause = trackNoShow ? 'no_show_count = no_show_count + 1,\n           ' : '';
  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'waiting',
           called_at = NULL,
           en_route_at = NULL,
           called_by_identity = NULL,
           ${noShowSetClause}event_seq = event_seq + 1,
           sort_order = COALESCE((SELECT MAX(sort_order) FROM tickets WHERE queue_id = ?), 0) + 1
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed'${teamGuard})`,
    ).bind(...ticketBind),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(queueId),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(500, 'Failed to read updated ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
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

export function formatDeviceTag(deviceId: string): string {
  const alnum = deviceId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const suffix = alnum.length >= 4 ? alnum.slice(-4) : alnum.padStart(4, '0');
  return `••••${suffix}`;
}

function rowToQueueBan(row: QueueBanRow, maskedGuestDeviceId: string): QueueBanRecord {
  return {
    queueId: row.queue_id,
    guestDeviceId: maskedGuestDeviceId,
    deviceTag: formatDeviceTag(maskedGuestDeviceId),
    guestName: row.guest_name ?? '',
    ticketCode: row.ticket_code ?? '',
    reason: row.reason ?? '',
    bannedByUid: row.banned_by_uid ?? '',
    bannedAtMs: row.created_at,
    subQueueId: row.sub_queue_id ?? null,
    subQueueName: row.sub_queue_name ?? '',
  };
}

export async function handleCancelTicket(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid, {
    permission: 'removeGuests',
  });
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const nowMs = Date.now();
  const isTeamQueue = Boolean(found.queue.team_id);
  const accessCheckSql = isTeamQueue
    ? teamGuardSql('q', { permission: 'removeGuests' })
    : 'q.operator_id = ?';
  const accessBind = [user.uid];

  const cancelStatements: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'cancelled', event_seq = event_seq + 1, cancelled_at = ?
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed' AND ${accessCheckSql})`,
    ).bind(nowMs, ticketId, queueId, ...accessBind),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(queueId),
  ];
  if (await hasWebPushSubscriptionsTable(env.DB)) {
    cancelStatements.push(
      deleteWebPushSubscriptionsStmt(env.DB, { ticketId }),
    );
  }
  const batchResults = await env.DB.batch(cancelStatements);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(500, 'Failed to read updated ticket.', request, env);
  }
  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_cancelled',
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
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid, {
    permission: 'removeGuests',
  });
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }

  // Walk-In Tickets have no device to ban; check the raw id before any masking happens.
  if (isWalkInDeviceId(found.ticket.guest_device_id)) {
    return errorResponse(409, 'A walk-in ticket has no device to ban.', request, env);
  }

  const payload = await readOptionalJsonObject(request);
  const reason =
    typeof payload.reason === 'string'
      ? sanitizeText(payload.reason, INPUT_LIMITS.banReason)
      : '';
  const guestName = sanitizeText(found.ticket.guest_name ?? '', INPUT_LIMITS.guestName);
  const ticketCode = formatTicketCode(found.ticket.ticket_seq);
  const subQueueId = found.ticket.sub_queue_id ?? null;
  let subQueueName = '';
  if (subQueueId && (await hasSubQueuesTable(env.DB))) {
    const sqRow = await env.DB.prepare(
      'SELECT name FROM sub_queues WHERE id = ? AND queue_id = ? LIMIT 1',
    )
      .bind(subQueueId, queueId)
      .first<{ name: string }>();
    subQueueName = sanitizeText(sqRow?.name ?? '', INPUT_LIMITS.queueName);
  }
  const nowMs = Date.now();
  const isTeamQueue = Boolean(found.queue.team_id);
  const accessCheckSql = isTeamQueue
    ? teamGuardSql('q', { permission: 'removeGuests' })
    : 'q.operator_id = ?';
  const queueAccessCheckSql = isTeamQueue
    ? teamGuardSql('queues', { permission: 'removeGuests' })
    : 'operator_id = ?';
  const accessBind = [user.uid];

  const banStatements: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'cancelled', event_seq = event_seq + 1, cancelled_at = ?
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND ${accessCheckSql})`,
    ).bind(nowMs, ticketId, queueId, ...accessBind),
    env.DB.prepare(
      `INSERT INTO queue_bans (queue_id, guest_device_id, sub_queue_id, sub_queue_name, guest_name, ticket_code, reason, banned_by_uid, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM queues q WHERE q.id = ? AND ${accessCheckSql})
       ON CONFLICT(queue_id, guest_device_id) DO UPDATE SET
         sub_queue_id = CASE WHEN excluded.sub_queue_id IS NOT NULL AND excluded.sub_queue_id != '' THEN excluded.sub_queue_id ELSE queue_bans.sub_queue_id END,
         sub_queue_name = CASE WHEN excluded.sub_queue_name != '' THEN excluded.sub_queue_name ELSE queue_bans.sub_queue_name END,
         guest_name = excluded.guest_name,
         ticket_code = excluded.ticket_code,
         reason = CASE WHEN excluded.reason != '' THEN excluded.reason ELSE queue_bans.reason END,
         banned_by_uid = excluded.banned_by_uid,
         created_at = excluded.created_at`,
    ).bind(
      queueId,
      found.ticket.guest_device_id,
      subQueueId,
      subQueueName,
      guestName,
      ticketCode,
      reason,
      user.uid,
      nowMs,
      queueId,
      ...accessBind,
    ),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ?
         AND ${queueAccessCheckSql}`,
    ).bind(queueId, ...accessBind),
  ];
  if (await hasWebPushSubscriptionsTable(env.DB)) {
    banStatements.push(
      deleteWebPushSubscriptionsStmt(env.DB, { ticketId }),
    );
  }
  const batchResults = await env.DB.batch(banStatements);

  if (
    (batchResults[0]?.meta?.changes ?? 0) === 0 &&
    (batchResults[1]?.meta?.changes ?? 0) === 0 &&
    (batchResults[2]?.meta?.changes ?? 0) === 0
  ) {
    if (isTeamQueue) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
        permission: 'removeGuests',
      });
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(403, 'You are not a member of this team.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(refreshed.status, refreshed.error, request, env, undefined, refreshed.code);
  }
  const banRow = await env.DB.prepare(
    `SELECT queue_id, guest_device_id, sub_queue_id, sub_queue_name, guest_name, ticket_code, reason, banned_by_uid, created_at
     FROM queue_bans
     WHERE queue_id = ? AND guest_device_id = ?
     LIMIT 1`,
  )
    .bind(queueId, found.ticket.guest_device_id)
    .first<QueueBanRow>();
  const maskedDeviceId = await maskGuestDeviceId(env, queueId, found.ticket.guest_device_id);
  const bannedDevice: QueueBanRecord = banRow
    ? rowToQueueBan(banRow, maskedDeviceId)
    : {
        queueId,
        guestDeviceId: maskedDeviceId,
        deviceTag: formatDeviceTag(maskedDeviceId),
        guestName,
        ticketCode,
        reason,
        bannedByUid: user.uid,
        bannedAtMs: nowMs,
        subQueueId,
        subQueueName,
      };
  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
    bannedDevice,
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

export async function handleListQueueBans(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
): Promise<Response> {
  const authorized = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
    permission: 'removeGuests',
  });
  if (!authorized.ok) {
    return errorResponse(authorized.status, authorized.error, request, env, undefined, authorized.code);
  }
  const url = new URL(request.url);
  const rawCursor = url.searchParams.get('cursor');
  let cursorMs: number | null = null;
  if (rawCursor !== null && rawCursor !== '') {
    if (!/^\d+$/.test(rawCursor)) {
      return errorResponse(400, 'Invalid cursor parameter.', request, env);
    }
    const parsed = Number(rawCursor);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return errorResponse(400, 'Invalid cursor parameter.', request, env);
    }
    cursorMs = parsed;
  }

  const res =
    cursorMs !== null
      ? await env.DB.prepare(
          `SELECT queue_id, guest_device_id, sub_queue_id, sub_queue_name, guest_name, ticket_code, reason, banned_by_uid, created_at
           FROM queue_bans
           WHERE queue_id = ? AND created_at < ?
           ORDER BY created_at DESC
           LIMIT 501`,
        )
          .bind(queueId, cursorMs)
          .all<QueueBanRow>()
      : await env.DB.prepare(
          `SELECT queue_id, guest_device_id, sub_queue_id, sub_queue_name, guest_name, ticket_code, reason, banned_by_uid, created_at
           FROM queue_bans
           WHERE queue_id = ?
           ORDER BY created_at DESC
           LIMIT 501`,
        )
          .bind(queueId)
          .all<QueueBanRow>();
  const rows = res.results ?? [];
  const truncated = rows.length > 500;
  const mask = await createGuestDeviceMasker(env.HMAC_SECRET);
  const pageRows = truncated ? rows.slice(0, 500) : rows;
  const page = await Promise.all(
    pageRows.map(async (row) => rowToQueueBan(row, await mask(row.queue_id, row.guest_device_id))),
  );
  const response: QueueBansResponse = {
    bans: page,
    truncated,
    nextCursor: truncated && page.length > 0 ? page[page.length - 1]!.bannedAtMs : null,
  };
  return jsonResponse(response, 200, request, env);
}

export async function handleUnbanQueueDevice(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  rawDeviceId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  let guestDeviceId: string;
  try {
    guestDeviceId = decodeURIComponent(rawDeviceId).trim();
  } catch {
    return errorResponse(400, 'Invalid device identifier.', request, env);
  }
  if (!DEVICE_ID_RE.test(guestDeviceId)) {
    return errorResponse(400, 'Invalid device identifier.', request, env);
  }

  const authorized = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
    permission: 'removeGuests',
  });
  if (!authorized.ok) {
    return errorResponse(authorized.status, authorized.error, request, env, undefined, authorized.code);
  }

  const isTeamQueue = Boolean(authorized.queue.team_id);
  const accessCheckSql = isTeamQueue
    ? teamGuardSql('q', { permission: 'removeGuests' })
    : 'q.operator_id = ?';
  const queueAccessCheckSql = isTeamQueue
    ? teamGuardSql('queues', { permission: 'removeGuests' })
    : 'operator_id = ?';
  const accessBind = [user.uid];

  // Resolve a masked id back to its raw ban row; fall back to raw comparison for old apps.
  let targetGuestDeviceId = guestDeviceId;
  const banRowsRes = await env.DB.prepare(
    'SELECT guest_device_id FROM queue_bans WHERE queue_id = ?',
  )
    .bind(queueId)
    .all<{ guest_device_id: string }>();
  const banRows = banRowsRes.results ?? [];
  if (banRows.length > 0) {
    const maskPrimary = await createGuestDeviceMasker(env.HMAC_SECRET);
    const maskPrev = env.HMAC_SECRET_PREV
      ? await createGuestDeviceMasker(env.HMAC_SECRET_PREV)
      : null;
    for (const banRow of banRows) {
      const maskedPrimary = await maskPrimary(queueId, banRow.guest_device_id);
      const maskedPrev = maskPrev ? await maskPrev(queueId, banRow.guest_device_id) : null;
      if (
        (maskedPrimary !== 'gd_unavailable' && maskedPrimary === guestDeviceId) ||
        (maskedPrev !== null && maskedPrev !== 'gd_unavailable' && maskedPrev === guestDeviceId)
      ) {
        targetGuestDeviceId = banRow.guest_device_id;
        break;
      }
    }
  }

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM queue_bans
       WHERE queue_id = ? AND guest_device_id = ?
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = queue_bans.queue_id AND ${accessCheckSql})`,
    ).bind(queueId, targetGuestDeviceId, ...accessBind),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ?
         AND changes() > 0
         AND ${queueAccessCheckSql}`,
    ).bind(queueId, ...accessBind),
  ]);

  const unbanned = (batchResults[0]?.meta?.changes ?? 0) > 0;

  const refreshed = await loadAuthorizedQueue(env.DB, queueId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(refreshed.status, refreshed.error, request, env, undefined, refreshed.code);
  }
  const response: UnbanDeviceResponse = {
    unbanned,
    guestDeviceId,
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks && unbanned) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'queue_updated',
      queueId: refreshed.queue.id,
      version: refreshed.queue.version,
    });
  }
  return jsonResponse(response, 200, request, env);
}

// ---------------------------------------------------------------------------
// Public & Guest endpoints (zero account required)
// ---------------------------------------------------------------------------

function rowToPublicStore(row: PublicStoreRow): PublicStore {
  return {
    id: row.id,
    displayName: row.display_name,
    specialty: row.specialty as StoreSpecialty,
    locale: row.locale as LocaleCode,
    currency: row.currency as CurrencyCode,
    openingHours: row.opening_hours ?? '08:00 - 22:00',
    queueMode: row.queue_mode as QueueMode,
    subQueuePickerEnabled: row.sub_queue_picker_enabled === 1,
    allowGuestOrders: row.allow_guest_orders === 1,
    allowJoinWithoutOrdering: (row.allow_join_without_ordering ?? 1) === 1,
  };
}

export async function handlePublicQueueLookup(
  request: Request,
  env: WorkerEnv,
  url: URL,
): Promise<Response> {
  const code = normalizeQueueCode(url.searchParams.get('code'));
  if (!code) {
    return errorResponse(400, 'code must be 6 alphanumeric characters.', request, env);
  }

  const subQueuesSupported = await hasSubQueuesTable(env.DB);
  let queueRow = await env.DB.prepare(
    'SELECT * FROM v_public_queues WHERE code = ? LIMIT 1',
  )
    .bind(code)
    .first<PublicQueueRow>();

  let matchedSubRow: PublicSubQueueRow | null = null;
  if (!queueRow && subQueuesSupported) {
    matchedSubRow = await env.DB.prepare(
      'SELECT * FROM v_public_sub_queues WHERE code = ? LIMIT 1',
    )
      .bind(code)
      .first<PublicSubQueueRow>();
    if (matchedSubRow) {
      queueRow = await env.DB.prepare(
        'SELECT * FROM v_public_queues WHERE id = ? LIMIT 1',
      )
        .bind(matchedSubRow.queue_id)
        .first<PublicQueueRow>();
    }
  }

  if (!queueRow) {
    return errorResponse(404, 'Queue not found.', request, env);
  }

  // Expose only v_public_stores fields (never owner_uid, phone, address, printer config, or receipt_footer).
  // Fail closed on D1 lookup errors so external deep-link confirmation never degrades silently.
  let publicStore: PublicStore | null;
  try {
    publicStore = await loadPublicStoreByQueueId(env.DB, queueRow.id);
  } catch {
    return errorResponse(503, 'Store details are temporarily unavailable.', request, env);
  }

  const pubQueue = rowToPublicQueue(queueRow);
  if (!subQueuesSupported) {
    const payload: PublicQueueLookupResponse = {
      queue: pubQueue,
      store: publicStore,
      matchedSubQueue: null,
      subQueuePickerEnabled: pubQueue.subQueuePickerEnabled ?? false,
      availableSubQueues: [],
    };
    return jsonResponse(payload, 200, request, env);
  }

  const allPublicSubs = await loadPublicSubQueuesWithCounts(env.DB, queueRow.id);
  const matchedSubQueue = matchedSubRow
    ? (allPublicSubs.find((s) => s.id === matchedSubRow!.id) ?? rowToPublicSubQueue(matchedSubRow))
    : null;
  const availableSubQueues = allPublicSubs.filter((s) => s.effectiveAvailability === 'open');
  const payload: PublicQueueLookupResponse = {
    queue: pubQueue,
    store: publicStore,
    matchedSubQueue,
    subQueuePickerEnabled: pubQueue.subQueuePickerEnabled ?? false,
    availableSubQueues,
  };
  return jsonResponse(payload, 200, request, env);
}

type InsertTicketResult =
  | { ok: true; ticket: TicketRow; reopened: boolean }
  | { ok: false; status: number; error: string; code?: string };

/**
 * Shared ticket creation for the public Guest join and the Operator walk-in.
 * Check order and messages are the public join's, unchanged: closed -> banned ->
 * existing-active reopen -> paused -> invite token -> sub-queue state -> walk-in
 * rate limit -> order-required rule -> authoritative pricing -> atomic insert.
 */
async function insertTicketForQueue(
  env: WorkerEnv,
  args: {
    queue: QueueRow;
    guestDeviceId: string;
    guestName?: string;
    locale?: LocaleCode;
    resolvedSubQueue: SubQueueRow | null;
    orderItems?: OrderItemInput[];
    inviteToken?: string;
    kind: 'guest' | 'web-guest' | 'walk-in';
    teamAccess?: { permission: TeamPermission; userId: string };
  },
): Promise<InsertTicketResult> {
  const {
    queue,
    guestDeviceId,
    guestName,
    locale,
    resolvedSubQueue,
    orderItems,
    inviteToken,
  } = args;

  const isWalkIn = args.kind === 'walk-in';

  // A repeated walk-in request returns its Ticket even when it was served or cancelled meanwhile.
  if (isWalkIn) {
    const sameRequest = await env.DB.prepare(
      'SELECT * FROM tickets WHERE queue_id = ? AND guest_device_id = ? LIMIT 1',
    )
      .bind(queue.id, guestDeviceId)
      .first<TicketRow>();
    if (sameRequest) return { ok: true, ticket: sameRequest, reopened: true };
  }

  // Check ordering (F5): closed -> banned -> existingActive reopen -> paused -> inviteToken -> atomic insert.
  if (queue.status === 'closed') {
    return { ok: false, status: 409, error: 'This queue is closed.' };
  }

  if (await isDeviceBanned(env.DB, queue.id, guestDeviceId)) {
    return { ok: false, status: 403, error: 'This device is banned from this queue.' };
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
    return { ok: true, ticket: existingActive, reopened: true };
  }

  if (queue.status === 'paused') {
    return { ok: false, status: 409, error: 'This queue is currently paused.' };
  }

  if (inviteToken !== undefined) {
    const provided = textEncoder.encode(inviteToken);
    const expected = textEncoder.encode(queue.invite_token);
    if (!constantTimeEqual(provided, expected)) {
      return { ok: false, status: 403, error: 'Invalid or rotated invite token.' };
    }
  }

  if (resolvedSubQueue) {
    if (resolvedSubQueue.availability === 'occupied') {
      return { ok: false, status: 409, error: 'This sub-queue is currently occupied.' };
    }
    if (resolvedSubQueue.availability === 'hidden') {
      return { ok: false, status: 409, error: 'This sub-queue is not accepting new tickets.' };
    }
    if (resolvedSubQueue.availability === 'full') {
      return { ok: false, status: 409, error: 'This sub-queue has reached capacity.' };
    }
  }

  const nowMs = Date.now();
  const ticketId = `tk_${crypto.randomUUID().replace(/-/g, '')}`;
  const safeName = guestName ?? '';
  const safeLocale: LocaleCode = locale ?? 'en';
  const targetSubQueueId = resolvedSubQueue?.id ?? null;

  const countRecentWalkIns = async (): Promise<number> => {
    const recent = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM tickets
       WHERE queue_id = ? AND substr(guest_device_id, 1, ?) = ? AND created_at > ?`,
    )
      .bind(queue.id, WALK_IN_DEVICE_PREFIX.length, WALK_IN_DEVICE_PREFIX, nowMs - 60_000)
      .first<{ cnt: number }>();
    return Number(recent?.cnt ?? 0);
  };

  if (isWalkIn && (await countRecentWalkIns()) >= 30) {
    return { ok: false, status: 429, error: 'Too many requests.' };
  }

  // Enforce Product Menu Mode entry rule + authoritative server-side pricing from D1.
  const requestedItems = orderItems ?? [];
  if (args.kind === 'guest' || args.kind === 'web-guest') {
    const storePolicy = await loadPublicStoreByQueueId(env.DB, queue.id);
    if (
      storePolicy &&
      storePolicy.queueMode === 'product_menu' &&
      !storePolicy.allowJoinWithoutOrdering &&
      requestedItems.length === 0
    ) {
      return {
        ok: false,
        status: 400,
        error: 'Please add at least one item from the menu before joining this queue.',
      };
    }
  }
  const resolvedOrder = await resolveAuthoritativeOrder(
    env.DB,
    queue.operator_id,
    requestedItems,
  );
  if (!resolvedOrder.ok) {
    return { ok: false, status: resolvedOrder.status, error: resolvedOrder.error };
  }
  const initialOrderJson = resolvedOrder.value.orderJson;
  const initialOrderTotal = resolvedOrder.value.totalMinor;
  const initialOrderCostMinor = resolvedOrder.value.orderCostMinor;
  const initialCostedSalesMinor = resolvedOrder.value.costedSalesMinor;

  try {
    const subGuard = targetSubQueueId
      ? ` AND EXISTS (
             SELECT 1 FROM sub_queues sq
             WHERE sq.id = ? AND sq.queue_id = queues.id AND sq.deleted_at IS NULL
               AND sq.availability = 'open'
               AND (
                 SELECT COUNT(*) FROM tickets t2
                 WHERE t2.sub_queue_id = sq.id AND t2.status IN ('waiting', 'called', 'en_route')
               ) < COALESCE(sq.capacity, ?)
           )`
      : '';
    const subGuardForInsert = targetSubQueueId
      ? ` AND EXISTS (
             SELECT 1 FROM sub_queues sq
             WHERE sq.id = ? AND sq.queue_id = q.id AND sq.deleted_at IS NULL
               AND sq.availability = 'open'
               AND (
                 SELECT COUNT(*) FROM tickets t2
                 WHERE t2.sub_queue_id = sq.id AND t2.status IN ('waiting', 'called', 'en_route')
               ) < COALESCE(sq.capacity, ?)
           )`
      : '';

    // Walk-in only: re-check the caller inside the SQL, as every other team-guarded write does.
    let updateGuard = '';
    let insertGuard = '';
    const updateGuardBinds: string[] = [];
    const insertGuardBinds: string[] = [];
    if (args.teamAccess) {
      if (queue.team_id) {
        updateGuard = ` AND EXISTS (SELECT 1 FROM queues q WHERE q.id = queues.id AND ${teamGuardSql('q', { permission: args.teamAccess.permission })})`;
        insertGuard = ` AND ${teamGuardSql('q', { permission: args.teamAccess.permission })}`;
      } else {
        updateGuard = ' AND operator_id = ?';
        insertGuard = ' AND q.operator_id = ?';
      }
      updateGuardBinds.push(args.teamAccess.userId);
      insertGuardBinds.push(args.teamAccess.userId);
    }

    // Walk-in only: the 30/min count inside both guarded statements, so parallel
    // requests cannot all pass an earlier SELECT. The early check above stays.
    const walkInRateGuardUpdate = isWalkIn
      ? ` AND (
           SELECT COUNT(*) FROM tickets wr
           WHERE wr.queue_id = queues.id AND substr(wr.guest_device_id, 1, ?) = ? AND wr.created_at > ?
         ) < 30`
      : '';
    const walkInRateGuardInsert = isWalkIn
      ? ` AND (
           SELECT COUNT(*) FROM tickets wr
           WHERE wr.queue_id = q.id AND substr(wr.guest_device_id, 1, ?) = ? AND wr.created_at > ?
         ) < 30`
      : '';
    const walkInRateBinds = isWalkIn
      ? [WALK_IN_DEVICE_PREFIX.length, WALK_IN_DEVICE_PREFIX, nowMs - 60_000]
      : [];

    const updateStmt = targetSubQueueId
      ? env.DB.prepare(
          `UPDATE queues
           SET next_ticket_seq = next_ticket_seq + 1, version = version + 1
           WHERE id = ? AND status = 'open'
             AND NOT EXISTS (
               SELECT 1 FROM queue_bans b
               WHERE b.queue_id = queues.id AND b.guest_device_id = ?
             )
             AND (
               SELECT COUNT(*) FROM tickets
               WHERE queue_id = queues.id AND status IN ('waiting', 'called', 'en_route')
             ) < COALESCE(capacity, ?)${subGuard}${updateGuard}${walkInRateGuardUpdate}`,
        ).bind(
          queue.id, guestDeviceId, MAX_ACTIVE_TICKETS_PER_QUEUE,
          targetSubQueueId, MAX_ACTIVE_TICKETS_PER_QUEUE,
          ...updateGuardBinds, ...walkInRateBinds,
        )
      : env.DB.prepare(
          `UPDATE queues
           SET next_ticket_seq = next_ticket_seq + 1, version = version + 1
           WHERE id = ? AND status = 'open'
             AND NOT EXISTS (
               SELECT 1 FROM queue_bans b
               WHERE b.queue_id = queues.id AND b.guest_device_id = ?
             )
             AND (
               SELECT COUNT(*) FROM tickets
               WHERE queue_id = queues.id AND status IN ('waiting', 'called', 'en_route')
             ) < COALESCE(capacity, ?)${updateGuard}${walkInRateGuardUpdate}`,
        ).bind(queue.id, guestDeviceId, MAX_ACTIVE_TICKETS_PER_QUEUE, ...updateGuardBinds, ...walkInRateBinds);

    const insertSql = `INSERT INTO tickets (
         id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
         guest_device_id, guest_name, locale, fcm_token, alarm_mode,
         called_by_identity, order_json, pending_change_json, order_total,
         order_cost_minor, costed_sales_minor,
         created_at, called_at, en_route_at, completed_at, cancelled_at, sort_order
       )
       SELECT
         ?, q.id, ?, q.next_ticket_seq, 1,
         '#' || CASE
           WHEN q.next_ticket_seq < 10 THEN '00' || q.next_ticket_seq
           WHEN q.next_ticket_seq < 100 THEN '0' || q.next_ticket_seq
           ELSE CAST(q.next_ticket_seq AS TEXT)
         END,
         'waiting', ?, ?, ?, NULL, 0, NULL, ?, NULL, ?,
         ?, ?,
         ?, NULL, NULL, NULL, NULL,
         COALESCE((SELECT MAX(sort_order) FROM tickets WHERE queue_id = q.id), 0) + 1
       FROM queues q
       WHERE q.id = ? AND q.status = 'open'
         AND NOT EXISTS (
           SELECT 1 FROM queue_bans b
           WHERE b.queue_id = q.id AND b.guest_device_id = ?
         )
         AND (
           SELECT COUNT(*) FROM tickets
           WHERE queue_id = q.id AND status IN ('waiting', 'called', 'en_route')
         ) < COALESCE(q.capacity, ?)${subGuardForInsert}${insertGuard}${walkInRateGuardInsert}`;

    const insertStmt = targetSubQueueId
      ? env.DB.prepare(insertSql).bind(
          ticketId, targetSubQueueId, guestDeviceId, safeName, safeLocale,
          initialOrderJson, initialOrderTotal,
          initialOrderCostMinor, initialCostedSalesMinor, nowMs,
          queue.id, guestDeviceId, MAX_ACTIVE_TICKETS_PER_QUEUE,
          targetSubQueueId, MAX_ACTIVE_TICKETS_PER_QUEUE,
          ...insertGuardBinds, ...walkInRateBinds,
        )
      : env.DB.prepare(insertSql).bind(
          ticketId, targetSubQueueId, guestDeviceId, safeName, safeLocale,
          initialOrderJson, initialOrderTotal,
          initialOrderCostMinor, initialCostedSalesMinor, nowMs,
          queue.id, guestDeviceId, MAX_ACTIVE_TICKETS_PER_QUEUE,
          ...insertGuardBinds, ...walkInRateBinds,
        );

    const batchResults = await env.DB.batch([updateStmt, insertStmt]);

    const insertedChanges = batchResults[1]?.meta?.changes ?? 0;
    if (insertedChanges === 0) {
      if (args.teamAccess) {
        const recheck = await loadAuthorizedQueue(env.DB, queue.id, args.teamAccess.userId, {
          permission: args.teamAccess.permission,
        });
        if (!recheck.ok) {
          return { ok: false, status: recheck.status, error: recheck.error, code: recheck.code };
        }
      }
      if (await isDeviceBanned(env.DB, queue.id, guestDeviceId)) {
        return { ok: false, status: 403, error: 'This device is banned from this queue.' };
      }
      const current = await loadPublicQueueById(env.DB, queue.id);
      if (!current || current.status !== 'open') {
        return { ok: false, status: 409, error: 'This queue is not accepting new tickets.' };
      }
      if (targetSubQueueId) {
        const sqNow = await loadSubQueueWithCounts(env.DB, targetSubQueueId, queue.id);
        if (!sqNow) return { ok: false, status: 404, error: 'Sub-Queue not found.' };
        const eff = computeEffectiveAvailability(sqNow.availability, sqNow.capacity, Number(sqNow.active_count ?? 0));
        if (eff === 'occupied') return { ok: false, status: 409, error: 'This sub-queue is currently occupied.' };
        if (eff === 'hidden') return { ok: false, status: 409, error: 'This sub-queue is not accepting new tickets.' };
        if (eff === 'full') return { ok: false, status: 409, error: 'This sub-queue has reached capacity.' };
      }
      if (isWalkIn && (await countRecentWalkIns()) >= 30) {
        return { ok: false, status: 429, error: 'Too many requests.' };
      }
      return { ok: false, status: 409, error: 'This queue has reached capacity.' };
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
        return { ok: true, ticket: winner, reopened: true };
      }
    }
    return { ok: false, status: 500, error: 'Failed to join queue.' };
  }

  const inserted = await env.DB.prepare('SELECT * FROM tickets WHERE id = ? LIMIT 1')
    .bind(ticketId)
    .first<TicketRow>();
  if (!inserted) {
    return { ok: false, status: 500, error: 'Failed to load created ticket.' };
  }

  // Ensure canonical display code formatting matches shared helper.
  if (inserted.code !== formatTicketCode(inserted.ticket_seq)) {
    inserted.code = formatTicketCode(inserted.ticket_seq);
  }
  return { ok: true, ticket: inserted, reopened: false };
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
  const { code, guestDeviceId, guestName, inviteToken, locale, subQueueId, orderItems, client } =
    validated.value;
  const subQueuesSupported = await hasSubQueuesTable(env.DB);

  let queue = await env.DB.prepare('SELECT * FROM queues WHERE code = ? LIMIT 1')
    .bind(code)
    .first<QueueRow>();

  let resolvedSubQueue: SubQueueRow | null = null;
  if (!queue && subQueuesSupported) {
    resolvedSubQueue = await env.DB.prepare(
      'SELECT * FROM sub_queues WHERE code = ? AND deleted_at IS NULL LIMIT 1',
    )
      .bind(code)
      .first<SubQueueRow>();
    if (resolvedSubQueue) {
      queue = await env.DB.prepare('SELECT * FROM queues WHERE id = ? LIMIT 1')
        .bind(resolvedSubQueue.queue_id)
        .first<QueueRow>();
    }
  }
  if (!queue) {
    return errorResponse(404, 'Queue not found.', request, env);
  }

  if (subQueueId && !resolvedSubQueue) {
    if (!subQueuesSupported) {
      return errorResponse(404, 'Sub-Queue not found.', request, env);
    }
    resolvedSubQueue = await loadSubQueueWithCounts(env.DB, subQueueId, queue.id);
    if (!resolvedSubQueue) {
      return errorResponse(404, 'Sub-Queue not found.', request, env);
    }
  } else if (subQueueId && resolvedSubQueue && resolvedSubQueue.id !== subQueueId) {
    return errorResponse(400, 'subQueueId does not match the provided Sub-Queue code.', request, env);
  }

  const result = await insertTicketForQueue(env, {
    queue,
    guestDeviceId,
    guestName,
    locale,
    resolvedSubQueue,
    orderItems,
    inviteToken,
    kind: client === 'web' ? 'web-guest' : 'guest',
  });
  if (!result.ok) {
    return errorResponse(result.status, result.error, request, env);
  }
  const response = await buildGuestStateResponse(env.DB, env, result.ticket, result.reopened);
  if (hooks && !result.reopened) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_joined',
      queueId: result.ticket.queue_id,
      ticketId: result.ticket.id,
      version: response.queue.version,
      eventSeq: result.ticket.event_seq,
    });
  }
  return jsonResponse(response, result.reopened ? 200 : 201, request, env);
}

export async function handleWalkInTicket(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const validated = validateWalkInTicketInput(body.value);
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid, { permission: 'addGuests' });
  if (!auth.ok) {
    return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  }
  const queue = auth.queue;

  const subQueuesSupported = await hasSubQueuesTable(env.DB);
  let resolvedSubQueue: SubQueueRow | null = null;
  if (validated.value.subQueueId) {
    if (!subQueuesSupported) {
      return errorResponse(404, 'Sub-Queue not found.', request, env);
    }
    resolvedSubQueue = await loadSubQueueWithCounts(env.DB, validated.value.subQueueId, queue.id);
    if (!resolvedSubQueue) {
      return errorResponse(404, 'Sub-Queue not found.', request, env);
    }
  }

  const guestDeviceId = `${WALK_IN_DEVICE_PREFIX}${validated.value.clientRequestId.replace(/-/g, '').toLowerCase()}`;
  const result = await insertTicketForQueue(env, {
    queue,
    guestDeviceId,
    guestName: validated.value.guestName,
    locale: validated.value.locale,
    resolvedSubQueue,
    orderItems: validated.value.orderItems,
    kind: 'walk-in',
    teamAccess: { permission: 'addGuests', userId: user.uid },
  });
  if (!result.ok) {
    return errorResponse(result.status, result.error, request, env, undefined, result.code);
  }

  const freshQueue = (await loadOwnedQueue(env.DB, queue.id, queue.operator_id)) ?? queue;
  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, result.ticket),
    queue: rowToQueue(freshQueue),
  };
  if (subQueuesSupported && result.ticket.sub_queue_id) {
    const sqRow = await loadSubQueueWithCounts(env.DB, result.ticket.sub_queue_id, queue.id);
    response.subQueue = sqRow ? rowToSubQueue(sqRow) : null;
  }
  if (hooks && !result.reopened) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_joined',
      queueId: result.ticket.queue_id,
      ticketId: result.ticket.id,
      version: freshQueue.version,
      eventSeq: result.ticket.event_seq,
    });
  }
  return jsonResponse(response, result.reopened ? 200 : 201, request, env);
}

export async function handlePutTicketWebPush(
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
  if (!['waiting', 'called', 'en_route'].includes(ticket.status)) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const parsed = parseWebPushSubscriptionInput(body.value);
  if (!parsed.ok) {
    return errorResponse(400, parsed.error, request, env);
  }
  if (!(await hasWebPushSubscriptionsTable(env.DB))) {
    return errorResponse(503, 'Web Push is temporarily unavailable.', request, env);
  }

  const nowMs = Date.now();
  // The Ticket may have ended while the body was read above; store only if it is still active.
  const inserted = await env.DB.prepare(
    `INSERT INTO web_push_subscriptions (ticket_id, endpoint, p256dh, auth, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?
     WHERE EXISTS (
       SELECT 1 FROM tickets
       WHERE id = ? AND queue_id = ? AND guest_device_id = ?
         AND status IN ('waiting', 'called', 'en_route')
     )
     ON CONFLICT(ticket_id) DO UPDATE SET
       endpoint = excluded.endpoint,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       updated_at = excluded.updated_at`,
  )
    .bind(
      ticketId, parsed.value.endpoint, parsed.value.keys.p256dh, parsed.value.keys.auth, nowMs, nowMs,
      ticketId, verified.payload.queueId, verified.payload.guestDeviceId,
    )
    .run();
  if ((inserted.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }
  return jsonResponse({ subscribed: true, ticketId }, 200, request, env);
}

export async function handleDeleteTicketWebPush(
  request: Request,
  env: WorkerEnv,
  ticketId: string,
): Promise<Response> {
  const verified = await verifyGuestTicketToken(request, env, ticketId);
  if (!verified.ok) return verified.response;

  if (await hasWebPushSubscriptionsTable(env.DB)) {
    await deleteWebPushSubscriptionsStmt(env.DB, { ticketId }).run();
  }
  return jsonResponse({ subscribed: false, ticketId }, 200, request, env);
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

  let ticket = await env.DB.prepare(
    'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
  )
    .bind(ticketId, verified.payload.queueId, verified.payload.guestDeviceId)
    .first<TicketRow>();

  if (!ticket) {
    return errorResponse(404, 'Ticket not found.', request, env);
  }

  // Piggybacked FCM token / alarm mode / locale rotation (ADR 0004: zero extra roundtrip on SSE sync).
  const headerTokenRaw = request.headers.get('X-Qalart-Fcm-Token');
  const headerAlarmRaw = request.headers.get('X-Qalart-Alarm-Mode');
  const headerLocaleRaw = request.headers.get('X-Qalart-Locale');
  const sets: string[] = [];
  const params: Array<string | number> = [];

  if (headerTokenRaw !== null) {
    const validToken = validateFcmToken(headerTokenRaw);
    if (validToken && validToken !== ticket.fcm_token) {
      sets.push('fcm_token = ?');
      params.push(validToken);
    }
  }
  if (headerAlarmRaw !== null) {
    const trimmed = headerAlarmRaw.trim().toLowerCase();
    const parsedAlarm =
      trimmed === '1' || trimmed === 'true'
        ? 1
        : trimmed === '0' || trimmed === 'false'
          ? 0
          : null;
    if (parsedAlarm !== null && parsedAlarm !== ticket.alarm_mode) {
      sets.push('alarm_mode = ?');
      params.push(parsedAlarm);
    }
  }
  if (headerLocaleRaw !== null) {
    const trimmed = headerLocaleRaw.trim().toLowerCase();
    if (
      (SUPPORTED_LOCALES as readonly string[]).includes(trimmed) &&
      trimmed !== ticket.locale
    ) {
      sets.push('locale = ?');
      params.push(trimmed);
    }
  }

  if (sets.length > 0) {
    params.push(ticket.id, ticket.queue_id, verified.payload.guestDeviceId);
    await env.DB.prepare(
      `UPDATE tickets SET ${sets.join(', ')}
       WHERE id = ? AND queue_id = ? AND guest_device_id = ?`,
    )
      .bind(...params)
      .run();
    const refreshed = await env.DB.prepare(
      'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
    )
      .bind(ticket.id, ticket.queue_id, verified.payload.guestDeviceId)
      .first<TicketRow>();
    if (refreshed) ticket = refreshed;
  }

  const response = await buildGuestStateResponse(env.DB, env, ticket, false);
  return jsonResponse(response, 200, request, env);
}

export async function handleGuestEnRoute(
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

  if (ticket.status === 'en_route') {
    const response = await buildGuestStateResponse(env.DB, env, ticket, false);
    return jsonResponse(response, 200, request, env);
  }

  const nowMs = Date.now();
  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET status = 'en_route', event_seq = event_seq + 1, en_route_at = ?
       WHERE id = ? AND queue_id = ? AND guest_device_id = ?
         AND status = 'called'
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')
         AND NOT EXISTS (
           SELECT 1 FROM queue_bans b
           WHERE b.queue_id = tickets.queue_id AND b.guest_device_id = tickets.guest_device_id
         )`,
    ).bind(nowMs, ticket.id, ticket.queue_id, verified.payload.guestDeviceId),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(ticket.queue_id),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    if (await isDeviceBanned(env.DB, ticket.queue_id, verified.payload.guestDeviceId)) {
      return errorResponse(403, 'This device is banned from this queue.', request, env);
    }
    const latest = await env.DB.prepare(
      'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
    )
      .bind(ticket.id, ticket.queue_id, verified.payload.guestDeviceId)
      .first<TicketRow>();
    if (latest && latest.status === 'en_route') {
      const response = await buildGuestStateResponse(env.DB, env, latest, false);
      return jsonResponse(response, 200, request, env);
    }
    return errorResponse(409, 'Only a called ticket can be marked en route.', request, env);
  }

  const updated = await env.DB.prepare('SELECT * FROM tickets WHERE id = ? LIMIT 1')
    .bind(ticket.id)
    .first<TicketRow>();
  if (!updated) {
    return errorResponse(500, 'Failed to read updated ticket.', request, env);
  }

  const response = await buildGuestStateResponse(env.DB, env, updated, false);
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_en_route',
      queueId: updated.queue_id,
      ticketId: updated.id,
      version: response.queue.version,
      eventSeq: updated.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}

export async function handleGuestUpdateAlertPrefs(
  request: Request,
  env: WorkerEnv,
  ticketId: string,
): Promise<Response> {
  const verified = await verifyGuestTicketToken(request, env, ticketId);
  if (!verified.ok) return verified.response;

  if (await isDeviceBanned(env.DB, verified.payload.queueId, verified.payload.guestDeviceId)) {
    return errorResponse(403, 'This device is banned from this queue.', request, env);
  }

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateAlertPrefsInput(body.value);
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  const ticket = await env.DB.prepare(
    'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
  )
    .bind(ticketId, verified.payload.queueId, verified.payload.guestDeviceId)
    .first<TicketRow>();
  if (!ticket) {
    return errorResponse(404, 'Ticket not found.', request, env);
  }

  const patch = validated.value;
  const sets: string[] = [];
  const params: Array<string | number | null> = [];
  if ('fcmToken' in patch) {
    sets.push('fcm_token = ?');
    params.push(patch.fcmToken ?? null);
  }
  if (patch.locale !== undefined) {
    sets.push('locale = ?');
    params.push(patch.locale);
  }
  if (patch.alarmMode !== undefined) {
    sets.push('alarm_mode = ?');
    params.push(patch.alarmMode ? 1 : 0);
  }

  if (sets.length > 0) {
    params.push(ticket.id, ticket.queue_id, verified.payload.guestDeviceId);
    await env.DB.prepare(
      `UPDATE tickets SET ${sets.join(', ')}
       WHERE id = ? AND queue_id = ? AND guest_device_id = ?`,
    )
      .bind(...params)
      .run();
  }

  const updated = await env.DB.prepare('SELECT * FROM tickets WHERE id = ? LIMIT 1')
    .bind(ticket.id)
    .first<TicketRow>();
  if (!updated) {
    return errorResponse(500, 'Failed to read updated ticket.', request, env);
  }
  const response = await buildGuestStateResponse(env.DB, env, updated, false);
  return jsonResponse(response, 200, request, env);
}

function rowToOperatorDevice(row: OperatorDeviceRow): OperatorDevice {
  return {
    id: row.id,
    storeId: row.store_id,
    operatorUid: row.operator_uid,
    callerIdentity: row.caller_identity,
    fcmToken: row.fcm_token,
    platform: 'android',
    locale: row.locale as LocaleCode,
    alarmMode: row.alarm_mode === 1,
    createdAtMs: row.created_at_ms,
    updatedAtMs: row.updated_at_ms,
  };
}

export async function handleRegisterOperatorDevice(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  store: Store,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateOperatorDeviceInput(body.value);
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  const input = validated.value;
  const existing = await env.DB.prepare(
    'SELECT * FROM operator_devices WHERE id = ? LIMIT 1',
  )
    .bind(input.deviceId)
    .first<OperatorDeviceRow>();

  if (existing && existing.operator_uid !== user.uid) {
    return errorResponse(403, 'Device belongs to a different operator.', request, env);
  }

  const nowMs = Date.now();
  const callerIdentity =
    input.callerIdentity ?? existing?.caller_identity ?? 'Counter 1';
  const fcmToken =
    'fcmToken' in input ? (input.fcmToken ?? null) : (existing?.fcm_token ?? null);
  const locale: LocaleCode =
    input.locale ?? (existing?.locale as LocaleCode | undefined) ?? store.locale;
  const alarmMode =
    input.alarmMode !== undefined
      ? input.alarmMode
        ? 1
        : 0
      : (existing?.alarm_mode ?? 0);

  await env.DB.prepare(
    `INSERT INTO operator_devices (
       id, store_id, operator_uid, caller_identity, fcm_token,
       platform, locale, alarm_mode, created_at_ms, updated_at_ms
     ) VALUES (?, ?, ?, ?, ?, 'android', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       caller_identity = excluded.caller_identity,
       fcm_token = excluded.fcm_token,
       locale = excluded.locale,
       alarm_mode = excluded.alarm_mode,
       updated_at_ms = excluded.updated_at_ms
     WHERE operator_devices.operator_uid = excluded.operator_uid`,
  )
    .bind(
      input.deviceId,
      store.id,
      user.uid,
      callerIdentity,
      fcmToken,
      locale,
      alarmMode,
      nowMs,
      nowMs,
    )
    .run();

  const saved = await env.DB.prepare(
    'SELECT * FROM operator_devices WHERE id = ? AND operator_uid = ? LIMIT 1',
  )
    .bind(input.deviceId, user.uid)
    .first<OperatorDeviceRow>();

  if (!saved) {
    return errorResponse(500, 'Failed to save operator device.', request, env);
  }
  return jsonResponse(rowToOperatorDevice(saved), 200, request, env);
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
  const guestCancelStatements: D1PreparedStatement[] = [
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
  ];
  if (await hasWebPushSubscriptionsTable(env.DB)) {
    guestCancelStatements.push(
      deleteWebPushSubscriptionsStmt(env.DB, { ticketId: ticket.id }),
    );
  }
  const batchResults = await env.DB.batch(guestCancelStatements);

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


// ---------------------------------------------------------------------------
// Operator Sub-Queue CRUD (atomic batch() with queues.version bump)
// ---------------------------------------------------------------------------

export async function handleCreateSubQueue(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
    permission: 'manageSubQueues',
  });
  if (!auth.ok) return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  const queue = auth.queue;
  if (queue.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateCreateSubQueueInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const nowMs = Date.now();
  const id = `sq_${crypto.randomUUID().replace(/-/g, '')}`;
  const capacity = validated.value.capacity ?? null;
  const manualRelease = validated.value.manualRelease ? 1 : 0;
  const availability = validated.value.availability ?? 'open';

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateQueueCode();
    if (await isCodeTaken(env.DB, code, true)) continue;
    try {
      const subGuard = queue.team_id
        ? ` AND ${teamGuardSql('q', { permission: 'manageSubQueues' })}`
        : '';
      const results = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO sub_queues (
             id, queue_id, operator_id, name, code, capacity,
             manual_release, availability, deleted_at, created_at, updated_at
           )
           SELECT ?, q.id, q.operator_id, ?, ?, ?, ?, ?, NULL, ?, ?
           FROM queues q
           WHERE q.id = ? AND q.operator_id = ? AND q.status != 'closed'${subGuard}`,
        ).bind(
          id,
          validated.value.name,
          code,
          capacity,
          manualRelease,
          availability,
          nowMs,
          nowMs,
          queueId,
          queue.operator_id,
          ...(queue.team_id ? [user.uid] : []),
        ),
        env.DB.prepare(
          `UPDATE queues SET version = version + 1 WHERE id = ? AND operator_id = ? AND changes() > 0`,
        ).bind(queueId, queue.operator_id),
      ]);
      if ((results[0]?.meta?.changes ?? 0) === 0) {
        if (queue.team_id) {
          const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
            permission: 'manageSubQueues',
          });
          if (!recheck.ok) {
            return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
          }
        }
        return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
      }
      const created = await loadSubQueueWithCounts(env.DB, id, queueId);
      if (!created) return errorResponse(500, 'Failed to load created sub-queue.', request, env);
      if (hooks) {
        const updatedQueue = await loadOwnedQueue(env.DB, queueId, queue.operator_id);
        scheduleDispatch(hooks.ctx, hooks.dispatch, {
          type: 'queue_updated',
          queueId,
          version: updatedQueue?.version ?? queue.version + 1,
        });
      }
      return jsonResponse(rowToSubQueue(created), 201, request, env);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE') && msg.includes('code')) continue;
      return errorResponse(500, 'Failed to create sub-queue.', request, env);
    }
  }
  return errorResponse(500, 'Could not allocate unique sub-queue code.', request, env);
}

export async function handleUpdateSubQueue(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  subQueueId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
    permission: 'manageSubQueues',
  });
  if (!auth.ok) return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  const queue = auth.queue;
  if (queue.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }
  const existing = await loadSubQueueWithCounts(env.DB, subQueueId, queueId);
  if (!existing) return errorResponse(404, 'Sub-Queue not found.', request, env);

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateUpdateSubQueueInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const patch = validated.value;
  const sets: string[] = ['updated_at = ?'];
  const params: Array<string | number | null> = [Date.now()];
  if (patch.name !== undefined) { sets.push('name = ?'); params.push(patch.name); }
  if (patch.capacity !== undefined) { sets.push('capacity = ?'); params.push(patch.capacity); }
  if (patch.manualRelease !== undefined) { sets.push('manual_release = ?'); params.push(patch.manualRelease ? 1 : 0); }
  if (patch.availability !== undefined) { sets.push('availability = ?'); params.push(patch.availability); }
  params.push(subQueueId, queueId, queue.operator_id, ...(queue.team_id ? [user.uid] : []));
  const subGuard = queue.team_id ? teamGuardClause('q', { permission: 'manageSubQueues' }) : '';

  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE sub_queues SET ${sets.join(', ')}
       WHERE id = ? AND queue_id = ? AND operator_id = ? AND deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = sub_queues.queue_id AND q.status != 'closed'${subGuard})`,
    ).bind(...params),
    env.DB.prepare(
      `UPDATE queues SET version = version + 1 WHERE id = ? AND operator_id = ? AND changes() > 0`,
    ).bind(queueId, queue.operator_id),
  ]);
  if ((results[0]?.meta?.changes ?? 0) === 0) {
    if (queue.team_id) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
        permission: 'manageSubQueues',
      });
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(409, 'Sub-Queue cannot be modified.', request, env);
  }
  const updated = await loadSubQueueWithCounts(env.DB, subQueueId, queueId);
  if (!updated) return errorResponse(500, 'Failed to read updated sub-queue.', request, env);
  if (hooks) {
    const updatedQueue = await loadOwnedQueue(env.DB, queueId, queue.operator_id);
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'queue_updated',
      queueId,
      version: updatedQueue?.version ?? queue.version + 1,
    });
  }
  return jsonResponse(rowToSubQueue(updated), 200, request, env);
}

export async function handleDeleteSubQueue(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  subQueueId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    return errorResponse(500, 'Server token signing is not configured.', request, env);
  }
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
    permission: 'manageSubQueues',
  });
  if (!auth.ok) return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  const queue = auth.queue;
  if (queue.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }
  const existing = await loadSubQueueWithCounts(env.DB, subQueueId, queueId);
  if (!existing) return errorResponse(404, 'Sub-Queue not found.', request, env);

  const nowMs = Date.now();
  const undoToken = await mintUndoSubQueueToken(env, queueId, subQueueId, user.uid, nowMs);
  const subGuard = queue.team_id ? teamGuardClause('q', { permission: 'manageSubQueues' }) : '';
  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE sub_queues SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND queue_id = ? AND operator_id = ? AND deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = sub_queues.queue_id AND q.status != 'closed'${subGuard})`,
    ).bind(nowMs, nowMs, subQueueId, queueId, queue.operator_id, ...(queue.team_id ? [user.uid] : [])),
    env.DB.prepare(
      `UPDATE queues SET version = version + 1 WHERE id = ? AND operator_id = ? AND changes() > 0`,
    ).bind(queueId, queue.operator_id),
  ]);
  if ((results[0]?.meta?.changes ?? 0) === 0) {
    if (queue.team_id) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
        permission: 'manageSubQueues',
      });
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(409, 'Sub-Queue could not be deleted.', request, env);
  }
  const updatedQueue = await loadOwnedQueue(env.DB, queueId, queue.operator_id);
  const payload: DeleteSubQueueResponse = {
    subQueueId,
    undoToken,
    deletedAtMs: nowMs,
    queueVersion: updatedQueue?.version ?? queue.version + 1,
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'queue_updated',
      queueId,
      version: payload.queueVersion,
    });
  }
  return jsonResponse(payload, 200, request, env);
}

export async function handleRestoreSubQueue(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  subQueueId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    return errorResponse(500, 'Server token signing is not configured.', request, env);
  }
  const auth = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
    permission: 'manageSubQueues',
  });
  if (!auth.ok) return errorResponse(auth.status, auth.error, request, env, undefined, auth.code);
  const queue = auth.queue;
  if (queue.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }

  const body = await readOptionalJsonObject(request);
  const rawUndoToken = typeof body.undoToken === 'string' ? body.undoToken.trim() : '';
  if (!rawUndoToken) {
    return errorResponse(403, 'Missing undo token.', request, env);
  }

  const verified = await verifyToken<UndoSubQueueTokenPayload>(rawUndoToken, {
    primary: env.HMAC_SECRET,
    previous: env.HMAC_SECRET_PREV,
  });
  if (!verified.ok) {
    const status = verified.reason === 'not_configured' ? 500 : 403;
    return errorResponse(status, `Invalid undo token: ${verified.reason}.`, request, env);
  }
  if (
    verified.payload.scope !== 'undo_sub_queue' ||
    verified.payload.queueId !== queueId ||
    verified.payload.subQueueId !== subQueueId ||
    verified.payload.operatorId !== user.uid
  ) {
    return errorResponse(403, 'Undo token does not match this sub-queue.', request, env);
  }

  const existing = await loadSubQueueWithCounts(env.DB, subQueueId, queueId, true);
  if (!existing) return errorResponse(404, 'Sub-Queue not found.', request, env);

  const nowMs = Date.now();
  const subGuard = queue.team_id ? teamGuardClause('q', { permission: 'manageSubQueues' }) : '';
  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE sub_queues SET deleted_at = NULL, updated_at = ?
       WHERE id = ? AND queue_id = ? AND operator_id = ? AND deleted_at IS NOT NULL
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = sub_queues.queue_id AND q.status != 'closed'${subGuard})`,
    ).bind(nowMs, subQueueId, queueId, queue.operator_id, ...(queue.team_id ? [user.uid] : [])),
    env.DB.prepare(
      `UPDATE queues SET version = version + 1 WHERE id = ? AND operator_id = ? AND changes() > 0`,
    ).bind(queueId, queue.operator_id),
  ]);
  if ((results[0]?.meta?.changes ?? 0) === 0) {
    if (queue.team_id) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
        permission: 'manageSubQueues',
      });
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(409, 'Sub-Queue is not deleted or cannot be restored.', request, env);
  }
  const restored = await loadSubQueueWithCounts(env.DB, subQueueId, queueId);
  if (!restored) return errorResponse(500, 'Failed to read restored sub-queue.', request, env);
  if (hooks) {
    const updatedQueue = await loadOwnedQueue(env.DB, queueId, queue.operator_id);
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'queue_updated',
      queueId,
      version: updatedQueue?.version ?? queue.version + 1,
    });
  }
  return jsonResponse(rowToSubQueue(restored), 200, request, env);
}

export async function handleGuestSwitchSubQueue(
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

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateSwitchSubQueueInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const ticket = await env.DB.prepare(
    'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
  )
    .bind(ticketId, verified.payload.queueId, verified.payload.guestDeviceId)
    .first<TicketRow>();
  if (!ticket) return errorResponse(404, 'Ticket not found.', request, env);
  if (ticket.status !== 'waiting') {
    return errorResponse(409, 'Cannot switch Sub-Queue after ticket has been called or closed.', request, env);
  }
  if (!(await hasSubQueuesTable(env.DB))) {
    return errorResponse(404, 'Sub-Queues are not enabled.', request, env);
  }

  const lookupBy = validated.value.targetSubQueueId
    ? { sql: 'sq.id = ?', val: validated.value.targetSubQueueId }
    : { sql: 'sq.code = ?', val: validated.value.targetSubQueueCode! };

  const target = await env.DB.prepare(
    `SELECT sq.*,
       (SELECT COUNT(*) FROM tickets t WHERE t.sub_queue_id = sq.id AND t.status IN ('waiting', 'called', 'en_route')) AS active_count
     FROM sub_queues sq WHERE ${lookupBy.sql} AND sq.deleted_at IS NULL LIMIT 1`,
  )
    .bind(lookupBy.val)
    .first<SubQueueRow>();

  if (!target) return errorResponse(404, 'Target Sub-Queue not found.', request, env);
  if (target.queue_id !== ticket.queue_id) {
    return errorResponse(409, 'Target Sub-Queue belongs to a different Main Queue.', request, env);
  }
  if (ticket.sub_queue_id === target.id) {
    return jsonResponse(await buildGuestStateResponse(env.DB, env, ticket, false), 200, request, env);
  }

  const eff = computeEffectiveAvailability(target.availability, target.capacity, Number(target.active_count ?? 0));
  if (eff === 'occupied') return errorResponse(409, 'This sub-queue is currently occupied.', request, env);
  if (eff === 'hidden') return errorResponse(409, 'This sub-queue is not accepting new tickets.', request, env);
  if (eff === 'full') return errorResponse(409, 'This sub-queue has reached capacity.', request, env);

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET sub_queue_id = ?, event_seq = event_seq + 1,
           sort_order = COALESCE((SELECT MAX(sort_order) FROM tickets WHERE queue_id = ?), 0) + 1
       WHERE id = ? AND queue_id = ? AND guest_device_id = ? AND status = 'waiting'
         AND NOT EXISTS (
           SELECT 1 FROM queue_bans b
           WHERE b.queue_id = tickets.queue_id AND b.guest_device_id = tickets.guest_device_id
         )
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')
         AND EXISTS (
           SELECT 1 FROM sub_queues sq
           WHERE sq.id = ? AND sq.queue_id = tickets.queue_id AND sq.deleted_at IS NULL
             AND sq.availability = 'open'
             AND (
               SELECT COUNT(*) FROM tickets t2
               WHERE t2.sub_queue_id = sq.id AND t2.status IN ('waiting', 'called', 'en_route')
             ) < COALESCE(sq.capacity, ?)
         )`,
    ).bind(
      target.id, ticket.queue_id, ticket.id, ticket.queue_id,
      verified.payload.guestDeviceId, target.id, MAX_ACTIVE_TICKETS_PER_QUEUE,
    ),
    env.DB.prepare(
      `UPDATE queues SET version = version + 1 WHERE id = ? AND changes() > 0`,
    ).bind(ticket.queue_id),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    if (await isDeviceBanned(env.DB, ticket.queue_id, verified.payload.guestDeviceId)) {
      return errorResponse(403, 'This device is banned from this queue.', request, env);
    }
    return errorResponse(409, 'Could not switch Sub-Queue right now.', request, env);
  }

  const updated = await env.DB.prepare('SELECT * FROM tickets WHERE id = ? LIMIT 1')
    .bind(ticket.id)
    .first<TicketRow>();
  if (!updated) return errorResponse(500, 'Failed to load switched ticket.', request, env);
  const response = await buildGuestStateResponse(env.DB, env, updated, false);
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_moved_to_back',
      queueId: updated.queue_id,
      ticketId: updated.id,
      version: response.queue.version,
      eventSeq: updated.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}
