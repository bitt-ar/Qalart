import {
  TEAM_LIMITS,
  USER_STREAM_TOKEN_TTL_MS,
  normalizeEmail,
  sanitizeText,
  signToken,
  validateCreateTeamInput,
  validateTeamInviteInput,
  validateUpdateTeamInput,
  validateUpdateTeamMemberByOwnerInput,
  validateUpdateTeamMemberInput,
  type LocaleCode,
  type MainQueue,
  type QueueDeltaEventType,
  type Team,
  type TeamDetailResponse,
  type TeamInvitation,
  type TeamInvitationStatus,
  type TeamMember,
  type TeamMemberPermissions,
  type TeamPermission,
  type TeamRole,
  type TeamsListResponse,
  type UserStreamTokenPayload,
  type UserStreamTokenResponse,
} from '@qalart/shared';
import type { VerifiedFirebaseUser } from './auth.js';
import { scheduleDispatch } from './dispatch.js';
import { scheduleFcmNotification } from './fcm.js';
import { errorResponse, isJsonContentType, jsonResponse } from './http.js';
import {
  TEAM_PERMISSION_COLUMNS,
  hasSubQueuesTable,
  loadSubQueuesWithCounts,
  rowToQueue,
  teamMemberPermissionsFromRow,
  type QueueHandlerContext,
} from './queues.js';
import type {
  OperatorDeviceRow,
  QueueRow,
  TeamInvitationRow,
  TeamMemberRow,
  TeamRow,
  WorkerEnv,
} from './types.js';

const MAX_TEAM_BODY_BYTES = 8 * 1024;
const textEncoder = new TextEncoder();

