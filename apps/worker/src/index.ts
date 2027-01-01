import {
  INPUT_LIMITS,
  sanitizeText,
  validateStorePatch,
  type ApiHealthResponse,
  type CurrencyCode,
  type LocaleCode,
  type QueueMode,
  type Store,
  type StoreSpecialty,
  type ThemeMode,
  type WebPushKeyResponse,
} from '@qalart/shared';
import {
  handleDeleteAccount,
} from './account.js';
import { handlePublicSiteRequest } from './public-pages.js';
import {
  handleDeleteArchivedQueues,
  handleDeleteArchivedTickets,
  handleListArchivedQueueTickets,
  handleListArchivedQueues,
  handleListArchivedTickets,
  pruneExpiredClosedTickets,
} from './archive.js';
import {
  FirebaseTokenVerifier,
  type FirebaseTokenVerifierOptions,
  type JwksDocument,
  type JwksFetcher,
  type VerifiedFirebaseUser,
} from './auth.js';
import {
  applySecurityHeaders,
  errorResponse,
  isJsonContentType,
  jsonResponse,
} from './http.js';
import {
  handleBulkCatalogItems,
  handleCreateCatalogItem,
  handleCreateCategory,
  handleDeleteCatalogItem,
  handleDeleteCategory,
  handleGetCatalog,
  handleGetPublicCatalog,
  handleImportCatalogCsv,
  handleMintImageUploadToken,
  handleUpdateCatalogItem,
  handleUpdateCategory,
} from './catalog.js';
import { handleGetItemPriceHistory } from './price-history.js';
import {
  createOracleDispatcher,
  createOracleImageDeleter,
  type OracleDispatcherOptions,
  type QueueDeltaDispatcher,
} from './dispatch.js';
import {
  createFcmDispatcher,
  type FcmDispatcher,
  type FcmDispatcherOptions,
} from './fcm.js';
import {
  handleConfirmPreset,
  handleCreateBurden,
  handleCreateCustomCategory,
  handleCreatePreset,
  handleDeleteBurden,
  handleDeleteCustomCategory,
  handleDeletePreset,
  handleDismissPreset,
  handleGetHubExport,
  handleGetHubSummary,
  handleListBurdens,
  handleUpdateGoal,
} from './ledger.js';
import {
  handleApproveChangeRequest,
  handleDeclineChangeRequest,
  handleGetPublicCatalogByQueueCode,
  handleGuestCancelChangeRequest,
  handleGuestSubmitChangeRequest,
  handleUpdateTicketOrder,
} from './orders.js';
import {
  handleBanTicketDevice,
  handleCallTicket,
  handleCancelTicket,
  handleCompleteTicket,
  handleCreateQueue,
  handleCreateSubQueue,
  handleDeleteSubQueue,
  handleDeleteTicketWebPush,
  handleGetQueueState,
  handleGuestCancelTicket,
  handleGuestEnRoute,
  handleGuestGetTicketState,
  handleGuestJoinQueue,
  handleGuestSwitchSubQueue,
  handleGuestUpdateAlertPrefs,
  handleListQueueBans,
  handleListQueues,
  handleMintStreamToken,
  handleMoveTicketToBack,
  handlePublicQueueLookup,
  handlePutTicketWebPush,
  handleRegisterOperatorDevice,
  handleRestoreSubQueue,
  handleRotateInvite,
  handleUnbanQueueDevice,
  handleUpdateQueue,
  handleUpdateSubQueue,
  handleWalkInTicket,
} from './queues.js';
import {
  handleAcceptTeamInvitation,
  handleCancelTeamInvitation,
  handleCreateTeam,
  handleCreateTeamInvitation,
  handleDeleteTeam,
  handleGetTeamDetail,
  handleKickTeamMember,
  handleLeaveTeam,
  handleListTeams,
  handleMintUserStreamToken,
  handleRejectTeamInvitation,
  handleUpdateMyTeamMember,
  handleUpdateTeam,
  handleUpdateTeamMember,
} from './teams.js';
import {
  createWebPushDispatcher,
  type WebPushDispatcher,
  type WebPushDispatcherOptions,
} from './web-push.js';
import { createRateLimiter, getClientIp } from './rate-limit.js';
import type { StoreRow, WorkerEnv } from './types.js';

export {
  pruneExpiredClosedTickets,
};

export type {
  FcmDispatcher,
  FcmDispatcherOptions,
  FirebaseTokenVerifierOptions,
  JwksDocument,
  JwksFetcher,
  OracleDispatcherOptions,
  QueueDeltaDispatcher,
  WebPushDispatcher,
  WebPushDispatcherOptions,
  WorkerEnv,
};

const API_VERSION = '2.0.0';
const MAX_PATCH_BYTES = 8 * 1024;
const PUBLIC_RATE_LIMIT_WINDOW_MS = 60_000;
const PUBLIC_JOIN_MAX_REQUESTS = 30;
const PUBLIC_LOOKUP_MAX_REQUESTS = 60;

function safeDecodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function rowToStore(row: StoreRow): Store {
  return {
    id: row.id,
    ownerUid: row.owner_uid,
    displayName: row.display_name,
    specialty: row.specialty as StoreSpecialty,
    phone: row.phone ?? '',
    address: row.address ?? '',
    openingHours: row.opening_hours ?? '08:00 - 22:00',
    locale: row.locale as LocaleCode,
    currency: row.currency as CurrencyCode,
    queueMode: row.queue_mode as QueueMode,
    themeMode: row.theme_mode as ThemeMode,
    subQueuePickerEnabled: row.sub_queue_picker_enabled === 1,
    allowGuestOrders: row.allow_guest_orders === 1,
    allowJoinWithoutOrdering: (row.allow_join_without_ordering ?? 1) === 1,
    printerIp: row.printer_ip,
    printerPort: row.printer_port,
    receiptFooter: row.receipt_footer,
    monthlyGoalMinor: row.monthly_goal_minor ?? null,
    createdAtMs: row.created_at_ms,
    updatedAtMs: row.updated_at_ms,
  };
}

async function hasStoreOwnerEmailColumn(db: D1Database): Promise<boolean> {
  const res = await db.prepare('PRAGMA table_info(stores)').all<{ name: string }>();
  return (res.results ?? []).some((col) => col.name === 'owner_email');
}

