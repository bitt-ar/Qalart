import {
  CATALOG_LIMITS,
  SAFE_IMAGE_ID_RE,
  STREAM_TOKEN_TTL_MS,
  signToken,
  validateBulkCatalogAction,
  validateCatalogImportInput,
  validateCreateCatalogItemInput,
  validateCreateCategoryInput,
  validateUpdateCatalogItemInput,
  validateUpdateCategoryInput,
  type CatalogCategory,
  type CatalogItem,
  type CatalogItemVariant,
  type CatalogSnapshot,
  type ImageUploadTokenPayload,
  type ImageUploadTokenResponse,
  type PublicCatalogCategory,
  type PublicCatalogItem,
  type PublicCatalogResponse,
} from '@qalart/shared';
import type { VerifiedFirebaseUser } from './auth.js';
import { type OracleImageDeleter } from './dispatch.js';
import { errorResponse, isJsonContentType, jsonResponse } from './http.js';
import {
  majorToMinorOrNull,
  priceHistoryIfExistsStmt,
  priceHistoryStmt,
} from './price-history.js';

export interface CatalogCleanupHooks {
  ctx?: Pick<ExecutionContext, 'waitUntil'>;
  deleteOracleImage?: OracleImageDeleter;
}

async function cleanupUnreferencedOperatorImages(
  db: D1Database,
  operatorId: string,
  candidatePaths: Array<string | null | undefined>,
  hooks?: CatalogCleanupHooks,
): Promise<void> {
  if (!hooks?.deleteOracleImage) return;
  const deleter = hooks.deleteOracleImage;
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const p of candidatePaths) {
    if (
      typeof p === 'string' &&
      p.length > 0 &&
      !seen.has(p) &&
      imagePathMatchesOperator(p, operatorId)
    ) {
      seen.add(p);
      unique.push(p);
    }
  }
  if (unique.length === 0) return;

  const runCleanup = async (): Promise<void> => {
    const countResults = await db.batch<{ cnt: number }>(
      unique.map((imgPath) =>
        db
          .prepare('SELECT COUNT(*) AS cnt FROM catalog_items WHERE operator_id = ? AND image_path = ?')
          .bind(operatorId, imgPath),
      ),
    );
    const deletions: Array<Promise<void>> = [];
    for (let i = 0; i < unique.length; i += 1) {
      const cnt = Number(countResults[i]?.results?.[0]?.cnt ?? 0);
      if (cnt === 0) {
        deletions.push(deleter(operatorId, unique[i]!));
      }
    }
    if (deletions.length > 0) {
      await Promise.allSettled(deletions);
    }
  };

  if (hooks.ctx && typeof hooks.ctx.waitUntil === 'function') {
    hooks.ctx.waitUntil(runCleanup().catch(() => undefined));
    return;
  }
  await runCleanup().catch(() => undefined);
}
import type {
  CatalogCategoryRow,
  CatalogItemRow,
  PublicCatalogItemRow,
  WorkerEnv,
} from './types.js';

const MAX_ITEM_BODY_BYTES = 16 * 1024;
const MAX_IMPORT_BODY_BYTES = 256 * 1024;

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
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
      .filter((v) => v.label.length > 0);
  } catch {
    return [];
  }
}

function rowToCategory(row: CatalogCategoryRow): CatalogCategory {
  return {
    id: row.id,
    operatorId: row.operator_id,
    name: row.name,
    sortOrder: row.sort_order,
    createdAtMs: row.created_at,
    updatedAtMs: row.updated_at,
  };
}

function rowToPublicCategory(row: CatalogCategoryRow): PublicCatalogCategory {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
  };
}

function rowToItem(row: CatalogItemRow): CatalogItem {
  return {
    id: row.id,
    operatorId: row.operator_id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    price: row.price,
    costPrice: row.cost_price,
    trackStock: row.track_stock === 1,
    stock: row.track_stock === 1 ? row.stock : null,
    lowStockThreshold: row.track_stock === 1 ? row.low_stock_threshold : null,
    isAvailable: row.is_available === 1,
    variants: parseVariants(row.variants_json),
    imagePath: row.image_path,
    foodArt: row.food_art,
    sortOrder: row.sort_order,
    createdAtMs: row.created_at,
    updatedAtMs: row.updated_at,
  };
}

function rowToPublicItem(row: PublicCatalogItemRow): PublicCatalogItem {
  return {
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
  };
}