async function readTeamJsonBody(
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
  if (textEncoder.encode(text).byteLength > MAX_TEAM_BODY_BYTES) {
    return {
      ok: false,
      response: errorResponse(413, 'Request body is too large.', request, env),
    };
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

function rowToTeamMember(row: TeamMemberRow): TeamMember {
  return {
    teamId: row.team_id,
    memberUid: row.member_uid,
    email: row.email,
    displayName: row.display_name,
    callerIdentity: row.caller_identity,
    role: row.role as TeamRole,
    permissions: teamMemberPermissionsFromRow(row),
    joinedAtMs: row.joined_at,
  };
}

function rowToTeamInvitation(row: TeamInvitationRow): TeamInvitation {
  const out: TeamInvitation = {
    id: row.id,
    teamId: row.team_id,
    inviterUid: row.inviter_uid,
    inviteeEmail: row.invitee_email,
    role: 'member',
    status: row.status as TeamInvitationStatus,
    createdAtMs: row.created_at,
    respondedAtMs: row.responded_at,
  };
  if (row.team_name !== undefined) out.teamName = row.team_name;
  if (row.team_description !== undefined) out.teamDescription = row.team_description;
  if (row.team_logo_key !== undefined) out.teamLogoKey = row.team_logo_key;
  if (row.owner_name !== undefined && row.owner_name !== null) out.ownerName = row.owner_name;
  if (typeof row.member_count === 'number') out.memberCount = row.member_count;
  if (row.active_queue_code !== undefined) out.activeQueueCode = row.active_queue_code;
  return out;
}

function rowToTeam(
  row: TeamRow,
  role: TeamRole,
  memberCount: number,
  activeQueue: MainQueue | null,
  permissions?: TeamMemberPermissions,
): Team {
  const out: Team = {
    id: row.id,
    ownerUid: row.owner_uid,
    name: row.name,
    description: row.description,
    logoKey: row.logo_key,
    role,
    memberCount,
    activeQueue,
    createdAtMs: row.created_at,
    updatedAtMs: row.updated_at,
  };
  if (permissions) out.permissions = permissions;
  if (row.owner_name) out.ownerName = row.owner_name;
  return out;
}

async function loadActiveTeamQueue(
  db: D1Database,
  teamId: string,
): Promise<MainQueue | null> {
  const row = await db
    .prepare(
      `SELECT q.*,
         (SELECT COUNT(*) FROM tickets t WHERE t.queue_id = q.id AND t.status = 'waiting') AS waiting_count,
         (SELECT COUNT(*) FROM tickets t WHERE t.queue_id = q.id AND t.status IN ('called', 'en_route')) AS serving_count
       FROM queues q
       WHERE q.team_id = ? AND q.status IN ('open', 'paused')
       ORDER BY q.created_at DESC
       LIMIT 1`,
    )
    .bind(teamId)
    .first<QueueRow>();
  return row ? rowToQueue(row) : null;
}

async function buildTeamDetail(
  db: D1Database,
  teamId: string,
  memberRow: TeamMemberRow,
): Promise<TeamDetailResponse | null> {
  const teamRow = await db
    .prepare(
      `SELECT t.*,
         (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
         (SELECT COALESCE(NULLIF(tm2.display_name, ''), NULLIF(tm2.caller_identity, ''), 'Owner')
          FROM team_members tm2 WHERE tm2.team_id = t.id AND tm2.role = 'owner' LIMIT 1) AS owner_name
       FROM teams t
       WHERE t.id = ?
       LIMIT 1`,
    )
    .bind(teamId)
    .first<TeamRow>();
  if (!teamRow) return null;

  const [membersRes, activeQueue, subQueuesSupported] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM team_members
         WHERE team_id = ?
         ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END ASC, joined_at ASC`,
      )
      .bind(teamId)
      .all<TeamMemberRow>(),
    loadActiveTeamQueue(db, teamId),
    hasSubQueuesTable(db),
  ]);

  const isCallerOwner = memberRow.role === 'owner';
  const members = (membersRes.results ?? []).map((row) => {
    const member = rowToTeamMember(row);
    if (!isCallerOwner && row.member_uid !== memberRow.member_uid) {
      member.email = '';
    }
    return member;
  });
  let invitations: TeamInvitation[] = [];
  if (memberRow.role === 'owner') {
    const invRes = await db
      .prepare(
        `SELECT * FROM team_invitations
         WHERE team_id = ? AND status = 'pending'
         ORDER BY created_at DESC`,
      )
      .bind(teamId)
      .all<TeamInvitationRow>();
    invitations = (invRes.results ?? []).map(rowToTeamInvitation);
  }

  const subQueues =
    activeQueue && subQueuesSupported
      ? await loadSubQueuesWithCounts(db, activeQueue.id)
      : [];

  return {
    team: rowToTeam(
      teamRow,
      memberRow.role as TeamRole,
      members.length,
      activeQueue,
      teamMemberPermissionsFromRow(memberRow),
    ),
    members,
    invitations,
    activeQueue,
    subQueues,
  };
}

function getVerifiedEmail(user: VerifiedFirebaseUser): string | null {
  if (!user.email || user.emailVerified !== true) return null;
  return normalizeEmail(user.email);
}

async function listTeamMemberUids(db: D1Database, teamId: string): Promise<string[]> {
  const res = await db
    .prepare('SELECT member_uid FROM team_members WHERE team_id = ?')
    .bind(teamId)
    .all<{ member_uid: string }>();
  return (res.results ?? []).map((r) => r.member_uid);
}

function emitTeamUserEvent(
  hooks: QueueHandlerContext | undefined,
  params: {
    type: QueueDeltaEventType;
    teamId: string;
    targetUids?: string[];
    targetEmails?: string[];
    payload?: Record<string, unknown>;
  },
): void {
  if (!hooks) return;
  const uids = Array.from(new Set((params.targetUids ?? []).filter(Boolean))).slice(0, 50);
  const emails = Array.from(
    new Set((params.targetEmails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean)),
  ).slice(0, 50);
  if (uids.length === 0 && emails.length === 0) return;

  scheduleDispatch(hooks.ctx, hooks.dispatch, {
    type: params.type,
    queueId: `team:${params.teamId}`,
    teamId: params.teamId,
    ...(uids.length > 0 ? { targetUids: uids } : {}),
    ...(emails.length > 0 ? { targetEmails: emails } : {}),
    version: Math.max(1, Math.floor(Date.now() / 1000)),
    ...(params.payload ? { payload: params.payload } : {}),
  });
}

// ---------------------------------------------------------------------------
// POST /api/stream-token/user (short-lived HMAC token for real-time user/team SSE)
// ---------------------------------------------------------------------------

export async function handleMintUserStreamToken(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  if (!env.HMAC_SECRET || env.HMAC_SECRET.length < 16) {
    return errorResponse(500, 'Server token signing is not configured.', request, env);
  }
  const nowMs = Date.now();
  const expiresAtMs = nowMs + USER_STREAM_TOKEN_TTL_MS;
  const verifiedEmail = getVerifiedEmail(user);
  if (!verifiedEmail) {
    return errorResponse(403, 'A verified email is required for real-time team updates.', request, env);
  }
  const payload: UserStreamTokenPayload = {
    typ: 'user_stream',
    scope: 'user_stream',
    sub: user.uid,
    email: verifiedEmail,
    iat: nowMs,
    exp: expiresAtMs,
  };
  const streamToken = await signToken(payload, env.HMAC_SECRET);
  const body: UserStreamTokenResponse = { streamToken, expiresAtMs };
  return jsonResponse(body, 200, request, env);
}

async function emitTeamKickedForActiveQueue(
  db: D1Database,
  teamId: string,
  targetUid: string,
  hooks?: QueueHandlerContext,
): Promise<void> {
  if (!hooks) return;
  const activeQueue = await db
    .prepare(
      `SELECT id, version FROM queues
       WHERE team_id = ? AND status IN ('open', 'paused')
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .bind(teamId)
    .first<{ id: string; version: number }>();

  const remainingUids = await listTeamMemberUids(db, teamId);

  if (activeQueue) {
    await db
      .prepare('UPDATE queues SET version = version + 1 WHERE id = ?')
      .bind(activeQueue.id)
      .run();

    const bumped = await db
      .prepare('SELECT version FROM queues WHERE id = ? LIMIT 1')
      .bind(activeQueue.id)
      .first<{ version: number }>();

    scheduleDispatch(hooks.ctx, hooks.dispatch, {
      type: 'team_kicked',
      queueId: activeQueue.id,
      teamId,
      targetUid,
      targetUids: Array.from(new Set([targetUid, ...remainingUids])),
      version: bumped?.version ?? activeQueue.version + 1,
    });
    return;
  }

  emitTeamUserEvent(hooks, {
    type: 'team_kicked',
    teamId,
    targetUids: [targetUid, ...remainingUids],
    payload: { memberUid: targetUid },
  });
}

// ---------------------------------------------------------------------------
// GET /api/teams
// ---------------------------------------------------------------------------

export async function handleListTeams(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const teamsRes = await env.DB.prepare(
    `SELECT t.*,
       tm.role AS role,
       tm.can_edit_orders AS can_edit_orders,
       tm.can_remove_guests AS can_remove_guests,
       tm.can_manage_queue AS can_manage_queue,
       tm.can_manage_sub_queues AS can_manage_sub_queues,
       tm.can_add_guests AS can_add_guests,
       (SELECT COUNT(*) FROM team_members tm_c WHERE tm_c.team_id = t.id) AS member_count,
       (SELECT COALESCE(NULLIF(tm_o.display_name, ''), NULLIF(tm_o.caller_identity, ''), 'Owner')
        FROM team_members tm_o WHERE tm_o.team_id = t.id AND tm_o.role = 'owner' LIMIT 1) AS owner_name
     FROM teams t
     INNER JOIN team_members tm ON tm.team_id = t.id AND tm.member_uid = ?
     ORDER BY t.created_at DESC`,
  )
    .bind(user.uid)
    .all<TeamRow>();

  const teamRows = teamsRes.results ?? [];
  const teams: Team[] = await Promise.all(
    teamRows.map(async (row) => {
      const activeQueue = await loadActiveTeamQueue(env.DB, row.id);
      return rowToTeam(
        row,
        (row.role === 'owner' ? 'owner' : 'member') as TeamRole,
        Number(row.member_count ?? 1),
        activeQueue,
        teamMemberPermissionsFromRow({ ...row, role: row.role === 'owner' ? 'owner' : 'member' }),
      );
    }),
  );

  let invitations: TeamInvitation[] = [];
  const email = getVerifiedEmail(user);
  if (email) {
    const invRes = await env.DB.prepare(
      `SELECT inv.*,
         t.name AS team_name,
         t.description AS team_description,
         t.logo_key AS team_logo_key,
         (SELECT COUNT(*) FROM team_members tm_c WHERE tm_c.team_id = t.id) AS member_count,
         (SELECT COALESCE(NULLIF(tm_o.display_name, ''), NULLIF(tm_o.caller_identity, ''), 'Owner')
          FROM team_members tm_o WHERE tm_o.team_id = t.id AND tm_o.role = 'owner' LIMIT 1) AS owner_name,
         (SELECT q.code FROM queues q WHERE q.team_id = t.id AND q.status IN ('open', 'paused') ORDER BY q.created_at DESC LIMIT 1) AS active_queue_code
       FROM team_invitations inv
       INNER JOIN teams t ON t.id = inv.team_id
       WHERE lower(inv.invitee_email) = ? AND inv.status = 'pending'
       ORDER BY inv.created_at DESC`,
    )
      .bind(email)
      .all<TeamInvitationRow>();
    invitations = (invRes.results ?? []).map(rowToTeamInvitation);
  }

  const ownedCount = teams.filter((t) => t.role === 'owner').length;
  const payload: TeamsListResponse = {
    teams,
    invitations,
    ownedCount,
    maxOwned: TEAM_LIMITS.maxOwnedTeams,
  };
  return jsonResponse(payload, 200, request, env);
}

// ---------------------------------------------------------------------------
// POST /api/teams
// ---------------------------------------------------------------------------

export async function handleCreateTeam(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
): Promise<Response> {
  const body = await readTeamJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateCreateTeamInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const nowMs = Date.now();
  const teamId = `team_${crypto.randomUUID().replace(/-/g, '')}`;
  const email = normalizeEmail(user.email) ?? '';
  const displayName = sanitizeText(user.name ?? '', TEAM_LIMITS.maxDisplayName) || 'Owner';
  const callerIdentity = '';

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO teams (id, owner_uid, name, description, logo_key, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM teams WHERE owner_uid = ?) < ?`,
    ).bind(
      teamId,
      user.uid,
      validated.value.name,
      validated.value.description ?? '',
      validated.value.logoKey ?? 'users',
      nowMs,
      nowMs,
      user.uid,
      TEAM_LIMITS.maxOwnedTeams,
    ),
    env.DB.prepare(
      `INSERT INTO team_members (team_id, member_uid, email, display_name, caller_identity, role, joined_at)
       SELECT ?, ?, ?, ?, ?, 'owner', ?
       WHERE changes() > 0`,
    ).bind(teamId, user.uid, email, displayName, callerIdentity, nowMs),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    return errorResponse(
      409,
      `Maximum of ${TEAM_LIMITS.maxOwnedTeams} owned teams reached.`,
      request,
      env,
    );
  }

  const memberRow: TeamMemberRow = {
    team_id: teamId,
    member_uid: user.uid,
    email,
    display_name: displayName,
    caller_identity: callerIdentity,
    role: 'owner',
    joined_at: nowMs,
  };
  const detail = await buildTeamDetail(env.DB, teamId, memberRow);
  if (!detail) return errorResponse(500, 'Failed to load created team.', request, env);
  return jsonResponse(detail, 201, request, env);
}

// ---------------------------------------------------------------------------
// GET /api/teams/:teamId
// ---------------------------------------------------------------------------

export async function handleGetTeamDetail(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
): Promise<Response> {
  const exists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (!exists) return errorResponse(404, 'Team not found.', request, env);

  const member = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!member) {
    return errorResponse(403, 'You are not a member of this team.', request, env);
  }

  const detail = await buildTeamDetail(env.DB, teamId, member);
  if (!detail) return errorResponse(404, 'Team not found.', request, env);
  return jsonResponse(detail, 200, request, env);
}

// ---------------------------------------------------------------------------
// PATCH /api/teams/:teamId (owner only)
// ---------------------------------------------------------------------------

export async function handleUpdateTeam(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const exists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (!exists) return errorResponse(404, 'Team not found.', request, env);

  const member = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!member || member.role !== 'owner') {
    return errorResponse(403, 'Only the team owner can edit team details.', request, env);
  }

  const body = await readTeamJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateUpdateTeamInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const patch = validated.value;
  const sets: string[] = ['updated_at = ?'];
  const params: Array<string | number> = [Date.now()];
  if (patch.name !== undefined) {
    sets.push('name = ?');
    params.push(patch.name);
  }
  if (patch.description !== undefined) {
    sets.push('description = ?');
    params.push(patch.description);
  }
  if (patch.logoKey !== undefined) {
    sets.push('logo_key = ?');
    params.push(patch.logoKey);
  }
  params.push(teamId, user.uid);

  await env.DB.prepare(
    `UPDATE teams SET ${sets.join(', ')} WHERE id = ? AND owner_uid = ?`,
  )
    .bind(...params)
    .run();

  emitTeamUserEvent(hooks, {
    type: 'team_updated',
    teamId,
    targetUids: await listTeamMemberUids(env.DB, teamId),
  });

  const detail = await buildTeamDetail(env.DB, teamId, member);
  if (!detail) return errorResponse(500, 'Failed to load updated team.', request, env);
  return jsonResponse(detail, 200, request, env);
}

// ---------------------------------------------------------------------------
// POST /api/teams/:teamId/invitations (owner only)
// ---------------------------------------------------------------------------

export async function handleCreateTeamInvitation(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const team = await env.DB.prepare('SELECT * FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<TeamRow>();
  if (!team) return errorResponse(404, 'Team not found.', request, env);

  const member = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!member || member.role !== 'owner') {
    return errorResponse(403, 'Only the team owner can invite members.', request, env);
  }

  const body = await readTeamJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateTeamInviteInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const inviteeEmail = validated.value.email;

  // Reject if already an active member of this team.
  const alreadyMember = await env.DB.prepare(
    'SELECT 1 AS ok FROM team_members WHERE team_id = ? AND lower(email) = ? LIMIT 1',
  )
    .bind(teamId, inviteeEmail)
    .first<{ ok: number }>();
  if (alreadyMember) {
    return errorResponse(409, 'This person is already a team member.', request, env, undefined, 'ALREADY_MEMBER');
  }

  // Reject duplicate pending invite early with clear message.
  const alreadyPending = await env.DB.prepare(
    "SELECT 1 AS ok FROM team_invitations WHERE team_id = ? AND lower(invitee_email) = ? AND status = 'pending' LIMIT 1",
  )
    .bind(teamId, inviteeEmail)
    .first<{ ok: number }>();
  if (alreadyPending) {
    return errorResponse(409, 'An invitation is already pending for this email.', request, env, undefined, 'INVITATION_ALREADY_PENDING');
  }

  const nowMs = Date.now();
  const sinceMs = nowMs - 24 * 60 * 60 * 1000;
  const rateCounts = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM team_invitations WHERE team_id = ? AND lower(invitee_email) = ? AND created_at >= ?) AS per_recipient,
       (SELECT COUNT(*) FROM team_invitations WHERE inviter_uid = ? AND created_at >= ?) AS per_inviter`,
  )
    .bind(teamId, inviteeEmail, sinceMs, user.uid, sinceMs)
    .first<{ per_recipient: number; per_inviter: number }>();
  if (Number(rateCounts?.per_recipient ?? 0) >= 3 || Number(rateCounts?.per_inviter ?? 0) >= 40) {
    return errorResponse(
      429,
      'Too many invitations. Please try again later.',
      request,
      env,
      { 'Retry-After': '3600' },
      'INVITATION_RATE_LIMITED',
    );
  }
  const invId = `tinv_${crypto.randomUUID().replace(/-/g, '')}`;

  try {
    const res = await env.DB.prepare(
      `INSERT INTO team_invitations (id, team_id, inviter_uid, invitee_email, role, status, created_at, responded_at)
       SELECT ?, ?, ?, ?, 'member', 'pending', ?, NULL
       WHERE (
         (SELECT COUNT(*) FROM team_members WHERE team_id = ?) +
         (SELECT COUNT(*) FROM team_invitations WHERE team_id = ? AND status = 'pending')
       ) < ?`,
    )
      .bind(
        invId,
        teamId,
        user.uid,
        inviteeEmail,
        nowMs,
        teamId,
        teamId,
        TEAM_LIMITS.maxMembersPerTeam,
      )
      .run();

    if ((res.meta?.changes ?? 0) === 0) {
      return errorResponse(
        409,
        `Maximum of ${TEAM_LIMITS.maxMembersPerTeam} members reached.`,
        request,
        env,
        undefined,
        'TEAM_MAX_MEMBERS',
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('UNIQUE')) {
      return errorResponse(409, 'An invitation is already pending for this email.', request, env, undefined, 'INVITATION_ALREADY_PENDING');
    }
    return errorResponse(500, 'Failed to create team invitation.', request, env);
  }

  const created = await env.DB.prepare('SELECT * FROM team_invitations WHERE id = ? LIMIT 1')
    .bind(invId)
    .first<TeamInvitationRow>();
  if (!created) return errorResponse(500, 'Failed to load created invitation.', request, env);

  emitTeamUserEvent(hooks, {
    type: 'team_invited',
    teamId,
    targetUids: [user.uid],
    targetEmails: [inviteeEmail],
    payload: { invitationId: invId, teamName: team.name },
  });

  // Dispatch FCM operator_alert to invitee's registered devices (if any).
  if (hooks?.fcm) {
    const deviceRows = await env.DB.prepare(
      `SELECT d.*
       FROM operator_devices d
       INNER JOIN stores s ON s.id = d.store_id
       WHERE lower(s.owner_email) = ? AND d.fcm_token IS NOT NULL`,
    )
      .bind(inviteeEmail)
      .all<OperatorDeviceRow>();

    const notifications = (deviceRows.results ?? [])
      .filter((d) => Boolean(d.fcm_token))
      .map((d) => ({
        type: 'operator_alert' as const,
        eventKey: `team_invite_${invId}_${d.id}`,
        deviceId: d.id,
        fcmToken: d.fcm_token!,
        locale: (d.locale || 'en') as LocaleCode,
        bodyLocArgs: [team.name],
        data: {
          kind: 'team_invitation',
          teamId,
          invitationId: invId,
          teamName: team.name,
        },
      }));
    if (notifications.length > 0) {
      scheduleFcmNotification(hooks.ctx, hooks.fcm, notifications);
    }
  }

  return jsonResponse(rowToTeamInvitation(created), 201, request, env);
}

// ---------------------------------------------------------------------------
// DELETE /api/teams/:teamId/invitations/:invitationId (owner cancels invite)
// ---------------------------------------------------------------------------

export async function handleCancelTeamInvitation(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
  invitationId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const member = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!member || member.role !== 'owner') {
    return errorResponse(403, 'Only the team owner can cancel invitations.', request, env);
  }

  const existingInv = await env.DB.prepare(
    "SELECT invitee_email FROM team_invitations WHERE id = ? AND team_id = ? AND status = 'pending' LIMIT 1",
  )
    .bind(invitationId, teamId)
    .first<{ invitee_email: string }>();

  const res = await env.DB.prepare(
    `UPDATE team_invitations
     SET status = 'cancelled', responded_at = ?
     WHERE id = ? AND team_id = ? AND status = 'pending'`,
  )
    .bind(Date.now(), invitationId, teamId)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Pending invitation not found.', request, env, undefined, 'INVITATION_NOT_PENDING');
  }

  emitTeamUserEvent(hooks, {
    type: 'team_invitation_cancelled',
    teamId,
    targetUids: [user.uid],
    targetEmails: existingInv?.invitee_email ? [existingInv.invitee_email] : [],
    payload: { invitationId },
  });

  return jsonResponse({ cancelled: true, invitationId }, 200, request, env);
}

