import type { ServerResponse } from 'node:http';
import { STREAM_TOKEN_TTL_MS, type QueueDeltaEvent } from '@qalart/shared';

export const DEFAULT_MAX_OPERATOR_STREAM_MS = 30 * 60 * 1000;

export interface SseHubOptions {
  maxGuest: number;
  maxOperator: number;
  maxPerIp: number;
  heartbeatMs: number;
  maxWritableBytes: number;
  retryAfterSeconds: number;
  revocationTtlMs?: number;
  maxRevocationEntries?: number;
  maxOperatorStreamMs?: number;
  nowMs?: () => number;
}

interface StreamClient {
  id: number;
  role: 'guest' | 'operator' | 'user';
  queueId: string;
  ticketId?: string;
  memberUid?: string;
  userUid?: string;
  userEmail?: string;
  clientIp: string;
  res: ServerResponse;
  closed: boolean;
  connectedAtMs: number;
  streamDeadlineMs: number;
}

export type RegisterStreamResult =
  | { ok: true; evictedPrevious: boolean }
  | { ok: false; status: 503; reason: string; retryAfterSeconds: number };

const KEEPALIVE_FRAME = ': keepalive\n\n';
const CONNECTED_FRAME = ': connected\n\n';
const DEFAULT_MAX_REVOCATION_ENTRIES = 10_000;

function getBufferedBytes(res: ServerResponse): number {
  const socketBytes = res.socket?.writableLength ?? 0;
  return Math.max(res.writableLength, socketBytes);
}

/**
 * In-memory, 100% stateless SSE connection registry with a single shared heartbeat timer,
 * per-role & per-IP caps, 1-connection-per-ticketId eviction, and slow-consumer eviction.
 */
