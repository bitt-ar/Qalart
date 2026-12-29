import type { VerifiedFirebaseUser } from './auth.js';
import { errorResponse, jsonResponse } from './http.js';
import type { WorkerEnv } from './types.js';

export type PriceHistoryChangeKind =
  | 'create'
  | 'update'
  | 'csv_create'
  | 'csv_update'
  | 'stock_cost'
  | 'delete';

export interface PriceHistoryState {
  priceMinor: number | null;
  costMinor: number | null;
  variantsJson: string | null;
}

export interface PriceHistoryEntry {
  id: string;
  catalogItemId: string;
  changeKind: PriceHistoryChangeKind;
  priceMinor: number | null;
  costMinor: number | null;
  variantsJson: string | null;
  effectiveAt: number;
}

interface PriceHistoryRow {
  id: string;
  catalog_item_id: string;
  change_kind: PriceHistoryChangeKind;
  price_minor: number | null;
  cost_minor: number | null;
  variants_json: string | null;
  effective_at: number;
}

function makePriceHistoryId(): string {
  return `cph_${crypto.randomUUID().replace(/-/g, '')}`;
}

function normalizeMinor(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val) || val < 0) {
    return null;
  }
  return Math.round(val);
}

export function majorToMinorOrNull(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val) || val < 0) {
    return null;
  }
  return Math.round(val * 100);
}

export function priceHistoryStmt(
  db: D1Database,
  operatorId: string,
  catalogItemId: string,
  changeKind: PriceHistoryChangeKind,
  state: PriceHistoryState,
  effectiveAtMs: number,
): D1PreparedStatement {
  const id = makePriceHistoryId();
  return db
    .prepare(
      `INSERT INTO catalog_price_history (
        id, operator_id, catalog_item_id, change_kind, price_minor, cost_minor, variants_json, effective_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      operatorId,
      catalogItemId,
      changeKind,
      normalizeMinor(state.priceMinor),
      normalizeMinor(state.costMinor),
      state.variantsJson ?? null,
      effectiveAtMs,
    );
}

/**
 * Atomic conditional variant of `priceHistoryStmt`: inserts only when the referenced
 * catalog item currently exists for `operatorId`. Used after capped `INSERT ... SELECT`
 * creates and before `DELETE` statements inside the same `env.DB.batch([...])` so
 * cap-hit 409s, nonexistent IDs, cross-tenant probes, and concurrent double-deletes
 * never leave orphan history rows.
 */
export function priceHistoryIfExistsStmt(
  db: D1Database,
  operatorId: string,
  catalogItemId: string,
  changeKind: PriceHistoryChangeKind,
  state: PriceHistoryState,
  effectiveAtMs: number,
): D1PreparedStatement {
  const id = makePriceHistoryId();
  return db
    .prepare(
      `INSERT INTO catalog_price_history (
        id, operator_id, catalog_item_id, change_kind, price_minor, cost_minor, variants_json, effective_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM catalog_items WHERE id = ? AND operator_id = ?)`,
    )
    .bind(
      id,
      operatorId,
      catalogItemId,
      changeKind,
      normalizeMinor(state.priceMinor),
      normalizeMinor(state.costMinor),
      state.variantsJson ?? null,
      effectiveAtMs,
      catalogItemId,
      operatorId,
    );
}

export async function handleGetItemPriceHistory(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  itemId: string,
): Promise<Response> {
  const trimmedItemId = itemId.trim();
  if (!trimmedItemId) {
    return errorResponse(400, 'Invalid item identifier.', request, env);
  }

  const res = await env.DB.prepare(
    `SELECT id, catalog_item_id, change_kind, price_minor, cost_minor, variants_json, effective_at
     FROM catalog_price_history
     WHERE operator_id = ? AND catalog_item_id = ?
     ORDER BY effective_at DESC, rowid DESC
     LIMIT 200`,
  )
    .bind(user.uid, trimmedItemId)
    .all<PriceHistoryRow>();

  const rows = res.results ?? [];
  if (rows.length === 0) {
    const exists = await env.DB.prepare(
      'SELECT 1 AS found FROM catalog_items WHERE id = ? AND operator_id = ? LIMIT 1',
    )
      .bind(trimmedItemId, user.uid)
      .first<{ found: number }>();

    if (!exists) {
      return errorResponse(404, 'Catalog item not found.', request, env);
    }
  }

  const history: PriceHistoryEntry[] = rows.map((row) => ({
    id: row.id,
    catalogItemId: row.catalog_item_id,
    changeKind: row.change_kind,
    priceMinor: row.price_minor,
    costMinor: row.cost_minor,
    variantsJson: row.variants_json,
    effectiveAt: row.effective_at,
  }));

  return jsonResponse({ history }, 200, request, env);
}