async function readJsonBody(
  request: Request,
  env: WorkerEnv,
  maxBytes: number,
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  if (!isJsonContentType(request)) {
    return {
      ok: false,
      response: errorResponse(415, 'Content-Type must be application/json.', request, env),
    };
  }
  const text = await request.text();
  if (text.length > maxBytes) {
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

function imagePathMatchesOperator(imagePath: string, operatorId: string): boolean {
  const parts = imagePath.split('/');
  // ['', 'v1', 'images', operatorId, imageId]
  return parts.length === 5 && parts[3] === operatorId;
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /unique constraint/i.test(err.message);
}

function resolveStockFields(
  nextTrackStock: number,
  patch: { stock?: number | null; lowStockThreshold?: number | null },
  existing: Pick<CatalogItemRow, 'stock' | 'low_stock_threshold'>,
): { stock: number | null; lowStockThreshold: number | null } {
  if (nextTrackStock !== 1) {
    return { stock: null, lowStockThreshold: null };
  }
  const stock = 'stock' in patch ? (patch.stock ?? 0) : (existing.stock ?? 0);
  const lowStockThreshold =
    'lowStockThreshold' in patch
      ? (patch.lowStockThreshold ?? null)
      : existing.low_stock_threshold;
  return { stock, lowStockThreshold };
}

export async function handleGetCatalog(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const [catsRes, itemsRes] = await env.DB.batch([
    env.DB.prepare(
      'SELECT * FROM catalog_categories WHERE operator_id = ? ORDER BY sort_order ASC, created_at ASC',
    ).bind(user.uid),
    env.DB.prepare(
      'SELECT * FROM catalog_items WHERE operator_id = ? ORDER BY sort_order ASC, created_at ASC',
    ).bind(user.uid),
  ]);

  const categories = ((catsRes?.results ?? []) as CatalogCategoryRow[]).map(rowToCategory);
  const items = ((itemsRes?.results ?? []) as CatalogItemRow[]).map(rowToItem);
  const snapshot: CatalogSnapshot = { categories, items };
  return jsonResponse(snapshot, 200, request, env);
}

export async function handleCreateCategory(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env, MAX_ITEM_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = validateCreateCategoryInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const dupRow = await env.DB.prepare(
    'SELECT id FROM catalog_categories WHERE operator_id = ? AND lower(name) = lower(?) LIMIT 1',
  )
    .bind(user.uid, parsed.value.name)
    .first<{ id: string }>();

  if (dupRow) {
    return errorResponse(409, 'A category with this name already exists.', request, env);
  }

  const maxOrderRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM catalog_categories WHERE operator_id = ?',
  )
    .bind(user.uid)
    .first<{ max_order: number }>();

  const now = Date.now();
  const id = makeId('cat');
  const sortOrder = parsed.value.sortOrder ?? (maxOrderRow?.max_order ?? -1) + 1;

  let insertResult: D1Result;
  try {
    insertResult = await env.DB.prepare(
      `INSERT INTO catalog_categories (id, operator_id, name, sort_order, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM catalog_categories WHERE operator_id = ?) < ?`,
    )
      .bind(
        id,
        user.uid,
        parsed.value.name,
        sortOrder,
        now,
        now,
        user.uid,
        CATALOG_LIMITS.maxCategories,
      )
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return errorResponse(409, 'A category with this name already exists.', request, env);
    }
    throw err;
  }

  if ((insertResult.meta?.changes ?? 0) === 0) {
    return errorResponse(
      409,
      `Category limit reached (maximum ${CATALOG_LIMITS.maxCategories}).`,
      request,
      env,
    );
  }

  const row = await env.DB.prepare(
    'SELECT * FROM catalog_categories WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(id, user.uid)
    .first<CatalogCategoryRow>();

  if (!row) return errorResponse(500, 'Failed to create category.', request, env);
  return jsonResponse(rowToCategory(row), 201, request, env);
}

export async function handleUpdateCategory(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  categoryId: string,
): Promise<Response> {
  const body = await readJsonBody(request, env, MAX_ITEM_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = validateUpdateCategoryInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const existing = await env.DB.prepare(
    'SELECT * FROM catalog_categories WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(categoryId, user.uid)
    .first<CatalogCategoryRow>();

  if (!existing) return errorResponse(404, 'Category not found.', request, env);

  if (parsed.value.name !== undefined) {
    const dupRow = await env.DB.prepare(
      'SELECT id FROM catalog_categories WHERE operator_id = ? AND lower(name) = lower(?) AND id != ? LIMIT 1',
    )
      .bind(user.uid, parsed.value.name, categoryId)
      .first<{ id: string }>();
    if (dupRow) {
      return errorResponse(409, 'A category with this name already exists.', request, env);
    }
  }

  const now = Date.now();
  try {
    await env.DB.prepare(
      'UPDATE catalog_categories SET name = ?, sort_order = ?, updated_at = ? WHERE id = ? AND operator_id = ?',
    )
      .bind(
        parsed.value.name ?? existing.name,
        parsed.value.sortOrder ?? existing.sort_order,
        now,
        categoryId,
        user.uid,
      )
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return errorResponse(409, 'A category with this name already exists.', request, env);
    }
    throw err;
  }

  const updated = await env.DB.prepare(
    'SELECT * FROM catalog_categories WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(categoryId, user.uid)
    .first<CatalogCategoryRow>();

  if (!updated) return errorResponse(500, 'Failed to read updated category.', request, env);
  return jsonResponse(rowToCategory(updated), 200, request, env);
}

export async function handleDeleteCategory(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  categoryId: string,
): Promise<Response> {
  const existing = await env.DB.prepare(
    'SELECT id FROM catalog_categories WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(categoryId, user.uid)
    .first<{ id: string }>();

  if (!existing) return errorResponse(404, 'Category not found.', request, env);

  const itemCount = await env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM catalog_items WHERE category_id = ? AND operator_id = ?',
  )
    .bind(categoryId, user.uid)
    .first<{ cnt: number }>();

  if ((itemCount?.cnt ?? 0) > 0) {
    return errorResponse(
      409,
      'Move or delete items in this category before deleting it.',
      request,
      env,
    );
  }

  await env.DB.prepare(
    'DELETE FROM catalog_categories WHERE id = ? AND operator_id = ?',
  )
    .bind(categoryId, user.uid)
    .run();

  return jsonResponse({ deleted: true, id: categoryId }, 200, request, env);
}

export async function handleCreateCatalogItem(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env, MAX_ITEM_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = validateCreateCatalogItemInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const v = parsed.value;
  if (v.imagePath && !imagePathMatchesOperator(v.imagePath, user.uid)) {
    return errorResponse(403, 'imagePath does not belong to this operator.', request, env);
  }

  const catRow = await env.DB.prepare(
    'SELECT id FROM catalog_categories WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(v.categoryId, user.uid)
    .first<{ id: string }>();

  if (!catRow) {
    return errorResponse(404, 'Category not found.', request, env);
  }

  const now = Date.now();
  const id = makeId('item');
  const trackStock = v.trackStock ? 1 : 0;
  const stock = v.trackStock ? (v.stock ?? 0) : null;
  const lowThreshold = v.trackStock ? (v.lowStockThreshold ?? null) : null;
  const isAvailable = v.isAvailable === false ? 0 : 1;
  const variantsJson = JSON.stringify(v.variants ?? []);

  const [insertResult] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO catalog_items (
        id, operator_id, category_id, name, description, price, cost_price,
        track_stock, stock, low_stock_threshold, is_available, variants_json,
        image_path, food_art, sort_order, created_at, updated_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM catalog_items WHERE operator_id = ?) < ?`,
    ).bind(
      id,
      user.uid,
      v.categoryId,
      v.name,
      v.description ?? '',
      v.price,
      v.costPrice ?? null,
      trackStock,
      stock,
      lowThreshold,
      isAvailable,
      variantsJson,
      v.imagePath ?? null,
      v.foodArt ?? null,
      v.sortOrder ?? 0,
      now,
      now,
      user.uid,
      CATALOG_LIMITS.maxItems,
    ),
    priceHistoryIfExistsStmt(
      env.DB,
      user.uid,
      id,
      'create',
      {
        priceMinor: majorToMinorOrNull(v.price),
        costMinor: majorToMinorOrNull(v.costPrice),
        variantsJson,
      },
      now,
    ),
  ]);

  if ((insertResult?.meta?.changes ?? 0) === 0) {
    return errorResponse(
      409,
      `Catalog limit reached (maximum ${CATALOG_LIMITS.maxItems} items).`,
      request,
      env,
    );
  }

  const row = await env.DB.prepare(
    'SELECT * FROM catalog_items WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(id, user.uid)
    .first<CatalogItemRow>();

  if (!row) return errorResponse(500, 'Failed to create catalog item.', request, env);
  return jsonResponse(rowToItem(row), 201, request, env);
}

export async function handleUpdateCatalogItem(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  itemId: string,
  hooks?: CatalogCleanupHooks,
): Promise<Response> {
  const body = await readJsonBody(request, env, MAX_ITEM_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = validateUpdateCatalogItemInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const patch = parsed.value;
  if (patch.imagePath && !imagePathMatchesOperator(patch.imagePath, user.uid)) {
    return errorResponse(403, 'imagePath does not belong to this operator.', request, env);
  }

  const existing = await env.DB.prepare(
    'SELECT * FROM catalog_items WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(itemId, user.uid)
    .first<CatalogItemRow>();

  if (!existing) return errorResponse(404, 'Catalog item not found.', request, env);

  if (patch.categoryId !== undefined && patch.categoryId !== existing.category_id) {
    const cat = await env.DB.prepare(
      'SELECT id FROM catalog_categories WHERE id = ? AND operator_id = ? LIMIT 1',
    )
      .bind(patch.categoryId, user.uid)
      .first<{ id: string }>();
    if (!cat) return errorResponse(404, 'Target category not found.', request, env);
  }

  const nextTrackStock =
    'trackStock' in patch ? (patch.trackStock ? 1 : 0) : existing.track_stock;
  const now = Date.now();

  const setClauses: string[] = [];
  const bindings: unknown[] = [];

  if ('categoryId' in patch) {
    setClauses.push('category_id = ?');
    bindings.push(patch.categoryId);
  }
  if ('name' in patch) {
    setClauses.push('name = ?');
    bindings.push(patch.name);
  }
  if ('description' in patch) {
    setClauses.push('description = ?');
    bindings.push(patch.description);
  }
  if ('price' in patch) {
    setClauses.push('price = ?');
    bindings.push(patch.price);
  }
  if ('costPrice' in patch) {
    setClauses.push('cost_price = ?');
    bindings.push(patch.costPrice ?? null);
  }
  if ('trackStock' in patch) {
    setClauses.push('track_stock = ?');
    bindings.push(nextTrackStock);
  }
  if ('isAvailable' in patch) {
    setClauses.push('is_available = ?');
    bindings.push(patch.isAvailable ? 1 : 0);
  }
  if ('variants' in patch) {
    setClauses.push('variants_json = ?');
    bindings.push(JSON.stringify(patch.variants));
  }
  if ('imagePath' in patch) {
    setClauses.push('image_path = ?');
    bindings.push(patch.imagePath ?? null);
  }
  if ('foodArt' in patch) {
    setClauses.push('food_art = ?');
    bindings.push(patch.foodArt ?? null);
  }
  if ('sortOrder' in patch) {
    setClauses.push('sort_order = ?');
    bindings.push(patch.sortOrder);
  }

  if (patch.stockDelta !== undefined && nextTrackStock === 1) {
    setClauses.push('stock = MAX(0, COALESCE(stock, 0) + ?)');
    bindings.push(patch.stockDelta);
    if ('lowStockThreshold' in patch) {
      setClauses.push('low_stock_threshold = ?');
      bindings.push(patch.lowStockThreshold ?? null);
    }
  } else if ('trackStock' in patch || 'stock' in patch || 'lowStockThreshold' in patch) {
    const resolved = resolveStockFields(nextTrackStock, patch, existing);
    if ('trackStock' in patch || 'stock' in patch) {
      setClauses.push('stock = ?');
      bindings.push(resolved.stock);
    }
    if ('trackStock' in patch || 'lowStockThreshold' in patch) {
      setClauses.push('low_stock_threshold = ?');
      bindings.push(resolved.lowStockThreshold);
    }
  }

  setClauses.push('updated_at = ?');
  bindings.push(now, itemId, user.uid);

  const nextPrice =
    'price' in patch && patch.price !== undefined ? patch.price : existing.price;
  const nextCostPrice =
    'costPrice' in patch ? (patch.costPrice ?? null) : existing.cost_price;
  const nextVariantsJson =
    'variants' in patch ? JSON.stringify(patch.variants) : existing.variants_json;
  const priceChanged =
    ('price' in patch &&
      majorToMinorOrNull(nextPrice) !== majorToMinorOrNull(existing.price)) ||
    ('costPrice' in patch &&
      majorToMinorOrNull(nextCostPrice) !== majorToMinorOrNull(existing.cost_price)) ||
    ('variants' in patch && nextVariantsJson !== existing.variants_json);

  const updateStmt = env.DB.prepare(
    `UPDATE catalog_items SET ${setClauses.join(', ')} WHERE id = ? AND operator_id = ?`,
  ).bind(...bindings);

  if (priceChanged) {
    await env.DB.batch([
      updateStmt,
      priceHistoryStmt(
        env.DB,
        user.uid,
        itemId,
        'update',
        {
          priceMinor: majorToMinorOrNull(nextPrice),
          costMinor: majorToMinorOrNull(nextCostPrice),
          variantsJson: nextVariantsJson,
        },
        now,
      ),
    ]);
  } else {
    await updateStmt.run();
  }

  const updated = await env.DB.prepare(
    'SELECT * FROM catalog_items WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(itemId, user.uid)
    .first<CatalogItemRow>();

  if (!updated) return errorResponse(500, 'Failed to read updated item.', request, env);

  if (existing.image_path && existing.image_path !== updated.image_path) {
    await cleanupUnreferencedOperatorImages(env.DB, user.uid, [existing.image_path], hooks);
  }

  return jsonResponse(rowToItem(updated), 200, request, env);
}

export async function handleDeleteCatalogItem(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  itemId: string,
  hooks?: CatalogCleanupHooks,
): Promise<Response> {
  const existing = await env.DB.prepare(
    'SELECT image_path FROM catalog_items WHERE id = ? AND operator_id = ? LIMIT 1',
  )
    .bind(itemId, user.uid)
    .first<{ image_path: string | null }>();

  if (!existing) {
    return errorResponse(404, 'Catalog item not found.', request, env);
  }

  const now = Date.now();
  const [, result] = await env.DB.batch([
    priceHistoryIfExistsStmt(
      env.DB,
      user.uid,
      itemId,
      'delete',
      { priceMinor: null, costMinor: null, variantsJson: null },
      now,
    ),
    env.DB.prepare('DELETE FROM catalog_items WHERE id = ? AND operator_id = ?').bind(
      itemId,
      user.uid,
    ),
  ]);

  if ((result?.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Catalog item not found.', request, env);
  }

  if (existing?.image_path) {
    await cleanupUnreferencedOperatorImages(env.DB, user.uid, [existing.image_path], hooks);
  }

  return jsonResponse({ deleted: true, id: itemId }, 200, request, env);
}

export async function handleBulkCatalogItems(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  hooks?: CatalogCleanupHooks,
): Promise<Response> {
  const body = await readJsonBody(request, env, MAX_ITEM_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = validateBulkCatalogAction(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const action = parsed.value;
  const now = Date.now();

  if (action.action === 'move_category') {
    const targetCat = await env.DB.prepare(
      'SELECT id FROM catalog_categories WHERE id = ? AND operator_id = ? LIMIT 1',
    )
      .bind(action.categoryId, user.uid)
      .first<{ id: string }>();
    if (!targetCat) return errorResponse(404, 'Target category not found.', request, env);
  }

  let oldImagePaths: Array<string | null> = [];
  if (action.action === 'delete' && hooks?.deleteOracleImage && action.itemIds.length > 0) {
    // Per-item selects keep D1 under its 100-bound-parameter limit for up to maxItems ids.
    const imgRows = await env.DB.batch<{ image_path: string | null }>(
      action.itemIds.map((itemId) =>
        env.DB
          .prepare(
            'SELECT image_path FROM catalog_items WHERE operator_id = ? AND id = ? AND image_path IS NOT NULL',
          )
          .bind(user.uid, itemId),
      ),
    );
    oldImagePaths = imgRows.flatMap((r) => (r.results ?? []).map((row) => row.image_path));
  }

  let affected = 0;
  if (action.action === 'delete') {
    const deleteStatements: D1PreparedStatement[] = [];
    for (const itemId of action.itemIds) {
      deleteStatements.push(
        priceHistoryIfExistsStmt(
          env.DB,
          user.uid,
          itemId,
          'delete',
          { priceMinor: null, costMinor: null, variantsJson: null },
          now,
        ),
        env.DB.prepare('DELETE FROM catalog_items WHERE id = ? AND operator_id = ?').bind(
          itemId,
          user.uid,
        ),
      );
    }
    const results = deleteStatements.length > 0 ? await env.DB.batch(deleteStatements) : [];
    for (let i = 1; i < results.length; i += 2) {
      affected += results[i]?.meta?.changes ?? 0;
    }
  } else {
    const statements: D1PreparedStatement[] = action.itemIds.map((itemId) => {
      if (action.action === 'move_category') {
        return env.DB.prepare(
          'UPDATE catalog_items SET category_id = ?, updated_at = ? WHERE id = ? AND operator_id = ?',
        ).bind(action.categoryId, now, itemId, user.uid);
      }
      return env.DB.prepare(
        'UPDATE catalog_items SET is_available = ?, updated_at = ? WHERE id = ? AND operator_id = ?',
      ).bind(action.isAvailable ? 1 : 0, now, itemId, user.uid);
    });
    const results = await env.DB.batch(statements);
    affected = results.reduce((sum, r) => sum + (r.meta?.changes ?? 0), 0);
  }

  if (action.action === 'delete' && oldImagePaths.length > 0) {
    await cleanupUnreferencedOperatorImages(env.DB, user.uid, oldImagePaths, hooks);
  }

  return jsonResponse({ affected }, 200, request, env);
}

export async function handleImportCatalogCsv(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readJsonBody(request, env, MAX_IMPORT_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = validateCatalogImportInput(body.data);
  if (!parsed.ok) return errorResponse(400, parsed.error, request, env);

  const { rows, duplicatePolicy } = parsed.value;

  const [catsRes, itemsRes] = await env.DB.batch([
    env.DB.prepare(
      'SELECT * FROM catalog_categories WHERE operator_id = ? ORDER BY sort_order ASC',
    ).bind(user.uid),
    env.DB.prepare(
      'SELECT id, name, category_id, sort_order FROM catalog_items WHERE operator_id = ?',
    ).bind(user.uid),
  ]);

  const existingCats = (catsRes?.results ?? []) as CatalogCategoryRow[];
  const existingItems = (itemsRes?.results ?? []) as Array<{
    id: string;
    name: string;
    category_id: string;
    sort_order: number;
  }>;

  const catByLowerName = new Map<string, string>();
  let nextCatSort = 0;
  for (const c of existingCats) {
    catByLowerName.set(c.name.toLowerCase(), c.id);
    if (c.sort_order + 1 > nextCatSort) nextCatSort = c.sort_order + 1;
  }

  const itemByLowerName = new Map<string, string>();
  for (const it of existingItems) {
    itemByLowerName.set(it.name.toLowerCase(), it.id);
  }

  const now = Date.now();
  const statements: D1PreparedStatement[] = [];
  let createdCategories = 0;
  let createdItems = 0;
  let updatedItems = 0;
  let skippedItems = 0;

  for (const row of rows) {
    const itemKey = row.name.toLowerCase();
    const existingItemId = itemByLowerName.get(itemKey);

    if (existingItemId && duplicatePolicy === 'skip') {
      skippedItems += 1;
      continue;
    }

    const catKey = row.category.toLowerCase();
    let categoryId = catByLowerName.get(catKey);
    if (!categoryId) {
      if (catByLowerName.size >= CATALOG_LIMITS.maxCategories) {
        return errorResponse(
          409,
          `Import would exceed the ${CATALOG_LIMITS.maxCategories}-category limit.`,
          request,
          env,
        );
      }
      categoryId = makeId('cat');
      catByLowerName.set(catKey, categoryId);
      createdCategories += 1;
      statements.push(
        env.DB.prepare(
          `INSERT INTO catalog_categories (id, operator_id, name, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(categoryId, user.uid, row.category, nextCatSort, now, now),
      );
      nextCatSort += 1;
    }

    const trackStock = row.trackStock ? 1 : 0;
    const stock = row.trackStock ? (row.stock ?? 0) : null;
    const lowThreshold = row.trackStock ? (row.lowStockThreshold ?? null) : null;
    const isAvailable = row.isAvailable ? 1 : 0;
    const variantsJson = JSON.stringify(row.variants ?? []);

    if (existingItemId) {
      updatedItems += 1;
      statements.push(
        env.DB.prepare(
          `UPDATE catalog_items
           SET category_id = ?, name = ?, description = ?, price = ?, cost_price = ?,
               track_stock = ?, stock = ?, low_stock_threshold = ?, is_available = ?,
               variants_json = ?, updated_at = ?
           WHERE id = ? AND operator_id = ?`,
        ).bind(
          categoryId,
          row.name,
          row.description,
          row.price,
          row.costPrice,
          trackStock,
          stock,
          lowThreshold,
          isAvailable,
          variantsJson,
          now,
          existingItemId,
          user.uid,
        ),
        priceHistoryStmt(
          env.DB,
          user.uid,
          existingItemId,
          'csv_update',
          {
            priceMinor: majorToMinorOrNull(row.price),
            costMinor: majorToMinorOrNull(row.costPrice),
            variantsJson,
          },
          now,
        ),
      );
    } else {
      if (itemByLowerName.size >= CATALOG_LIMITS.maxItems) {
        return errorResponse(
          409,
          `Import would exceed the ${CATALOG_LIMITS.maxItems}-item catalog limit.`,
          request,
          env,
        );
      }
      const newItemId = makeId('item');
      itemByLowerName.set(itemKey, newItemId);
      createdItems += 1;
      statements.push(
        env.DB.prepare(
          `INSERT INTO catalog_items (
            id, operator_id, category_id, name, description, price, cost_price,
            track_stock, stock, low_stock_threshold, is_available, variants_json,
            image_path, food_art, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?, ?)`,
        ).bind(
          newItemId,
          user.uid,
          categoryId,
          row.name,
          row.description,
          row.price,
          row.costPrice,
          trackStock,
          stock,
          lowThreshold,
          isAvailable,
          variantsJson,
          now,
          now,
        ),
        priceHistoryStmt(
          env.DB,
          user.uid,
          newItemId,
          'csv_create',
          {
            priceMinor: majorToMinorOrNull(row.price),
            costMinor: majorToMinorOrNull(row.costPrice),
            variantsJson,
          },
          now,
        ),
      );
    }
  }

  if (statements.length > 0) {
    try {
      await env.DB.batch(statements);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return errorResponse(409, 'A category with this name already exists.', request, env);
      }
      throw err;
    }
  }

  return jsonResponse(
    { createdCategories, createdItems, updatedItems, skippedItems },
    200,
    request,
    env,
  );
}

export async function handleMintImageUploadToken(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    return errorResponse(500, 'Server token signing is not configured.', request, env);
  }
  if (!SAFE_IMAGE_ID_RE.test(user.uid)) {
    return errorResponse(400, 'Operator identifier is not compatible with image storage.', request, env);
  }
  const nowMs = Date.now();
  const expiresAtMs = nowMs + STREAM_TOKEN_TTL_MS;
  const payload: ImageUploadTokenPayload = {
    typ: 'stream',
    scope: 'image_upload',
    operatorId: user.uid,
    iat: nowMs,
    exp: expiresAtMs,
  };
  const streamToken = await signToken(payload, env.HMAC_SECRET);
  const response: ImageUploadTokenResponse = {
    streamToken,
    expiresAtMs,
    operatorId: user.uid,
  };
  return jsonResponse(response, 200, request, env);
}

