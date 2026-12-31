import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearGuestTicketSession,
  loadGuestTicketSessions,
  removeGuestTicketSession,
  saveGuestTicketSession,
} from '@/lib/storage';

const s = (n: number, token = `t${n}`) => ({ ticketId: `tk_${n}`, ticketToken: token });

describe('saved guest tickets', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearGuestTicketSession();
  });

  it('keeps every ticket when several are saved and removed at the same moment', async () => {
    await saveGuestTicketSession(s(1));
    await saveGuestTicketSession(s(2));
    await Promise.all([
      saveGuestTicketSession(s(1, 'fresh1')),
      saveGuestTicketSession(s(3)),
      removeGuestTicketSession('tk_2'),
      saveGuestTicketSession(s(4)),
    ]);
    expect(await loadGuestTicketSessions()).toEqual([s(4), s(3), s(1, 'fresh1')]);
  });

  it('a refreshed ticket keeps its place, so the order does not change on every opening', async () => {
    for (const n of [1, 2, 3]) await saveGuestTicketSession(s(n));
    const before = (await loadGuestTicketSessions()).map((x) => x.ticketId);
    await Promise.all(before.map((id) => saveGuestTicketSession({ ticketId: id, ticketToken: 'new' })));
    expect((await loadGuestTicketSessions()).map((x) => x.ticketId)).toEqual(before);
  });
});
