import {
  BURDEN_LIMITS,
  STANDARD_BURDEN_CATEGORIES,
  validateCreateBurdenInput,
  validateCreateBurdenPresetInput,
  validateCustomBurdenCategoryInput,
  validateGoalUpdateInput,
  validateHubDateRange,
  type BurdenEntry,
  type BurdenKind,
  type BurdenPresetRecord,
  type BurdensListResponse,
  type CreateBurdenResponse,
  type CurrencyCode,
  type CustomBurdenCategory,
  type HubCallerIdentityStat,
  type HubCategoryBreakdown,
  type HubDailyTrendPoint,
  type HubExportResponse,
  type HubExportSaleRow,
  type HubFinanceSummary,
  type HubQueueOpsSummary,
  type HubSubQueueStat,
  type HubSummaryResponse,
  type HubTopCatalogItem,
  type SuggestedCostUpdate,
} from '@qalart/shared';
import { hasDailyQueueRollupsTable } from './archive.js';
import type { VerifiedFirebaseUser } from './auth.js';
import { errorResponse, isJsonContentType, jsonResponse } from './http.js';
import { parseTicketOrderJson, resolveLegacyOrderCost, toMinorUnits } from './orders.js';
import { priceHistoryStmt } from './price-history.js';
import type {
  BurdenCustomCategoryRow,
  BurdenPresetRow,
  BurdenRow,
  StoreRow,
  WorkerEnv,
} from './types.js';

const MAX_BODY_BYTES = 16 * 1024;
const STANDARD_CAT_SET = new Set<string>(STANDARD_BURDEN_CATEGORIES);
const textEncoder = new TextEncoder();

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function getUtcMonthKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getDaysInUtcMonth(ms: number): number {
  const d = new Date(ms);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

function getDaysInUtcMonthKey(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    return 30;
  }
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function getUtcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function defaultMonthRange(nowMs: number): { fromMs: number; toMs: number } {
  const d = new Date(nowMs);
  const fromMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0);
  const toMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 23, 59, 59, 999);
  return { fromMs, toMs };
}

function rowToCustomCategory(row: BurdenCustomCategoryRow): CustomBurdenCategory {
  return {
    id: row.id,
    operatorId: row.operator_id,
    name: row.name,
    createdAtMs: row.created_at,
  };
}

function rowToBurden(row: BurdenRow): BurdenEntry {
  return {
    id: row.id,
    operatorId: row.operator_id,
    kind: row.kind as BurdenKind,
    categoryKey: row.category_key,
    title: row.title,
    amountMinor: row.amount_minor,
    quantity: row.quantity,
    unitPriceMinor: row.unit_price_minor,
    catalogItemId: row.catalog_item_id,
    isFixedMonthly: row.is_fixed_monthly === 1,
    incurredAtMs: row.incurred_at,
    note: row.note,
    presetId: row.preset_id,
    createdAtMs: row.created_at,
  };
}

function rowToPreset(row: BurdenPresetRow): BurdenPresetRecord {
  return {
    id: row.id,
    operatorId: row.operator_id,
    kind: row.kind as BurdenKind,
    categoryKey: row.category_key,
    title: row.title,
    amountMinor: row.amount_minor,
    quantity: row.quantity,
    unitPriceMinor: row.unit_price_minor,
    catalogItemId: row.catalog_item_id,
    isFixedMonthly: row.is_fixed_monthly === 1,
    dueDay: row.due_day,
    lastConfirmedMonth: row.last_confirmed_month,
    lastDismissedMonth: row.last_dismissed_month,
    note: row.note,
    createdAtMs: row.created_at,
    updatedAtMs: row.updated_at,
  };
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /unique constraint/i.test(err.message);
}

async function readJsonBody(
  request: Request,
  env: WorkerEnv,
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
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
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      response: errorResponse(400, 'Malformed JSON payload.', request, env),
    };
  }
}

function parseQueryRange(
  url: URL,
  nowMs: number,
): { ok: true; fromMs: number; toMs: number } | { ok: false; error: string } {
  const rawFrom = url.searchParams.get('from');
  const rawTo = url.searchParams.get('to');
  if (rawFrom === null && rawTo === null) {
    const def = defaultMonthRange(nowMs);
    return { ok: true, fromMs: def.fromMs, toMs: def.toMs };
  }
  const parsed = validateHubDateRange(rawFrom, rawTo);
  if (!parsed.ok) return parsed;
  return { ok: true, fromMs: parsed.value.fromMs, toMs: parsed.value.toMs };
}

const MIN_TZ_OFFSET_MINUTES = -840;
const MAX_TZ_OFFSET_MINUTES = 840;

function parseTzOffsetMinutes(
  url: URL,
): { ok: true; tzOffsetMinutes: number } | { ok: false; error: string } {
  const raw = url.searchParams.get('tzOffsetMinutes');
  if (raw === null || raw.trim() === '') {
    return { ok: true, tzOffsetMinutes: 0 };
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    return { ok: false, error: 'tzOffsetMinutes must be an integer between -840 and 840.' };
  }
  if (n < MIN_TZ_OFFSET_MINUTES || n > MAX_TZ_OFFSET_MINUTES) {
    return { ok: false, error: 'tzOffsetMinutes must be between -840 and 840.' };
  }
  return { ok: true, tzOffsetMinutes: n };
}

async function verifyCategoryKeyOwned(
  db: D1Database,
  operatorId: string,
  categoryKey: string,
): Promise<boolean> {
  if (STANDARD_CAT_SET.has(categoryKey)) return true;
  if (!categoryKey.startsWith('custom:')) return false;
  const customId = categoryKey.slice('custom:'.length);
  const row = await db
    .prepare(
      'SELECT id FROM burden_custom_categories WHERE id = ? AND operator_id = ? LIMIT 1',
    )
    .bind(customId, operatorId)
    .first<{ id: string }>();
  return Boolean(row);
}

interface CatalogLookupRow {
  id: string;
  name: string;
  price: number;
  cost_price: number | null;
  variants_json: string | null;
  track_stock: number;
  stock: number | null;
  food_art: string | null;
}

// =========================================================================
// Operational Burdens & Stock Purchases CRUD
// =========================================================================

