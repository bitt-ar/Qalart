import {
  CATALOG_LIMITS,
  normalizeQueueCode,
  validateOrderItemsInput,
  type CatalogItemVariant,
  type LocaleCode,
  type OrderItemInput,
  type PublicCatalogCategory,
  type PublicCatalogItem,
  type PublicCatalogResponse,
  type TicketMutationResponse,
  type TicketOrderItem,
  type TicketPendingChange,
} from '@qalart/shared';
import type { VerifiedFirebaseUser } from './auth.js';
import { scheduleDispatch } from './dispatch.js';
import { scheduleFcmNotification } from './fcm.js';
import { errorResponse, jsonResponse } from './http.js';
import type {
  CatalogCategoryRow,
  CatalogItemRow,
  OperatorDeviceRow,
  PublicCatalogItemRow,
  QueueRow,
  TicketRow,
  WorkerEnv,
} from './types.js';
import {
  buildGuestStateResponse,
  hasSubQueuesTable,
  isDeviceBanned,
  loadAuthorizedQueue,
  loadAuthorizedQueueAndTicket,
  readJsonBody,
  rowToOperatorTicket,
  rowToQueue,
  teamGuardSql,
  verifyGuestTicketToken,
  type QueueHandlerContext,
} from './queues.js';

export function toMinorUnits(majorPrice: number): number {
  return Math.max(0, Math.round(majorPrice * 100));
}

function parseVariants(raw: string): CatalogItemVariant[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is Record<string, unknown> => !!v && typeof v === 'object')
      .slice(0, CATALOG_LIMITS.maxVariants)
      .map((v, i) => ({
        id: typeof v.id === 'string' && v.id ? v.id : `var_${i + 1}`,
        label: typeof v.label === 'string' ? v.label : '',
        price: typeof v.price === 'number' && Number.isFinite(v.price) ? v.price : 0,
      }))
      .filter((v) => v.label.length > 0 && v.price >= 0);
  } catch {
    return [];
  }
}

export function parseTicketOrderJson(
  raw: string | null | undefined,
  opts?: { includeCost?: boolean },
): TicketOrderItem[] {
  if (!raw) return [];
  const includeCost = opts?.includeCost === true;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: TicketOrderItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      if (typeof r.itemId !== 'string' || typeof r.name !== 'string') continue;
      const qty = typeof r.qty === 'number' && Number.isInteger(r.qty) && r.qty > 0 ? r.qty : 0;
      const unitPriceMinor =
        typeof r.unitPriceMinor === 'number' && Number.isFinite(r.unitPriceMinor) && r.unitPriceMinor >= 0
          ? Math.round(r.unitPriceMinor)
          : 0;
      if (qty === 0) continue;
      const item: TicketOrderItem = {
        itemId: r.itemId,
        variantId: typeof r.variantId === 'string' && r.variantId ? r.variantId : null,
        variantLabel: typeof r.variantLabel === 'string' && r.variantLabel ? r.variantLabel : null,
        name: r.name,
        foodArt: typeof r.foodArt === 'string' && r.foodArt ? r.foodArt : null,
        imagePath: typeof r.imagePath === 'string' && r.imagePath ? r.imagePath : null,
        qty,
        unitPriceMinor,
        lineTotalMinor: unitPriceMinor * qty,
      };
      if (includeCost && 'unitCostMinor' in r) {
        item.unitCostMinor =
          r.unitCostMinor === null
            ? null
            : typeof r.unitCostMinor === 'number' &&
                Number.isFinite(r.unitCostMinor) &&
                r.unitCostMinor >= 0
              ? Math.round(r.unitCostMinor)
              : null;
      }
      out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

export function summarizeOrderCost(
  items: readonly TicketOrderItem[],
): { orderCostMinor: number; costedSalesMinor: number } {
  let orderCostMinor = 0;
  let costedSalesMinor = 0;
  for (const item of items) {
    if (item.unitCostMinor !== null && item.unitCostMinor !== undefined) {
      orderCostMinor += item.unitCostMinor * item.qty;
      costedSalesMinor += item.lineTotalMinor;
    }
  }
  return { orderCostMinor, costedSalesMinor };
}

export function resolveLegacyOrderCost(
  items: readonly TicketOrderItem[],
  costMap: ReadonlyMap<string, number | null>,
): { orderCostMinor: number; costedSalesMinor: number } {
  let orderCostMinor = 0;
  let costedSalesMinor = 0;
  for (const item of items) {
    const unitCost =
      item.unitCostMinor !== undefined ? item.unitCostMinor : (costMap.get(item.itemId) ?? null);
    if (unitCost !== null) {
      orderCostMinor += unitCost * item.qty;
      costedSalesMinor += item.lineTotalMinor;
    }
  }
  return { orderCostMinor, costedSalesMinor };
}

export function parsePendingChangeJson(raw: string | null | undefined): TicketPendingChange | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const items = parseTicketOrderJson(JSON.stringify(parsed.items ?? []));
    const totalMinor = items.reduce((sum, it) => sum + it.lineTotalMinor, 0);
    const submittedAtMs =
      typeof parsed.submittedAtMs === 'number' && Number.isFinite(parsed.submittedAtMs)
        ? parsed.submittedAtMs
        : 0;
    return { items, totalMinor, submittedAtMs };
  } catch {
    return null;
  }
}

