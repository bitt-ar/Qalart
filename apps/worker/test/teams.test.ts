import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  verifyToken,
  type GuestTicketStateResponse,
  type MainQueue,
  type QueueDeltaEvent,
  type QueueStateResponse,
  type StreamTokenPayload,
  type StreamTokenResponse,
  type SubQueue,
  type TeamDetailResponse,
  type TeamInvitation,
  type TeamMember,
  type TeamsListResponse,
  type TicketMutationResponse,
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
const KID = 'test-rsa-key-teams-1';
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

function userClaims(sub: string, email: string, name: string, emailVerified = true) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub,
    email,
    email_verified: emailVerified,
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

describe('Teams, Caller Identity & instant leave/kick eviction (Ticket #24)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let rsa: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let worker: ExportedHandler<WorkerEnv>;
  let ownerToken: string;
  let staffToken: string;
  let thirdToken: string;
  let dispatchedEvents: QueueDeltaEvent[];
  let fcmSent: FcmNotificationInput[];

  const migrationFiles = [
    '0001_initial_stores.sql',
    '0002_standard_queues_and_tickets.sql',
    '0003_sub_queues.sql',
    '0004_store_identity.sql',
    '0005_catalog_v2.sql',
    '0006_alerts.sql',
    '0008_teams.sql',
  ].map((file) =>
    readFileSync(resolve(import.meta.dirname, `../migrations/${file}`), 'utf8'),
  );

  async function req(
    path: string,
    init: RequestInit = {},
    token?: string,
  ): Promise<Response> {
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

  beforeAll(async () => {
    rsa = await createRsaKeyMaterial();
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-teams-db' },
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
    fcmSent = [];
    const fcmDispatcher: FcmDispatcher = {
      sendOne: async (input) => {
        fcmSent.push(input);
        return { ok: true, status: 200, attempts: 1 };
      },
      sendBatch: async (inputs) => {
        fcmSent.push(...inputs);
        return { skippedBulkGuard: false, sent: inputs.length, failed: 0, pruned: 0 };
      },
    };
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 3600 }),
      dispatchEvent: async (ev) => {
        dispatchedEvents.push(ev);
      },
      fcmDispatcher,
    });
    ownerToken = await signJwt(
      userClaims('uid-owner', 'owner@garden.test', 'Sami Owner'),
      rsa.privateKey,
    );
    staffToken = await signJwt(
      userClaims('uid-staff', 'sara@garden.test', 'Sara Staff'),
      rsa.privateKey,
    );
    thirdToken = await signJwt(
      userClaims('uid-third', 'other@garden.test', 'Other Op'),
      rsa.privateKey,
    );
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
    dispatchedEvents = [];
    fcmSent = [];
    await db.batch([
      db.prepare('DELETE FROM queue_bans'),
      db.prepare('DELETE FROM tickets'),
      db.prepare('DELETE FROM sub_queues'),
      db.prepare('DELETE FROM queues'),
      db.prepare('DELETE FROM team_invitations'),
      db.prepare('DELETE FROM team_members'),
      db.prepare('DELETE FROM teams'),
      db.prepare('DELETE FROM operator_devices'),
      db.prepare('DELETE FROM stores'),
    ]);
  });

  it('enforces max 2 owned teams per operator and auto-inserts owner member', async () => {
    const r1 = await req(
      '/api/teams',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Terrace Crew',
          description: 'Outdoor counter team',
          logoKey: 'coffee',
        }),
      },
      ownerToken,
    );
    expect(r1.status).toBe(201);
    const d1 = (await r1.json()) as TeamDetailResponse;
    expect(d1.team.name).toBe('Terrace Crew');
    expect(d1.team.role).toBe('owner');
    expect(d1.team.memberCount).toBe(1);
    expect(d1.members).toHaveLength(1);
    expect(d1.members[0]?.memberUid).toBe('uid-owner');
    expect(d1.members[0]?.role).toBe('owner');

    const r2 = await req(
      '/api/teams',
      { method: 'POST', body: JSON.stringify({ name: 'Bakery Crew' }) },
      ownerToken,
    );
    expect(r2.status).toBe(201);

    const r3 = await req(
      '/api/teams',
      { method: 'POST', body: JSON.stringify({ name: 'Third Team Should Fail' }) },
      ownerToken,
    );
    expect(r3.status).toBe(409);

    const listRes = await req('/api/teams', { method: 'GET' }, ownerToken);
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as TeamsListResponse;
    expect(list.teams).toHaveLength(2);
    expect(list.ownedCount).toBe(2);
    expect(list.maxOwned).toBe(2);
  });

  it('invites by email case-insensitively, sends FCM operator alert, supports accept/reject & 20-member cap', async () => {
    // Bootstrap invitee store so owner_email is recorded + register Android device with FCM token.
    const storeRes = await req('/api/store/me', { method: 'GET' }, staffToken);
    expect(storeRes.status).toBe(200);
    const devRes = await req(
      '/api/operator/devices',
      {
        method: 'POST',
        body: JSON.stringify({
          deviceId: 'staff-phone-1',
          callerIdentity: 'Sara',
          fcmToken: 'fcm-token-staff-1234567890-abcdef',
          locale: 'en',
        }),
      },
      staffToken,
    );
    expect(devRes.status).toBe(200);

    const createRes = await req(
      '/api/teams',
      { method: 'POST', body: JSON.stringify({ name: 'Espresso Squad' }) },
      ownerToken,
    );
    const { team } = (await createRes.json()) as TeamDetailResponse;

    // Non-owner cannot invite.
    const unauthInv = await req(
      `/api/teams/${team.id}/invitations`,
      { method: 'POST', body: JSON.stringify({ email: 'sara@garden.test' }) },
      staffToken,
    );
    expect(unauthInv.status).toBe(403);

    // Owner invites with mixed case email.
    const invRes = await req(
      `/api/teams/${team.id}/invitations`,
      { method: 'POST', body: JSON.stringify({ email: '  SARA@Garden.TEST ' }) },
      ownerToken,
    );
    expect(invRes.status).toBe(201);
    const invitation = (await invRes.json()) as TeamInvitation;
    expect(invitation.inviteeEmail).toBe('sara@garden.test');
    expect(invitation.status).toBe('pending');

    // Duplicate pending invite is rejected with 409.
    const dupInv = await req(
      `/api/teams/${team.id}/invitations`,
      { method: 'POST', body: JSON.stringify({ email: 'sara@garden.test' }) },
      ownerToken,
    );
    expect(dupInv.status).toBe(409);

    // Invitee received FCM operator_alert push notification.
    expect(fcmSent.length).toBe(1);
    expect(fcmSent[0]?.type).toBe('operator_alert');
    expect(fcmSent[0]?.fcmToken).toBe('fcm-token-staff-1234567890-abcdef');

    // Third user cannot accept someone else's invitation.
    const wrongAccept = await req(
      `/api/team-invitations/${invitation.id}/accept`,
      { method: 'POST' },
      thirdToken,
    );
    expect(wrongAccept.status).toBe(403);

    // Invitee sees pending invite on GET /api/teams (case-insensitive match).
    const staffListRes = await req('/api/teams', { method: 'GET' }, staffToken);
    const staffList = (await staffListRes.json()) as TeamsListResponse;
    expect(staffList.invitations).toHaveLength(1);
    expect(staffList.invitations[0]?.id).toBe(invitation.id);

    // Accept invite.
    const acceptRes = await req(
      `/api/team-invitations/${invitation.id}/accept`,
      { method: 'POST' },
      staffToken,
    );
    expect(acceptRes.status).toBe(200);
    const acceptedDetail = (await acceptRes.json()) as TeamDetailResponse;
    expect(acceptedDetail.team.role).toBe('member');
    expect(acceptedDetail.members).toHaveLength(2);

    // Reject flow check with third user.
    const inv2Res = await req(
      `/api/teams/${team.id}/invitations`,
      { method: 'POST', body: JSON.stringify({ email: 'other@garden.test' }) },
      ownerToken,
    );
    const inv2 = (await inv2Res.json()) as TeamInvitation;
    const rejRes = await req(
      `/api/team-invitations/${inv2.id}/reject`,
      { method: 'POST' },
      thirdToken,
    );
    expect(rejRes.status).toBe(200);
    const thirdList = (await (await req('/api/teams', { method: 'GET' }, thirdToken)).json()) as TeamsListResponse;
    expect(thirdList.invitations).toHaveLength(0);
    expect(thirdList.teams).toHaveLength(0);

    // Fill team to 20 members directly in D1 to verify atomic 20-member cap.
    const now = Date.now();
    const stmts: D1PreparedStatement[] = [];
    for (let i = 3; i <= 20; i += 1) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO team_members (team_id, member_uid, email, display_name, caller_identity, role, joined_at)
             VALUES (?, ?, ?, ?, ?, 'member', ?)`,
          )
          .bind(team.id, `uid-fill-${i}`, `fill${i}@garden.test`, `Member ${i}`, `Desk ${i}`, now),
      );
    }
    await db.batch(stmts);

    // 21st invite blocked with 409.
    const capInvRes = await req(
      `/api/teams/${team.id}/invitations`,
      { method: 'POST', body: JSON.stringify({ email: 'extra@garden.test' }) },
      ownerToken,
    );
    expect(capInvRes.status).toBe(409);

    // Even if a pending invite row existed before reaching 20, accept is atomically rejected with 409.
    await db
      .prepare(
        `INSERT INTO team_invitations (id, team_id, inviter_uid, invitee_email, role, status, created_at)
         VALUES ('inv_cap_race', ?, 'uid-owner', 'other@garden.test', 'member', 'pending', ?)`,
      )
      .bind(team.id, now)
      .run();
    const capAcceptRes = await req(
      '/api/team-invitations/inv_cap_race/accept',
      { method: 'POST' },
      thirdToken,
    );
    expect(capAcceptRes.status).toBe(409);
  });

  it('shares Main Queue + Sub-Queues, persists Caller Identity on Team calls, suppresses on Solo queues, and emits memberUid in streamToken', async () => {
    const createTeamRes = await req(
      '/api/teams',
      { method: 'POST', body: JSON.stringify({ name: 'Main Counter Crew' }) },
      ownerToken,
    );
    const { team } = (await createTeamRes.json()) as TeamDetailResponse;

    const inv = (await (
      await req(
        `/api/teams/${team.id}/invitations`,
        { method: 'POST', body: JSON.stringify({ email: 'sara@garden.test' }) },
        ownerToken,
      )
    ).json()) as TeamInvitation;
    await req(`/api/team-invitations/${inv.id}/accept`, { method: 'POST' }, staffToken);

    // Member updates own Caller Identity.
    const meRes = await req(
      `/api/teams/${team.id}/me`,
      {
        method: 'PATCH',
        body: JSON.stringify({ displayName: 'Sara', callerIdentity: 'Counter 2' }),
      },
      staffToken,
    );
    expect(meRes.status).toBe(200);
    const updatedMe = (await meRes.json()) as TeamMember;
    expect(updatedMe.callerIdentity).toBe('Counter 2');

    // Member cannot create Team Main Queue (owner only).
    const memberCreateQ = await req(
      '/api/queues',
      { method: 'POST', body: JSON.stringify({ name: 'Crew Line', teamId: team.id }) },
      staffToken,
    );
    expect(memberCreateQ.status).toBe(403);

    // Owner creates Team Main Queue.
    const teamQRes = await req(
      '/api/queues',
      { method: 'POST', body: JSON.stringify({ name: 'Crew Line', teamId: team.id }) },
      ownerToken,
    );
    expect(teamQRes.status).toBe(201);
    const teamQ = (await teamQRes.json()) as MainQueue;
    expect(teamQ.teamId).toBe(team.id);

    // At most 1 active Main Queue per Team at a time.
    const dupTeamQ = await req(
      '/api/queues',
      { method: 'POST', body: JSON.stringify({ name: 'Second Crew Line', teamId: team.id }) },
      ownerToken,
    );
    expect(dupTeamQ.status).toBe(409);

    // Owner adds a Sub-Queue to the Team Main Queue.
    const subRes = await req(
      `/api/queues/${teamQ.id}/sub-queues`,
      { method: 'POST', body: JSON.stringify({ name: 'Window A' }) },
      ownerToken,
    );
    expect(subRes.status).toBe(201);
    const sub = (await subRes.json()) as SubQueue;
    expect(sub.queueId).toBe(teamQ.id);

    // Team member can view queue state & mint streamToken containing memberUid.
    const stRes = await req(`/api/queues/${teamQ.id}/state`, { method: 'GET' }, staffToken);
    expect(stRes.status).toBe(200);
    const stBody = (await stRes.json()) as QueueStateResponse;
    expect(stBody.subQueues).toHaveLength(1);

    const tokenRes = await req(
      `/api/queues/${teamQ.id}/stream-token`,
      { method: 'POST' },
      staffToken,
    );
    expect(tokenRes.status).toBe(200);
    const tokenBody = (await tokenRes.json()) as StreamTokenResponse;
    const verified = await verifyToken<StreamTokenPayload>(tokenBody.streamToken, {
      primary: HMAC_PRIMARY,
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.memberUid).toBe('uid-staff');
      expect(verified.payload.queueId).toBe(teamQ.id);
    }

    // Guest joins Team Queue with FCM token and gets called by Team member.
    const joinRes = await req('/api/public/queues/join', {
      method: 'POST',
      body: JSON.stringify({
        code: teamQ.code,
        guestDeviceId: 'guest-device-team-1',
        guestName: 'Nadia',
      }),
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;
    await req(`/api/tickets/${joined.ticket.id}/alert-prefs`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${joined.ticketToken}` },
      body: JSON.stringify({ fcmToken: 'guest-fcm-token-1234567890-abcdef' }),
    });

    fcmSent = [];
    const callRes = await req(
      `/api/queues/${teamQ.id}/tickets/${joined.ticket.id}/call`,
      { method: 'POST', body: JSON.stringify({}) },
      staffToken,
    );
    expect(callRes.status).toBe(200);
    const called = (await callRes.json()) as TicketMutationResponse;
    expect(called.ticket.calledByIdentity).toBe('Counter 2');

    // FCM turn_called includes Caller Identity!
    expect(fcmSent).toHaveLength(1);
    expect(fcmSent[0]?.type).toBe('turn_called');
    if (fcmSent[0]?.type === 'turn_called') {
      expect(fcmSent[0].callerIdentity).toBe('Counter 2');
    }

    // Guest state endpoint exposes calledByIdentity.
    const guestState = (await (
      await req(`/api/tickets/${joined.ticket.id}/state`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${joined.ticketToken}` },
      })
    ).json()) as GuestTicketStateResponse;
    expect(guestState.ticket.calledByIdentity).toBe('Counter 2');

    // Solo queue without callerIdentity leaves calledByIdentity NULL.
    const soloQ = (await (
      await req(
        '/api/queues',
        { method: 'POST', body: JSON.stringify({ name: 'Solo Line' }) },
        ownerToken,
      )
    ).json()) as MainQueue;
    const soloJoin = (await (
      await req('/api/public/queues/join', {
        method: 'POST',
        body: JSON.stringify({ code: soloQ.code, guestDeviceId: 'guest-device-solo-1' }),
      })
    ).json()) as GuestTicketStateResponse;
    const soloCall = (await (
      await req(
        `/api/queues/${soloQ.id}/tickets/${soloJoin.ticket.id}/call`,
        { method: 'POST', body: JSON.stringify({}) },
        ownerToken,
      )
    ).json()) as TicketMutationResponse;
    expect(soloCall.ticket.calledByIdentity).toBeNull();
  });

  it('enforces instant 403 revocation across ALL Team & Team-queue endpoints on kick and leave and emits team_kicked', async () => {
    const { team } = (await (
      await req(
        '/api/teams',
        { method: 'POST', body: JSON.stringify({ name: 'Kick Test Crew' }) },
        ownerToken,
      )
    ).json()) as TeamDetailResponse;

    const inv = (await (
      await req(
        `/api/teams/${team.id}/invitations`,
        { method: 'POST', body: JSON.stringify({ email: 'sara@garden.test' }) },
        ownerToken,
      )
    ).json()) as TeamInvitation;
    await req(`/api/team-invitations/${inv.id}/accept`, { method: 'POST' }, staffToken);

    const teamQ = (await (
      await req(
        '/api/queues',
        { method: 'POST', body: JSON.stringify({ name: 'Kick Line', teamId: team.id }) },
        ownerToken,
      )
    ).json()) as MainQueue;

    // Owner cannot leave or kick self.
    const ownerLeave = await req(`/api/teams/${team.id}/leave`, { method: 'POST' }, ownerToken);
    expect(ownerLeave.status).toBe(409);
    const ownerKickSelf = await req(
      `/api/teams/${team.id}/members/uid-owner`,
      { method: 'DELETE' },
      ownerToken,
    );
    expect(ownerKickSelf.status).toBe(409);

    // Owner kicks staff member -> emits team_kicked immediately.
    dispatchedEvents = [];
    const kickRes = await req(
      `/api/teams/${team.id}/members/uid-staff`,
      { method: 'DELETE' },
      ownerToken,
    );
    expect(kickRes.status).toBe(200);
    expect(dispatchedEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'team_kicked',
          queueId: teamQ.id,
          teamId: team.id,
          targetUid: 'uid-staff',
        }),
      ]),
    );

    // Instant 403 on EVERY Team & Team-queue endpoint for kicked member.
    expect((await req(`/api/teams/${team.id}`, { method: 'GET' }, staffToken)).status).toBe(403);
    expect(
      (
        await req(
          `/api/teams/${team.id}/me`,
          { method: 'PATCH', body: JSON.stringify({ callerIdentity: 'Ghost' }) },
          staffToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (await req(`/api/queues/${teamQ.id}/state`, { method: 'GET' }, staffToken)).status,
    ).toBe(403);
    expect(
      (await req(`/api/queues/${teamQ.id}/stream-token`, { method: 'POST' }, staffToken)).status,
    ).toBe(403);
    expect(
      (
        await req(
          `/api/queues/${teamQ.id}/tickets/tk_any/call`,
          { method: 'POST', body: JSON.stringify({}) },
          staffToken,
        )
      ).status,
    ).toBe(403);

    // Re-invite third user, accept, then test self-leave emits team_kicked & revokes immediately.
    const inv3 = (await (
      await req(
        `/api/teams/${team.id}/invitations`,
        { method: 'POST', body: JSON.stringify({ email: 'other@garden.test' }) },
        ownerToken,
      )
    ).json()) as TeamInvitation;
    await req(`/api/team-invitations/${inv3.id}/accept`, { method: 'POST' }, thirdToken);

    dispatchedEvents = [];
    const leaveRes = await req(`/api/teams/${team.id}/leave`, { method: 'POST' }, thirdToken);
    expect(leaveRes.status).toBe(200);
    expect(dispatchedEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'team_kicked',
          queueId: teamQ.id,
          teamId: team.id,
          targetUid: 'uid-third',
        }),
      ]),
    );
    expect((await req(`/api/teams/${team.id}`, { method: 'GET' }, thirdToken)).status).toBe(403);
    expect(
      (await req(`/api/queues/${teamQ.id}/state`, { method: 'GET' }, thirdToken)).status,
    ).toBe(403);
  });
});