export async function handleListBurdens(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  url: URL,
): Promise<Response> {
  const nowMs = Date.now();
  const range = parseQueryRange(url, nowMs);
  if (!range.ok) return errorResponse(400, range.error, request, env);

  const currentMonth = getUtcMonthKey(nowMs);
  const [burdensRes, customCatsRes, presetsRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT * FROM burdens
       WHERE operator_id = ? AND incurred_at BETWEEN ? AND ?
       ORDER BY incurred_at DESC, created_at DESC`,
    ).bind(user.uid, range.fromMs, range.toMs),
    env.DB.prepare(
      `SELECT * FROM burden_custom_categories
       WHERE operator_id = ?
       ORDER BY created_at ASC`,
    ).bind(user.uid),
    env.DB.prepare(
      `SELECT * FROM burden_presets
       WHERE operator_id = ?
       ORDER BY created_at ASC`,
    ).bind(user.uid),
  ]);

  const burdens = ((burdensRes?.results ?? []) as BurdenRow[]).map(rowToBurden);
  const customCategories = ((customCatsRes?.results ?? []) as BurdenCustomCategoryRow[]).map(
    rowToCustomCategory,
  );
  const presets = ((presetsRes?.results ?? []) as BurdenPresetRow[]).map(rowToPreset);

  // Confirmation-based monthly reminders: NEVER auto-logged.
  const pendingReminders = presets.filter(
    (p) =>
      p.isFixedMonthly &&
      p.lastConfirmedMonth !== currentMonth &&
      p.lastDismissedMonth !== currentMonth,
  );

  const payload: BurdensListResponse = {
    burdens,
    customCategories,
    presets,
    pendingReminders,
    currentMonth,
  };
  return jsonResponse(payload, 200, request, env);
}

export async function handleCreateBurden(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const parsed = validateCreateBurdenInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const input = parsed.value;
  const categoryKey = input.categoryKey ?? (input.kind === 'stock_purchase' ? 'supplies' : 'other');
  if (!(await verifyCategoryKeyOwned(env.DB, user.uid, categoryKey))) {
    return errorResponse(400, 'Custom category was not found for this operator.', request, env);
  }

  let linkedItem: CatalogLookupRow | null = null;
  if (input.kind === 'stock_purchase' && input.catalogItemId) {
    linkedItem = await env.DB.prepare(
      `SELECT id, name, price, cost_price, variants_json, track_stock, stock, food_art
       FROM catalog_items
       WHERE id = ? AND operator_id = ?
       LIMIT 1`,
    )
      .bind(input.catalogItemId, user.uid)
      .first<CatalogLookupRow>();
    if (!linkedItem) {
      return errorResponse(404, 'Linked catalog item not found.', request, env);
    }
  }

  const nowMs = Date.now();
  const burdenId = makeId('brdn');
  const incurredAtMs = input.incurredAtMs ?? nowMs;
  const note = input.note ?? '';
  const isFixedMonthly = input.kind === 'operational' && input.isFixedMonthly ? 1 : 0;

  // Authoritative server-side total calculation for stock purchases.
  const amountMinor =
    input.kind === 'stock_purchase'
      ? Math.round((input.quantity ?? 0) * (input.unitPriceMinor ?? 0))
      : (input.amountMinor ?? 0);
  if (amountMinor <= 0) {
    return errorResponse(400, 'Calculated amount must be greater than zero.', request, env);
  }

  const title =
    input.title && input.title.trim().length > 0
      ? input.title.trim()
      : linkedItem
        ? `Restock · ${linkedItem.name}`.slice(0, BURDEN_LIMITS.maxTitle)
        : categoryKey;

  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO burdens (
        id, operator_id, kind, category_key, title, amount_minor,
        quantity, unit_price_minor, catalog_item_id, is_fixed_monthly,
        incurred_at, note, preset_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    ).bind(
      burdenId,
      user.uid,
      input.kind,
      categoryKey,
      title,
      amountMinor,
      input.kind === 'stock_purchase' ? (input.quantity ?? null) : null,
      input.kind === 'stock_purchase' ? (input.unitPriceMinor ?? null) : null,
      linkedItem ? linkedItem.id : null,
      isFixedMonthly,
      incurredAtMs,
      note,
      nowMs,
    ),
  ];

  let willReplenish = false;
  let willUpdateCost = false;
  let suggestedCostUpdate: SuggestedCostUpdate | null = null;

  if (input.kind === 'stock_purchase' && linkedItem && input.unitPriceMinor && input.quantity) {
    if (input.replenishStock && linkedItem.track_stock === 1) {
      willReplenish = true;
      statements.push(
        env.DB.prepare(
          `UPDATE catalog_items
           SET stock = COALESCE(stock, 0) + ?, updated_at = ?
           WHERE id = ? AND operator_id = ? AND track_stock = 1`,
        ).bind(input.quantity, nowMs, linkedItem.id, user.uid),
      );
    }

    const currentCostMinor =
      linkedItem.cost_price !== null && Number.isFinite(linkedItem.cost_price)
        ? toMinorUnits(linkedItem.cost_price)
        : null;

    if (input.updateCostPrice) {
      willUpdateCost = true;
      // catalog_items.cost_price is stored in major units (REAL).
      const nextMajorCost = input.unitPriceMinor / 100;
      statements.push(
        env.DB.prepare(
          `UPDATE catalog_items
           SET cost_price = ?, updated_at = ?
           WHERE id = ? AND operator_id = ?`,
        ).bind(nextMajorCost, nowMs, linkedItem.id, user.uid),
        priceHistoryStmt(
          env.DB,
          user.uid,
          linkedItem.id,
          'stock_cost',
          {
            priceMinor: toMinorUnits(linkedItem.price),
            costMinor: toMinorUnits(nextMajorCost),
            variantsJson: linkedItem.variants_json,
          },
          nowMs,
        ),
      );
    } else if (currentCostMinor !== input.unitPriceMinor) {
      suggestedCostUpdate = {
        catalogItemId: linkedItem.id,
        itemName: linkedItem.name,
        currentCostPriceMinor: currentCostMinor,
        suggestedCostPriceMinor: input.unitPriceMinor,
      };
    }
  }

  let createdPresetId: string | null = null;
  if (input.saveAsPreset) {
    createdPresetId = makeId('bpr');
    statements.push(
      env.DB.prepare(
        `INSERT INTO burden_presets (
          id, operator_id, kind, category_key, title, amount_minor,
          quantity, unit_price_minor, catalog_item_id, is_fixed_monthly,
          due_day, last_confirmed_month, last_dismissed_month, note, created_at, updated_at
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?
        WHERE (SELECT COUNT(*) FROM burden_presets WHERE operator_id = ?) < ?`,
      ).bind(
        createdPresetId,
        user.uid,
        input.kind,
        categoryKey,
        title,
        amountMinor,
        input.kind === 'stock_purchase' ? (input.quantity ?? null) : null,
        input.kind === 'stock_purchase' ? (input.unitPriceMinor ?? null) : null,
        linkedItem ? linkedItem.id : null,
        isFixedMonthly,
        isFixedMonthly === 1 ? (input.dueDay ?? 1) : null,
        note,
        nowMs,
        nowMs,
        user.uid,
        BURDEN_LIMITS.maxPresets,
      ),
    );
  }

  // Execute burden log + stock replenishment + optional cost update + optional preset atomically.
  await env.DB.batch(statements);

  const inserted = await env.DB.prepare(
    'SELECT * FROM burdens WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(burdenId, user.uid)
    .first<BurdenRow>();
  if (!inserted) {
    return errorResponse(500, 'Failed to read created burden.', request, env);
  }

  let preset: BurdenPresetRecord | null = null;
  if (createdPresetId) {
    const presetRow = await env.DB.prepare(
      'SELECT * FROM burden_presets WHERE id = ? AND operator_id = ? LIMIT 1',
    )
      .bind(createdPresetId, user.uid)
      .first<BurdenPresetRow>();
    if (presetRow) preset = rowToPreset(presetRow);
  }

  let replenishedStock: { catalogItemId: string; newStock: number } | null = null;
  let updatedCostPrice: { catalogItemId: string; newCostPriceMinor: number } | null = null;
  if (linkedItem && (willReplenish || willUpdateCost)) {
    const refreshedItem = await env.DB.prepare(
      'SELECT stock, cost_price FROM catalog_items WHERE id = ? AND operator_id = ? LIMIT 1',
    )
      .bind(linkedItem.id, user.uid)
      .first<{ stock: number | null; cost_price: number | null }>();
    if (willReplenish && refreshedItem) {
      replenishedStock = {
        catalogItemId: linkedItem.id,
        newStock: refreshedItem.stock ?? 0,
      };
    }
    if (willUpdateCost && refreshedItem && refreshedItem.cost_price !== null) {
      updatedCostPrice = {
        catalogItemId: linkedItem.id,
        newCostPriceMinor: toMinorUnits(refreshedItem.cost_price),
      };
    }
  }

  const response: CreateBurdenResponse = {
    burden: rowToBurden(inserted),
    preset,
    replenishedStock,
    updatedCostPrice,
    suggestedCostUpdate,
  };
  return jsonResponse(response, 201, request, env);
}

export async function handleDeleteBurden(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  burdenId: string,
): Promise<Response> {
  const result = await env.DB.prepare(
    'DELETE FROM burdens WHERE id = ? AND operator_id = ?',
  )
    .bind(burdenId, user.uid)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Burden entry not found.', request, env);
  }
  return jsonResponse({ deleted: true, id: burdenId }, 200, request, env);
}

// =========================================================================
// Custom Burden Categories (Atomic <= 10 Cap per Operator)
// =========================================================================

export async function handleCreateCustomCategory(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const parsed = validateCustomBurdenCategoryInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const dup = await env.DB.prepare(
    `SELECT id FROM burden_custom_categories
     WHERE operator_id = ? AND lower(name) = lower(?)
     LIMIT 1`,
  )
    .bind(user.uid, parsed.value.name)
    .first<{ id: string }>();
  if (dup) {
    return errorResponse(409, 'A custom category with this name already exists.', request, env);
  }

  const id = makeId('bcat');
  const nowMs = Date.now();
  let insertResult: D1Result;
  try {
    insertResult = await env.DB.prepare(
      `INSERT INTO burden_custom_categories (id, operator_id, name, created_at)
       SELECT ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM burden_custom_categories WHERE operator_id = ?) < ?`,
    )
      .bind(id, user.uid, parsed.value.name, nowMs, user.uid, BURDEN_LIMITS.maxCustomCategories)
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return errorResponse(409, 'A custom category with this name already exists.', request, env);
    }
    throw err;
  }

  if ((insertResult.meta?.changes ?? 0) === 0) {
    return errorResponse(
      409,
      `Custom category limit reached (maximum ${BURDEN_LIMITS.maxCustomCategories}).`,
      request,
      env,
    );
  }

  const row = await env.DB.prepare(
    'SELECT * FROM burden_custom_categories WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(id, user.uid)
    .first<BurdenCustomCategoryRow>();
  if (!row) {
    return errorResponse(500, 'Failed to read created custom category.', request, env);
  }
  return jsonResponse(rowToCustomCategory(row), 201, request, env);
}

export async function handleDeleteCustomCategory(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  categoryId: string,
): Promise<Response> {
  const result = await env.DB.prepare(
    'DELETE FROM burden_custom_categories WHERE id = ? AND operator_id = ?',
  )
    .bind(categoryId, user.uid)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Custom category not found.', request, env);
  }
  return jsonResponse({ deleted: true, id: categoryId }, 200, request, env);
}

// =========================================================================
// Burden Presets & Confirmation-Based Monthly Reminders
// =========================================================================

export async function handleCreatePreset(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const parsed = validateCreateBurdenPresetInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const input = parsed.value;
  const categoryKey = input.categoryKey ?? (input.kind === 'stock_purchase' ? 'supplies' : 'other');
  if (!(await verifyCategoryKeyOwned(env.DB, user.uid, categoryKey))) {
    return errorResponse(400, 'Custom category was not found for this operator.', request, env);
  }

  if (input.kind === 'stock_purchase' && input.catalogItemId) {
    const item = await env.DB.prepare(
      'SELECT id FROM catalog_items WHERE id = ? AND operator_id = ? LIMIT 1',
    )
      .bind(input.catalogItemId, user.uid)
      .first<{ id: string }>();
    if (!item) {
      return errorResponse(404, 'Linked catalog item not found.', request, env);
    }
  }

  const amountMinor =
    input.kind === 'stock_purchase'
      ? Math.round((input.quantity ?? 0) * (input.unitPriceMinor ?? 0))
      : (input.amountMinor ?? 0);

  const id = makeId('bpr');
  const nowMs = Date.now();
  const isFixedMonthly = input.kind === 'operational' && input.isFixedMonthly ? 1 : 0;

  const result = await env.DB.prepare(
    `INSERT INTO burden_presets (
      id, operator_id, kind, category_key, title, amount_minor,
      quantity, unit_price_minor, catalog_item_id, is_fixed_monthly,
      due_day, last_confirmed_month, last_dismissed_month, note, created_at, updated_at
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM burden_presets WHERE operator_id = ?) < ?`,
  )
    .bind(
      id,
      user.uid,
      input.kind,
      categoryKey,
      input.title,
      amountMinor,
      input.kind === 'stock_purchase' ? (input.quantity ?? null) : null,
      input.kind === 'stock_purchase' ? (input.unitPriceMinor ?? null) : null,
      input.kind === 'stock_purchase' ? (input.catalogItemId ?? null) : null,
      isFixedMonthly,
      isFixedMonthly === 1 ? (input.dueDay ?? 1) : null,
      input.note ?? '',
      nowMs,
      nowMs,
      user.uid,
      BURDEN_LIMITS.maxPresets,
    )
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return errorResponse(
      409,
      `Preset limit reached (maximum ${BURDEN_LIMITS.maxPresets}).`,
      request,
      env,
    );
  }

  const row = await env.DB.prepare(
    'SELECT * FROM burden_presets WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(id, user.uid)
    .first<BurdenPresetRow>();
  if (!row) {
    return errorResponse(500, 'Failed to read created preset.', request, env);
  }
  return jsonResponse(rowToPreset(row), 201, request, env);
}

export async function handleDeletePreset(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  presetId: string,
): Promise<Response> {
  const result = await env.DB.prepare(
    'DELETE FROM burden_presets WHERE id = ? AND operator_id = ?',
  )
    .bind(presetId, user.uid)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Burden preset not found.', request, env);
  }
  return jsonResponse({ deleted: true, id: presetId }, 200, request, env);
}

export async function handleConfirmPreset(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  presetId: string,
): Promise<Response> {
  const existing = await env.DB.prepare(
    'SELECT * FROM burden_presets WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(presetId, user.uid)
    .first<BurdenPresetRow>();
  if (!existing) {
    return errorResponse(404, 'Burden preset not found.', request, env);
  }

  const nowMs = Date.now();
  const currentMonth = getUtcMonthKey(nowMs);
  if (existing.last_confirmed_month === currentMonth) {
    return errorResponse(409, 'This monthly reminder was already confirmed for the current month.', request, env);
  }

  const burdenId = makeId('brdn');
  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE burden_presets
       SET last_confirmed_month = ?, last_dismissed_month = NULL, updated_at = ?
       WHERE id = ? AND operator_id = ?
         AND (last_confirmed_month IS NULL OR last_confirmed_month != ?)`,
    ).bind(currentMonth, nowMs, presetId, user.uid, currentMonth),
    env.DB.prepare(
      `INSERT INTO burdens (
        id, operator_id, kind, category_key, title, amount_minor,
        quantity, unit_price_minor, catalog_item_id, is_fixed_monthly,
        incurred_at, note, preset_id, created_at
      )
      SELECT ?, operator_id, kind, category_key, title, amount_minor,
             quantity, unit_price_minor, catalog_item_id, is_fixed_monthly,
             ?, note, id, ?
      FROM burden_presets
      WHERE id = ? AND operator_id = ? AND changes() > 0`,
    ).bind(burdenId, nowMs, nowMs, presetId, user.uid),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(409, 'This monthly reminder was already confirmed for the current month.', request, env);
  }

  const [burdenRow, updatedPresetRow] = await Promise.all([
    env.DB.prepare('SELECT * FROM burdens WHERE id = ? AND operator_id = ? LIMIT 1')
      .bind(burdenId, user.uid)
      .first<BurdenRow>(),
    env.DB.prepare('SELECT * FROM burden_presets WHERE id = ? AND operator_id = ? LIMIT 1')
      .bind(presetId, user.uid)
      .first<BurdenPresetRow>(),
  ]);

  if (!burdenRow || !updatedPresetRow) {
    return errorResponse(500, 'Failed to read confirmed burden entry.', request, env);
  }

  return jsonResponse(
    {
      burden: rowToBurden(burdenRow),
      preset: rowToPreset(updatedPresetRow),
    },
    201,
    request,
    env,
  );
}