export async function hasCatalogItemsTable(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'catalog_items' LIMIT 1",
    )
    .first<{ ok: number }>();
  return Boolean(row);
}

export interface ResolvedOrder {
  items: TicketOrderItem[];
  totalMinor: number;
  orderCostMinor: number;
  costedSalesMinor: number;
  orderJson: string | null;
}

/**
 * Authoritatively resolve Order items from `catalog_items` scoped to `operatorId` so unit cost
 * snapshots are frozen onto the order without ever leaking `unitCostMinor` to public/guest APIs.
 * NEVER trusts client prices, totals, names, or variant labels.
 * Clamps requested quantity against remaining tracked stock (`stock > 0`), rejects out-of-stock (`409`),
 * and ignores stock caps for untracked items (`track_stock = 0`).
 */
export async function resolveAuthoritativeOrder(
  db: D1Database,
  operatorId: string,
  inputs: OrderItemInput[],
): Promise<{ ok: true; value: ResolvedOrder } | { ok: false; status: number; error: string }> {
  if (inputs.length === 0) {
    return {
      ok: true,
      value: { items: [], totalMinor: 0, orderCostMinor: 0, costedSalesMinor: 0, orderJson: null },
    };
  }

  if (!(await hasCatalogItemsTable(db))) {
    return { ok: false, status: 404, error: 'Store catalog is not configured.' };
  }

  const uniqueItemIds = Array.from(new Set(inputs.map((i) => i.itemId)));
  const placeholders = uniqueItemIds.map(() => '?').join(', ');
  const res = await db
    .prepare(
      `SELECT
         id, operator_id, category_id, name, description, price, cost_price,
         track_stock, stock, is_available, variants_json, image_path, food_art, sort_order
       FROM catalog_items
       WHERE operator_id = ? AND id IN (${placeholders})`,
    )
    .bind(operatorId, ...uniqueItemIds)
    .all<CatalogItemRow>();

  const itemMap = new Map<string, CatalogItemRow>();
  for (const row of res.results ?? []) {
    itemMap.set(row.id, row);
  }

  // Track cumulative qty allocated per tracked item across variants so total never exceeds stock.
  const remainingStockByItem = new Map<string, number>();
  const resolved: TicketOrderItem[] = [];

  for (const line of inputs) {
    const row = itemMap.get(line.itemId);
    if (!row) {
      return { ok: false, status: 400, error: `Catalog item "${line.itemId}" was not found.` };
    }
    if (row.is_available !== 1) {
      return { ok: false, status: 409, error: `Item "${row.name}" is currently unavailable.` };
    }

    const variants = parseVariants(row.variants_json);
    let variantId: string | null = null;
    let variantLabel: string | null = null;
    let unitPrice = row.price;

    if (line.variantId) {
      const matched = variants.find((v) => v.id === line.variantId);
      if (!matched) {
        return {
          ok: false,
          status: 400,
          error: `Variant "${line.variantId}" does not exist for "${row.name}".`,
        };
      }
      variantId = matched.id;
      variantLabel = matched.label;
      unitPrice = matched.price > 0 ? matched.price : row.price;
    }

    let effectiveQty = line.qty;
    if (row.track_stock === 1) {
      // Tracked stock is decremented at completion (MAX(0, stock - ?)) rather than reserved at
      // join so abandoned/no-show walk-up tickets never lock shelf stock.
      const currentRemaining = remainingStockByItem.has(row.id)
        ? remainingStockByItem.get(row.id)!
        : Math.max(0, Math.floor(row.stock ?? 0));
      if (currentRemaining <= 0) {
        return { ok: false, status: 409, error: `Item "${row.name}" is out of stock.` };
      }
      effectiveQty = Math.min(line.qty, currentRemaining);
      remainingStockByItem.set(row.id, currentRemaining - effectiveQty);
    }

    const unitPriceMinor = toMinorUnits(unitPrice);
    const unitCostMinor =
      row.cost_price !== null &&
      typeof row.cost_price === 'number' &&
      Number.isFinite(row.cost_price) &&
      row.cost_price >= 0
        ? toMinorUnits(row.cost_price)
        : null;
    resolved.push({
      itemId: row.id,
      variantId,
      variantLabel,
      name: row.name,
      foodArt: row.food_art,
      imagePath: row.image_path,
      qty: effectiveQty,
      unitPriceMinor,
      lineTotalMinor: unitPriceMinor * effectiveQty,
      unitCostMinor,
    });
  }

  const totalMinor = resolved.reduce((sum, item) => sum + item.lineTotalMinor, 0);
  const { orderCostMinor, costedSalesMinor } = summarizeOrderCost(resolved);
  return {
    ok: true,
    value: {
      items: resolved,
      totalMinor,
      orderCostMinor,
      costedSalesMinor,
      orderJson: resolved.length > 0 ? JSON.stringify(resolved) : null,
    },
  };
}

