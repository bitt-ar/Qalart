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
import type { VerifiedFirebaseUser } from './auth.js';
import { errorResponse, isJsonContentType, jsonResponse } from './http.js';
import { parseTicketOrderJson, toMinorUnits } from './orders.js';
import type {
  BurdenCustomCategoryRow,
  BurdenPresetRow,
  BurdenRow,
  StoreRow,
  TicketRow,
  WorkerEnv,
} from './types.js';

const MAX_BODY_BYTES = 16 * 1024;
const STANDARD_CAT_SET = new Set<string>(STANDARD_BURDEN_CATEGORIES);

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
  if (text.length > MAX_BODY_BYTES) {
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
  cost_price: number | null;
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
      `SELECT id, name, cost_price, track_stock, stock, food_art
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

  const [queuesRes, customCatsRes, burdensRes, catalogRes] = await db.batch([
    db.prepare(
      'SELECT id, name, status FROM queues WHERE operator_id = ? ORDER BY created_at DESC',
    ).bind(operatorId),
    db.prepare(
      'SELECT * FROM burden_custom_categories WHERE operator_id = ? ORDER BY created_at ASC',
    ).bind(operatorId),
    db.prepare(
      `SELECT * FROM burdens
       WHERE operator_id = ? AND incurred_at BETWEEN ? AND ?
       ORDER BY incurred_at DESC, created_at DESC`,
    ).bind(operatorId, fromMs, toMs),
    db.prepare(
      'SELECT id, name, cost_price, food_art FROM catalog_items WHERE operator_id = ?',
    ).bind(operatorId),
  ]);

  const queueRows = (queuesRes?.results ?? []) as Array<{ id: string; name: string; status: string }>;
  const queueNameMap = new Map<string, string>();
  for (const q of queueRows) queueNameMap.set(q.id, q.name);

  const customCategories = ((customCatsRes?.results ?? []) as BurdenCustomCategoryRow[]).map(
    rowToCustomCategory,
  );
  const customCatLabelMap = new Map<string, string>();
  for (const cc of customCategories) {
    customCatLabelMap.set(`custom:${cc.id}`, cc.name);
  }

  const burdenRows = (burdensRes?.results ?? []) as BurdenRow[];
  const burdens = burdenRows.map(rowToBurden);

  const catalogCostMap = new Map<string, { name: string; costPriceMinor: number | null; foodArt: string | null }>();
  for (const c of (catalogRes?.results ?? []) as Array<{
    id: string;
    name: string;
    cost_price: number | null;
    food_art: string | null;
  }>) {
    catalogCostMap.set(c.id, {
      name: c.name,
      costPriceMinor: c.cost_price !== null && Number.isFinite(c.cost_price) ? toMinorUnits(c.cost_price) : null,
      foodArt: c.food_art,
    });
  }

  // Load tickets, sub-queues, and bans strictly for this operator's queues.
  let completedTickets: TicketRow[] = [];
  let opsTickets: TicketRow[] = [];
  let noShowCount = 0;
  const subQueueNameMap = new Map<string, string>();

  if (queueRows.length > 0) {
    const qIds = queueRows.map((q) => q.id);
    const placeholders = qIds.map(() => '?').join(', ');

    const [completedRes, opsRes, subQueuesRes, bansRes] = await db.batch([
      db.prepare(
        `SELECT * FROM tickets
         WHERE queue_id IN (${placeholders})
           AND status = 'completed'
           AND COALESCE(completed_at, created_at) BETWEEN ? AND ?
         ORDER BY COALESCE(completed_at, created_at) DESC`,
      ).bind(...qIds, fromMs, toMs),
      db.prepare(
        `SELECT * FROM tickets
         WHERE queue_id IN (${placeholders})
           AND created_at BETWEEN ? AND ?
         ORDER BY created_at DESC`,
      ).bind(...qIds, fromMs, toMs),
      db.prepare(
        `SELECT id, name FROM sub_queues WHERE queue_id IN (${placeholders})`,
      ).bind(...qIds),
      db.prepare(
        `SELECT COUNT(*) AS cnt FROM queue_bans
         WHERE queue_id IN (${placeholders})
           AND created_at BETWEEN ? AND ?`,
      ).bind(...qIds, fromMs, toMs),
    ]);

    completedTickets = (completedRes?.results ?? []) as TicketRow[];
    opsTickets = (opsRes?.results ?? []) as TicketRow[];
    for (const sq of (subQueuesRes?.results ?? []) as Array<{ id: string; name: string }>) {
      subQueueNameMap.set(sq.id, sq.name);
    }
    const banCountRow = (bansRes?.results?.[0] ?? null) as { cnt?: number } | null;
    noShowCount = Number(banCountRow?.cnt ?? 0) || 0;
  }

  // ---- Finance math (STRICT ANTI-DOUBLE-COUNTING) ----
  let totalSalesMinor = 0;
  let operationalBurdensMinor = 0;
  let stockPurchasesMinor = 0;
  let monthlyFixedBurdensMinor = 0;
  let productGrossMarginMinor = 0;
  let costedSalesMinor = 0;
  let orderedTicketCount = 0;
  let emptyTicketCount = 0;

  const burdenCatMap = new Map<string, { amountMinor: number; count: number }>();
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

  for (const b of burdens) {
    const day = ensureDay(getUtcDateKey(b.incurredAtMs));
    if (b.kind === 'operational') {
      operationalBurdensMinor += b.amountMinor;
      day.burdensMinor += b.amountMinor;
      if (b.isFixedMonthly) {
        monthlyFixedBurdensMinor += b.amountMinor;
      }
      const cat = burdenCatMap.get(b.categoryKey) ?? { amountMinor: 0, count: 0 };
      cat.amountMinor += b.amountMinor;
      cat.count += 1;
      burdenCatMap.set(b.categoryKey, cat);
    } else {
      stockPurchasesMinor += b.amountMinor;
      day.stockPurchasesMinor += b.amountMinor;
    }
  }

  const catalogPerfMap = new Map<string, HubTopCatalogItem>();
  const salesLedger: HubExportSaleRow[] = [];

  for (const tk of completedTickets) {
    const ts = tk.completed_at ?? tk.created_at;
    const day = ensureDay(getUtcDateKey(ts));
    const orderTotal = Math.max(0, Math.round(tk.order_total ?? 0));
    totalSalesMinor += orderTotal;
    day.salesMinor += orderTotal;
    day.servedCount += 1;

    if (orderTotal > 0) {
      orderedTicketCount += 1;
    } else {
      emptyTicketCount += 1;
    }

    const lines = parseTicketOrderJson(tk.order_json);
    for (const line of lines) {
      const catInfo = catalogCostMap.get(line.itemId);
      const costPriceMinor = catInfo?.costPriceMinor ?? null;
      const lineRev = line.lineTotalMinor;
      const hasCost = costPriceMinor !== null;
      const lineMargin = hasCost ? (line.unitPriceMinor - costPriceMinor) * line.qty : 0;

      if (hasCost) {
        productGrossMarginMinor += lineMargin;
        costedSalesMinor += lineRev;
      }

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

    if (includeLedgers && salesLedger.length < BURDEN_LIMITS.maxExportRows) {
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

  const totalCostsMinor = operationalBurdensMinor + stockPurchasesMinor;
  // STRICT: Product Gross Margin is analytical ONLY and NEVER subtracted here!
  const netCashProfitMinor = totalSalesMinor - totalCostsMinor;
  const daysInReferenceMonth = getDaysInUtcMonth(toMs);
  const dailyFixedOverheadMinor = Math.round(monthlyFixedBurdensMinor / daysInReferenceMonth);
  const trueAovMinor =
    orderedTicketCount > 0 ? Math.round(totalSalesMinor / orderedTicketCount) : 0;
  const marginCoverageRatio =
    totalSalesMinor > 0 ? Math.min(1, Math.max(0, costedSalesMinor / totalSalesMinor)) : 0;

  const burdensByCategory: HubCategoryBreakdown[] = Array.from(burdenCatMap.entries())
    .map(([categoryKey, stat]) => ({
      categoryKey,
      label: customCatLabelMap.get(categoryKey) ?? categoryKey,
      amountMinor: stat.amountMinor,
      count: stat.count,
      sharePercent:
        operationalBurdensMinor > 0
          ? Math.round((stat.amountMinor / operationalBurdensMinor) * 100)
          : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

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
    productGrossMarginMinor,
    costedSalesMinor,
    marginCoverageRatio,
    monthlyFixedBurdensMinor,
    daysInReferenceMonth,
    dailyFixedOverheadMinor,
    monthlyGoalMinor,
    completedTicketCount: completedTickets.length,
    orderedTicketCount,
    emptyTicketCount,
    trueAovMinor,
    burdensByCategory,
    topCatalogItems,
    dailyTrend,
  };

  // ---- Queue Ops math ----
  let servedCount = 0;
  let cancelledCount = 0;
  let enRouteCount = 0;
  let waitSumSec = 0;
  let waitCount = 0;
  let serviceSumSec = 0;
  let serviceCount = 0;
  const peakHours = new Array<number>(24).fill(0);

  const subQueueAgg = new Map<
    string,
    { subQueueId: string | null; name: string; ticketCount: number; servedCount: number; waitSumSec: number; waitCount: number }
  >();
  const callerAgg = new Map<
    string,
    { callerIdentity: string; calledCount: number; servedCount: number; serviceSumSec: number; serviceCount: number }
  >();

  for (const tk of opsTickets) {
    const hour = new Date(tk.created_at).getUTCHours();
    peakHours[hour] = (peakHours[hour] ?? 0) + 1;

    if (tk.status === 'completed') servedCount += 1;
    else if (tk.status === 'cancelled') cancelledCount += 1;
    else if (tk.status === 'en_route') enRouteCount += 1;

    let waitSec: number | null = null;
    if (tk.called_at !== null && tk.called_at >= tk.created_at) {
      waitSec = (tk.called_at - tk.created_at) / 1000;
      waitSumSec += waitSec;
      waitCount += 1;
    }

    let serviceSec: number | null = null;
    if (
      tk.status === 'completed' &&
      tk.completed_at !== null &&
      tk.called_at !== null &&
      tk.completed_at >= tk.called_at
    ) {
      serviceSec = (tk.completed_at - tk.called_at) / 1000;
      serviceSumSec += serviceSec;
      serviceCount += 1;
    }

    if (tk.sub_queue_id) {
      const sqName = subQueueNameMap.get(tk.sub_queue_id) ?? tk.sub_queue_id;
      const entry = subQueueAgg.get(tk.sub_queue_id) ?? {
        subQueueId: tk.sub_queue_id,
        name: sqName,
        ticketCount: 0,
        servedCount: 0,
        waitSumSec: 0,
        waitCount: 0,
      };
      entry.ticketCount += 1;
      if (tk.status === 'completed') entry.servedCount += 1;
      if (waitSec !== null) {
        entry.waitSumSec += waitSec;
        entry.waitCount += 1;
      }
      subQueueAgg.set(tk.sub_queue_id, entry);
    }

    const identity = tk.called_by_identity?.trim();
    if (identity) {
      const entry = callerAgg.get(identity) ?? {
        callerIdentity: identity,
        calledCount: 0,
        servedCount: 0,
        serviceSumSec: 0,
        serviceCount: 0,
      };
      entry.calledCount += 1;
      if (tk.status === 'completed') entry.servedCount += 1;
      if (serviceSec !== null) {
        entry.serviceSumSec += serviceSec;
        entry.serviceCount += 1;
      }
      callerAgg.set(identity, entry);
    }
  }

  const subQueueDistribution: HubSubQueueStat[] = Array.from(subQueueAgg.values())
    .map((s) => ({
      subQueueId: s.subQueueId,
      name: s.name,
      ticketCount: s.ticketCount,
      servedCount: s.servedCount,
      avgWaitSeconds: s.waitCount > 0 ? Math.round(s.waitSumSec / s.waitCount) : 0,
    }))
    .sort((a, b) => b.servedCount - a.servedCount || b.ticketCount - a.ticketCount);

  const callerIdentityStats: HubCallerIdentityStat[] = Array.from(callerAgg.values())
    .map((c) => ({
      callerIdentity: c.callerIdentity,
      calledCount: c.calledCount,
      servedCount: c.servedCount,
      avgServiceSeconds: c.serviceCount > 0 ? Math.round(c.serviceSumSec / c.serviceCount) : 0,
    }))
    .sort((a, b) => b.servedCount - a.servedCount || b.calledCount - a.calledCount);

  const activeQueue = queueRows.find((q) => q.status === 'open') ?? queueRows[0] ?? null;
  const queueOps: HubQueueOpsSummary = {
    queueName: activeQueue?.name ?? 'Main Queue',
    servedCount,
    noShowCount,
    cancelledCount,
    enRouteCount,
    avgWaitSeconds: waitCount > 0 ? Math.round(waitSumSec / waitCount) : 0,
    avgServiceSeconds: serviceCount > 0 ? Math.round(serviceSumSec / serviceCount) : 0,
    peakHours,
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

  const truncated =
    includeLedgers &&
    (completedTickets.length > BURDEN_LIMITS.maxExportRows ||
      burdens.length > BURDEN_LIMITS.maxExportRows);

  return {
    summary,
    salesLedger,
    burdensLedger: includeLedgers ? burdens.slice(0, BURDEN_LIMITS.maxExportRows) : [],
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

  const bundle = await computeHubBundle(env.DB, user.uid, range.fromMs, range.toMs, false);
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

  const bundle = await computeHubBundle(env.DB, user.uid, range.fromMs, range.toMs, true);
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
