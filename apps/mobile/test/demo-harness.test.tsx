import { describe, expect, it, vi } from 'vitest';
import { t, SUPPORTED_LOCALES, type MessageKey } from '@qalart/shared';
import { NO_SHOW_LATE_MS } from '@/lib/motion';
import { createDemoHarness } from '@/demo/repositories';
import { DEMO_SCENARIOS, UNMAPPED_SCENARIOS, findDemoScenario, resolveDemoSteps } from '@/demo/scenarios';
import { DEMO_BUSINESS_SPECS, DEMO_MAIN_QUEUE_ID, type DemoSpec } from '@/demo/seed';
import { DemoWorld, isTicketLate } from '@/demo/world';

const V3_KEYS: readonly MessageKey[] = [
  'v3.qlist',
  'v3.qlistS',
  'v3.deliver',
  'v3.finish',
  'v3.hold',
  'v3.kprint',
  'v3.kprinted',
  'v3.editOrd',
  'v3.added',
  'v3.removed',
  'v3.was',
  'v3.banNote',
  'v3.sessT',
  'v3.pieces',
  'v3.noStore',
  'v3.youNext',
  'v3.photo',
  'v3.lib',
  'v3.libS',
  'v3.mine',
  'v3.mineS',
  'v3.colour',
  'v3.before',
  'v3.after',
  'v3.use',
  'v3.another',
  'v3.nomatch',
];