/**
 * Privacy-safe public catalog lookup by Main Queue or Sub-Queue join code.
 * Resolves `operator_id` strictly inside the Worker and NEVER leaks Firebase UIDs.
 */
export async function handleGetPublicCatalogByQueueCode(
  request: Request,
  env: WorkerEnv,
  rawCode: string,
): Promise<Response> {
  const code = normalizeQueueCode(rawCode);
  if (!code) {
    return errorResponse(400, 'code must be 6 alphanumeric characters.', request, env);
  }

  let queue = await env.DB.prepare(
    'SELECT id, operator_id, code FROM queues WHERE code = ? LIMIT 1',
  )
    .bind(code)
    .first<Pick<QueueRow, 'id' | 'operator_id' | 'code'>>();

  if (!queue && (await hasSubQueuesTable(env.DB))) {
    const sub = await env.DB.prepare(
      'SELECT queue_id FROM sub_queues WHERE code = ? AND deleted_at IS NULL LIMIT 1',
    )
      .bind(code)
      .first<{ queue_id: string }>();
    if (sub) {
      queue = await env.DB.prepare(
        'SELECT id, operator_id, code FROM queues WHERE id = ? LIMIT 1',
      )
        .bind(sub.queue_id)
        .first<Pick<QueueRow, 'id' | 'operator_id' | 'code'>>();
    }
  }

  if (!queue) {
    return errorResponse(404, 'Queue not found.', request, env);
  }

  if (!(await hasCatalogItemsTable(env.DB))) {
    const empty: PublicCatalogResponse = {
      operatorId: queue.code,
      categories: [],
      items: [],
    };
    return jsonResponse(empty, 200, request, env);
  }

  const [catsRes, itemsRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT DISTINCT c.*
       FROM catalog_categories c
       INNER JOIN v_public_catalog_items i
         ON i.category_id = c.id AND i.operator_id = c.operator_id
       WHERE c.operator_id = ? AND i.is_available = 1
       ORDER BY c.sort_order ASC, c.created_at ASC`,
    ).bind(queue.operator_id),
    env.DB.prepare(
      `SELECT
         id, operator_id, category_id, name, description, price,
         track_stock, stock, is_available, variants_json, image_path, food_art, sort_order
       FROM v_public_catalog_items
       WHERE operator_id = ? AND is_available = 1
       ORDER BY sort_order ASC, id ASC`,
    ).bind(queue.operator_id),
  ]);

  const categories: PublicCatalogCategory[] = ((catsRes?.results ?? []) as CatalogCategoryRow[]).map(
    (c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sort_order,
    }),
  );
  const items: PublicCatalogItem[] = ((itemsRes?.results ?? []) as PublicCatalogItemRow[]).map(
    (row) => ({
      id: row.id,
      categoryId: row.category_id,
      name: row.name,
      description: row.description,
      price: row.price,
      trackStock: row.track_stock === 1,
      stock: row.track_stock === 1 ? row.stock : null,
      isAvailable: row.is_available === 1,
      variants: parseVariants(row.variants_json),
      imagePath: row.image_path,
      foodArt: row.food_art,
      sortOrder: row.sort_order,
    }),
  );

  // Return queue.code instead of Firebase operator_id to keep owner_uid strictly private.
  const response: PublicCatalogResponse = {
    operatorId: queue.code,
    categories,
    items,
  };
  return jsonResponse(response, 200, request, env);
}

/**
 * Operator Counter POS Order update (`PUT /api/queues/:queueId/tickets/:ticketId/order`).
 * Recomputes prices & total authoritatively from D1 catalog items.
 */
export async function handleUpdateTicketOrder(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid, {
    permission: 'editOrders',
  });
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }
  if (found.queue.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Cannot modify the order of a closed ticket.', request, env);
  }

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const rawRecord =
    body.value && typeof body.value === 'object' && !Array.isArray(body.value)
      ? (body.value as Record<string, unknown>)
      : null;
  if (!rawRecord) {
    return errorResponse(400, 'Request body must be a JSON object.', request, env);
  }

  const validated = validateOrderItemsInput(rawRecord.items, { allowEmpty: true });
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  const resolved = await resolveAuthoritativeOrder(env.DB, found.queue.operator_id, validated.value);
  if (!resolved.ok) {
    return errorResponse(resolved.status, resolved.error, request, env);
  }

  const teamGuard = found.queue.team_id
    ? ` AND ${teamGuardSql('q', { permission: 'editOrders' })}`
    : '';
  const teamGuardBind: string[] = found.queue.team_id ? [user.uid] : [];

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET order_json = ?, order_total = ?, order_cost_minor = ?, costed_sales_minor = ?, pending_change_json = NULL, event_seq = event_seq + 1
       WHERE id = ? AND queue_id = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed'${teamGuard})`,
    ).bind(
      resolved.value.orderJson,
      resolved.value.totalMinor,
      resolved.value.orderCostMinor,
      resolved.value.costedSalesMinor,
      ticketId,
      queueId,
      ...teamGuardBind,
    ),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(queueId),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    if (found.queue.team_id) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
        permission: 'editOrders',
      });
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(refreshed.status, refreshed.error, request, env, undefined, refreshed.code);
  }

  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'ticket_updated',
      queueId: refreshed.queue.id,
      ticketId: refreshed.ticket.id,
      version: refreshed.queue.version,
      eventSeq: refreshed.ticket.event_seq,
    });
  }
  return jsonResponse(response, 200, request, env);
}

