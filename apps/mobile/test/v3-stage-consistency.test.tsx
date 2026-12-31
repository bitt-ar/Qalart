import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useCallback, useEffect, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  t,
  type LocaleCode,
  type MainQueue,
  type QueueStateResponse,
  type Ticket,
} from '@qalart/shared';
import { createDemoHarness, type DemoHarness } from '@/demo/repositories';
import { DEMO_MAIN_QUEUE_ID } from '@/demo/seed';
import { DemoWorld } from '@/demo/world';
import {
  OperatorStageHome,
  formatShortDigits,
  formatStageDigits,
  resolveTicketLook,
} from '@/v3/screens/operator';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function settle(ms = 1200) {
  await act(async () => {
    await wait(ms);
  });
}

function pointer(type: string, x: number, y = 300) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  return ev;
}

function clickEl(el: HTMLElement) {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function StageHarness({
  harness,
  locale = 'en',
  dir = 'ltr',
  onOpenTicket,
  onOpenTicketOptions,
}: {
  harness: DemoHarness;
  locale?: LocaleCode;
  dir?: 'ltr' | 'rtl';
  onOpenTicket: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
}) {
  const world = harness.world;
  const [queues, setQueues] = useState<MainQueue[]>([]);
  const [activeQueue, setActiveQueue] = useState<MainQueue | null>(null);
  const [queueState, setQueueState] = useState<QueueStateResponse | null>(null);

  const refresh = useCallback(async () => {
    const list = await harness.queueRepository.listQueues();
    setQueues(list);
    const queue = list.find((q) => q.id === DEMO_MAIN_QUEUE_ID) ?? list[0] ?? null;
    setActiveQueue(queue);
    setQueueState(queue ? await harness.queueRepository.getQueueState(queue.id) : null);
  }, [harness]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const mutate = useCallback(
    async (fn: () => Promise<unknown>) => {
      await fn();
      await refresh();
    },
    [refresh],
  );

  return (
    <div className="v3 th-clay" dir={dir}>
      <OperatorStageHome
        locale={locale}
        storeName={world.state.store.displayName}
        queues={queues}
        activeQueue={activeQueue}
        queueState={queueState}
        catalogItems={world.state.items}
        specialty={world.state.store.specialty}
        currency={world.state.store.currency}
        standardMode={false}
        offline={false}
        errorMessage={null}
        busy={false}
        subFilterId="all"
        searchOpen={false}
        searchQuery=""
        onOpenDrawer={vi.fn()}
        onOpenDirectory={vi.fn()}
        onOpenSearch={vi.fn()}
        onCloseSearch={vi.fn()}
        onSearchChange={vi.fn()}
        onOpenQr={vi.fn()}
        onSelectQueue={vi.fn()}
        onOpenQueueMenu={vi.fn()}
        onResumeQueue={vi.fn()}
        onOpenCreateQueue={vi.fn()}
        onRefresh={vi.fn()}
        onCallTicket={(tk) =>
          mutate(() => harness.queueRepository.callTicket(DEMO_MAIN_QUEUE_ID, tk.id))
        }
        onRingTicket={(tk) =>
          mutate(() => harness.queueRepository.callTicket(DEMO_MAIN_QUEUE_ID, tk.id))
        }
        onCompleteTicket={(tk) =>
          mutate(() => harness.queueRepository.completeTicket(DEMO_MAIN_QUEUE_ID, tk.id))
        }
        onMoveBackTicket={(tk) =>
          mutate(() => harness.queueRepository.moveTicketToBack(DEMO_MAIN_QUEUE_ID, tk.id))
        }
        onOpenTicket={onOpenTicket}
        onOpenTicketOptions={onOpenTicketOptions}
      />
    </div>
  );
}

function renderHarness(locale: LocaleCode = 'en', dir: 'ltr' | 'rtl' = 'ltr') {
  const world = new DemoWorld({ spec: 'cafe', locale });
  const harness = createDemoHarness(world);
  const onOpenTicket = vi.fn();
  const onOpenTicketOptions = vi.fn();
  const view = render(
    <StageHarness
      harness={harness}
      locale={locale}
      dir={dir}
      onOpenTicket={onOpenTicket}
      onOpenTicketOptions={onOpenTicketOptions}
    />,
  );
  return { harness, onOpenTicket, onOpenTicketOptions, ...view };
}

function activeSlide(container: HTMLElement): HTMLElement {
  const slides = Array.from(
    container.querySelectorAll<HTMLElement>('.v3-stage .sl[aria-hidden="false"]'),
  );
  expect(slides).toHaveLength(1);
  return slides[0]!;
}

function assertStageMatches(
  container: HTMLElement,
  world: DemoWorld,
  expectedId: string,
  locale: LocaleCode = 'en',
) {
  const ticket = world.state.tickets.find((tk) => tk.id === expectedId);
  expect(ticket, `ticket ${expectedId} exists`).toBeDefined();
  const digits = formatStageDigits(ticket!.code);
  const name = ticket!.guestName?.trim() || t(locale, 'drawer.guest');
  const color = resolveTicketLook(
    ticket!,
    world.state.items,
    world.state.store.specialty,
    false,
  ).colorKey;

  const slide = activeSlide(container);
  const inner = slide.querySelector<HTMLElement>('.v3-slide-inner')!;
  expect(inner.dataset.ticketId).toBe(expectedId);
  expect(slide.querySelector('.gh')?.textContent?.trim()).toBe(digits);
  expect(slide.querySelector('.tx h2')?.textContent?.trim()).toBe(name);
  expect(slide.classList.contains(`k-${color}`)).toBe(true);

  const surface = container.querySelector<HTMLElement>('#screen-home')!;
  expect(surface.classList.contains(`k-${color}`), 'floor class matches active ticket').toBe(true);
  expect(surface.dataset.activeColor, 'floor live colour matches active ticket').toBe(color);

  const layers = Array.from(container.querySelectorAll<HTMLElement>('.v3-stg-layer'));
  expect(layers[0]?.classList.contains(`k-${color}`)).toBe(true);
  expect(Number(layers[1]?.style.opacity || '0')).toBe(0);

  const selected = Array.from(
    container.querySelectorAll<HTMLButtonElement>('.v3-thumbs button[aria-selected="true"]'),
  );
  expect(selected).toHaveLength(1);
  const thumb = selected[0]!;
  expect(thumb.getAttribute('aria-label')).toBe(`${digits} ${name}`);
  expect(thumb.querySelector('.num')?.textContent?.trim()).toBe(formatShortDigits(ticket!.code));
  expect(slide.dataset.index).toBe(thumb.dataset.thumbIndex);
}

async function tapElement(el: HTMLElement, x: number, y = 300) {
  await act(async () => {
    el.dispatchEvent(pointer('pointerdown', x, y));
    el.dispatchEvent(pointer('pointerup', x, y));
    clickEl(el);
  });
}

async function tapThumb(container: HTMLElement, index: number) {
  const thumb = container.querySelector<HTMLButtonElement>(
    `.v3-thumbs button[data-thumb-index="${index}"]`,
  );
  expect(thumb).not.toBeNull();
  await tapElement(thumb!, 80 + index * 52, 760);
}

async function dragStage(container: HTMLElement, dx: number) {
  const stage = container.querySelector<HTMLElement>('.v3-stage')!;
  await act(async () => {
    stage.dispatchEvent(pointer('pointerdown', 195, 320));
    stage.dispatchEvent(pointer('pointermove', 195 + dx, 320));
    stage.dispatchEvent(pointer('pointerup', 195 + dx, 320));
  });
}

async function dragThumb(container: HTMLElement, index: number, dx: number) {
  const thumb = container.querySelector<HTMLButtonElement>(
    `.v3-thumbs button[data-thumb-index="${index}"]`,
  )!;
  const x = 80 + index * 52;
  await act(async () => {
    thumb.dispatchEvent(pointer('pointerdown', x, 760));
    thumb.dispatchEvent(pointer('pointermove', x + dx, 760));
    thumb.dispatchEvent(pointer('pointerup', x + dx, 760));
  });
}

async function holdThumb(container: HTMLElement, index: number, ms = 600) {
  const thumb = container.querySelector<HTMLButtonElement>(
    `.v3-thumbs button[data-thumb-index="${index}"]`,
  )!;
  const x = 80 + index * 52;
  await act(async () => {
    thumb.dispatchEvent(pointer('pointerdown', x, 760));
  });
  await act(async () => {
    await wait(ms);
  });
  await act(async () => {
    thumb.dispatchEvent(pointer('pointerup', x, 760));
    clickEl(thumb);
  });
}

async function holdActiveTap(container: HTMLElement, ms = 600) {
  const tap = activeSlide(container).querySelector<HTMLButtonElement>('button.tap')!;
  await act(async () => {
    tap.dispatchEvent(pointer('pointerdown', 195, 320));
  });
  await act(async () => {
    await wait(ms);
  });
  await act(async () => {
    tap.dispatchEvent(pointer('pointerup', 195, 320));
    clickEl(tap);
  });
}

describe('shop home stage consistency after every gesture', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps digits, name, floor colour and selected thumb on one ticket through tap, drag, hold, call and delivery', async () => {
    const { container, harness, onOpenTicket, onOpenTicketOptions } = renderHarness('en', 'ltr');
    const world = harness.world;

    await waitFor(() => {
      expect(container.querySelector('.v3-stage .sl[aria-hidden="false"]')).not.toBeNull();
    });
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t42`), { timeout: 5000 });

    // Tap the current slide to open its order; stage must stay put.
    const firstTap = activeSlide(container).querySelector<HTMLButtonElement>('button.tap')!;
    await tapElement(firstTap, 195, 320);
    await settle();
    expect(onOpenTicket).toHaveBeenLastCalledWith(expect.objectContaining({ code: '#042' }));
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t42`), { timeout: 5000 });

    // Tap thumb 043.
    await tapThumb(container, 1);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t43`), { timeout: 5000 });

    // Drag the stage to the next guest (LTR: swipe left).
    await dragStage(container, -200);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t44`), { timeout: 5000 });

    // Dragging the strip only scrolls it: the active guest stays.
    await dragThumb(container, 2, -64);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t44`), { timeout: 5000 });
    await tapThumb(container, 3);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t45`), { timeout: 5000 });

    // Hold a different thumb: its options open, but the active slide and thumb stay in sync.
    await holdThumb(container, 1);
    await settle();
    expect(onOpenTicketOptions).toHaveBeenLastCalledWith(expect.objectContaining({ code: '#043' }));
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t45`), { timeout: 5000 });

    // Hold the active slide: its options open, and the release does not also open the order.
    const openCallsBeforeHold = onOpenTicket.mock.calls.length;
    await holdActiveTap(container);
    await settle();
    expect(onOpenTicketOptions).toHaveBeenLastCalledWith(expect.objectContaining({ code: '#045' }));
    expect(onOpenTicket).toHaveBeenCalledTimes(openCallsBeforeHold);
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t45`), { timeout: 5000 });

    // Select 043, then call it (it becomes the serving guest at the front of the stage).
    await tapThumb(container, 1);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t43`), { timeout: 5000 });

    const callBtn = within(activeSlide(container)).getByRole('button', { name: 'Call 043' });
    await act(async () => {
      fireEvent.click(callBtn);
    });
    await settle();
    expect(onOpenTicket).not.toHaveBeenCalledWith(expect.objectContaining({ code: '#043' }));
    expect(world.state.tickets.find((tk) => tk.code === '#043')?.status).toBe('called');
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t43`), { timeout: 5000 });

    // Hold-to-deliver 043; the next waiting guest takes the stage.
    const holdBtn = within(activeSlide(container)).getByRole('button', {
      name: /Hand over/i,
    });
    // Drive the hold's rAF past its duration with a deterministic timestamp.
    const holdStart = performance.now();
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb) => window.setTimeout(() => cb(holdStart + 1200), 0));
    await act(async () => {
      holdBtn.dispatchEvent(pointer('pointerdown', 140, 610));
      await wait(60);
    });
    rafSpy.mockRestore();
    await act(async () => {
      holdBtn.dispatchEvent(pointer('pointerup', 140, 610));
    });
    await settle();
    expect(world.state.tickets.find((tk) => tk.code === '#043')?.status).toBe('completed');
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t42`), { timeout: 5000 });
  }, 40_000);

  it('mirrors drags in RTL and opens the 047 order from the selected 047 slide', async () => {
    const { container, harness, onOpenTicket } = renderHarness('ar', 'rtl');
    const world = harness.world;

    await waitFor(() => {
      expect(container.querySelector('.v3-stage .sl[aria-hidden="false"]')).not.toBeNull();
    });

    await tapThumb(container, 5);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t47`, 'ar'), { timeout: 5000 });

    // RTL: swipe right advances the stage; the strip only scrolls, and a tap goes back one.
    await dragStage(container, 200);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t48`, 'ar'), { timeout: 5000 });

    await dragThumb(container, 6, -64);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t48`, 'ar'), { timeout: 5000 });
    await tapThumb(container, 5);
    await settle();
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t47`, 'ar'), { timeout: 5000 });

    const orderTap = within(activeSlide(container)).getByRole('button', {
      name: `${t('ar', 'order.openOrderBtn')} 047`,
    });
    await tapElement(orderTap, 195, 320);
    await settle();
    expect(onOpenTicket).toHaveBeenLastCalledWith(expect.objectContaining({ code: '#047' }));
    await waitFor(() => assertStageMatches(container, world, `${DEMO_MAIN_QUEUE_ID}-t47`, 'ar'), { timeout: 5000 });
  }, 40_000);
});