describe('v3 demo harness, scenarios, and i18n wording', () => {
  it('seeds all six businesses matching the prototype structure', () => {
    const specs: DemoSpec[] = ['cafe', 'restaurant', 'clinic', 'salon', 'office', 'retail'];
    for (const spec of specs) {
      const world = new DemoWorld({ spec, locale: 'ar' });
      expect(world.state.store.specialty).toBe(DEMO_BUSINESS_SPECS[spec].specialty);
      const q0Tickets = world.state.tickets.filter((tk) => tk.queueId === DEMO_MAIN_QUEUE_ID);
      expect(q0Tickets).toHaveLength(7);
      expect(q0Tickets[0]?.code).toBe('#042');
      expect(q0Tickets[0]?.status).toBe('called');
      expect(q0Tickets.some((tk) => tk.guestName === '')).toBe(true);
      expect(q0Tickets.some((tk) => tk.pendingChange !== null)).toBe(true);
      expect(q0Tickets.some((tk) => (tk.orderItems?.length ?? 0) >= 6)).toBe(true);
      expect(world.state.subQueues).toHaveLength(3);
      expect(world.state.archivedQueues).toHaveLength(3);
      expect(world.state.archivedTickets).toHaveLength(5);
      expect(world.state.teams).toHaveLength(2);
      expect(world.state.bans).toHaveLength(2);
      expect(world.state.burdens.length).toBeGreaterThanOrEqual(5);
      world.dispose();
    }
  });

  it('enforces single called ticket, version bumps, capacity, bans, stock, change requests, and NO_SHOW_LATE_MS', async () => {
    const world = new DemoWorld({ spec: 'cafe', locale: 'en' });
    const harness = createDemoHarness(world);

    const before = await harness.queueRepository.getQueueState(DEMO_MAIN_QUEUE_ID);
    const v0 = before.queue.version;

    // Single ticket called at a time + version bump
    const called43 = await harness.queueRepository.callTicket(DEMO_MAIN_QUEUE_ID, `${DEMO_MAIN_QUEUE_ID}-t43`);
    expect(called43.queue.version).toBe(v0 + 1);
    const afterCall = await harness.queueRepository.getQueueState(DEMO_MAIN_QUEUE_ID);
    const calledList = afterCall.tickets.filter((tk) => tk.status === 'called');
    expect(calledList).toHaveLength(1);
    expect(calledList[0]?.code).toBe('#043');

    // Late detection uses NO_SHOW_LATE_MS (2 minutes)
    const now = Date.now();
    expect(isTicketLate({ status: 'called', calledAtMs: now - NO_SHOW_LATE_MS + 1000 }, now)).toBe(false);
    expect(isTicketLate({ status: 'called', calledAtMs: now - NO_SHOW_LATE_MS }, now)).toBe(true);

    // Stock decrements when completing ticket 043 (which contains 1 butter croissant, initial stock 4)
    const croissantBefore = world.state.items.find((i) => i.id === 'item-2')!.stock!;
    await harness.queueRepository.completeTicket(DEMO_MAIN_QUEUE_ID, `${DEMO_MAIN_QUEUE_ID}-t43`);
    expect(world.state.items.find((i) => i.id === 'item-2')!.stock).toBe(croissantBefore - 1);

    // Approve change request on 045
    await harness.queueRepository.approveTicketChangeRequest!(DEMO_MAIN_QUEUE_ID, `${DEMO_MAIN_QUEUE_ID}-t45`);
    const tk45 = world.state.tickets.find((tk) => tk.id === `${DEMO_MAIN_QUEUE_ID}-t45`)!;
    expect(tk45.pendingChange).toBeNull();
    expect(tk45.orderItems?.length).toBe(5);

    // Ban prevents rejoin; unban restores access
    await harness.queueRepository.banTicketDevice(DEMO_MAIN_QUEUE_ID, `${DEMO_MAIN_QUEUE_ID}-t46`, { reason: 'Spam' });
    await expect(
      harness.queueRepository.joinQueueAsGuest({ code: 'RB7K42', guestDeviceId: 'demo-guest-dev-46' }),
    ).rejects.toThrow(/banned/i);
    await harness.queueRepository.unbanQueueDevice!(DEMO_MAIN_QUEUE_ID, 'demo-guest-dev-46');
    const rejoined = await harness.queueRepository.joinQueueAsGuest({
      code: 'RB7K42',
      guestDeviceId: 'demo-guest-dev-46',
    });
    expect(rejoined.ticket.status).toBe('waiting');

    // Capacity enforced on queue
    await harness.queueRepository.updateQueue(DEMO_MAIN_QUEUE_ID, { capacity: 1 });
    await expect(
      harness.queueRepository.joinQueueAsGuest({ code: 'RB7K42', guestDeviceId: 'new-dev-cap' }),
    ).rejects.toThrow(/full/i);

    // Fail / offline simulation
    world.offline = true;
    await expect(harness.storeRepository.getMyStore()).rejects.toThrow(/offline/i);
    world.offline = false;
    world.fail = true;
    await expect(harness.storeRepository.getMyStore()).rejects.toThrow(/error/i);
    world.fail = false;

    // Events fire to alertsBridge listeners
    const onEv = vi.fn();
    const unsub = harness.alertsBridge.onTicketStreamEvent(onEv);
    await harness.queueRepository.callTicket(DEMO_MAIN_QUEUE_ID, `${DEMO_MAIN_QUEUE_ID}-t44`);
    expect(onEv).toHaveBeenCalledWith(expect.objectContaining({ type: 'ticket_called', queueId: DEMO_MAIN_QUEUE_ID }));
    unsub();

    world.dispose();
  });

  it('maps all 249 PARITY.md lines with typed executable steps resolved across all 6 locales', () => {
    expect(DEMO_SCENARIOS).toHaveLength(249);
    const ids = new Set(DEMO_SCENARIOS.map((s) => s.id));
    expect(ids.size).toBe(249);
    expect(UNMAPPED_SCENARIOS).toHaveLength(11);
    expect(findDemoScenario('home-late')?.index).toBe(28);
    expect(findDemoScenario('28')?.id).toBe('home-late');
    expect(findDemoScenario('guest-turn')?.role).toBe('guest');
    expect(findDemoScenario('home-rating')?.mode).toBe('direct');
    expect(findDemoScenario('30')?.stageIndex).toBe(1);
    expect(findDemoScenario('31')?.stageIndex).toBe(5);
    expect(findDemoScenario('guest-rating')?.mode).toBe('direct');

    for (const loc of SUPPORTED_LOCALES) {
      for (const sc of DEMO_SCENARIOS) {
        if (sc.mode === 'taps') {
          expect(sc.steps?.length ?? 0, `missing steps for ${sc.id}`).toBeGreaterThan(0);
          const resolved = resolveDemoSteps(sc, (key) => t(loc, key));
          for (const step of resolved) {
            if ('name' in step) {
              expect(step.name, `${loc}:${sc.id}`).toBeTruthy();
            }
          }
        }
      }
    }
  });

  it('ships all 27 v3.* keys in all 6 languages and updated operator tour step 4 wording', () => {
    expect(V3_KEYS).toHaveLength(27);
    for (const loc of SUPPORTED_LOCALES) {
      for (const key of V3_KEYS) {
        expect(t(loc, key), `${loc}:${key}`).toBeTruthy();
      }
      const tour4 = t(loc, 'tour.o4.body');
      expect(tour4, `${loc}:tour.o4.body`).not.toMatch(/slide to complete|اسحب للإكمال|glissez pour terminer|desliza para completar|zum Abschließen wischen|tamamlamak için kaydırın/i);
      expect(tour4, `${loc}:tour.o4.body`).toMatch(/press and hold|اضغط باستمرار|maintenez appuyé|mantén pulsado|gedrückt halten|basılı tutun/i);
    }
  });
});