/**
 * Guest submits a post-confirmation Change Request (`POST /api/tickets/:ticketId/change-request`).
 * Never overwrites `order_json`; writes `pending_change_json`, dispatches SSE + Operator FCM push.
 */
export async function handleGuestSubmitChangeRequest(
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
  if (ticket.status !== 'waiting') {
    return errorResponse(
      409,
      'Change requests can only be submitted while your ticket is waiting.',
      request,
      env,
    );
  }

  const queue = await env.DB.prepare('SELECT * FROM queues WHERE id = ? LIMIT 1')
    .bind(ticket.queue_id)
    .first<QueueRow>();
  if (!queue || queue.status === 'closed') {
    return errorResponse(409, 'This queue is closed.', request, env);
  }

  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;
  const rawRecord =
    body.value && typeof body.value === 'object' && !Array.isArray(body.value)
      ? (body.value as Record<string, unknown>)
      : null;
  if (!rawRecord) {
    return errorResponse(400, 'Request body must be a JSON object.', request, env);
  }

  const validated = validateOrderItemsInput(rawRecord.items, { allowEmpty: false });
  if (!validated.ok) {
    return errorResponse(400, validated.error, request, env);
  }

  const resolved = await resolveAuthoritativeOrder(env.DB, queue.operator_id, validated.value);
  if (!resolved.ok) {
    return errorResponse(resolved.status, resolved.error, request, env);
  }

  const nowMs = Date.now();
  if (ticket.pending_change_json) {
    try {
      const existingPending = JSON.parse(ticket.pending_change_json) as TicketPendingChange;
      if (
        existingPending &&
        typeof existingPending.submittedAtMs === 'number' &&
        nowMs - existingPending.submittedAtMs < 60_000 &&
        JSON.stringify(existingPending.items) === JSON.stringify(resolved.value.items)
      ) {
        return errorResponse(
          429,
          'Please wait before repeating the same change request.',
          request,
          env,
          { 'Retry-After': '60' },
        );
      }
    } catch {
      // Ignore malformed legacy JSON.
    }
  }
  const pendingChange: TicketPendingChange = {
    items: resolved.value.items,
    totalMinor: resolved.value.totalMinor,
    submittedAtMs: nowMs,
  };

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET pending_change_json = ?, event_seq = event_seq + 1
       WHERE id = ? AND queue_id = ? AND guest_device_id = ?
         AND status = 'waiting'
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')
         AND NOT EXISTS (
           SELECT 1 FROM queue_bans b
           WHERE b.queue_id = tickets.queue_id AND b.guest_device_id = tickets.guest_device_id
         )`,
    ).bind(JSON.stringify(pendingChange), ticket.id, ticket.queue_id, verified.payload.guestDeviceId),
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
    return errorResponse(
      409,
      'Change requests can only be submitted while your ticket is waiting.',
      request,
      env,
    );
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
      type: 'change_request_submitted',
      queueId: updated.queue_id,
      ticketId: updated.id,
      version: response.queue.version,
      eventSeq: updated.event_seq,
    });

    if (hooks.fcm) {
      const devicesRes = await env.DB.prepare(
        `SELECT id, fcm_token, locale
         FROM operator_devices
         WHERE operator_uid = ? AND fcm_token IS NOT NULL`,
      )
        .bind(queue.operator_id)
        .all<Pick<OperatorDeviceRow, 'id' | 'fcm_token' | 'locale'>>();

      const pushes = (devicesRes.results ?? [])
        .filter((d): d is Pick<OperatorDeviceRow, 'id' | 'fcm_token' | 'locale'> & { fcm_token: string } =>
          typeof d.fcm_token === 'string' && d.fcm_token.length >= 16,
        )
        .map((device) => ({
          type: 'operator_alert' as const,
          eventKey: `chg_${updated.id}_${updated.event_seq}`,
          deviceId: device.id,
          fcmToken: device.fcm_token,
          locale: device.locale as LocaleCode,
          bodyLocArgs: [updated.code],
          data: {
            kind: 'change_request_submitted',
            queueId: updated.queue_id,
            ticketId: updated.id,
            ticketCode: updated.code,
          },
        }));

      if (pushes.length > 0) {
        scheduleFcmNotification(hooks.ctx, hooks.fcm, pushes);
      }
    }
  }

  return jsonResponse(response, 200, request, env);
}

/**
 * Guest cancels their own pending Change Request (`DELETE /api/tickets/:ticketId/change-request`).
 */
export async function handleGuestCancelChangeRequest(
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

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET pending_change_json = NULL, event_seq = event_seq + 1
       WHERE id = ? AND queue_id = ? AND guest_device_id = ?
         AND status = 'waiting'
         AND pending_change_json IS NOT NULL
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed')
         AND NOT EXISTS (
           SELECT 1 FROM queue_bans qb
           WHERE qb.queue_id = tickets.queue_id AND qb.guest_device_id = tickets.guest_device_id
         )`,
    ).bind(ticketId, verified.payload.queueId, verified.payload.guestDeviceId),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(verified.payload.queueId),
  ]);

  const updated = await env.DB.prepare(
    'SELECT * FROM tickets WHERE id = ? AND queue_id = ? AND guest_device_id = ? LIMIT 1',
  )
    .bind(ticketId, verified.payload.queueId, verified.payload.guestDeviceId)
    .first<TicketRow>();
  if (!updated) {
    return errorResponse(404, 'Ticket not found.', request, env);
  }

  const response = await buildGuestStateResponse(env.DB, env, updated, false);
  if (hooks && (batchResults[0]?.meta?.changes ?? 0) > 0) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'change_request_resolved',
      queueId: updated.queue_id,
      ticketId: updated.id,
      version: response.queue.version,
      eventSeq: updated.event_seq,
      payload: { decision: 'cancelled' },
    });
  }
  return jsonResponse(response, 200, request, env);
}

