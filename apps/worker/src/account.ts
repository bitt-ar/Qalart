import type { VerifiedFirebaseUser } from './auth.js';
import { errorResponse, jsonResponse } from './http.js';
import type { WorkerEnv } from './types.js';

export interface DeleteAccountHooks {
  deleteOracleImage?: (path: string) => Promise<void>;
}

/**
 * Permanently deletes all D1 data owned by the authenticated Firebase operator
 * in a single FK-safe batch, then performs best-effort cleanup of unreferenced
 * catalog images on Oracle Edge.
 */
export async function handleDeleteAccount(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  hooks?: DeleteAccountHooks,
): Promise<Response> {
  const confirmHeader = request.headers.get('X-Qalart-Confirm');
  let confirmed = confirmHeader === 'DELETE';
  if (!confirmed) {
    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.toLowerCase().split(';')[0]?.trim() === 'application/json') {
      try {
        const text = await request.text();
        if (text.length > 0 && text.length <= 1024) {
          const parsed = JSON.parse(text) as unknown;
          if (
            parsed &&
            typeof parsed === 'object' &&
            !Array.isArray(parsed) &&
            (parsed as Record<string, unknown>).confirm === 'DELETE'
          ) {
            confirmed = true;
          }
        }
      } catch {
        // Malformed JSON falls through to 400 confirmation error.
      }
    }
  }
  if (!confirmed) {
    return errorResponse(400, 'Missing account deletion confirmation.', request, env);
  }

  const imagePaths: string[] = [];
  const seenPaths = new Set<string>();

  try {
    const imgRows = await env.DB.prepare(
      'SELECT image_path FROM catalog_items WHERE operator_id = ? AND image_path IS NOT NULL',
    )
      .bind(user.uid)
      .all<{ image_path: string | null }>();

    for (const row of imgRows.results ?? []) {
      const path = row.image_path;
      if (typeof path === 'string' && path.length > 0 && !seenPaths.has(path)) {
        seenPaths.add(path);
        imagePaths.push(path);
      }
    }
  } catch {
    // Best-effort lookup; table may be absent in minimal schemas/tests.
  }

  const normalizedEmail =
    user.email && user.emailVerified === true ? user.email.trim().toLowerCase() : null;

  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      'DELETE FROM tickets WHERE queue_id IN (SELECT id FROM queues WHERE operator_id = ?)',
    ).bind(user.uid),
    env.DB.prepare(
      'DELETE FROM queue_bans WHERE queue_id IN (SELECT id FROM queues WHERE operator_id = ?)',
    ).bind(user.uid),
    env.DB.prepare(
      'DELETE FROM sub_queues WHERE queue_id IN (SELECT id FROM queues WHERE operator_id = ?) OR operator_id = ?',
    ).bind(user.uid, user.uid),
    env.DB.prepare('DELETE FROM queues WHERE operator_id = ?').bind(user.uid),
    env.DB.prepare('DELETE FROM daily_queue_rollups WHERE operator_id = ?').bind(user.uid),
    env.DB.prepare('DELETE FROM burdens WHERE operator_id = ?').bind(user.uid),
    env.DB.prepare('DELETE FROM burden_presets WHERE operator_id = ?').bind(user.uid),
    env.DB.prepare('DELETE FROM burden_custom_categories WHERE operator_id = ?').bind(user.uid),
    env.DB.prepare('DELETE FROM catalog_price_history WHERE operator_id = ?').bind(user.uid),
    env.DB.prepare('DELETE FROM catalog_items WHERE operator_id = ?').bind(user.uid),
    env.DB.prepare('DELETE FROM catalog_categories WHERE operator_id = ?').bind(user.uid),
    normalizedEmail
      ? env.DB.prepare(
          `DELETE FROM team_invitations
           WHERE team_id IN (SELECT id FROM teams WHERE owner_uid = ?)
              OR inviter_uid = ?
              OR lower(invitee_email) = lower(?)`,
        ).bind(user.uid, user.uid, normalizedEmail)
      : env.DB.prepare(
          `DELETE FROM team_invitations
           WHERE team_id IN (SELECT id FROM teams WHERE owner_uid = ?)
              OR inviter_uid = ?`,
        ).bind(user.uid, user.uid),
    env.DB.prepare(
      `DELETE FROM team_members
       WHERE team_id IN (SELECT id FROM teams WHERE owner_uid = ?)
          OR member_uid = ?`,
    ).bind(user.uid, user.uid),
    env.DB.prepare('DELETE FROM teams WHERE owner_uid = ?').bind(user.uid),
    env.DB.prepare(
      `DELETE FROM operator_devices
       WHERE operator_uid = ?
          OR store_id IN (SELECT id FROM stores WHERE owner_uid = ?)`,
    ).bind(user.uid, user.uid),
    env.DB.prepare('DELETE FROM stores WHERE owner_uid = ?').bind(user.uid),
  ];

  await env.DB.batch(statements);

  if (hooks?.deleteOracleImage && imagePaths.length > 0) {
    const deleteOracleImage = hooks.deleteOracleImage;
    await Promise.allSettled(
      imagePaths.map((path) => Promise.resolve().then(() => deleteOracleImage(path))),
    );
  }

  return jsonResponse({ deleted: true }, 200, request, env);
}
