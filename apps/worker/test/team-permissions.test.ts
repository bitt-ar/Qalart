import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  TEAM_PERMISSION_DENIED_CODE,
  type GuestTicketStateResponse,
  type MainQueue,
  type QueueBansResponse,
  type QueueDeltaEvent,
  type QueueStateResponse,
  type SubQueue,
  type TeamDetailResponse,
  type TeamInvitation,
  type TeamsListResponse,
  type TicketMutationResponse,
  type UnbanDeviceResponse,
} from '@qalart/shared';
import {
  createWorkerHandler,
  type FcmDispatcher,
  type JwksDocument,
} from '../src/index.js';
import type { FcmNotificationInput } from '../src/fcm.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'test-rsa-key-team-permissions-1';
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createRsaKeyMaterial() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const jwks: JwksDocument = {
    keys: [{ ...publicJwk, kid: KID, alg: 'RS256', use: 'sig' }],
  };
  return { privateKey: pair.privateKey, jwks };
}

async function signJwt(payload: Record<string, unknown>, privateKey: CryptoKey): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KID })));
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const input = `${header}.${body}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(input)),
  );
  return `${input}.${toBase64Url(sig)}`;
}

function userClaims(sub: string, email: string, name: string) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub,
    email,
    email_verified: true,
    name,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  };
}

function runMigrationSql(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const DEFAULT_PERMS = { editOrders: true, removeGuests: true, manageQueue: false, manageSubQueues: false, addGuests: false };
const ALL_PERMS = { editOrders: true, removeGuests: true, manageQueue: true, manageSubQueues: true, addGuests: true };

describe('Team member permissions, guest-device masking & invitation limits', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let rsa: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let worker: ExportedHandler<WorkerEnv>;
  let ownerToken: string;
  let staffToken: string;
  let thirdToken: string;
  let ownerBToken: string;
  let dispatchedEvents: QueueDeltaEvent[];

  const migrationFiles = [
    '0001_initial_stores.sql',
    '0002_standard_queues_and_tickets.sql',
    '0003_sub_queues.sql',
    '0004_store_identity.sql',
    '0005_catalog_v2.sql',
    '0006_alerts.sql',
    '0007_orders.sql',
    '0008_teams.sql',
    '0009_burdens_and_ledger.sql',
    '0010_archive_daily_rollups.sql',
    '0011_indexes_and_perf.sql',
    '0012_immutable_order_cost_and_price_history.sql',
    '0013_queue_bans_metadata.sql',
    '0014_queue_bans_subqueue.sql',
    '0015_team_member_permissions.sql',
    '0016_walk_in_and_web_push.sql',
  ].map((file) => readFileSync(resolve(import.meta.dirname, `../migrations/${file}`), 'utf8'));

  async function req(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const waitTasks: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => {
        waitTasks.push(p);
      },
      passThroughOnException: () => undefined,
      props: {},
    } as unknown as ExecutionContext;
    const res = await worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}${path}`, { ...init, headers }) as Request<
        unknown,
        IncomingRequestCfProperties
      >,
      env,
      ctx,
    );
    await Promise.allSettled(waitTasks);
    return res;
  }

  const jsonBody = (value: unknown) => ({ body: JSON.stringify(value) });

  async function createTeam(token = ownerToken, name = 'Crew'): Promise<TeamDetailResponse> {
    const res = await req('/api/teams', { method: 'POST', ...jsonBody({ name }) }, token);
    expect(res.status).toBe(201);
    return (await res.json()) as TeamDetailResponse;
  }

  async function inviteAccept(teamId: string, email: string, token: string): Promise<void> {
    const invRes = await req(
      `/api/teams/${teamId}/invitations`,
      { method: 'POST', ...jsonBody({ email }) },
      ownerToken,
    );
    expect(invRes.status).toBe(201);
    const inv = (await invRes.json()) as TeamInvitation;
    const acceptRes = await req(`/api/team-invitations/${inv.id}/accept`, { method: 'POST' }, token);
    expect(acceptRes.status).toBe(200);
  }

  async function createTeamQueue(teamId: string, name = 'Main Line', token = ownerToken): Promise<MainQueue> {
    const res = await req('/api/queues', { method: 'POST', ...jsonBody({ name, teamId }) }, token);
    expect(res.status).toBe(201);
    return (await res.json()) as MainQueue;
  }

  async function setupTeamQueue(): Promise<{ team: TeamDetailResponse; queue: MainQueue }> {
    const team = await createTeam();
    await inviteAccept(team.team.id, 'sara@garden.test', staffToken);
    const queue = await createTeamQueue(team.team.id);
    return { team, queue };
  }

  async function setPermissions(
    teamId: string,
    permissions: Record<string, boolean>,
    token = ownerToken,
    memberUid = 'uid-staff',
  ): Promise<Response> {
    return req(
      `/api/teams/${teamId}/members/${memberUid}`,
      { method: 'PATCH', ...jsonBody({ permissions }) },
      token,
    );
  }

  async function joinGuest(code: string, guestDeviceId: string): Promise<GuestTicketStateResponse> {
    const res = await req('/api/public/queues/join', {
      method: 'POST',
      ...jsonBody({ code, guestDeviceId, guestName: 'Guest' }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as GuestTicketStateResponse;
  }

  async function memberPermRow(teamId: string, memberUid = 'uid-staff') {
    return db
      .prepare(
        'SELECT can_edit_orders, can_remove_guests, can_manage_queue, can_manage_sub_queues FROM team_members WHERE team_id = ? AND member_uid = ?',
      )
      .bind(teamId, memberUid)
      .first<{
        can_edit_orders: number;
        can_remove_guests: number;
        can_manage_queue: number;
        can_manage_sub_queues: number;
      }>();
  }

  async function queueRow(queueId: string) {
    return db
      .prepare('SELECT name, status, version FROM queues WHERE id = ?')
      .bind(queueId)
      .first<{ name: string; status: string; version: number }>();
  }

  async function ticketRow(ticketId: string) {
    return db.prepare('SELECT * FROM tickets WHERE id = ?').bind(ticketId).first<Record<string, unknown>>();
  }

  beforeAll(async () => {
    rsa = await createRsaKeyMaterial();
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-team-permissions-db' },
    });
    db = await mf.getD1Database('DB');
    for (const sql of migrationFiles) {
      for (const stmt of runMigrationSql(sql)) {
        await db.prepare(stmt).run();
      }
    }
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
    };
    dispatchedEvents = [];
    const fcmDispatcher: FcmDispatcher = {
      sendOne: async () => ({ ok: true, status: 200, attempts: 1 }),
      sendBatch: async (inputs: FcmNotificationInput[]) => ({
        skippedBulkGuard: false,
        sent: inputs.length,
        failed: 0,
        pruned: 0,
      }),
    };
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 3600 }),
      dispatchEvent: async (ev) => {
        dispatchedEvents.push(ev);
      },
      fcmDispatcher,
    });
    ownerToken = await signJwt(userClaims('uid-owner', 'owner@garden.test', 'Owner'), rsa.privateKey);
    staffToken = await signJwt(userClaims('uid-staff', 'sara@garden.test', 'Sara'), rsa.privateKey);
    thirdToken = await signJwt(userClaims('uid-third', 'other@garden.test', 'Third'), rsa.privateKey);
    ownerBToken = await signJwt(userClaims('uid-owner-b', 'ownerb@garden.test', 'Owner B'), rsa.privateKey);
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
    dispatchedEvents = [];
    await db.batch([
      db.prepare('DELETE FROM queue_bans'),
      db.prepare('DELETE FROM tickets'),
      db.prepare('DELETE FROM sub_queues'),
      db.prepare('DELETE FROM queues'),
      db.prepare('DELETE FROM team_invitations'),
      db.prepare('DELETE FROM team_members'),
      db.prepare('DELETE FROM teams'),
      db.prepare('DELETE FROM catalog_items'),
      db.prepare('DELETE FROM catalog_categories'),
      db.prepare('DELETE FROM operator_devices'),
      db.prepare('DELETE FROM stores'),
    ]);
  });

  it('1. defaults: member editOrders/removeGuests only, owner all true, GET /api/teams caller permissions', async () => {
    const team = await createTeam();
    await inviteAccept(team.team.id, 'sara@garden.test', staffToken);

    const row = await memberPermRow(team.team.id);
    expect(row).toMatchObject({ can_edit_orders: 1, can_remove_guests: 1, can_manage_queue: 0, can_manage_sub_queues: 0 });

    const ownerList = (await (await req('/api/teams', { method: 'GET' }, ownerToken)).json()) as TeamsListResponse;
    expect(ownerList.teams[0]?.permissions).toEqual(ALL_PERMS);
    const staffList = (await (await req('/api/teams', { method: 'GET' }, staffToken)).json()) as TeamsListResponse;
    expect(staffList.teams[0]?.permissions).toEqual(DEFAULT_PERMS);

    const detail = (await (
      await req(`/api/teams/${team.team.id}`, { method: 'GET' }, ownerToken)
    ).json()) as TeamDetailResponse;
    expect(detail.team.permissions).toEqual(ALL_PERMS);
    expect(detail.members.find((m) => m.memberUid === 'uid-owner')?.permissions).toEqual(ALL_PERMS);
    expect(detail.members.find((m) => m.memberUid === 'uid-staff')?.permissions).toEqual(DEFAULT_PERMS);
  });

  it('2a. editOrders: allowed works, denied is coded 403 and leaves the ticket unchanged', async () => {
    const { team, queue } = await setupTeamQueue();
    const guest = await joinGuest(queue.code, 'dev-editorders-1');

    // Denied: order update, approve and decline all blocked before touching D1.
    expect((await setPermissions(team.team.id, { editOrders: false })).status).toBe(200);
    const before = await ticketRow(guest.ticket.id);
    const denied = await req(
      `/api/queues/${queue.id}/tickets/${guest.ticket.id}/order`,
      { method: 'PUT', ...jsonBody({ items: [] }) },
      staffToken,
    );
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });
    const approveDenied = await req(
      `/api/queues/${queue.id}/tickets/${guest.ticket.id}/change-request/approve`,
      { method: 'POST', ...jsonBody({}) },
      staffToken,
    );
    expect(approveDenied.status).toBe(403);
    expect(await approveDenied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });
    const declineDenied = await req(
      `/api/queues/${queue.id}/tickets/${guest.ticket.id}/change-request/decline`,
      { method: 'POST', ...jsonBody({}) },
      staffToken,
    );
    expect(declineDenied.status).toBe(403);
    expect(await ticketRow(guest.ticket.id)).toEqual(before);

    // Allowed again.
    expect((await setPermissions(team.team.id, { editOrders: true })).status).toBe(200);
    const ok = await req(
      `/api/queues/${queue.id}/tickets/${guest.ticket.id}/order`,
      { method: 'PUT', ...jsonBody({ items: [] }) },
      staffToken,
    );
    expect(ok.status).toBe(200);
    // Allowed member reaches the handler (409: no pending change) instead of 403.
    const approveOk = await req(
      `/api/queues/${queue.id}/tickets/${guest.ticket.id}/change-request/approve`,
      { method: 'POST', ...jsonBody({}) },
      staffToken,
    );
    expect(approveOk.status).toBe(409);
  });

  it('2b. removeGuests: denied cancel/ban/list/unban coded 403 unchanged; allowed all work', async () => {
    const { team, queue } = await setupTeamQueue();
    const g1 = await joinGuest(queue.code, 'dev-remove-1');
    const g2 = await joinGuest(queue.code, 'dev-remove-2');

    expect((await setPermissions(team.team.id, { removeGuests: false })).status).toBe(200);
    const cancelDenied = await req(
      `/api/queues/${queue.id}/tickets/${g1.ticket.id}/cancel`,
      { method: 'POST', ...jsonBody({}) },
      staffToken,
    );
    expect(cancelDenied.status).toBe(403);
    expect(await cancelDenied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });
    expect((await ticketRow(g1.ticket.id))?.status).toBe('waiting');

    const banDenied = await req(
      `/api/queues/${queue.id}/tickets/${g1.ticket.id}/ban`,
      { method: 'POST', ...jsonBody({ reason: 'spam' }) },
      staffToken,
    );
    expect(banDenied.status).toBe(403);
    const banCount = await db
      .prepare('SELECT COUNT(*) AS cnt FROM queue_bans WHERE queue_id = ?')
      .bind(queue.id)
      .first<{ cnt: number }>();
    expect(banCount?.cnt).toBe(0);

    const listDenied = await req(`/api/queues/${queue.id}/bans`, { method: 'GET' }, staffToken);
    expect(listDenied.status).toBe(403);
    expect(await listDenied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });

    // Owner bans g1; member still cannot list or unban it.
    expect(
      (await req(`/api/queues/${queue.id}/tickets/${g1.ticket.id}/ban`, { method: 'POST', ...jsonBody({}) }, ownerToken)).status,
    ).toBe(200);
    const unbanDenied = await req(`/api/queues/${queue.id}/bans/whatever-device`, { method: 'DELETE' }, staffToken);
    expect(unbanDenied.status).toBe(403);
    expect(await unbanDenied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });

    // Grant: member can list, unban, cancel g2 and ban it.
    expect((await setPermissions(team.team.id, { removeGuests: true })).status).toBe(200);
    const list = (await (await req(`/api/queues/${queue.id}/bans`, { method: 'GET' }, staffToken)).json()) as QueueBansResponse;
    expect(list.bans).toHaveLength(1);
    const unban = await req(
      `/api/queues/${queue.id}/bans/${list.bans[0]!.guestDeviceId}`,
      { method: 'DELETE' },
      staffToken,
    );
    expect(unban.status).toBe(200);
    expect(((await unban.json()) as UnbanDeviceResponse).unbanned).toBe(true);
    expect(
      (await req(`/api/queues/${queue.id}/tickets/${g2.ticket.id}/cancel`, { method: 'POST', ...jsonBody({}) }, staffToken)).status,
    ).toBe(200);
  });

  it('2c. manageQueue: denied rename/pause coded 403 unchanged; allowed rename/capacity/pause work on owner queue', async () => {
    const { team, queue } = await setupTeamQueue();

    const renameDenied = await req(
      `/api/queues/${queue.id}`,
      { method: 'PATCH', ...jsonBody({ name: 'Hacked' }) },
      staffToken,
    );
    expect(renameDenied.status).toBe(403);
    expect(await renameDenied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });
    expect((await queueRow(queue.id))?.name).toBe('Main Line');
    const pauseDenied = await req(
      `/api/queues/${queue.id}`,
      { method: 'PATCH', ...jsonBody({ status: 'paused' }) },
      staffToken,
    );
    expect(pauseDenied.status).toBe(403);
    expect((await queueRow(queue.id))?.status).toBe('open');

    expect((await setPermissions(team.team.id, { manageQueue: true })).status).toBe(200);
    const renamed = await req(
      `/api/queues/${queue.id}`,
      { method: 'PATCH', ...jsonBody({ name: 'Renamed By Member' }) },
      staffToken,
    );
    expect(renamed.status).toBe(200);
    expect(((await renamed.json()) as MainQueue).name).toBe('Renamed By Member');
    expect(
      (await req(`/api/queues/${queue.id}`, { method: 'PATCH', ...jsonBody({ capacity: 42 }) }, staffToken)).status,
    ).toBe(200);
    expect(
      (await req(`/api/queues/${queue.id}`, { method: 'PATCH', ...jsonBody({ status: 'paused' }) }, staffToken)).status,
    ).toBe(200);
    expect((await queueRow(queue.id))?.status).toBe('paused');
    expect(
      (await req(`/api/queues/${queue.id}`, { method: 'PATCH', ...jsonBody({ status: 'open' }) }, staffToken)).status,
    ).toBe(200);
  });

  it('2d. manageSubQueues: denied CRUD coded 403 unchanged; allowed create/update/delete/restore on owner queue', async () => {
    const { team, queue } = await setupTeamQueue();

    const createDenied = await req(
      `/api/queues/${queue.id}/sub-queues`,
      { method: 'POST', ...jsonBody({ name: 'Window A' }) },
      staffToken,
    );
    expect(createDenied.status).toBe(403);
    expect(await createDenied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });
    const count0 = await db.prepare('SELECT COUNT(*) AS cnt FROM sub_queues WHERE queue_id = ?').bind(queue.id).first<{ cnt: number }>();
    expect(count0?.cnt).toBe(0);

    const ownerSub = (await (
      await req(`/api/queues/${queue.id}/sub-queues`, { method: 'POST', ...jsonBody({ name: 'Window A' }) }, ownerToken)
    ).json()) as SubQueue;
    const updateDenied = await req(
      `/api/queues/${queue.id}/sub-queues/${ownerSub.id}`,
      { method: 'PATCH', ...jsonBody({ name: 'Hacked' }) },
      staffToken,
    );
    expect(updateDenied.status).toBe(403);
    const deleteDenied = await req(`/api/queues/${queue.id}/sub-queues/${ownerSub.id}`, { method: 'DELETE' }, staffToken);
    expect(deleteDenied.status).toBe(403);
    const subRow = await db.prepare('SELECT name, deleted_at FROM sub_queues WHERE id = ?').bind(ownerSub.id).first<{ name: string; deleted_at: number | null }>();
    expect(subRow).toMatchObject({ name: 'Window A', deleted_at: null });

    // Owner deletes a second sub-queue; member restore is still denied.
    const ownerSubB = (await (
      await req(`/api/queues/${queue.id}/sub-queues`, { method: 'POST', ...jsonBody({ name: 'Window B' }) }, ownerToken)
    ).json()) as SubQueue;
    const ownerDeleteB = await req(`/api/queues/${queue.id}/sub-queues/${ownerSubB.id}`, { method: 'DELETE' }, ownerToken);
    const ownerUndoB = ((await ownerDeleteB.json()) as { undoToken: string }).undoToken;
    const restoreDenied = await req(
      `/api/queues/${queue.id}/sub-queues/${ownerSubB.id}/restore`,
      { method: 'POST', ...jsonBody({ undoToken: ownerUndoB }) },
      staffToken,
    );
    expect(restoreDenied.status).toBe(403);
    expect(await restoreDenied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });

    // Grant: member can create (operator stays the team owner), update, delete and restore own sub-queue.
    expect((await setPermissions(team.team.id, { manageSubQueues: true })).status).toBe(200);
    const created = (await (
      await req(`/api/queues/${queue.id}/sub-queues`, { method: 'POST', ...jsonBody({ name: 'Member Window' }) }, staffToken)
    ).json()) as SubQueue;
    expect(created.name).toBe('Member Window');
    const createdRow = await db.prepare('SELECT operator_id FROM sub_queues WHERE id = ?').bind(created.id).first<{ operator_id: string }>();
    expect(createdRow?.operator_id).toBe('uid-owner');
    expect(
      (await req(`/api/queues/${queue.id}/sub-queues/${created.id}`, { method: 'PATCH', ...jsonBody({ name: 'Member Window 2' }) }, staffToken)).status,
    ).toBe(200);
    const del = await req(`/api/queues/${queue.id}/sub-queues/${created.id}`, { method: 'DELETE' }, staffToken);
    expect(del.status).toBe(200);
    const undoToken = ((await del.json()) as { undoToken: string }).undoToken;
    const restored = await req(
      `/api/queues/${queue.id}/sub-queues/${created.id}/restore`,
      { method: 'POST', ...jsonBody({ undoToken }) },
      staffToken,
    );
    expect(restored.status).toBe(200);
    expect(((await restored.json()) as SubQueue).deletedAtMs).toBeNull();
  });

  it('3. member with every permission denied can still call, complete, move to back, read state, mint stream token', async () => {
    const { team, queue } = await setupTeamQueue();
    expect(
      (await setPermissions(team.team.id, { editOrders: false, removeGuests: false, manageQueue: false, manageSubQueues: false })).status,
    ).toBe(200);
    const guest = await joinGuest(queue.code, 'dev-basic-1');

    expect((await req(`/api/queues/${queue.id}/state`, { method: 'GET' }, staffToken)).status).toBe(200);
    expect((await req(`/api/queues/${queue.id}/stream-token`, { method: 'POST' }, staffToken)).status).toBe(200);
    expect(
      (await req(`/api/queues/${queue.id}/tickets/${guest.ticket.id}/call`, { method: 'POST', ...jsonBody({}) }, staffToken)).status,
    ).toBe(200);
    expect(
      (await req(`/api/queues/${queue.id}/tickets/${guest.ticket.id}/move-to-back`, { method: 'POST', ...jsonBody({}) }, staffToken)).status,
    ).toBe(200);
    expect(
      (await req(`/api/queues/${queue.id}/tickets/${guest.ticket.id}/complete`, { method: 'POST', ...jsonBody({}) }, staffToken)).status,
    ).toBe(200);
  });

  it('4. member with everything on still cannot close, rotate, invite, kick, edit team or patch another member', async () => {
    const { team, queue } = await setupTeamQueue();
    expect((await setPermissions(team.team.id, ALL_PERMS)).status).toBe(200);

    const close = await req(`/api/queues/${queue.id}`, { method: 'PATCH', ...jsonBody({ status: 'closed' }) }, staffToken);
    expect(close.status).toBe(403);
    expect(await close.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });
    expect((await queueRow(queue.id))?.status).toBe('open');

    expect((await req(`/api/queues/${queue.id}/rotate-invite`, { method: 'POST', ...jsonBody({}) }, staffToken)).status).toBe(403);
    expect(
      (await req(`/api/teams/${team.team.id}/invitations`, { method: 'POST', ...jsonBody({ email: 'new@garden.test' }) }, staffToken)).status,
    ).toBe(403);
    expect((await req(`/api/teams/${team.team.id}/members/uid-owner`, { method: 'DELETE' }, staffToken)).status).toBe(403);
    expect((await req(`/api/teams/${team.team.id}`, { method: 'PATCH', ...jsonBody({ name: 'Hacked Crew' }) }, staffToken)).status).toBe(403);
    expect(
      (await req(`/api/teams/${team.team.id}/members/uid-owner`, { method: 'PATCH', ...jsonBody({ displayName: 'Hacked' }) }, staffToken)).status,
    ).toBe(403);
  });

  it('5. escalation: /me permissions 400 unchanged, self/member patch 403, cross-team 403, invalid payloads 400, owner row 409', async () => {
    const { team } = await setupTeamQueue();
    expect((await setPermissions(team.team.id, { manageQueue: true })).status).toBe(200);

    const mePatch = await req(
      `/api/teams/${team.team.id}/me`,
      { method: 'PATCH', ...jsonBody({ permissions: { manageSubQueues: true } }) },
      staffToken,
    );
    expect(mePatch.status).toBe(400);
    expect(await memberPermRow(team.team.id)).toMatchObject({ can_manage_queue: 1, can_manage_sub_queues: 0 });

    expect(
      (await req(`/api/teams/${team.team.id}/members/uid-staff`, { method: 'PATCH', ...jsonBody({ displayName: 'Self' }) }, staffToken)).status,
    ).toBe(403);

    for (const bad of [
      { permissions: { nope: true } },
      { permissions: { manageQueue: 'yes' } },
      { permissions: {} },
      { permissions: [] },
      { permissions: null },
    ]) {
      const res = await req(`/api/teams/${team.team.id}/members/uid-staff`, { method: 'PATCH', ...jsonBody(bad) }, ownerToken);
      expect(res.status).toBe(400);
    }
    expect(await memberPermRow(team.team.id)).toMatchObject({ can_manage_queue: 1, can_edit_orders: 1 });

    const ownerRow = await req(
      `/api/teams/${team.team.id}/members/uid-owner`,
      { method: 'PATCH', ...jsonBody({ permissions: { manageQueue: false } }) },
      ownerToken,
    );
    expect(ownerRow.status).toBe(409);
    expect(await ownerRow.json()).toMatchObject({ error: 'The team owner always has every permission.' });

    // Owner of team A cannot edit a member of team B.
    const teamB = await createTeam(ownerBToken, 'B Crew');
    const invB = (await (
      await req(`/api/teams/${teamB.team.id}/invitations`, { method: 'POST', ...jsonBody({ email: 'other@garden.test' }) }, ownerBToken)
    ).json()) as TeamInvitation;
    await req(`/api/team-invitations/${invB.id}/accept`, { method: 'POST' }, thirdToken);
    expect(
      (await req(`/api/teams/${teamB.team.id}/members/uid-third`, { method: 'PATCH', ...jsonBody({ displayName: 'Hacked' }) }, ownerToken)).status,
    ).toBe(403);
  });

  it('6. outsider and removed member get plain membership 403 without the permission code', async () => {
    const { team, queue } = await setupTeamQueue();
    const guest = await joinGuest(queue.code, 'dev-outsider-1');

    const outsiderState = await req(`/api/queues/${queue.id}/state`, { method: 'GET' }, thirdToken);
    expect(outsiderState.status).toBe(403);
    const outsiderBody = (await outsiderState.json()) as { error: string; code?: string };
    expect(outsiderBody.error).toBe('You are not a member of this team.');
    expect(outsiderBody.code).toBeUndefined();

    expect((await req(`/api/teams/${team.team.id}/members/uid-staff`, { method: 'DELETE' }, ownerToken)).status).toBe(200);
    const removedState = await req(`/api/queues/${queue.id}/state`, { method: 'GET' }, staffToken);
    expect(removedState.status).toBe(403);
    expect(((await removedState.json()) as { code?: string }).code).toBeUndefined();
    const removedCall = await req(
      `/api/queues/${queue.id}/tickets/${guest.ticket.id}/call`,
      { method: 'POST', ...jsonBody({}) },
      staffToken,
    );
    expect(removedCall.status).toBe(403);
    expect(((await removedCall.json()) as { code?: string }).code).toBeUndefined();
  });

  it('7. remove, re-invite, accept resets permissions to defaults', async () => {
    const { team } = await setupTeamQueue();
    expect((await setPermissions(team.team.id, { manageQueue: true, editOrders: false })).status).toBe(200);
    expect((await req(`/api/teams/${team.team.id}/members/uid-staff`, { method: 'DELETE' }, ownerToken)).status).toBe(200);
    await inviteAccept(team.team.id, 'sara@garden.test', staffToken);
    expect(await memberPermRow(team.team.id)).toMatchObject({
      can_edit_orders: 1,
      can_remove_guests: 1,
      can_manage_queue: 0,
      can_manage_sub_queues: 0,
    });
    const detail = (await (
      await req(`/api/teams/${team.team.id}`, { method: 'GET' }, staffToken)
    ).json()) as TeamDetailResponse;
    expect(detail.members.find((m) => m.memberUid === 'uid-staff')?.permissions).toEqual(DEFAULT_PERMS);
  });

  it('8. team_member_updated and team_updated are dispatched to all member uids', async () => {
    const { team } = await setupTeamQueue();
    dispatchedEvents = [];

    expect(
      (await req(`/api/teams/${team.team.id}/members/uid-staff`, { method: 'PATCH', ...jsonBody({ permissions: { manageQueue: true } }) }, ownerToken)).status,
    ).toBe(200);
    const memberEvent = dispatchedEvents.find((e) => e.type === 'team_member_updated');
    expect(memberEvent).toBeDefined();
    expect(memberEvent?.targetUids).toEqual(expect.arrayContaining(['uid-owner', 'uid-staff']));
    expect(memberEvent?.payload).toMatchObject({ memberUid: 'uid-staff' });

    dispatchedEvents = [];
    expect(
      (await req(`/api/teams/${team.team.id}/me`, { method: 'PATCH', ...jsonBody({ callerIdentity: 'Counter 9' }) }, staffToken)).status,
    ).toBe(200);
    expect(dispatchedEvents.find((e) => e.type === 'team_member_updated')?.payload).toMatchObject({ memberUid: 'uid-staff' });

    dispatchedEvents = [];
    expect(
      (await req(`/api/teams/${team.team.id}`, { method: 'PATCH', ...jsonBody({ name: 'Renamed Crew' }) }, ownerToken)).status,
    ).toBe(200);
    const teamEvent = dispatchedEvents.find((e) => e.type === 'team_updated');
    expect(teamEvent?.targetUids).toEqual(expect.arrayContaining(['uid-owner', 'uid-staff']));
  });

  it('9. raw guestDeviceId appears in no operator response; unban accepts masked and raw; masks differ per queue', async () => {
    const queueRes = await req('/api/queues', { method: 'POST', ...jsonBody({ name: 'Solo Mask' }) }, ownerToken);
    const queue = (await queueRes.json()) as MainQueue;
    const queue2 = (await (
      await req('/api/queues', { method: 'POST', ...jsonBody({ name: 'Solo Mask 2' }) }, ownerToken)
    ).json()) as MainQueue;

    const rawCall = 'raw-device-secret-001';
    const rawCancel = 'raw-device-secret-002';
    const rawBan = 'raw-device-secret-003';
    const gCall = await joinGuest(queue.code, rawCall);
    const gCancel = await joinGuest(queue.code, rawCancel);
    const gBan = await joinGuest(queue.code, rawBan);
    const gBanOtherQueue = await joinGuest(queue2.code, rawBan);

    const stateRes = await req(`/api/queues/${queue.id}/state`, { method: 'GET' }, ownerToken);
    const stateText = await stateRes.text();
    for (const raw of [rawCall, rawCancel, rawBan]) expect(stateText).not.toContain(raw);
    const state = JSON.parse(stateText) as QueueStateResponse;
    const maskedCall = state.tickets.find((t) => t.id === gCall.ticket.id)?.guestDeviceId;
    const maskedBan = state.tickets.find((t) => t.id === gBan.ticket.id)?.guestDeviceId;
    expect(maskedCall).toMatch(/^gd_[0-9a-f]{32}$/);
    expect(maskedBan).toMatch(/^gd_[0-9a-f]{32}$/);

    const callRes = await req(
      `/api/queues/${queue.id}/tickets/${gCall.ticket.id}/call`,
      { method: 'POST', ...jsonBody({}) },
      ownerToken,
    );
    expect(callRes.status).toBe(200);
    expect(await callRes.text()).not.toContain(rawCall);

    const orderRes = await req(
      `/api/queues/${queue.id}/tickets/${gCall.ticket.id}/order`,
      { method: 'PUT', ...jsonBody({ items: [] }) },
      ownerToken,
    );
    expect(orderRes.status).toBe(200);
    expect(await orderRes.text()).not.toContain(rawCall);

    const cancelRes = await req(
      `/api/queues/${queue.id}/tickets/${gCancel.ticket.id}/cancel`,
      { method: 'POST', ...jsonBody({}) },
      ownerToken,
    );
    expect(cancelRes.status).toBe(200);
    expect(await cancelRes.text()).not.toContain(rawCancel);

    const banRes = await req(
      `/api/queues/${queue.id}/tickets/${gBan.ticket.id}/ban`,
      { method: 'POST', ...jsonBody({ reason: 'spam' }) },
      ownerToken,
    );
    expect(banRes.status).toBe(200);
    const banText = await banRes.text();
    expect(banText).not.toContain(rawBan);
    const banned = (JSON.parse(banText) as TicketMutationResponse).bannedDevice!;
    expect(banned.guestDeviceId).toBe(maskedBan);
    const expectedTag = `••••${maskedBan!.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(-4)}`;
    expect(banned.deviceTag).toBe(expectedTag);

    const listRes = await req(`/api/queues/${queue.id}/bans`, { method: 'GET' }, ownerToken);
    const listText = await listRes.text();
    expect(listText).not.toContain(rawBan);
    const listed = (JSON.parse(listText) as QueueBansResponse).bans;
    expect(listed[0]?.guestDeviceId).toBe(maskedBan);
    expect(listed[0]?.deviceTag).toBe(expectedTag);

    // Unban with the masked id.
    const unbanMasked = await req(`/api/queues/${queue.id}/bans/${maskedBan}`, { method: 'DELETE' }, ownerToken);
    expect(unbanMasked.status).toBe(200);
    const unbanMaskedBody = (await unbanMasked.json()) as UnbanDeviceResponse;
    expect(unbanMaskedBody.unbanned).toBe(true);
    expect(unbanMaskedBody.guestDeviceId).toBe(maskedBan);

    // Re-ban, then unban with the raw id (old-app fallback), echoing what was sent.
    const rejoined = await joinGuest(queue.code, rawBan);
    expect(
      (await req(`/api/queues/${queue.id}/tickets/${rejoined.ticket.id}/ban`, { method: 'POST', ...jsonBody({}) }, ownerToken)).status,
    ).toBe(200);
    const unbanRaw = await req(`/api/queues/${queue.id}/bans/${rawBan}`, { method: 'DELETE' }, ownerToken);
    expect(unbanRaw.status).toBe(200);
    const unbanRawBody = (await unbanRaw.json()) as UnbanDeviceResponse;
    expect(unbanRawBody.unbanned).toBe(true);
    expect(unbanRawBody.guestDeviceId).toBe(rawBan);

    // Same raw device masks differently in another queue.
    const state2 = (await (
      await req(`/api/queues/${queue2.id}/state`, { method: 'GET' }, ownerToken)
    ).json()) as QueueStateResponse;
    const maskedOtherQueue = state2.tickets.find((t) => t.id === gBanOtherQueue.ticket.id)?.guestDeviceId;
    expect(maskedOtherQueue).toMatch(/^gd_[0-9a-f]{32}$/);
    expect(maskedOtherQueue).not.toBe(maskedBan);
  });

  it('10a. member e-mails visible only to owner and self', async () => {
    const { team } = await setupTeamQueue();
    const asStaff = (await (
      await req(`/api/teams/${team.team.id}`, { method: 'GET' }, staffToken)
    ).json()) as TeamDetailResponse;
    expect(asStaff.members.find((m) => m.memberUid === 'uid-staff')?.email).toBe('sara@garden.test');
    expect(asStaff.members.find((m) => m.memberUid === 'uid-owner')?.email).toBe('');

    const asOwner = (await (
      await req(`/api/teams/${team.team.id}`, { method: 'GET' }, ownerToken)
    ).json()) as TeamDetailResponse;
    expect(asOwner.members.find((m) => m.memberUid === 'uid-owner')?.email).toBe('owner@garden.test');
    expect(asOwner.members.find((m) => m.memberUid === 'uid-staff')?.email).toBe('sara@garden.test');
  });

  it('10b. invitation limits: 3 per recipient per 24h and 40 per inviter per 24h return coded 429', async () => {
    const team = await createTeam();
    for (let i = 0; i < 3; i += 1) {
      const invRes = await req(
        `/api/teams/${team.team.id}/invitations`,
        { method: 'POST', ...jsonBody({ email: 'spam@garden.test' }) },
        ownerToken,
      );
      expect(invRes.status).toBe(201);
      const inv = (await invRes.json()) as TeamInvitation;
      expect(
        (await req(`/api/teams/${team.team.id}/invitations/${inv.id}`, { method: 'DELETE' }, ownerToken)).status,
      ).toBe(200);
    }
    const limited = await req(
      `/api/teams/${team.team.id}/invitations`,
      { method: 'POST', ...jsonBody({ email: 'spam@garden.test' }) },
      ownerToken,
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('3600');
    expect(await limited.json()).toMatchObject({ code: 'INVITATION_RATE_LIMITED' });

    // Seed 40 invitations by this inviter in the last 24h, then the next invite is limited.
    const now = Date.now();
    for (let i = 0; i < 40; i += 1) {
      await db
        .prepare(
          'INSERT INTO team_invitations (id, team_id, inviter_uid, invitee_email, role, status, created_at, responded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(`tinv_seed_${i}`, team.team.id, 'uid-owner', `seed${i}@garden.test`, 'member', 'cancelled', now, now)
        .run();
    }
    const limited2 = await req(
      `/api/teams/${team.team.id}/invitations`,
      { method: 'POST', ...jsonBody({ email: 'fresh@garden.test' }) },
      ownerToken,
    );
    expect(limited2.status).toBe(429);
    expect(await limited2.json()).toMatchObject({ code: 'INVITATION_RATE_LIMITED' });
  });
});