/**
 * Operator approves a pending Change Request (`POST /api/queues/:queueId/tickets/:ticketId/change-request/approve`).
 * Atomically promotes `pending_change_json` into `order_json` + updates `order_total`.
 */
export async function handleApproveChangeRequest(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid, {
    permission: 'editOrders',
  });
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }
  if (found.queue.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }
  if (found.ticket.status === 'completed' || found.ticket.status === 'cancelled') {
    return errorResponse(409, 'Ticket is no longer active.', request, env);
  }
  const rawPendingJson = found.ticket.pending_change_json;
  let promotedItems: TicketOrderItem[] | null = null;
  if (rawPendingJson) {
    try {
      const parsedPending = JSON.parse(rawPendingJson) as Record<string, unknown>;
      if (parsedPending && typeof parsedPending === 'object' && !Array.isArray(parsedPending)) {
        promotedItems = parseTicketOrderJson(JSON.stringify(parsedPending.items ?? []), {
          includeCost: true,
        });
      }
    } catch {
      promotedItems = null;
    }
  }
  if (!rawPendingJson || !promotedItems) {
    return errorResponse(409, 'No pending change request on this ticket.', request, env);
  }

  const promotedJson = promotedItems.length > 0 ? JSON.stringify(promotedItems) : null;
  const promotedTotal = promotedItems.reduce((sum, it) => sum + it.lineTotalMinor, 0);
  const { orderCostMinor: promotedCostMinor, costedSalesMinor: promotedCostedSalesMinor } =
    summarizeOrderCost(promotedItems);
  const teamGuard = found.queue.team_id
    ? ` AND ${teamGuardSql('q', { permission: 'editOrders' })}`
    : '';
  const teamGuardBind: string[] = found.queue.team_id ? [user.uid] : [];

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET order_json = ?, order_total = ?, order_cost_minor = ?, costed_sales_minor = ?, pending_change_json = NULL, event_seq = event_seq + 1
       WHERE id = ? AND queue_id = ?
         AND pending_change_json = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed'${teamGuard})`,
    ).bind(
      promotedJson,
      promotedTotal,
      promotedCostMinor,
      promotedCostedSalesMinor,
      ticketId,
      queueId,
      rawPendingJson,
      ...teamGuardBind,
    ),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(queueId),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    if (found.queue.team_id) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
        permission: 'editOrders',
      });
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(409, 'Pending change request was modified or removed.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(refreshed.status, refreshed.error, request, env, undefined, refreshed.code);
  }

  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'change_request_resolved',
      queueId: refreshed.queue.id,
      ticketId: refreshed.ticket.id,
      version: refreshed.queue.version,
      eventSeq: refreshed.ticket.event_seq,
      payload: { decision: 'approved' },
    });
    if (refreshed.ticket.fcm_token) {
      scheduleFcmNotification(hooks.ctx, hooks.fcm, {
        type: 'change_request_resolved',
        ticketId: refreshed.ticket.id,
        queueId: refreshed.queue.id,
        eventSeq: refreshed.ticket.event_seq,
        ticketCode: refreshed.ticket.code,
        decision: 'approved',
        fcmToken: refreshed.ticket.fcm_token,
        locale: refreshed.ticket.locale as LocaleCode,
      });
    }
  }
  return jsonResponse(response, 200, request, env);
}