export class SseHub {
  private readonly options: SseHubOptions;
  private readonly clientsById = new Map<number, StreamClient>();
  private readonly guestByTicketId = new Map<string, StreamClient>();
  private readonly guestsByQueue = new Map<string, Set<StreamClient>>();
  private readonly operatorsByQueue = new Map<string, Set<StreamClient>>();
  private readonly usersByUid = new Map<string, Set<StreamClient>>();
  private readonly usersByEmail = new Map<string, Set<StreamClient>>();
  private readonly countByIp = new Map<string, number>();
  private readonly revokedMembers = new Map<string, number>();
  private readonly revocationTtlMs: number;
  private readonly maxRevocationEntries: number;
  private readonly maxOperatorStreamMs: number;
  private readonly nowMs: () => number;
  private guestCount = 0;
  private operatorCount = 0;
  private userCount = 0;
  private nextId = 1;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: SseHubOptions) {
    this.options = options;
    this.revocationTtlMs = options.revocationTtlMs ?? STREAM_TOKEN_TTL_MS;
    this.maxRevocationEntries = options.maxRevocationEntries ?? DEFAULT_MAX_REVOCATION_ENTRIES;
    this.maxOperatorStreamMs = options.maxOperatorStreamMs ?? DEFAULT_MAX_OPERATOR_STREAM_MS;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.startHeartbeat();
  }

  private revocationKey(queueId: string, memberUid: string): string {
    return `${queueId}:${memberUid}`;
  }

  private pruneExpiredRevocations(now: number): void {
    for (const [key, revokedAt] of this.revokedMembers) {
      if (now - revokedAt > this.revocationTtlMs) {
        this.revokedMembers.delete(key);
      }
    }
  }

  private recordRevocation(queueId: string, memberUid: string): void {
    const now = this.nowMs();
    this.pruneExpiredRevocations(now);
    const key = this.revocationKey(queueId, memberUid);
    if (this.revokedMembers.has(key)) {
      this.revokedMembers.delete(key);
    }
    while (this.revokedMembers.size >= this.maxRevocationEntries) {
      const oldestKey = this.revokedMembers.keys().next().value;
      if (oldestKey === undefined) break;
      this.revokedMembers.delete(oldestKey);
    }
    this.revokedMembers.set(key, now);
  }

  /**
   * Returns true if `(queueId, memberUid)` was kicked/left within the stream-token TTL window
   * AND the presented `streamToken` was issued at or before the revocation timestamp.
   * A freshly minted token issued after revocation (e.g. re-invited member) is allowed immediately.
   */
  isMemberRevoked(queueId: string, memberUid: string, tokenIssuedAtMs: number): boolean {
    const key = this.revocationKey(queueId, memberUid);
    const revokedAt = this.revokedMembers.get(key);
    if (revokedAt === undefined) return false;
    const now = this.nowMs();
    if (now - revokedAt > this.revocationTtlMs) {
      this.revokedMembers.delete(key);
      return false;
    }
    if (!Number.isFinite(tokenIssuedAtMs)) return true;
    return tokenIssuedAtMs <= revokedAt;
  }

  get activeGuestStreams(): number {
    return this.guestCount;
  }

  get activeOperatorStreams(): number {
    return this.operatorCount;
  }

  get activeUserStreams(): number {
    return this.userCount;
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer !== null) return;
    this.heartbeatTimer = setInterval(() => {
      this.sendHeartbeat();
    }, this.options.heartbeatMs);
    this.heartbeatTimer.unref?.();
  }

  private streamDeadlineFor(role: StreamClient['role']): number {
    if (role === 'guest') return Number.POSITIVE_INFINITY;
    const base = this.maxOperatorStreamMs;
    return this.nowMs() + base + Math.random() * base * 0.1;
  }

  private sendHeartbeat(): void {
    const now = this.nowMs();
    this.pruneExpiredRevocations(now);
    if (this.clientsById.size === 0) return;
    for (const client of [...this.clientsById.values()]) {
      if (
        (client.role === 'operator' || client.role === 'user') &&
        now >= client.streamDeadlineMs
      ) {
        this.evictClient(client, false);
        continue;
      }
      this.writeFrame(client, KEEPALIVE_FRAME);
    }
  }

  private writeFrame(client: StreamClient, frame: string): boolean {
    if (client.closed || client.res.destroyed || client.res.writableEnded) {
      this.removeClient(client);
      return false;
    }
    if (getBufferedBytes(client.res) > this.options.maxWritableBytes) {
      this.evictClient(client, true);
      return false;
    }
    try {
      client.res.write(frame);
      if (getBufferedBytes(client.res) > this.options.maxWritableBytes) {
        this.evictClient(client, true);
        return false;
      }
      return true;
    } catch {
      this.evictClient(client, true);
      return false;
    }
  }

  private addToQueueMap(
    map: Map<string, Set<StreamClient>>,
    queueId: string,
    client: StreamClient,
  ): void {
    let set = map.get(queueId);
    if (!set) {
      set = new Set();
      map.set(queueId, set);
    }
    set.add(client);
  }

  private removeFromQueueMap(
    map: Map<string, Set<StreamClient>>,
    queueId: string,
    client: StreamClient,
  ): void {
    const set = map.get(queueId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) {
      map.delete(queueId);
    }
  }

  private removeClient(client: StreamClient): void {
    if (client.closed) return;
    client.closed = true;

    this.clientsById.delete(client.id);
    if (client.role === 'guest') {
      this.guestCount = Math.max(0, this.guestCount - 1);
      if (client.ticketId && this.guestByTicketId.get(client.ticketId) === client) {
        this.guestByTicketId.delete(client.ticketId);
      }
      this.removeFromQueueMap(this.guestsByQueue, client.queueId, client);
    } else if (client.role === 'user') {
      this.userCount = Math.max(0, this.userCount - 1);
      if (client.userUid) {
        this.removeFromQueueMap(this.usersByUid, client.userUid, client);
      }
      if (client.userEmail) {
        this.removeFromQueueMap(this.usersByEmail, client.userEmail, client);
      }
    } else {
      this.operatorCount = Math.max(0, this.operatorCount - 1);
      this.removeFromQueueMap(this.operatorsByQueue, client.queueId, client);
    }

    const prevIpCount = this.countByIp.get(client.clientIp) ?? 0;
    if (prevIpCount <= 1) {
      this.countByIp.delete(client.clientIp);
    } else {
      this.countByIp.set(client.clientIp, prevIpCount - 1);
    }
  }

  private evictClient(client: StreamClient, forceDestroy = false): void {
    this.removeClient(client);
    try {
      if (forceDestroy && !client.res.destroyed) {
        client.res.destroy();
      } else if (!client.res.writableEnded && !client.res.destroyed) {
        client.res.end();
      }
    } catch {
      // Ignore already-closed sockets.
    }
  }

  private openSseResponse(
    res: ServerResponse,
    corsHeaders?: Record<string, string>,
  ): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders,
    });
    res.flushHeaders?.();
  }

  registerGuestStream(params: {
    res: ServerResponse;
    queueId: string;
    ticketId: string;
    clientIp: string;
    corsHeaders?: Record<string, string>;
  }): RegisterStreamResult {
    const existing = this.guestByTicketId.get(params.ticketId);

    // Account for self-eviction when checking caps so a reconnecting Guest never hits a false 503.
    const replacingSameGuest = existing !== undefined;
    const replacingSameIp = replacingSameGuest && existing.clientIp === params.clientIp;
    const effectiveGuestCount = replacingSameGuest ? this.guestCount - 1 : this.guestCount;
    const currentIpCount = this.countByIp.get(params.clientIp) ?? 0;
    const effectiveIpCount = replacingSameIp ? currentIpCount - 1 : currentIpCount;

    if (effectiveGuestCount >= this.options.maxGuest) {
      return {
        ok: false,
        status: 503,
        reason: 'Guest SSE capacity reached.',
        retryAfterSeconds: this.options.retryAfterSeconds,
      };
    }
    if (effectiveIpCount >= this.options.maxPerIp) {
      return {
        ok: false,
        status: 503,
        reason: 'Per-IP SSE connection limit reached.',
        retryAfterSeconds: this.options.retryAfterSeconds,
      };
    }

    let evictedPrevious = false;
    if (existing) {
      this.evictClient(existing, false);
      evictedPrevious = true;
    }

    const client: StreamClient = {
      id: this.nextId++,
      role: 'guest',
      queueId: params.queueId,
      ticketId: params.ticketId,
      clientIp: params.clientIp,
      res: params.res,
      closed: false,
      connectedAtMs: this.nowMs(),
      streamDeadlineMs: this.streamDeadlineFor('guest'),
    };

    this.clientsById.set(client.id, client);
    this.guestByTicketId.set(params.ticketId, client);
    this.addToQueueMap(this.guestsByQueue, params.queueId, client);
    this.guestCount += 1;
    this.countByIp.set(params.clientIp, (this.countByIp.get(params.clientIp) ?? 0) + 1);

    const onClose = () => this.removeClient(client);
    params.res.on('close', onClose);
    params.res.on('error', onClose);

    this.openSseResponse(params.res, params.corsHeaders);
    this.writeFrame(client, CONNECTED_FRAME);

    return { ok: true, evictedPrevious };
  }

  registerOperatorStream(params: {
    res: ServerResponse;
    queueId: string;
    memberUid?: string;
    clientIp: string;
    corsHeaders?: Record<string, string>;
  }): RegisterStreamResult {
    if (this.operatorCount >= this.options.maxOperator) {
      return {
        ok: false,
        status: 503,
        reason: 'Operator SSE capacity reached.',
        retryAfterSeconds: this.options.retryAfterSeconds,
      };
    }
    const currentIpCount = this.countByIp.get(params.clientIp) ?? 0;
    if (currentIpCount >= this.options.maxPerIp) {
      return {
        ok: false,
        status: 503,
        reason: 'Per-IP SSE connection limit reached.',
        retryAfterSeconds: this.options.retryAfterSeconds,
      };
    }

    const client: StreamClient = {
      id: this.nextId++,
      role: 'operator',
      queueId: params.queueId,
      ...(params.memberUid ? { memberUid: params.memberUid } : {}),
      clientIp: params.clientIp,
      res: params.res,
      closed: false,
      connectedAtMs: this.nowMs(),
      streamDeadlineMs: this.streamDeadlineFor('operator'),
    };

    this.clientsById.set(client.id, client);
    this.addToQueueMap(this.operatorsByQueue, params.queueId, client);
    this.operatorCount += 1;
    this.countByIp.set(params.clientIp, currentIpCount + 1);

    const onClose = () => this.removeClient(client);
    params.res.on('close', onClose);
    params.res.on('error', onClose);

    this.openSseResponse(params.res, params.corsHeaders);
    this.writeFrame(client, CONNECTED_FRAME);

    return { ok: true, evictedPrevious: false };
  }

  registerUserStream(params: {
    res: ServerResponse;
    userUid: string;
    userEmail?: string;
    clientIp: string;
    corsHeaders?: Record<string, string>;
  }): RegisterStreamResult {
    const maxUsers = Math.max(this.options.maxOperator * 2, 160);
    const existingSet = this.usersByUid.get(params.userUid);
    const MAX_PER_USER = 3;
    const evictCandidate =
      existingSet && existingSet.size >= MAX_PER_USER
        ? existingSet.values().next().value
        : undefined;

    // Account for same-UID eviction before enforcing global/per-IP limits (matches registerGuestStream).
    const replacingSameUser = evictCandidate !== undefined;
    const replacingSameIp = replacingSameUser && evictCandidate.clientIp === params.clientIp;
    const effectiveUserCount = replacingSameUser ? this.userCount - 1 : this.userCount;
    const currentIpCount = this.countByIp.get(params.clientIp) ?? 0;
    const effectiveIpCount = replacingSameIp ? currentIpCount - 1 : currentIpCount;

    if (effectiveUserCount >= maxUsers) {
      return {
        ok: false,
        status: 503,
        reason: 'User SSE capacity reached.',
        retryAfterSeconds: this.options.retryAfterSeconds,
      };
    }
    if (effectiveIpCount >= this.options.maxPerIp) {
      return {
        ok: false,
        status: 503,
        reason: 'Per-IP SSE connection limit reached.',
        retryAfterSeconds: this.options.retryAfterSeconds,
      };
    }

    let evictedPrevious = false;
    if (evictCandidate) {
      this.evictClient(evictCandidate, false);
      evictedPrevious = true;
    }

    const normalizedEmail = params.userEmail?.trim().toLowerCase() || undefined;
    const client: StreamClient = {
      id: this.nextId++,
      role: 'user',
      queueId: '__user__',
      userUid: params.userUid,
      ...(normalizedEmail ? { userEmail: normalizedEmail } : {}),
      clientIp: params.clientIp,
      res: params.res,
      closed: false,
      connectedAtMs: this.nowMs(),
      streamDeadlineMs: this.streamDeadlineFor('user'),
    };

    this.clientsById.set(client.id, client);
    this.addToQueueMap(this.usersByUid, params.userUid, client);
    if (normalizedEmail) {
      this.addToQueueMap(this.usersByEmail, normalizedEmail, client);
    }
    this.userCount += 1;
    this.countByIp.set(params.clientIp, (this.countByIp.get(params.clientIp) ?? 0) + 1);

    const onClose = () => this.removeClient(client);
    params.res.on('close', onClose);
    params.res.on('error', onClose);

    this.openSseResponse(params.res, params.corsHeaders);
    this.writeFrame(client, CONNECTED_FRAME);

    return { ok: true, evictedPrevious };
  }

  /**
   * Fans out a queue/ticket delta event to all matching Operator, Guest, and User SSE streams.
   * Guest streams NEVER receive another Guest's ticketId or payload (only sanitized version bumps).
   * `team_kicked` delivers ONLY to matching `(queueId, targetUid)` Operator streams (evicting them)
   * and matching User streams.
   */
  broadcast(event: QueueDeltaEvent): number {
    let delivered = 0;

    const fullFrame = `data: ${JSON.stringify(event)}\n\n`;

    // Deliver targeted user-level events (e.g. team invitations, accept/cancel/kick/updates).
    const deliveredUserClientIds = new Set<number>();
    const uidTargets = new Set<string>();
    if (event.targetUid) uidTargets.add(event.targetUid);
    if (Array.isArray(event.targetUids)) {
      for (const uid of event.targetUids) {
        if (uid) uidTargets.add(uid);
      }
    }
    for (const uid of uidTargets) {
      const set = this.usersByUid.get(uid);
      if (!set) continue;
      for (const client of [...set]) {
        if (deliveredUserClientIds.has(client.id)) continue;
        deliveredUserClientIds.add(client.id);
        if (this.writeFrame(client, fullFrame)) {
          delivered += 1;
        }
      }
    }
    if (Array.isArray(event.targetEmails)) {
      for (const rawEmail of event.targetEmails) {
        const email = rawEmail.trim().toLowerCase();
        if (!email) continue;
        const set = this.usersByEmail.get(email);
        if (!set) continue;
        for (const client of [...set]) {
          if (deliveredUserClientIds.has(client.id)) continue;
          deliveredUserClientIds.add(client.id);
          if (this.writeFrame(client, fullFrame)) {
            delivered += 1;
          }
        }
      }
    }

    const operators = this.operatorsByQueue.get(event.queueId);

    if (event.type === 'team_kicked' && event.targetUid) {
      this.recordRevocation(event.queueId, event.targetUid);
      if (operators) {
        for (const client of [...operators]) {
          if (client.memberUid === event.targetUid) {
            if (this.writeFrame(client, fullFrame)) {
              delivered += 1;
            }
            this.evictClient(client, false);
          }
        }
      }
      return delivered;
    }

    if (operators) {
      for (const client of [...operators]) {
        if (this.writeFrame(client, fullFrame)) {
          delivered += 1;
        }
      }
    }

    const guests = this.guestsByQueue.get(event.queueId);
    if (guests) {
      const sanitizedQueueFrame = `data: ${JSON.stringify({
        type: 'queue_updated',
        queueId: event.queueId,
        version: event.version,
      } satisfies QueueDeltaEvent)}\n\n`;

      for (const client of [...guests]) {
        const isOwnOrQueueLevel =
          !event.ticketId || event.ticketId === client.ticketId;
        const frame = isOwnOrQueueLevel ? fullFrame : sanitizedQueueFrame;
        if (this.writeFrame(client, frame)) {
          delivered += 1;
        }
      }
    }

    return delivered;
  }

  closeAll(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of [...this.clientsById.values()]) {
      this.evictClient(client, true);
    }
  }
}