// ---------------------------------------------------------------------------
// POST /api/team-invitations/:invitationId/accept
// ---------------------------------------------------------------------------

export async function handleAcceptTeamInvitation(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  invitationId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const userEmail = getVerifiedEmail(user);
  if (!userEmail) {
    return errorResponse(403, 'A verified Firebase email is required to accept invitations.', request, env);
  }

  const inv = await env.DB.prepare('SELECT * FROM team_invitations WHERE id = ? LIMIT 1')
    .bind(invitationId)
    .first<TeamInvitationRow>();
  if (!inv) return errorResponse(404, 'Invitation not found.', request, env, undefined, 'INVITATION_NOT_PENDING');

  if (normalizeEmail(inv.invitee_email) !== userEmail) {
    return errorResponse(403, 'This invitation is addressed to a different email.', request, env);
  }
  if (inv.status !== 'pending') {
    return errorResponse(409, 'Invitation is no longer pending.', request, env, undefined, 'INVITATION_NOT_PENDING');
  }

  const already = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(inv.team_id, user.uid)
    .first<TeamMemberRow>();
  if (already) {
    await env.DB.prepare(
      "UPDATE team_invitations SET status = 'accepted', responded_at = ? WHERE id = ? AND status = 'pending'",
    )
      .bind(Date.now(), invitationId)
      .run();
    const detail = await buildTeamDetail(env.DB, inv.team_id, already);
    if (!detail) return errorResponse(404, 'Team not found.', request, env);
    return jsonResponse(detail, 200, request, env);
  }

  const nowMs = Date.now();
  const displayName =
    sanitizeText(user.name ?? '', TEAM_LIMITS.maxDisplayName) ||
    userEmail.split('@')[0]?.slice(0, TEAM_LIMITS.maxDisplayName) ||
    'Member';

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO team_members (team_id, member_uid, email, display_name, caller_identity, role, joined_at)
       SELECT ?, ?, ?, ?, '', 'member', ?
       WHERE EXISTS (
         SELECT 1 FROM team_invitations
         WHERE id = ? AND status = 'pending' AND lower(invitee_email) = ?
       )
       AND (SELECT COUNT(*) FROM team_members WHERE team_id = ?) < ?`,
    ).bind(
      inv.team_id,
      user.uid,
      userEmail,
      displayName,
      nowMs,
      invitationId,
      userEmail,
      inv.team_id,
      TEAM_LIMITS.maxMembersPerTeam,
    ),
    env.DB.prepare(
      `UPDATE team_invitations
       SET status = 'accepted', responded_at = ?
       WHERE id = ? AND status = 'pending' AND changes() > 0`,
    ).bind(nowMs, invitationId),
  ]);

  if ((batchResults[0]?.meta?.changes ?? 0) === 0) {
    const countRow = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM team_members WHERE team_id = ?',
    )
      .bind(inv.team_id)
      .first<{ cnt: number }>();
    if (Number(countRow?.cnt ?? 0) >= TEAM_LIMITS.maxMembersPerTeam) {
      return errorResponse(
        409,
        `Maximum of ${TEAM_LIMITS.maxMembersPerTeam} members reached.`,
        request,
        env,
        undefined,
        'TEAM_MAX_MEMBERS',
      );
    }
    return errorResponse(409, 'Invitation is no longer pending.', request, env, undefined, 'INVITATION_NOT_PENDING');
  }

  const memberRow: TeamMemberRow = {
    team_id: inv.team_id,
    member_uid: user.uid,
    email: userEmail,
    display_name: displayName,
    caller_identity: '',
    role: 'member',
    joined_at: nowMs,
  };
  const detail = await buildTeamDetail(env.DB, inv.team_id, memberRow);
  if (!detail) return errorResponse(500, 'Failed to load team.', request, env);

  const memberUids = detail.members.map((m) => m.memberUid);
  emitTeamUserEvent(hooks, {
    type: 'team_invitation_responded',
    teamId: inv.team_id,
    targetUids: [...memberUids, inv.inviter_uid, user.uid],
    targetEmails: [userEmail],
    payload: { invitationId, status: 'accepted', memberUid: user.uid },
  });

  return jsonResponse(detail, 200, request, env);
}

// ---------------------------------------------------------------------------
// POST /api/team-invitations/:invitationId/reject
// ---------------------------------------------------------------------------

export async function handleRejectTeamInvitation(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  invitationId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const userEmail = getVerifiedEmail(user);
  if (!userEmail) {
    return errorResponse(403, 'A verified Firebase email is required to reject invitations.', request, env);
  }

  const inv = await env.DB.prepare('SELECT * FROM team_invitations WHERE id = ? LIMIT 1')
    .bind(invitationId)
    .first<TeamInvitationRow>();
  if (!inv) return errorResponse(404, 'Invitation not found.', request, env, undefined, 'INVITATION_NOT_PENDING');

  if (normalizeEmail(inv.invitee_email) !== userEmail) {
    return errorResponse(403, 'This invitation is addressed to a different email.', request, env);
  }
  if (inv.status !== 'pending') {
    return errorResponse(409, 'Invitation is no longer pending.', request, env, undefined, 'INVITATION_NOT_PENDING');
  }

  await env.DB.prepare(
    `UPDATE team_invitations
     SET status = 'rejected', responded_at = ?
     WHERE id = ? AND status = 'pending'`,
  )
    .bind(Date.now(), invitationId)
    .run();

  emitTeamUserEvent(hooks, {
    type: 'team_invitation_responded',
    teamId: inv.team_id,
    targetUids: [inv.inviter_uid, user.uid],
    targetEmails: [userEmail],
    payload: { invitationId, status: 'rejected' },
  });

  return jsonResponse({ rejected: true, invitationId }, 200, request, env);
}

// ---------------------------------------------------------------------------
// PATCH /api/teams/:teamId/me (any active member)
// ---------------------------------------------------------------------------

export async function handleUpdateMyTeamMember(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const exists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (!exists) return errorResponse(404, 'Team not found.', request, env);

  const member = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!member) {
    return errorResponse(403, 'You are not a member of this team.', request, env);
  }

  const body = await readTeamJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateUpdateTeamMemberInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const patch = validated.value;
  const sets: string[] = [];
  const params: Array<string | number> = [];
  if (patch.displayName !== undefined) {
    sets.push('display_name = ?');
    params.push(patch.displayName);
  }
  if (patch.callerIdentity !== undefined) {
    sets.push('caller_identity = ?');
    params.push(patch.callerIdentity);
  }
  params.push(teamId, user.uid);

  await env.DB.prepare(
    `UPDATE team_members SET ${sets.join(', ')} WHERE team_id = ? AND member_uid = ?`,
  )
    .bind(...params)
    .run();

  const updated = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!updated) return errorResponse(403, 'You are not a member of this team.', request, env);
  emitTeamUserEvent(hooks, {
    type: 'team_member_updated',
    teamId,
    targetUids: await listTeamMemberUids(env.DB, teamId),
    payload: { memberUid: user.uid },
  });
  return jsonResponse(rowToTeamMember(updated), 200, request, env);
}

// ---------------------------------------------------------------------------
// PATCH /api/teams/:teamId/members/:memberUid (owner only)
// ---------------------------------------------------------------------------

export async function handleUpdateTeamMember(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
  targetMemberUid: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const exists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (!exists) return errorResponse(404, 'Team not found.', request, env);

  const caller = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!caller || caller.role !== 'owner') {
    return errorResponse(403, 'Only the team owner can edit member profiles.', request, env);
  }

  const target = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, targetMemberUid)
    .first<TeamMemberRow>();
  if (!target) return errorResponse(404, 'Team member not found.', request, env);

  const body = await readTeamJsonBody(request, env);
  if (!body.ok) return body.response;
  const validated = validateUpdateTeamMemberByOwnerInput(body.value);
  if (!validated.ok) return errorResponse(400, validated.error, request, env);

  const patch = validated.value;
  if (patch.permissions !== undefined && target.role === 'owner') {
    return errorResponse(409, 'The team owner always has every permission.', request, env);
  }
  const sets: string[] = [];
  const params: Array<string | number> = [];
  if (patch.displayName !== undefined) {
    sets.push('display_name = ?');
    params.push(patch.displayName);
  }
  if (patch.callerIdentity !== undefined) {
    sets.push('caller_identity = ?');
    params.push(patch.callerIdentity);
  }
  if (patch.permissions !== undefined) {
    for (const permission of Object.keys(patch.permissions) as TeamPermission[]) {
      const column = TEAM_PERMISSION_COLUMNS[permission];
      sets.push(`${column} = ?`);
      params.push(patch.permissions[permission] ? 1 : 0);
    }
  }
  params.push(teamId, targetMemberUid);

  await env.DB.prepare(
    `UPDATE team_members SET ${sets.join(', ')} WHERE team_id = ? AND member_uid = ?`,
  )
    .bind(...params)
    .run();

  const updated = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, targetMemberUid)
    .first<TeamMemberRow>();
  if (!updated) return errorResponse(404, 'Team member not found.', request, env);
  emitTeamUserEvent(hooks, {
    type: 'team_member_updated',
    teamId,
    targetUids: await listTeamMemberUids(env.DB, teamId),
    payload: { memberUid: targetMemberUid },
  });
  return jsonResponse(rowToTeamMember(updated), 200, request, env);
}

// ---------------------------------------------------------------------------
// DELETE /api/teams/:teamId/members/:memberUid (owner kicks member)
// ---------------------------------------------------------------------------

export async function handleKickTeamMember(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
  targetMemberUid: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const exists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (!exists) return errorResponse(404, 'Team not found.', request, env);

  const caller = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!caller || caller.role !== 'owner') {
    return errorResponse(403, 'Only the team owner can remove members.', request, env);
  }

  if (targetMemberUid === user.uid) {
    return errorResponse(409, 'The team owner cannot remove themselves.', request, env);
  }

  const target = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, targetMemberUid)
    .first<TeamMemberRow>();
  if (!target) return errorResponse(404, 'Team member not found.', request, env);
  if (target.role === 'owner') {
    return errorResponse(409, 'Cannot remove the team owner.', request, env);
  }

  const res = await env.DB.prepare(
    "DELETE FROM team_members WHERE team_id = ? AND member_uid = ? AND role != 'owner'",
  )
    .bind(teamId, targetMemberUid)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    return errorResponse(404, 'Team member not found.', request, env);
  }

  await emitTeamKickedForActiveQueue(env.DB, teamId, targetMemberUid, hooks);
  return jsonResponse({ removed: true, teamId, memberUid: targetMemberUid }, 200, request, env);
}

// ---------------------------------------------------------------------------
// POST /api/teams/:teamId/leave (member leaves team)
// ---------------------------------------------------------------------------

export async function handleLeaveTeam(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
  hooks?: QueueHandlerContext,
): Promise<Response> {
  const exists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (!exists) return errorResponse(404, 'Team not found.', request, env);

  const member = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!member) {
    return errorResponse(403, 'You are not a member of this team.', request, env);
  }
  if (member.role === 'owner') {
    return errorResponse(
      409,
      'Team owner cannot leave without deleting or transferring the team.',
      request,
      env,
    );
  }

  const res = await env.DB.prepare(
    "DELETE FROM team_members WHERE team_id = ? AND member_uid = ? AND role != 'owner'",
  )
    .bind(teamId, user.uid)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    return errorResponse(403, 'You are not a member of this team.', request, env);
  }

  await emitTeamKickedForActiveQueue(env.DB, teamId, user.uid, hooks);
  return jsonResponse({ left: true, teamId, memberUid: user.uid }, 200, request, env);
}

// ---------------------------------------------------------------------------
// DELETE /api/teams/:teamId (owner only)
// ---------------------------------------------------------------------------

export async function handleDeleteTeam(
  request: Request,
  env: WorkerEnv,
  user: VerifiedFirebaseUser,
  teamId: string,
): Promise<Response> {
  const exists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (!exists) return errorResponse(404, 'Team not found.', request, env);

  const member = await env.DB.prepare(
    'SELECT * FROM team_members WHERE team_id = ? AND member_uid = ? LIMIT 1',
  )
    .bind(teamId, user.uid)
    .first<TeamMemberRow>();
  if (!member || member.role !== 'owner') {
    return errorResponse(403, 'Only the team owner can delete the team.', request, env);
  }

  const openQueue = await env.DB.prepare(
    "SELECT 1 AS ok FROM queues WHERE team_id = ? AND status != 'closed' LIMIT 1",
  )
    .bind(teamId)
    .first<{ ok: number }>();
  if (openQueue) {
    return errorResponse(409, 'Close the team queue before deleting the team.', request, env);
  }

  // Every statement repeats the no-open-queue rule, so a queue opened while the
  // batch runs stops the whole delete instead of landing in a deleted team.
  const noOpenQueue =
    "NOT EXISTS (SELECT 1 FROM queues q WHERE q.team_id = ? AND q.status != 'closed')";
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE queues SET team_id = NULL WHERE team_id = ? AND status = 'closed' AND ${noOpenQueue}`,
    ).bind(teamId, teamId),
    env.DB.prepare(
      `DELETE FROM team_invitations WHERE team_id = ? AND ${noOpenQueue}`,
    ).bind(teamId, teamId),
    env.DB.prepare(`DELETE FROM team_members WHERE team_id = ? AND ${noOpenQueue}`).bind(
      teamId,
      teamId,
    ),
    env.DB.prepare(
      `DELETE FROM teams WHERE id = ? AND owner_uid = ? AND ${noOpenQueue}`,
    ).bind(teamId, user.uid, teamId),
  ]);

  const stillExists = await env.DB.prepare('SELECT 1 AS ok FROM teams WHERE id = ? LIMIT 1')
    .bind(teamId)
    .first<{ ok: number }>();
  if (stillExists) {
    return errorResponse(409, 'Close the team queue before deleting the team.', request, env);
  }
  return jsonResponse({ deleted: true, teamId }, 200, request, env);
}