/**
 * Operator declines a pending Change Request (`POST /api/queues/:queueId/tickets/:ticketId/change-request/decline`).
 * Clears `pending_change_json` while keeping the original `order_json` and `order_total` untouched.
 */
export async function handleDeclineChangeRequest(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  queueId: string,
  ticketId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const found = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid, {
    permission: 'editOrders',
  });
  if (!found.ok) {
    return errorResponse(found.status, found.error, request, env, undefined, found.code);
  }
  if (found.queue.status === 'closed') {
    return errorResponse(409, 'Closed queues are archived and read-only.', request, env);
  }
  const rawPendingJson = found.ticket.pending_change_json;
  if (!rawPendingJson) {
    return errorResponse(409, 'No pending change request on this ticket.', request, env);
  }

  const teamGuard = found.queue.team_id
    ? ` AND ${teamGuardSql('q', { permission: 'editOrders' })}`
    : '';
  const teamGuardBind: string[] = found.queue.team_id ? [user.uid] : [];

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE tickets
       SET pending_change_json = NULL, event_seq = event_seq + 1
       WHERE id = ? AND queue_id = ?
         AND pending_change_json = ?
         AND status IN ('waiting', 'called', 'en_route')
         AND EXISTS (SELECT 1 FROM queues q WHERE q.id = tickets.queue_id AND q.status != 'closed'${teamGuard})`,
    ).bind(ticketId, queueId, rawPendingJson, ...teamGuardBind),
    env.DB.prepare(
      `UPDATE queues
       SET version = version + 1
       WHERE id = ? AND changes() > 0`,
    ).bind(queueId),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    if (found.queue.team_id) {
      const recheck = await loadAuthorizedQueue(env.DB, queueId, user.uid, {
        permission: 'editOrders',
      });
      if (!recheck.ok) {
        return errorResponse(recheck.status, recheck.error, request, env, undefined, recheck.code);
      }
    }
    return errorResponse(409, 'Pending change request was modified or removed.', request, env);
  }

  const refreshed = await loadAuthorizedQueueAndTicket(env.DB, queueId, ticketId, user.uid);
  if (!refreshed.ok) {
    return errorResponse(refreshed.status, refreshed.error, request, env, undefined, refreshed.code);
  }

  const response: TicketMutationResponse = {
    ticket: await rowToOperatorTicket(env, refreshed.ticket),
    queue: rowToQueue(refreshed.queue),
  };
  if (hooks) {
    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'change_request_resolved',
      queueId: refreshed.queue.id,
      ticketId: refreshed.ticket.id,
      version: refreshed.queue.version,
      eventSeq: refreshed.ticket.event_seq,
      payload: { decision: 'declined' },
    });
    if (refreshed.ticket.fcm_token) {
      scheduleFcmNotification(hooks.ctx, hooks.fcm, {
        type: 'change_request_resolved',
        ticketId: refreshed.ticket.id,
        queueId: refreshed.queue.id,
        eventSeq: refreshed.ticket.event_seq,
        ticketCode: refreshed.ticket.code,
        decision: 'declined',
        fcmToken: refreshed.ticket.fcm_token,
        locale: refreshed.ticket.locale as LocaleCode,
      });
    }
  }
  return jsonResponse(response, 200, request, env);
}