export async function handleDismissPreset(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  presetId: string,
): Promise<Response> {
  const nowMs = Date.now();
  const currentMonth = getUtcMonthKey(nowMs);
  const result = await env.DB.prepare(
    `UPDATE burden_presets
     SET last_dismissed_month = ?, updated_at = ?
     WHERE id = ? AND operator_id = ?`,
  )
    .bind(currentMonth, nowMs, presetId, user.uid)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Burden preset not found.', request, env);
  }

  const updated = await env.DB.prepare(
    'SELECT * FROM burden_presets WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(presetId, user.uid)
    .first<BurdenPresetRow>();
  if (!updated) {
    return errorResponse(500, 'Failed to read updated preset.', request, env);
  }
  return jsonResponse(rowToPreset(updated), 200, request, env);
}

// =========================================================================
// Monthly Goal Target
// =========================================================================

export async function handleUpdateGoal(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env);
  if (!body.ok) return body.response;

  const parsed = validateGoalUpdateInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const result = await env.DB.prepare(
    `UPDATE stores
     SET monthly_goal_minor = ?, updated_at_ms = ?
     WHERE owner_uid = ?`,
  )
    .bind(parsed.value.monthlyGoalMinor, Date.now(), user.uid)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Store not found.', request, env);
  }
  return jsonResponse({ monthlyGoalMinor: parsed.value.monthlyGoalMinor }, 200, request, env);
}