async function getOrBootstrapStore(
  db: D1Database,
  user: VerifiedFirebaseUser,
): Promise<Store> {
  const existing = await db
    .prepare('SELECT * FROM stores WHERE owner_uid = ? LIMIT 1')
    .bind(user.uid)
    .first<StoreRow>();

  const normalizedEmail =
    user.email && user.emailVerified === true ? user.email.trim().toLowerCase() : null;

  if (existing) {
    if (
      normalizedEmail &&
      existing.owner_email !== normalizedEmail &&
      (await hasStoreOwnerEmailColumn(db))
    ) {
      await db
        .prepare('UPDATE stores SET owner_email = ? WHERE id = ? AND owner_uid = ?')
        .bind(normalizedEmail, existing.id, user.uid)
        .run();
    }
    return rowToStore(existing);
  }

  const nowMs = Date.now();
  const id = `store_${crypto.randomUUID().replace(/-/g, '')}`;
  const defaultName =
    sanitizeText(user.name ?? '', INPUT_LIMITS.storeName) || 'My Qalart Store';
  const withOwnerEmail = normalizedEmail ? await hasStoreOwnerEmailColumn(db) : false;

  // INSERT OR IGNORE safely handles concurrent first sign-in requests for the same owner_uid.
  if (withOwnerEmail) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO stores (
          id, owner_uid, owner_email, display_name, specialty, phone, address, opening_hours,
          locale, currency, queue_mode, theme_mode, sub_queue_picker_enabled, allow_guest_orders,
          printer_ip, printer_port, receipt_footer, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, 'retail_general', '', '', '08:00 - 22:00', 'en', 'USD', 'standard', 'light', 0, 0, NULL, 9100, '', ?, ?)`,
      )
      .bind(id, user.uid, normalizedEmail, defaultName, nowMs, nowMs)
      .run();
  } else {
    await db
      .prepare(
        `INSERT OR IGNORE INTO stores (
          id, owner_uid, display_name, specialty, phone, address, opening_hours,
          locale, currency, queue_mode, theme_mode, sub_queue_picker_enabled, allow_guest_orders,
          printer_ip, printer_port, receipt_footer, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, 'retail_general', '', '', '08:00 - 22:00', 'en', 'USD', 'standard', 'light', 0, 0, NULL, 9100, '', ?, ?)`,
      )
      .bind(id, user.uid, defaultName, nowMs, nowMs)
      .run();
  }

  const row = await db
    .prepare('SELECT * FROM stores WHERE owner_uid = ? LIMIT 1')
    .bind(user.uid)
    .first<StoreRow>();

  if (!row) {
    throw new Error('Failed to load bootstrapped store row.');
  }
  return rowToStore(row);
}

async function handlePatchStoreMe(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return errorResponse(415, 'Content-Type must be application/json.', request, env);
  }

  const rawText = await request.text();
  if (rawText.length > MAX_PATCH_BYTES) {
    return errorResponse(413, 'Request body is too large.', request, env);
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    return errorResponse(400, 'Malformed JSON payload.', request, env);
  }

  const validation = validateStorePatch(parsedBody);
  if (!validation.ok) {
    return errorResponse(400, validation.error, request, env);
  }

  const store = await getOrBootstrapStore(env.DB, user);
  const patch = validation.value;

  const sets: string[] = [];
  const params: Array<string | number> = [];

  if (patch.displayName !== undefined) {
    sets.push('display_name = ?');
    params.push(patch.displayName);
  }
  if (patch.specialty !== undefined) {
    sets.push('specialty = ?');
    params.push(patch.specialty);
  }
  if (patch.phone !== undefined) {
    sets.push('phone = ?');
    params.push(patch.phone);
  }
  if (patch.address !== undefined) {
    sets.push('address = ?');
    params.push(patch.address);
  }
  if (patch.openingHours !== undefined) {
    sets.push('opening_hours = ?');
    params.push(patch.openingHours);
  }
  if (patch.locale !== undefined) {
    sets.push('locale = ?');
    params.push(patch.locale);
  }
  if (patch.currency !== undefined) {
    sets.push('currency = ?');
    params.push(patch.currency);
  }
  if (patch.queueMode !== undefined) {
    sets.push('queue_mode = ?');
    params.push(patch.queueMode);
  }
  if (patch.themeMode !== undefined) {
    sets.push('theme_mode = ?');
    params.push(patch.themeMode);
  }
  if (patch.subQueuePickerEnabled !== undefined) {
    sets.push('sub_queue_picker_enabled = ?');
    params.push(patch.subQueuePickerEnabled ? 1 : 0);
  }
  if (patch.allowGuestOrders !== undefined) {
    sets.push('allow_guest_orders = ?');
    params.push(patch.allowGuestOrders ? 1 : 0);
  }
  if (patch.allowJoinWithoutOrdering !== undefined) {
    sets.push('allow_join_without_ordering = ?');
    params.push(patch.allowJoinWithoutOrdering ? 1 : 0);
  }
  if (patch.receiptFooter !== undefined) {
    sets.push('receipt_footer = ?');
    params.push(patch.receiptFooter);
  }

  const nowMs = Date.now();
  sets.push('updated_at_ms = ?');
  params.push(nowMs, store.id, user.uid);

  await env.DB.prepare(
    `UPDATE stores SET ${sets.join(', ')} WHERE id = ? AND owner_uid = ?`,
  )
    .bind(...params)
    .run();

  const updated = await env.DB.prepare(
    'SELECT * FROM stores WHERE id = ? AND owner_uid = ? LIMIT 1',
  )
    .bind(store.id, user.uid)
    .first<StoreRow>();

  if (!updated) {
    return errorResponse(500, 'Failed to read updated store.', request, env);
  }
  return jsonResponse(rowToStore(updated), 200, request, env);
}

export interface WorkerRateLimitOptions {
  now?: () => number;
  windowMs?: number;
  joinMaxRequests?: number;
  lookupMaxRequests?: number;
  ticketStateMaxRequests?: number;
  ticketStateIpMaxRequests?: number;
  joinStore?: Map<string, number[]>;
  lookupStore?: Map<string, number[]>;
}

export function createWorkerHandler(
  options: {
    fetchJwks?: JwksFetcher;
    verifierOptions?: FirebaseTokenVerifierOptions;
    rateLimit?: WorkerRateLimitOptions;
    dispatchEvent?: QueueDeltaDispatcher;
    dispatcherOptions?: OracleDispatcherOptions;
    fcmDispatcher?: FcmDispatcher;
    fcmOptions?: FcmDispatcherOptions;
    webPushDispatcher?: WebPushDispatcher;
    webPushOptions?: WebPushDispatcherOptions;
  } = {},
): ExportedHandler<WorkerEnv> {
  const verifier = new FirebaseTokenVerifier(options.fetchJwks, options.verifierOptions);
  const windowMs = options.rateLimit?.windowMs ?? PUBLIC_RATE_LIMIT_WINDOW_MS;
  const joinLimiter = createRateLimiter({
    maxRequests: options.rateLimit?.joinMaxRequests ?? PUBLIC_JOIN_MAX_REQUESTS,
    windowMs,
    now: options.rateLimit?.now,
    store: options.rateLimit?.joinStore,
  });
  const lookupLimiter = createRateLimiter({
    maxRequests: options.rateLimit?.lookupMaxRequests ?? PUBLIC_LOOKUP_MAX_REQUESTS,
    windowMs,
    now: options.rateLimit?.now,
    store: options.rateLimit?.lookupStore,
  });
  const ticketStateLimiter = createRateLimiter({
    maxRequests: options.rateLimit?.ticketStateMaxRequests ?? 60,
    windowMs,
    now: options.rateLimit?.now,
  });
  const ticketStateIpLimiter = createRateLimiter({
    maxRequests: options.rateLimit?.ticketStateIpMaxRequests ?? 600,
    windowMs,
    now: options.rateLimit?.now,
  });
  const ticketMutationLimiter = createRateLimiter({
    maxRequests: 20,
    windowMs,
    now: options.rateLimit?.now,
  });

  return {
    async scheduled(
      _controller: ScheduledController,
      env: WorkerEnv,
      ctx?: ExecutionContext,
    ): Promise<void> {
      const task = pruneExpiredClosedTickets(env.DB, Date.now(), 90).catch((err) => {
        console.error('[qalart-worker] scheduled prune error:', err instanceof Error ? err.message : String(err));
      });
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(task);
      } else {
        await task;
      }
    },

    async fetch(request: Request, env: WorkerEnv, ctx?: ExecutionContext): Promise<Response> {
      try {
      const dispatchHooks = {
        ctx,
        dispatch:
          options.dispatchEvent ?? createOracleDispatcher(env, options.dispatcherOptions),
        fcm: options.fcmDispatcher ?? createFcmDispatcher(env, options.fcmOptions),
        webPush: options.webPushDispatcher ?? createWebPushDispatcher(env, options.webPushOptions),
      };
      const catalogCleanupHooks = {
        ctx,
        deleteOracleImage: createOracleImageDeleter(env, options.dispatcherOptions),
      };
      const url = new URL(request.url);
      const { pathname } = url;
      const method = request.method.toUpperCase();

      if (!pathname.startsWith('/api/')) {
        const publicPage = handlePublicSiteRequest(pathname, method);
        if (publicPage) {
          return publicPage;
        }
      }

      if (method === 'OPTIONS' && pathname.startsWith('/api/')) {
        const headers = applySecurityHeaders(new Headers(), request, env);
        return new Response(null, { status: 204, headers });
      }

      if (pathname === '/api/health') {
        if (method !== 'GET') {
          return errorResponse(405, 'Method not allowed.', request, env);
        }
        const health: ApiHealthResponse = {
          status: 'ok',
          service: 'qalart-worker',
          version: API_VERSION,
        };
        return jsonResponse(health, 200, request, env);
      }

      if (pathname === '/api/account') {
        if (method !== 'DELETE') {
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) {
          return errorResponse(401, authResult.error, request, env);
        }

        return handleDeleteAccount(request, env, authResult.user, {
          deleteOracleImage: (imagePath) =>
            catalogCleanupHooks.deleteOracleImage(authResult.user.uid, imagePath),
        });
      }

      if (pathname === '/api/store/me') {
        if (method !== 'GET' && method !== 'PATCH') {
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) {
          return errorResponse(401, authResult.error, request, env);
        }

        if (method === 'GET') {
          const store = await getOrBootstrapStore(env.DB, authResult.user);
          return jsonResponse(store, 200, request, env);
        }

        return handlePatchStoreMe(request, env, authResult.user);
      }

      if (pathname === '/api/public/web-push-key') {
        if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
        const publicKey =
          (env.VAPID_PRIVATE_KEY?.trim() && env.VAPID_PUBLIC_KEY?.trim()) || null;
        const body: WebPushKeyResponse = { publicKey };
        return jsonResponse(body, 200, request, env);
      }

      // Public & Guest Standard Queue endpoints (zero account required)
      if (pathname === '/api/public/queues/lookup') {
        if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = lookupLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        return handlePublicQueueLookup(request, env, url);
      }

      // Privacy-safe public catalog lookup by Main Queue or Sub-Queue join code (no Firebase UID leaked)
      const publicQueueCatalogMatch = /^\/api\/public\/queues\/([^/]+)\/catalog$/.exec(pathname);
      if (publicQueueCatalogMatch?.[1]) {
        if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = lookupLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const code = safeDecodeSegment(publicQueueCatalogMatch[1]);
        if (!code) return errorResponse(400, 'Invalid queue code.', request, env);
        return handleGetPublicCatalogByQueueCode(request, env, code);
      }

      if (pathname === '/api/public/queues/join') {
        if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = joinLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        return handleGuestJoinQueue(request, env, dispatchHooks);
      }

      const guestStateMatch = /^\/api\/tickets\/([^/]+)\/state$/.exec(pathname);
      if (guestStateMatch?.[1]) {
        if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
        const ticketId = safeDecodeSegment(guestStateMatch[1]);
        if (!ticketId) return errorResponse(400, 'Invalid ticket identifier.', request, env);
        const clientIp = getClientIp(request);
        // The address first, so one client cannot fill the limiter with made-up ticket ids.
        const ipLimit = ticketStateIpLimiter.check(clientIp);
        if (!ipLimit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(ipLimit.retryAfterSeconds),
          });
        }
        const ticketLimit = ticketStateLimiter.check(`${clientIp}:${ticketId}`);
        if (!ticketLimit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(ticketLimit.retryAfterSeconds),
          });
        }
        return handleGuestGetTicketState(request, env, ticketId);
      }

      const guestWebPushMatch = /^\/api\/tickets\/([^/]+)\/web-push$/.exec(pathname);
      if (guestWebPushMatch?.[1]) {
        if (method !== 'PUT' && method !== 'DELETE') {
          return errorResponse(405, 'Method not allowed.', request, env);
        }
        // Its own bucket: guests on one shop Wi-Fi must not use up each other's "on my way".
        const limit = ticketMutationLimiter.check(`web-push:${getClientIp(request)}`);
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const ticketId = safeDecodeSegment(guestWebPushMatch[1]);
        if (!ticketId) return errorResponse(400, 'Invalid ticket identifier.', request, env);
        return method === 'PUT'
          ? handlePutTicketWebPush(request, env, ticketId)
          : handleDeleteTicketWebPush(request, env, ticketId);
      }

      const guestEnRouteMatch = /^\/api\/tickets\/([^/]+)\/en-route$/.exec(pathname);
      if (guestEnRouteMatch?.[1]) {
        if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = ticketMutationLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const ticketId = safeDecodeSegment(guestEnRouteMatch[1]);
        if (!ticketId) return errorResponse(400, 'Invalid ticket identifier.', request, env);
        return handleGuestEnRoute(request, env, ticketId, dispatchHooks);
      }

      const guestAlertPrefsMatch = /^\/api\/tickets\/([^/]+)\/alert-prefs$/.exec(pathname);
      if (guestAlertPrefsMatch?.[1]) {
        if (method !== 'PATCH') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = ticketMutationLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const ticketId = safeDecodeSegment(guestAlertPrefsMatch[1]);
        if (!ticketId) return errorResponse(400, 'Invalid ticket identifier.', request, env);
        return handleGuestUpdateAlertPrefs(request, env, ticketId);
      }

      if (pathname === '/api/operator/devices') {
        if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) {
          return errorResponse(401, authResult.error, request, env);
        }
        const store = await getOrBootstrapStore(env.DB, authResult.user);
        return handleRegisterOperatorDevice(request, env, authResult.user, store);
      }

      const guestCancelMatch = /^\/api\/tickets\/([^/]+)\/cancel$/.exec(pathname);
      if (guestCancelMatch?.[1]) {
        if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = ticketMutationLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const ticketId = safeDecodeSegment(guestCancelMatch[1]);
        if (!ticketId) return errorResponse(400, 'Invalid ticket identifier.', request, env);
        return handleGuestCancelTicket(request, env, ticketId, dispatchHooks);
      }

      const guestChangeRequestMatch = /^\/api\/tickets\/([^/]+)\/change-request$/.exec(pathname);
      if (guestChangeRequestMatch?.[1]) {
        const limit = ticketMutationLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const ticketId = safeDecodeSegment(guestChangeRequestMatch[1]);
        if (!ticketId) return errorResponse(400, 'Invalid ticket identifier.', request, env);
        if (method === 'POST') {
          return handleGuestSubmitChangeRequest(request, env, ticketId, dispatchHooks);
        }
        if (method === 'DELETE') {
          return handleGuestCancelChangeRequest(request, env, ticketId, dispatchHooks);
        }
        return errorResponse(405, 'Method not allowed.', request, env);
      }

      const guestSwitchMatch = /^\/api\/tickets\/([^/]+)\/switch-sub-queue$/.exec(pathname);
      if (guestSwitchMatch?.[1]) {
        if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = ticketMutationLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const ticketId = safeDecodeSegment(guestSwitchMatch[1]);
        if (!ticketId) return errorResponse(400, 'Invalid ticket identifier.', request, env);
        return handleGuestSwitchSubQueue(request, env, ticketId, dispatchHooks);
      }

      // Public Guest Catalog endpoint (zero account required, reads strictly from v_public_catalog_items)
      const publicCatalogMatch = /^\/api\/public\/catalog\/([^/]+)$/.exec(pathname);
      if (publicCatalogMatch?.[1]) {
        if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
        const limit = lookupLimiter.check(getClientIp(request));
        if (!limit.allowed) {
          return errorResponse(429, 'Too many requests.', request, env, {
            'Retry-After': String(limit.retryAfterSeconds),
          });
        }
        const operatorId = safeDecodeSegment(publicCatalogMatch[1]);
        if (!operatorId) return errorResponse(400, 'Invalid operator identifier.', request, env);
        return handleGetPublicCatalog(request, env, operatorId);
      }

      // Operator image upload token endpoint (Firebase RS256 auth)
      if (pathname === '/api/images/upload-token') {
        if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) return errorResponse(401, authResult.error, request, env);
        return handleMintImageUploadToken(request, env, authResult.user);
      }

      // Operator Catalog v2 endpoints (Firebase RS256 auth + operator_id ownership)
      if (pathname === '/api/catalog' || pathname.startsWith('/api/catalog/')) {
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) return errorResponse(401, authResult.error, request, env);

        if (pathname === '/api/catalog') {
          if (method === 'GET') return handleGetCatalog(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        if (pathname === '/api/catalog/categories') {
          if (method === 'POST') return handleCreateCategory(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const categoryMatch = /^\/api\/catalog\/categories\/([^/]+)$/.exec(pathname);
        if (categoryMatch?.[1]) {
          const categoryId = safeDecodeSegment(categoryMatch[1]);
          if (!categoryId) return errorResponse(400, 'Invalid category identifier.', request, env);
          if (method === 'PATCH') {
            return handleUpdateCategory(request, env, authResult.user, categoryId);
          }
          if (method === 'DELETE') {
            return handleDeleteCategory(request, env, authResult.user, categoryId);
          }
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        if (pathname === '/api/catalog/items/bulk') {
          if (method === 'POST') {
            return handleBulkCatalogItems(request, env, authResult.user, catalogCleanupHooks);
          }
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        if (pathname === '/api/catalog/items') {
          if (method === 'POST') return handleCreateCatalogItem(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const itemHistoryMatch = /^\/api\/catalog\/items\/([^/]+)\/history$/.exec(pathname);
        if (itemHistoryMatch?.[1]) {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          const itemId = safeDecodeSegment(itemHistoryMatch[1]);
          if (!itemId) return errorResponse(400, 'Invalid item identifier.', request, env);
          return handleGetItemPriceHistory(request, env, authResult.user, itemId);
        }

        const itemMatch = /^\/api\/catalog\/items\/([^/]+)$/.exec(pathname);
        if (itemMatch?.[1]) {
          const itemId = safeDecodeSegment(itemMatch[1]);
          if (!itemId) return errorResponse(400, 'Invalid item identifier.', request, env);
          if (method === 'PATCH') {
            return handleUpdateCatalogItem(request, env, authResult.user, itemId, catalogCleanupHooks);
          }
          if (method === 'DELETE') {
            return handleDeleteCatalogItem(request, env, authResult.user, itemId, catalogCleanupHooks);
          }
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        if (pathname === '/api/catalog/import') {
          if (method === 'POST') return handleImportCatalogCsv(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        return errorResponse(404, 'Not found.', request, env);
      }

      // User/Team real-time SSE stream token (Firebase RS256 auth)
      if (pathname === '/api/stream-token/user') {
        if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) return errorResponse(401, authResult.error, request, env);
        return handleMintUserStreamToken(request, env, authResult.user);
      }

      // Operator Teams, Invitations, Caller Identity & instant leave/kick eviction (Ticket #24)
      if (
        pathname === '/api/teams' ||
        pathname.startsWith('/api/teams/') ||
        pathname.startsWith('/api/team-invitations/')
      ) {
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) {
          return errorResponse(401, authResult.error, request, env);
        }

        if (pathname === '/api/teams') {
          if (method === 'GET') return handleListTeams(request, env, authResult.user);
          if (method === 'POST') return handleCreateTeam(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const invActionMatch =
          /^\/api\/team-invitations\/([^/]+)\/(accept|reject)$/.exec(pathname);
        if (invActionMatch?.[1] && invActionMatch[2]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const invitationId = safeDecodeSegment(invActionMatch[1]);
          if (!invitationId) {
            return errorResponse(400, 'Invalid invitation identifier.', request, env);
          }
          if (invActionMatch[2] === 'accept') {
            return handleAcceptTeamInvitation(request, env, authResult.user, invitationId, dispatchHooks);
          }
          return handleRejectTeamInvitation(request, env, authResult.user, invitationId, dispatchHooks);
        }

        const teamInvItemMatch =
          /^\/api\/teams\/([^/]+)\/invitations\/([^/]+)$/.exec(pathname);
        if (teamInvItemMatch?.[1] && teamInvItemMatch[2]) {
          if (method !== 'DELETE') return errorResponse(405, 'Method not allowed.', request, env);
          const teamId = safeDecodeSegment(teamInvItemMatch[1]);
          const invitationId = safeDecodeSegment(teamInvItemMatch[2]);
          if (!teamId || !invitationId) {
            return errorResponse(400, 'Invalid team or invitation identifier.', request, env);
          }
          return handleCancelTeamInvitation(request, env, authResult.user, teamId, invitationId, dispatchHooks);
        }

        const teamInvMatch = /^\/api\/teams\/([^/]+)\/invitations$/.exec(pathname);
        if (teamInvMatch?.[1]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const teamId = safeDecodeSegment(teamInvMatch[1]);
          if (!teamId) return errorResponse(400, 'Invalid team identifier.', request, env);
          return handleCreateTeamInvitation(request, env, authResult.user, teamId, dispatchHooks);
        }

        const teamLeaveMatch = /^\/api\/teams\/([^/]+)\/leave$/.exec(pathname);
        if (teamLeaveMatch?.[1]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const teamId = safeDecodeSegment(teamLeaveMatch[1]);
          if (!teamId) return errorResponse(400, 'Invalid team identifier.', request, env);
          return handleLeaveTeam(request, env, authResult.user, teamId, dispatchHooks);
        }

        const teamMeMatch = /^\/api\/teams\/([^/]+)\/me$/.exec(pathname);
        if (teamMeMatch?.[1]) {
          if (method !== 'PATCH') return errorResponse(405, 'Method not allowed.', request, env);
          const teamId = safeDecodeSegment(teamMeMatch[1]);
          if (!teamId) return errorResponse(400, 'Invalid team identifier.', request, env);
          return handleUpdateMyTeamMember(request, env, authResult.user, teamId, dispatchHooks);
        }

        const teamMemberMatch =
          /^\/api\/teams\/([^/]+)\/members\/([^/]+)$/.exec(pathname);
        if (teamMemberMatch?.[1] && teamMemberMatch[2]) {
          const teamId = safeDecodeSegment(teamMemberMatch[1]);
          const memberUid = safeDecodeSegment(teamMemberMatch[2]);
          if (!teamId || !memberUid) {
            return errorResponse(400, 'Invalid team or member identifier.', request, env);
          }
          if (method === 'PATCH') {
            return handleUpdateTeamMember(
              request,
              env,
              authResult.user,
              teamId,
              memberUid,
              dispatchHooks,
            );
          }
          if (method === 'DELETE') {
            return handleKickTeamMember(
              request,
              env,
              authResult.user,
              teamId,
              memberUid,
              dispatchHooks,
            );
          }
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const teamMatch = /^\/api\/teams\/([^/]+)$/.exec(pathname);
        if (teamMatch?.[1]) {
          const teamId = safeDecodeSegment(teamMatch[1]);
          if (!teamId) return errorResponse(400, 'Invalid team identifier.', request, env);
          if (method === 'GET') return handleGetTeamDetail(request, env, authResult.user, teamId);
          if (method === 'PATCH') {
            return handleUpdateTeam(request, env, authResult.user, teamId, dispatchHooks);
          }
          if (method === 'DELETE') {
            return handleDeleteTeam(request, env, authResult.user, teamId);
          }
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        return errorResponse(404, 'Not found.', request, env);
      }

      // Operator Ledger & Hub endpoints (Ticket #25 — Firebase RS256 auth + operator_id scope)
      if (pathname.startsWith('/api/ledger/') || pathname.startsWith('/api/hub/')) {
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) {
          return errorResponse(401, authResult.error, request, env);
        }

        if (pathname === '/api/ledger/burdens') {
          if (method === 'GET') return handleListBurdens(request, env, authResult.user, url);
          if (method === 'POST') return handleCreateBurden(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const burdenItemMatch = /^\/api\/ledger\/burdens\/([^/]+)$/.exec(pathname);
        if (burdenItemMatch?.[1]) {
          if (method !== 'DELETE') return errorResponse(405, 'Method not allowed.', request, env);
          const burdenId = safeDecodeSegment(burdenItemMatch[1]);
          if (!burdenId) return errorResponse(400, 'Invalid burden identifier.', request, env);
          return handleDeleteBurden(request, env, authResult.user, burdenId);
        }

        if (pathname === '/api/ledger/custom-categories') {
          if (method === 'POST') return handleCreateCustomCategory(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const customCatMatch = /^\/api\/ledger\/custom-categories\/([^/]+)$/.exec(pathname);
        if (customCatMatch?.[1]) {
          if (method !== 'DELETE') return errorResponse(405, 'Method not allowed.', request, env);
          const catId = safeDecodeSegment(customCatMatch[1]);
          if (!catId) return errorResponse(400, 'Invalid category identifier.', request, env);
          return handleDeleteCustomCategory(request, env, authResult.user, catId);
        }

        if (pathname === '/api/ledger/presets') {
          if (method === 'POST') return handleCreatePreset(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const presetActionMatch =
          /^\/api\/ledger\/presets\/([^/]+)\/(confirm|dismiss)$/.exec(pathname);
        if (presetActionMatch?.[1] && presetActionMatch[2]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const presetId = safeDecodeSegment(presetActionMatch[1]);
          if (!presetId) return errorResponse(400, 'Invalid preset identifier.', request, env);
          if (presetActionMatch[2] === 'confirm') {
            return handleConfirmPreset(request, env, authResult.user, presetId);
          }
          return handleDismissPreset(request, env, authResult.user, presetId);
        }

        const presetItemMatch = /^\/api\/ledger\/presets\/([^/]+)$/.exec(pathname);
        if (presetItemMatch?.[1]) {
          if (method !== 'DELETE') return errorResponse(405, 'Method not allowed.', request, env);
          const presetId = safeDecodeSegment(presetItemMatch[1]);
          if (!presetId) return errorResponse(400, 'Invalid preset identifier.', request, env);
          return handleDeletePreset(request, env, authResult.user, presetId);
        }

        if (pathname === '/api/hub/goal') {
          if (method !== 'PATCH') return errorResponse(405, 'Method not allowed.', request, env);
          return handleUpdateGoal(request, env, authResult.user);
        }

        if (pathname === '/api/hub/summary') {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          return handleGetHubSummary(request, env, authResult.user, url);
        }

        if (pathname === '/api/hub/export') {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          return handleGetHubExport(request, env, authResult.user, url);
        }

        return errorResponse(404, 'Not found.', request, env);
      }

      // Operator Archive endpoints (Ticket #27 — Firebase RS256 auth + strict operator_id scope)
      if (pathname.startsWith('/api/archive/')) {
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) {
          return errorResponse(401, authResult.error, request, env);
        }

        if (pathname === '/api/archive/queues') {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          return handleListArchivedQueues(request, env, authResult.user, url);
        }

        if (pathname === '/api/archive/queues/delete') {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          return handleDeleteArchivedQueues(request, env, authResult.user);
        }

        const archiveQueueTicketsMatch = /^\/api\/archive\/queues\/([^/]+)\/tickets$/.exec(pathname);
        if (archiveQueueTicketsMatch?.[1]) {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(archiveQueueTicketsMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleListArchivedQueueTickets(request, env, authResult.user, queueId, url);
        }

        if (pathname === '/api/archive/tickets') {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          return handleListArchivedTickets(request, env, authResult.user, url);
        }

        if (pathname === '/api/archive/tickets/delete') {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          return handleDeleteArchivedTickets(request, env, authResult.user);
        }

        return errorResponse(404, 'Not found.', request, env);
      }

      // Operator Standard Queue endpoints (Firebase RS256 auth + operator_id ownership check)
      if (pathname === '/api/queues' || pathname.startsWith('/api/queues/')) {
        const authResult = await verifier.verifyIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
        if (!authResult.ok) {
          return errorResponse(401, authResult.error, request, env);
        }

        if (pathname === '/api/queues') {
          if (method === 'GET') return handleListQueues(request, env, authResult.user);
          if (method === 'POST') return handleCreateQueue(request, env, authResult.user);
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const queueStateMatch = /^\/api\/queues\/([^/]+)\/state$/.exec(pathname);
        if (queueStateMatch?.[1]) {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(queueStateMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleGetQueueState(request, env, authResult.user, queueId);
        }

        const walkInMatch = /^\/api\/queues\/([^/]+)\/walk-in$/.exec(pathname);
        if (walkInMatch?.[1]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(walkInMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleWalkInTicket(request, env, authResult.user, queueId, dispatchHooks);
        }

        const streamTokenMatch = /^\/api\/queues\/([^/]+)\/stream-token$/.exec(pathname);
        if (streamTokenMatch?.[1]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(streamTokenMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleMintStreamToken(request, env, authResult.user, queueId);
        }

        const queueBansMatch = /^\/api\/queues\/([^/]+)\/bans$/.exec(pathname);
        if (queueBansMatch?.[1]) {
          if (method !== 'GET') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(queueBansMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleListQueueBans(request, env, authResult.user, queueId);
        }

        const queueBanItemMatch = /^\/api\/queues\/([^/]+)\/bans\/([^/]+)$/.exec(pathname);
        if (queueBanItemMatch?.[1] && queueBanItemMatch[2]) {
          if (method !== 'DELETE') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(queueBanItemMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleUnbanQueueDevice(
            request,
            env,
            authResult.user,
            queueId,
            queueBanItemMatch[2],
            dispatchHooks,
          );
        }

        const rotateInviteMatch = /^\/api\/queues\/([^/]+)\/rotate-invite$/.exec(pathname);
        if (rotateInviteMatch?.[1]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(rotateInviteMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleRotateInvite(request, env, authResult.user, queueId, dispatchHooks);
        }

        const ticketOrderMatch =
          /^\/api\/queues\/([^/]+)\/tickets\/([^/]+)\/order$/.exec(pathname);
        if (ticketOrderMatch?.[1] && ticketOrderMatch[2]) {
          if (method !== 'PUT') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(ticketOrderMatch[1]);
          const ticketId = safeDecodeSegment(ticketOrderMatch[2]);
          if (!queueId || !ticketId) {
            return errorResponse(400, 'Invalid queue or ticket identifier.', request, env);
          }
          return handleUpdateTicketOrder(request, env, authResult.user, queueId, ticketId, dispatchHooks);
        }

        const changeRequestActionMatch =
          /^\/api\/queues\/([^/]+)\/tickets\/([^/]+)\/change-request\/(approve|decline)$/.exec(
            pathname,
          );
        if (
          changeRequestActionMatch?.[1] &&
          changeRequestActionMatch[2] &&
          changeRequestActionMatch[3]
        ) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(changeRequestActionMatch[1]);
          const ticketId = safeDecodeSegment(changeRequestActionMatch[2]);
          if (!queueId || !ticketId) {
            return errorResponse(400, 'Invalid queue or ticket identifier.', request, env);
          }
          if (changeRequestActionMatch[3] === 'approve') {
            return handleApproveChangeRequest(
              request,
              env,
              authResult.user,
              queueId,
              ticketId,
              dispatchHooks,
            );
          }
          return handleDeclineChangeRequest(
            request,
            env,
            authResult.user,
            queueId,
            ticketId,
            dispatchHooks,
          );
        }

        const ticketActionMatch =
          /^\/api\/queues\/([^/]+)\/tickets\/([^/]+)\/(call|complete|move-to-back|cancel|ban)$/.exec(
            pathname,
          );
        if (ticketActionMatch?.[1] && ticketActionMatch[2] && ticketActionMatch[3]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(ticketActionMatch[1]);
          const ticketId = safeDecodeSegment(ticketActionMatch[2]);
          if (!queueId || !ticketId) {
            return errorResponse(400, 'Invalid queue or ticket identifier.', request, env);
          }
          const action = ticketActionMatch[3];
          if (action === 'call') {
            return handleCallTicket(request, env, authResult.user, queueId, ticketId, dispatchHooks);
          }
          if (action === 'complete') {
            return handleCompleteTicket(request, env, authResult.user, queueId, ticketId, dispatchHooks);
          }
          if (action === 'move-to-back') {
            return handleMoveTicketToBack(request, env, authResult.user, queueId, ticketId, dispatchHooks);
          }
          if (action === 'cancel') {
            return handleCancelTicket(request, env, authResult.user, queueId, ticketId, dispatchHooks);
          }
          return handleBanTicketDevice(request, env, authResult.user, queueId, ticketId, dispatchHooks);
        }

        const subQueueRestoreMatch =
          /^\/api\/queues\/([^/]+)\/sub-queues\/([^/]+)\/restore$/.exec(pathname);
        if (subQueueRestoreMatch?.[1] && subQueueRestoreMatch[2]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(subQueueRestoreMatch[1]);
          const subQueueId = safeDecodeSegment(subQueueRestoreMatch[2]);
          if (!queueId || !subQueueId) {
            return errorResponse(400, 'Invalid queue or sub-queue identifier.', request, env);
          }
          return handleRestoreSubQueue(request, env, authResult.user, queueId, subQueueId, dispatchHooks);
        }

        const subQueueItemMatch = /^\/api\/queues\/([^/]+)\/sub-queues\/([^/]+)$/.exec(pathname);
        if (subQueueItemMatch?.[1] && subQueueItemMatch[2]) {
          const queueId = safeDecodeSegment(subQueueItemMatch[1]);
          const subQueueId = safeDecodeSegment(subQueueItemMatch[2]);
          if (!queueId || !subQueueId) {
            return errorResponse(400, 'Invalid queue or sub-queue identifier.', request, env);
          }
          if (method === 'PATCH') {
            return handleUpdateSubQueue(request, env, authResult.user, queueId, subQueueId, dispatchHooks);
          }
          if (method === 'DELETE') {
            return handleDeleteSubQueue(request, env, authResult.user, queueId, subQueueId, dispatchHooks);
          }
          return errorResponse(405, 'Method not allowed.', request, env);
        }

        const subQueuesMatch = /^\/api\/queues\/([^/]+)\/sub-queues$/.exec(pathname);
        if (subQueuesMatch?.[1]) {
          if (method !== 'POST') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(subQueuesMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleCreateSubQueue(request, env, authResult.user, queueId, dispatchHooks);
        }

        const queueMatch = /^\/api\/queues\/([^/]+)$/.exec(pathname);
        if (queueMatch?.[1]) {
          if (method !== 'PATCH') return errorResponse(405, 'Method not allowed.', request, env);
          const queueId = safeDecodeSegment(queueMatch[1]);
          if (!queueId) return errorResponse(400, 'Invalid queue identifier.', request, env);
          return handleUpdateQueue(request, env, authResult.user, queueId, dispatchHooks);
        }

        return errorResponse(404, 'Not found.', request, env);
      }

      return errorResponse(404, 'Not found.', request, env);
      } catch (err) {
        console.error(
          '[qalart-worker] unhandled error:',
          err instanceof Error ? err.message : String(err),
        );
        return errorResponse(500, 'Internal server error.', request, env);
      }
    },
  };
}

export default createWorkerHandler();