/**
 * Public Guest Catalog endpoint (zero account required).
 * Reads STRICTLY from `v_public_catalog_items` so owner-only `cost_price` is physically unreachable.
 */
export async function handleGetPublicCatalog(
  request: Request,
  env: WorkerEnv,
  operatorId: string,
): Promise<Response> {
  if (!SAFE_IMAGE_ID_RE.test(operatorId)) {
    return errorResponse(400, 'Invalid operator identifier.', request, env);
  }

  const [catsRes, itemsRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT DISTINCT c.*
       FROM catalog_categories c
       INNER JOIN v_public_catalog_items i
         ON i.category_id = c.id AND i.operator_id = c.operator_id
       WHERE c.operator_id = ? AND i.is_available = 1
       ORDER BY c.sort_order ASC, c.created_at ASC`,
    ).bind(operatorId),
    env.DB.prepare(
      `SELECT
         id, operator_id, category_id, name, description, price,
         track_stock, stock, is_available, variants_json, image_path, food_art, sort_order
       FROM v_public_catalog_items
       WHERE operator_id = ? AND is_available = 1
       ORDER BY sort_order ASC, id ASC`,
    ).bind(operatorId),
  ]);

  const categories = ((catsRes?.results ?? []) as CatalogCategoryRow[]).map(rowToPublicCategory);
  const items = ((itemsRes?.results ?? []) as PublicCatalogItemRow[]).map(rowToPublicItem);
  const response: PublicCatalogResponse = {
    operatorId,
    categories,
    items,
  };
  return jsonResponse(response, 200, request, env);
}