// =========================================================================
// Indexed SQL Hub Aggregation & Bounded Export Dataset
// =========================================================================

interface CompletedTicketLiteRow {
  id: string;
  queue_id: string;
  sub_queue_id: string | null;
  code: string;
  guest_name: string;
  called_by_identity: string | null;
  completed_at: number | null;
  created_at: number;
  order_total: number;
  order_json: string | null;
  order_cost_minor: number | null;
  costed_sales_minor: number | null;
}

interface ComputedHubBundle {
  summary: HubSummaryResponse;
  salesLedger: HubExportSaleRow[];
  burdensLedger: BurdenEntry[];
  customCategories: CustomBurdenCategory[];
  truncated: boolean;
}

async function computeHubBundle(
  db: D1Database,
  operatorId: string,
  fromMs: number,
  toMs: number,
  includeLedgers: boolean,
  tzOffsetMinutes: number,
): Promise<ComputedHubBundle> {
  const storeRow = await db
    .prepare(
      'SELECT display_name, currency, monthly_goal_minor FROM stores WHERE owner_uid = ? LIMIT 1',
    )
    .bind(operatorId)
    .first<Pick<StoreRow, 'display_name' | 'currency' | 'monthly_goal_minor'>>();

  const storeName = storeRow?.display_name ?? 'Qalart';
  const currency = (storeRow?.currency ?? 'USD') as CurrencyCode;
  const monthlyGoalMinor =
    typeof storeRow?.monthly_goal_minor === 'number' && storeRow.monthly_goal_minor > 0
      ? storeRow.monthly_goal_minor
      : null;

  const rowLimit = BURDEN_LIMITS.maxExportRows + 1;
  const tzOffsetMs = tzOffsetMinutes * 60_000;
  const hasRollups = await hasDailyQueueRollupsTable(db);
  const fromDayUtc = getUtcDateKey(fromMs);
  const toDayUtc = getUtcDateKey(toMs);

  const statements: D1PreparedStatement[] = [
    db.prepare(
      'SELECT id, name, status FROM queues WHERE operator_id = ? ORDER BY created_at DESC',
    ).bind(operatorId),
    db.prepare(
      `SELECT id, operator_id, name, created_at
       FROM burden_custom_categories
       WHERE operator_id = ?
       ORDER BY created_at ASC`,
    ).bind(operatorId),
    db.prepare(
      'SELECT id, name, cost_price, food_art FROM catalog_items WHERE operator_id = ?',
    ).bind(operatorId),
    db.prepare(
      `SELECT id, operator_id, kind, category_key, title, amount_minor,
              quantity, unit_price_minor, catalog_item_id, is_fixed_monthly,
              incurred_at, note, preset_id, created_at
       FROM burdens
       WHERE operator_id = ? AND incurred_at BETWEEN ? AND ?
       ORDER BY incurred_at DESC, created_at DESC
       LIMIT ?`,
    ).bind(operatorId, fromMs, toMs, rowLimit),
    db.prepare(
      `SELECT COALESCE(SUM(CASE WHEN kind = 'operational' THEN amount_minor ELSE 0 END), 0) AS op_minor,
              COALESCE(SUM(CASE WHEN kind = 'stock_purchase' THEN amount_minor ELSE 0 END), 0) AS stock_minor,
              COALESCE(SUM(CASE WHEN kind = 'operational' AND is_fixed_monthly = 1 THEN amount_minor ELSE 0 END), 0) AS fixed_minor
       FROM burdens
       WHERE operator_id = ? AND incurred_at BETWEEN ? AND ?`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      `SELECT category_key,
              COALESCE(SUM(amount_minor), 0) AS amount_minor,
              COUNT(*) AS cnt
       FROM burdens
       WHERE operator_id = ?
         AND kind = 'operational'
         AND incurred_at BETWEEN ? AND ?
       GROUP BY category_key
       ORDER BY amount_minor DESC`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      `SELECT strftime('%Y-%m', incurred_at / 1000, 'unixepoch') AS month_key,
              COALESCE(SUM(amount_minor), 0) AS month_total
       FROM burdens
       WHERE operator_id = ?
         AND kind = 'operational'
         AND is_fixed_monthly = 1
         AND incurred_at BETWEEN ? AND ?
       GROUP BY month_key`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      `SELECT COUNT(*) AS completed_count,
              COALESCE(SUM(CASE WHEN t.order_total > 0 THEN 1 ELSE 0 END), 0) AS ordered_count,
              COALESCE(SUM(CASE WHEN t.order_total > 0 THEN 0 ELSE 1 END), 0) AS empty_count,
              COALESCE(SUM(CASE WHEN t.order_total > 0 THEN t.order_total ELSE 0 END), 0) AS total_sales_minor,
              COALESCE(SUM(t.order_cost_minor), 0) AS product_cost_minor,
              COALESCE(SUM(t.costed_sales_minor), 0) AS costed_sales_minor,
              COALESCE(SUM(CASE WHEN t.order_cost_minor IS NULL AND t.order_json IS NOT NULL THEN 1 ELSE 0 END), 0) AS legacy_cost_rows
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       WHERE q.operator_id = ?
         AND t.status = 'completed'
         AND t.completed_at BETWEEN ? AND ?`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      `SELECT COALESCE(SUM(CASE WHEN t.status = 'completed' AND t.completed_at BETWEEN ? AND ? THEN 1 ELSE 0 END), 0) AS served_count,
              COALESCE(SUM(CASE WHEN t.status = 'cancelled' AND t.cancelled_at BETWEEN ? AND ? THEN 1 ELSE 0 END), 0) AS cancelled_count,
              COALESCE(SUM(CASE WHEN t.status = 'en_route' AND t.created_at BETWEEN ? AND ? THEN 1 ELSE 0 END), 0) AS en_route_count,
              COALESCE(SUM(CASE WHEN t.created_at BETWEEN ? AND ? THEN t.no_show_count ELSE 0 END), 0) AS no_show_count,
              AVG(CASE WHEN t.created_at BETWEEN ? AND ? AND t.called_at IS NOT NULL AND t.called_at >= t.created_at THEN (t.called_at - t.created_at) / 1000.0 END) AS avg_wait_sec,
              AVG(CASE WHEN t.status = 'completed' AND t.completed_at BETWEEN ? AND ? AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at THEN (t.completed_at - t.called_at) / 1000.0 END) AS avg_service_sec,
              COALESCE(SUM(CASE WHEN t.created_at BETWEEN ? AND ? AND t.called_at IS NOT NULL AND t.called_at >= t.created_at THEN (t.called_at - t.created_at) / 1000.0 END), 0) AS wait_sec_sum,
              COUNT(CASE WHEN t.created_at BETWEEN ? AND ? AND t.called_at IS NOT NULL AND t.called_at >= t.created_at THEN 1 END) AS wait_samples,
              COALESCE(SUM(CASE WHEN t.status = 'completed' AND t.completed_at BETWEEN ? AND ? AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at THEN (t.completed_at - t.called_at) / 1000.0 END), 0) AS service_sec_sum,
              COUNT(CASE WHEN t.status = 'completed' AND t.completed_at BETWEEN ? AND ? AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at THEN 1 END) AS service_samples
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       WHERE q.operator_id = ?
         AND (
           t.created_at BETWEEN ? AND ?
           OR t.completed_at BETWEEN ? AND ?
           OR t.cancelled_at BETWEEN ? AND ?
         )`,
    ).bind(
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
      operatorId,
      fromMs, toMs,
      fromMs, toMs,
      fromMs, toMs,
    ),
    db.prepare(
      `SELECT CAST(strftime('%H', (t.created_at + ?) / 1000, 'unixepoch') AS INTEGER) AS hr,
              COUNT(*) AS cnt
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       WHERE q.operator_id = ?
         AND t.created_at BETWEEN ? AND ?
       GROUP BY hr`,
    ).bind(tzOffsetMs, operatorId, fromMs, toMs),
    db.prepare(
      `SELECT t.sub_queue_id AS sub_queue_id,
              COALESCE(sq.name, t.sub_queue_id) AS name,
              COUNT(*) AS ticket_count,
              COALESCE(SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END), 0) AS served_count,
              AVG(CASE WHEN t.called_at IS NOT NULL AND t.called_at >= t.created_at THEN (t.called_at - t.created_at) / 1000.0 END) AS avg_wait_sec
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       LEFT JOIN sub_queues sq ON sq.id = t.sub_queue_id
       WHERE q.operator_id = ?
         AND t.created_at BETWEEN ? AND ?
         AND t.sub_queue_id IS NOT NULL
       GROUP BY t.sub_queue_id
       ORDER BY served_count DESC, ticket_count DESC`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      `SELECT TRIM(t.called_by_identity) AS caller_identity,
              COUNT(*) AS called_count,
              COALESCE(SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END), 0) AS served_count,
              AVG(CASE WHEN t.status = 'completed' AND t.completed_at IS NOT NULL AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at THEN (t.completed_at - t.called_at) / 1000.0 END) AS avg_service_sec
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       WHERE q.operator_id = ?
         AND t.created_at BETWEEN ? AND ?
         AND t.called_by_identity IS NOT NULL
         AND TRIM(t.called_by_identity) != ''
       GROUP BY TRIM(t.called_by_identity)
       ORDER BY served_count DESC, called_count DESC`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      `SELECT t.id, t.queue_id, t.sub_queue_id, t.code, t.guest_name, t.called_by_identity,
              t.completed_at, t.created_at, t.order_total, t.order_json,
              t.order_cost_minor, t.costed_sales_minor
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       WHERE q.operator_id = ?
         AND t.status = 'completed'
         AND t.completed_at BETWEEN ? AND ?
       ORDER BY t.completed_at DESC
       LIMIT ?`,
    ).bind(operatorId, fromMs, toMs, rowLimit),
    db.prepare(
      `SELECT strftime('%Y-%m-%d', COALESCE(t.completed_at, t.created_at) / 1000, 'unixepoch') AS day_utc,
              COUNT(*) AS served_count,
              COALESCE(SUM(CASE WHEN t.order_total > 0 THEN t.order_total ELSE 0 END), 0) AS sales_minor
       FROM tickets t
       INNER JOIN queues q ON q.id = t.queue_id
       WHERE q.operator_id = ?
         AND t.status = 'completed'
         AND t.completed_at BETWEEN ? AND ?
       GROUP BY day_utc`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      `SELECT strftime('%Y-%m-%d', incurred_at / 1000, 'unixepoch') AS day_utc,
              kind,
              COALESCE(SUM(amount_minor), 0) AS amount_minor
       FROM burdens
       WHERE operator_id = ?
         AND incurred_at BETWEEN ? AND ?
       GROUP BY day_utc, kind`,
    ).bind(operatorId, fromMs, toMs),
  ];

  let subQueuesResultIdx = -1;
  if (includeLedgers) {
    subQueuesResultIdx = statements.length;
    statements.push(
      db.prepare(
        `SELECT sq.id, sq.name
         FROM sub_queues sq
         INNER JOIN queues q ON q.id = sq.queue_id
         WHERE q.operator_id = ?`,
      ).bind(operatorId),
    );
  }

  let rollupsResultIdx = -1;
  if (hasRollups) {
    rollupsResultIdx = statements.length;
    statements.push(
      db.prepare(
        `SELECT day_utc,
                COALESCE(SUM(served_count), 0) AS served_count,
                COALESCE(SUM(cancelled_count), 0) AS cancelled_count,
                COALESCE(SUM(no_show_count), 0) AS no_show_count,
                COALESCE(SUM(en_route_count), 0) AS en_route_count,
                COALESCE(SUM(ordered_ticket_count), 0) AS ordered_ticket_count,
                COALESCE(SUM(empty_ticket_count), 0) AS empty_ticket_count,
                COALESCE(SUM(total_sales_minor), 0) AS total_sales_minor,
                COALESCE(SUM(total_product_cost_minor), 0) AS total_product_cost_minor,
                COALESCE(SUM(total_costed_sales_minor), 0) AS total_costed_sales_minor,
                COALESCE(SUM(total_wait_sec), 0) AS total_wait_sec,
                COALESCE(SUM(wait_samples), 0) AS wait_samples,
                COALESCE(SUM(total_service_sec), 0) AS total_service_sec,
                COALESCE(SUM(service_samples), 0) AS service_samples
         FROM daily_queue_rollups
         WHERE operator_id = ? AND day_utc BETWEEN ? AND ?
         GROUP BY day_utc
         ORDER BY day_utc ASC`,
      ).bind(operatorId, fromDayUtc, toDayUtc),
    );
  }

  const results = await db.batch(statements);
  const queueRows = (results[0]?.results ?? []) as Array<{ id: string; name: string; status: string }>;
  const customCategories = ((results[1]?.results ?? []) as BurdenCustomCategoryRow[]).map(
    rowToCustomCategory,
  );
  const catalogRows = (results[2]?.results ?? []) as Array<{
    id: string;
    name: string;
    cost_price: number | null;
    food_art: string | null;
  }>;
  const burdenRows = (results[3]?.results ?? []) as BurdenRow[];
  const burdensAggRow = (results[4]?.results?.[0] ?? null) as {
    op_minor?: number;
    stock_minor?: number;
    fixed_minor?: number;
  } | null;
  const burdensCatRows = (results[5]?.results ?? []) as Array<{
    category_key: string;
    amount_minor: number;
    cnt: number;
  }>;
  const fixedMonthRows = (results[6]?.results ?? []) as Array<{
    month_key: string;
    month_total: number;
  }>;
  const financeAggRow = (results[7]?.results?.[0] ?? null) as {
    completed_count?: number;
    ordered_count?: number;
    empty_count?: number;
    total_sales_minor?: number;
    product_cost_minor?: number;
    costed_sales_minor?: number;
    legacy_cost_rows?: number;
  } | null;
  const opsAggRow = (results[8]?.results?.[0] ?? null) as {
    served_count?: number;
    cancelled_count?: number;
    en_route_count?: number;
    no_show_count?: number;
    avg_wait_sec?: number | null;
    avg_service_sec?: number | null;
    wait_sec_sum?: number | null;
    wait_samples?: number | null;
    service_sec_sum?: number | null;
    service_samples?: number | null;
  } | null;
  const peakHourRows = (results[9]?.results ?? []) as Array<{ hr: number; cnt: number }>;
  const subQueueAggRows = (results[10]?.results ?? []) as Array<{
    sub_queue_id: string | null;
    name: string;
    ticket_count: number;
    served_count: number;
    avg_wait_sec: number | null;
  }>;
  const callerAggRows = (results[11]?.results ?? []) as Array<{
    caller_identity: string;
    called_count: number;
    served_count: number;
    avg_service_sec: number | null;
  }>;
  const completedRows = (results[12]?.results ?? []) as CompletedTicketLiteRow[];
  const dailyCompletedRows = (results[13]?.results ?? []) as Array<{
    day_utc: string;
    served_count: number;
    sales_minor: number;
  }>;
  const dailyBurdensRows = (results[14]?.results ?? []) as Array<{
    day_utc: string;
    kind: string;
    amount_minor: number;
  }>;

  const queueNameMap = new Map<string, string>();
  for (const q of queueRows) queueNameMap.set(q.id, q.name);

  const customCatLabelMap = new Map<string, string>();
  for (const cc of customCategories) {
    customCatLabelMap.set(`custom:${cc.id}`, cc.name);
  }

  const catalogCostMap = new Map<string, { name: string; costPriceMinor: number | null; foodArt: string | null }>();
  const simpleCostMap = new Map<string, number | null>();
  for (const c of catalogRows) {
    const costPriceMinor =
      c.cost_price !== null && Number.isFinite(c.cost_price) ? toMinorUnits(c.cost_price) : null;
    catalogCostMap.set(c.id, {
      name: c.name,
      costPriceMinor,
      foodArt: c.food_art,
    });
    simpleCostMap.set(c.id, costPriceMinor);
  }

  const subQueueNameMap = new Map<string, string>();
  if (includeLedgers && subQueuesResultIdx >= 0) {
    for (const sq of (results[subQueuesResultIdx]?.results ?? []) as Array<{ id: string; name: string }>) {
      subQueueNameMap.set(sq.id, sq.name);
    }
  }

  const rollupRows = (rollupsResultIdx >= 0 ? (results[rollupsResultIdx]?.results ?? []) : []) as Array<{
    day_utc: string;
    served_count: number;
    cancelled_count: number;
    no_show_count: number;
    en_route_count: number;
    ordered_ticket_count: number;
    empty_ticket_count: number;
    total_sales_minor: number;
    total_product_cost_minor: number;
    total_costed_sales_minor: number;
    total_wait_sec: number;
    wait_samples: number;
    total_service_sec: number;
    service_samples: number;
  }>;

  let rollupServedCount = 0;
  let rollupCancelledCount = 0;
  let rollupNoShowCount = 0;
  let rollupEnRouteCount = 0;
  let rollupOrderedCount = 0;
  let rollupEmptyCount = 0;
  let rollupSalesMinor = 0;
  let rollupProductCostMinor = 0;
  let rollupCostedSalesMinor = 0;
  let rollupWaitSecSum = 0;
  let rollupWaitSamples = 0;
  let rollupServiceSecSum = 0;
  let rollupServiceSamples = 0;
  for (const r of rollupRows) {
    rollupServedCount += Math.round(Number(r.served_count ?? 0));
    rollupCancelledCount += Math.round(Number(r.cancelled_count ?? 0));
    rollupNoShowCount += Math.round(Number(r.no_show_count ?? 0));
    rollupEnRouteCount += Math.round(Number(r.en_route_count ?? 0));
    rollupOrderedCount += Math.round(Number(r.ordered_ticket_count ?? 0));
    rollupEmptyCount += Math.round(Number(r.empty_ticket_count ?? 0));
    rollupSalesMinor += Math.round(Number(r.total_sales_minor ?? 0));
    rollupProductCostMinor += Math.round(Number(r.total_product_cost_minor ?? 0));
    rollupCostedSalesMinor += Math.round(Number(r.total_costed_sales_minor ?? 0));
    rollupWaitSecSum += Number(r.total_wait_sec ?? 0);
    rollupWaitSamples += Math.round(Number(r.wait_samples ?? 0));
    rollupServiceSecSum += Number(r.total_service_sec ?? 0);
    rollupServiceSamples += Math.round(Number(r.service_samples ?? 0));
  }

  const completedTruncated = completedRows.length > BURDEN_LIMITS.maxExportRows;
  const burdensTruncated = burdenRows.length > BURDEN_LIMITS.maxExportRows;
  const boundedCompleted = completedTruncated
    ? completedRows.slice(0, BURDEN_LIMITS.maxExportRows)
    : completedRows;
  const boundedBurdens = burdensTruncated
    ? burdenRows.slice(0, BURDEN_LIMITS.maxExportRows)
    : burdenRows;
  const burdens = boundedBurdens.map(rowToBurden);

  // ---- Finance math (STRICT ANTI-DOUBLE-COUNTING, exact SQL headline totals + daily_queue_rollups) ----
  const totalSalesMinor = Math.round(Number(financeAggRow?.total_sales_minor ?? 0)) + rollupSalesMinor;
  const completedTicketCount = Math.round(Number(financeAggRow?.completed_count ?? 0)) + rollupServedCount;
  const orderedTicketCount = Math.round(Number(financeAggRow?.ordered_count ?? 0)) + rollupOrderedCount;
  const emptyTicketCount = Math.round(Number(financeAggRow?.empty_count ?? 0)) + rollupEmptyCount;
  const operationalBurdensMinor = Math.round(Number(burdensAggRow?.op_minor ?? 0));
  const stockPurchasesMinor = Math.round(Number(burdensAggRow?.stock_minor ?? 0));
  const monthlyFixedBurdensMinor = Math.round(Number(burdensAggRow?.fixed_minor ?? 0));

  let legacyFallbackCostMinor = 0;
  let legacyFallbackCostedSalesMinor = 0;

  const dailyMap = new Map<string, HubDailyTrendPoint>();
  const ensureDay = (dateKey: string): HubDailyTrendPoint => {
    let d = dailyMap.get(dateKey);
    if (!d) {
      d = {
        date: dateKey,
        salesMinor: 0,
        burdensMinor: 0,
        stockPurchasesMinor: 0,
        netCashProfitMinor: 0,
        servedCount: 0,
      };
      dailyMap.set(dateKey, d);
    }
    return d;
  };

  for (const r of dailyBurdensRows) {
    const day = ensureDay(r.day_utc);
    const amountMinor = Math.round(Number(r.amount_minor ?? 0));
    if (r.kind === 'operational') {
      day.burdensMinor += amountMinor;
    } else {
      day.stockPurchasesMinor += amountMinor;
    }
  }

  for (const r of dailyCompletedRows) {
    const day = ensureDay(r.day_utc);
    day.salesMinor += Math.round(Number(r.sales_minor ?? 0));
    day.servedCount += Math.round(Number(r.served_count ?? 0));
  }

  const catalogPerfMap = new Map<string, HubTopCatalogItem>();
  const salesLedger: HubExportSaleRow[] = [];

  for (const r of rollupRows) {
    const day = ensureDay(r.day_utc);
    day.salesMinor += Math.round(Number(r.total_sales_minor ?? 0));
    day.servedCount += Math.round(Number(r.served_count ?? 0));
  }

  for (const tk of boundedCompleted) {
    const ts = tk.completed_at ?? tk.created_at;
    const orderTotal = Math.max(0, Math.round(tk.order_total ?? 0));

    const lines = parseTicketOrderJson(tk.order_json, { includeCost: true });
    if (tk.order_cost_minor === null && tk.order_json !== null) {
      const legacyCost = resolveLegacyOrderCost(lines, simpleCostMap);
      legacyFallbackCostMinor += legacyCost.orderCostMinor;
      legacyFallbackCostedSalesMinor += legacyCost.costedSalesMinor;
    }
    for (const line of lines) {
      const catInfo = catalogCostMap.get(line.itemId);
      const costPriceMinor =
        line.unitCostMinor !== undefined
          ? line.unitCostMinor
          : (catInfo?.costPriceMinor ?? null);
      const lineRev = line.lineTotalMinor;
      const hasCost = costPriceMinor !== null;
      const lineMargin = hasCost ? (line.unitPriceMinor - costPriceMinor) * line.qty : 0;

      const existingItem = catalogPerfMap.get(line.itemId);
      if (existingItem) {
        existingItem.unitsSold += line.qty;
        existingItem.revenueMinor += lineRev;
        if (hasCost) {
          existingItem.grossMarginMinor = (existingItem.grossMarginMinor ?? 0) + lineMargin;
          existingItem.hasCostPrice = true;
        }
      } else {
        catalogPerfMap.set(line.itemId, {
          itemId: line.itemId,
          name: line.name,
          foodArt: line.foodArt ?? catInfo?.foodArt ?? null,
          unitsSold: line.qty,
          revenueMinor: lineRev,
          grossMarginMinor: hasCost ? lineMargin : null,
          hasCostPrice: hasCost,
        });
      }
    }

    if (includeLedgers) {
      salesLedger.push({
        ticketId: tk.id,
        ticketCode: tk.code,
        queueName: queueNameMap.get(tk.queue_id) ?? '',
        subQueueName: tk.sub_queue_id ? (subQueueNameMap.get(tk.sub_queue_id) ?? '') : '',
        guestName: tk.guest_name,
        callerIdentity: tk.called_by_identity ?? '',
        completedAtMs: ts,
        orderTotalMinor: orderTotal,
        itemsSummary: lines
          .map((l) => `${l.qty}x ${l.name}${l.variantLabel ? ` (${l.variantLabel})` : ''}`)
          .join(', '),
      });
    }
  }

  const costedSalesMinor =
    Math.round(Number(financeAggRow?.costed_sales_minor ?? 0)) +
    rollupCostedSalesMinor +
    legacyFallbackCostedSalesMinor;
  const productCostMinor =
    Math.round(Number(financeAggRow?.product_cost_minor ?? 0)) +
    rollupProductCostMinor +
    legacyFallbackCostMinor;
  const productGrossMarginMinor = costedSalesMinor - productCostMinor;
  const legacyCostedTicketCount = Math.round(Number(financeAggRow?.legacy_cost_rows ?? 0));

  const totalCostsMinor = operationalBurdensMinor + stockPurchasesMinor;
  // STRICT: Product Gross Margin is analytical ONLY and NEVER subtracted here!
  const netCashProfitMinor = totalSalesMinor - totalCostsMinor;
  const daysInReferenceMonth = getDaysInUtcMonth(toMs);

  // Multi-month fixed overhead: group by UTC YYYY-MM, divide each month by its calendar days,
  // and average those monthly daily rates so 3 months of rent -> 1x daily rate (not 3x!).
  const monthRates = fixedMonthRows
    .filter((r) => typeof r.month_key === 'string' && r.month_key.length === 7)
    .map((r) => Number(r.month_total ?? 0) / getDaysInUtcMonthKey(r.month_key));
  const dailyFixedOverheadMinor =
    monthRates.length > 0
      ? Math.round(monthRates.reduce((acc, rate) => acc + rate, 0) / monthRates.length)
      : 0;

  const trueAovMinor =
    orderedTicketCount > 0 ? Math.round(totalSalesMinor / orderedTicketCount) : 0;
  const marginCoverageRatio =
    totalSalesMinor > 0 ? Math.min(1, Math.max(0, costedSalesMinor / totalSalesMinor)) : 0;

  const burdensByCategory: HubCategoryBreakdown[] = burdensCatRows.map((row) => {
    const amountMinor = Math.round(Number(row.amount_minor ?? 0));
    return {
      categoryKey: row.category_key,
      label: customCatLabelMap.get(row.category_key) ?? row.category_key,
      amountMinor,
      count: Math.round(Number(row.cnt ?? 0)),
      sharePercent:
        operationalBurdensMinor > 0
          ? Math.round((amountMinor / operationalBurdensMinor) * 100)
          : 0,
    };
  });

  const topCatalogItems: HubTopCatalogItem[] = Array.from(catalogPerfMap.values()).sort(
    (a, b) => b.revenueMinor - a.revenueMinor || b.unitsSold - a.unitsSold,
  );

  const dailyTrend: HubDailyTrendPoint[] = Array.from(dailyMap.values())
    .map((d) => ({
      ...d,
      netCashProfitMinor: d.salesMinor - (d.burdensMinor + d.stockPurchasesMinor),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const finance: HubFinanceSummary = {
    totalSalesMinor,
    operationalBurdensMinor,
    stockPurchasesMinor,
    totalCostsMinor,
    netCashProfitMinor,
    productCostMinor,
    productGrossMarginMinor,
    costedSalesMinor,
    legacyCostedTicketCount,
    marginCoverageRatio,
    monthlyFixedBurdensMinor,
    daysInReferenceMonth,
    dailyFixedOverheadMinor,
    monthlyGoalMinor,
    completedTicketCount,
    orderedTicketCount,
    emptyTicketCount,
    trueAovMinor,
    burdensByCategory,
    topCatalogItems,
    dailyTrend,
  };

  // ---- Queue Ops math (exact SQL aggregates + timezone-aware 24h peak hours) ----
  const peakHours = new Array<number>(24).fill(0);
  for (const row of peakHourRows) {
    const hr = Number(row.hr);
    if (Number.isInteger(hr) && hr >= 0 && hr < 24) {
      peakHours[hr] = Math.round(Number(row.cnt ?? 0));
    }
  }

  const subQueueDistribution: HubSubQueueStat[] = subQueueAggRows.map((s) => ({
    subQueueId: s.sub_queue_id,
    name: s.name,
    ticketCount: Math.round(Number(s.ticket_count ?? 0)),
    servedCount: Math.round(Number(s.served_count ?? 0)),
    avgWaitSeconds:
      s.avg_wait_sec !== null && s.avg_wait_sec !== undefined
        ? Math.round(Number(s.avg_wait_sec))
        : 0,
  }));

  const callerIdentityStats: HubCallerIdentityStat[] = callerAggRows.map((c) => ({
    callerIdentity: c.caller_identity,
    calledCount: Math.round(Number(c.called_count ?? 0)),
    servedCount: Math.round(Number(c.served_count ?? 0)),
    avgServiceSeconds:
      c.avg_service_sec !== null && c.avg_service_sec !== undefined
        ? Math.round(Number(c.avg_service_sec))
        : 0,
  }));

  const rawWaitSecSum = Number(opsAggRow?.wait_sec_sum ?? 0);
  const rawWaitSamples = Math.round(Number(opsAggRow?.wait_samples ?? 0));
  const totalWaitSamples = rawWaitSamples + rollupWaitSamples;
  const rawServiceSecSum = Number(opsAggRow?.service_sec_sum ?? 0);
  const rawServiceSamples = Math.round(Number(opsAggRow?.service_samples ?? 0));
  const totalServiceSamples = rawServiceSamples + rollupServiceSamples;

  const activeQueue = queueRows.find((q) => q.status === 'open') ?? queueRows[0] ?? null;
  const queueOps: HubQueueOpsSummary = {
    queueName: activeQueue?.name ?? 'Main Queue',
    servedCount: Math.round(Number(opsAggRow?.served_count ?? 0)) + rollupServedCount,
    noShowCount: Math.round(Number(opsAggRow?.no_show_count ?? 0)) + rollupNoShowCount,
    cancelledCount: Math.round(Number(opsAggRow?.cancelled_count ?? 0)) + rollupCancelledCount,
    enRouteCount: Math.round(Number(opsAggRow?.en_route_count ?? 0)) + rollupEnRouteCount,
    avgWaitSeconds:
      totalWaitSamples > 0
        ? Math.round((rawWaitSecSum + rollupWaitSecSum) / totalWaitSamples)
        : 0,
    avgServiceSeconds:
      totalServiceSamples > 0
        ? Math.round((rawServiceSecSum + rollupServiceSecSum) / totalServiceSamples)
        : 0,
    peakHours,
    tzOffsetMinutes,
    subQueueDistribution,
    callerIdentityStats,
  };

  const summary: HubSummaryResponse = {
    fromMs,
    toMs,
    currency,
    storeName,
    finance,
    queueOps,
  };

  const truncated = includeLedgers && (completedTruncated || burdensTruncated);

  return {
    summary,
    salesLedger,
    burdensLedger: includeLedgers ? burdens : [],
    customCategories,
    truncated,
  };
}

export async function handleGetHubSummary(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  url: URL,
): Promise<Response> {
  const range = parseQueryRange(url, Date.now());
  if (!range.ok) return errorResponse(400, range.error, request, env);
  const tz = parseTzOffsetMinutes(url);
  if (!tz.ok) return errorResponse(400, tz.error, request, env);

  const bundle = await computeHubBundle(
    env.DB,
    user.uid,
    range.fromMs,
    range.toMs,
    false,
    tz.tzOffsetMinutes,
  );
  return jsonResponse(bundle.summary, 200, request, env);
}

export async function handleGetHubExport(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  url: URL,
): Promise<Response> {
  const range = parseQueryRange(url, Date.now());
  if (!range.ok) return errorResponse(400, range.error, request, env);
  const tz = parseTzOffsetMinutes(url);
  if (!tz.ok) return errorResponse(400, tz.error, request, env);

  const bundle = await computeHubBundle(
    env.DB,
    user.uid,
    range.fromMs,
    range.toMs,
    true,
    tz.tzOffsetMinutes,
  );
  const payload: HubExportResponse = {
    fromMs: range.fromMs,
    toMs: range.toMs,
    currency: bundle.summary.currency,
    storeName: bundle.summary.storeName,
    summary: bundle.summary,
    salesLedger: bundle.salesLedger,
    burdensLedger: bundle.burdensLedger,
    customCategories: bundle.customCategories,
    truncated: bundle.truncated,
  };
  return jsonResponse(payload, 200, request, env);
}
