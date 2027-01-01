'use client';

import {
  SUPPORTED_LOCALES,
  THEME_PALETTES,
  generateSampleCsv,
  t,
  type LocaleCode,
  type ThemeMode,
  type ThemePalette,
} from '@qalart/shared';
import { useEffect, useMemo, useState } from 'react';
import { QalartApp } from '@/components/QalartApp';
import type { QalartTvBoardBridge } from '@/lib/tv-board';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import {
  writeCachedActiveQueueId,
  writeCachedCatalog,
  writeCachedHubEntry,
  writeCachedQueueState,
  writeCachedQueues,
  writeCachedStore,
  writeCachedTeams,
} from '@/lib/screen-cache';
import { createDemoHarness, type DemoHarness } from './repositories';
import {
  DEMO_SCENARIOS,
  UNMAPPED_SCENARIOS,
  findDemoScenario,
  resolveDemoSteps,
  type DemoRole,
  type DemoScenario,
  type ResolvedDemoStep,
} from './scenarios';
import {
  DEMO_BUSINESS_SPECS,
  DEMO_GUEST_DEVICE_ID,
  DEMO_MAIN_QUEUE_ID,
  DEMO_OPERATOR_UID,
  type DemoSpec,
} from './seed';
import { DemoWorld } from './world';

const DEMO_SPECS: readonly DemoSpec[] = ['cafe', 'restaurant', 'clinic', 'salon', 'office', 'retail'];

interface ParsedDemoQuery {
  role: DemoRole;
  spec: DemoSpec;
  locale: LocaleCode;
  dark: boolean;
  themeMode: ThemeMode;
  theme: ThemePalette;
  standard: boolean;
  latencyMs: number;
  fail: boolean;
  offline: boolean;
  onboardingDone: boolean;
  /** Play the logo opening first, as the real app does. */
  boot: boolean;
  scenario: DemoScenario | null;
}

function parseQuery(search: string): ParsedDemoQuery {
  const params = new URLSearchParams(search);
  const scenario = findDemoScenario(params.get('state')) ?? null;

  const rawRole = params.get('role');
  const role: DemoRole =
    rawRole === 'operator' || rawRole === 'guest' || rawRole === 'signed_out'
      ? rawRole
      : scenario?.role ?? 'operator';

  const rawSpec = params.get('spec') as DemoSpec | null;
  const spec: DemoSpec = rawSpec && DEMO_SPECS.includes(rawSpec) ? rawSpec : 'cafe';

  const rawLocale = params.get('locale') as LocaleCode | null;
  const locale: LocaleCode =
    rawLocale && (SUPPORTED_LOCALES as readonly string[]).includes(rawLocale) ? rawLocale : 'ar';

  const dark = params.get('dark') === '1' || params.get('dark') === 'true';
  const themeMode: ThemeMode = dark ? 'dark' : 'light';

  const rawTheme = params.get('theme') as ThemePalette | null;
  const theme: ThemePalette =
    rawTheme && (THEME_PALETTES as readonly string[]).includes(rawTheme) ? rawTheme : 'clay';

  const standard = params.get('standard') === '1' || Boolean(scenario?.standard);
  const latencyRaw = Number.parseInt(params.get('latency') ?? '0', 10);
  const latencyMs = Number.isFinite(latencyRaw) && latencyRaw > 0 ? latencyRaw : 0;
  const fail = params.get('fail') === '1' || Boolean(scenario?.fail);
  const offline = params.get('offline') === '1' || Boolean(scenario?.offline);
  const onboardingDone = scenario ? scenario.onboardingDone : params.get('onboarding') !== '1';

  return {
    role,
    spec,
    locale,
    dark,
    themeMode,
    theme,
    standard,
    latencyMs,
    fail,
    offline,
    onboardingDone,
    boot: params.get('boot') === '1',
    scenario,
  };
}

function installInMemoryStorage(seed: Record<string, string>): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const map = new Map<string, string>(Object.entries(seed));
  const memoryStorage: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };

  const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
  try {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => memoryStorage,
    });
  } catch {
    // Some restricted environments disallow redefining localStorage.
    return () => undefined;
  }

  return () => {
    try {
      if (originalDescriptor) {
        Object.defineProperty(window, 'localStorage', originalDescriptor);
      }
    } catch {
      // Ignore restore failure on unmount.
    }
  };
}

function cloneForCache<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function seedOfflineScreenCache(world: DemoWorld): void {
  const state = world.state;
  const ownerKey = state.store.ownerUid;
  for (const queue of state.queues) {
    world.recomputeCounts(queue.id);
  }
  const queues = cloneForCache(state.queues.filter((q) => q.status !== 'closed'));
  const activeQueue = queues.find((q) => q.id === DEMO_MAIN_QUEUE_ID) ?? queues[0];
  if (!activeQueue) return;
  const tickets = cloneForCache(world.getActiveTickets(activeQueue.id));
  const subQueues = cloneForCache(
    state.subQueues.filter((s) => s.queueId === activeQueue.id && s.deletedAtMs === null),
  );
  writeCachedStore(cloneForCache(state.store));
  writeCachedQueues(ownerKey, queues);
  writeCachedActiveQueueId(ownerKey, activeQueue.id);
  writeCachedQueueState(ownerKey, activeQueue.id, {
    queue: activeQueue,
    tickets,
    subQueues,
    waitingCount: tickets.filter((t) => t.status === 'waiting').length,
    servingCount: tickets.filter((t) => t.status === 'called' || t.status === 'en_route').length,
  });
  writeCachedCatalog(ownerKey, cloneForCache({ categories: state.categories, items: state.items }));
  writeCachedTeams(ownerKey, {
    teams: cloneForCache(state.teams),
    invitations: cloneForCache(
      state.teamInvitations.filter(
        (inv) => inv.status === 'pending' && inv.inviterUid !== DEMO_OPERATOR_UID,
      ),
    ),
    ownedCount: state.teams.filter((t) => t.role === 'owner').length,
    maxOwned: 2,
  });
}

interface DemoWindowHandle {
  scenario: DemoScenario | null;
  scenarios: readonly DemoScenario[];
  unmapped: readonly DemoScenario[];
  steps: readonly ResolvedDemoStep[];
  locale: LocaleCode;
  world: DemoWorld;
  harness: DemoHarness;
  emitDeepLink: (code?: string) => void;
  resolveSteps: (scenarioIdOrIndex: string | number, loc?: LocaleCode) => ResolvedDemoStep[];
}

declare global {
  interface Window {
    __QALART_DEMO__?: DemoWindowHandle;
  }
}

export function DemoClient() {
  const [mounted, setMounted] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSearch(window.location.search);
    setMounted(true);
  }, []);

  const parsed = useMemo(() => parseQuery(search), [search]);

  const harness = useMemo(() => {
    const world = new DemoWorld({
      spec: parsed.spec,
      locale: parsed.locale,
      standard: parsed.standard,
      latencyMs: parsed.latencyMs,
      fail: parsed.fail,
      offline: parsed.offline,
      useBroadcastChannel: true,
    });
    if (parsed.scenario?.apply) {
      parsed.scenario.apply(world);
    }
    return createDemoHarness(world);
  }, [parsed]);

  const storageSeed = useMemo<Record<string, string>>(() => {
    const seed: Record<string, string> = {
      'qalart.v2.guestDeviceId': DEMO_GUEST_DEVICE_ID,
    };
    if (harness.world.showRatingPrompt) {
      const now = Date.now();
      seed['qalart.v2.lifecycleState'] = JSON.stringify({
        sessionCount: 5,
        firstSeenAt: now - 10 * 86_400_000,
        lastSessionAt: now - 86_400_000,
        completedTicketsCount: 3,
        lastSupportPromptAt: null,
        lastSupportSession: null,
        lastRatingPromptAt: null,
        hasRated: false,
      });
    }
    const activeTicketId = harness.world.state.activeGuestTicketId;
    if (parsed.role === 'guest') {
      const sessions: { ticketId: string; ticketToken: string }[] = [];
      if (activeTicketId) {
        const token = `demo-tok-${activeTicketId}`;
        sessions.push({ ticketId: activeTicketId, ticketToken: token });
        seed['qalart.v2.activeTicketId'] = activeTicketId;
        seed['qalart.v2.activeTicketToken'] = token;
      }
      for (const extra of harness.world.extraGuestStates) {
        sessions.push({ ticketId: extra.ticket.id, ticketToken: extra.ticketToken });
      }
      if (sessions.length > 0) {
        seed['qalart.v2.guestTicketSessions'] = JSON.stringify(sessions);
      }
    }
    if (parsed.role === 'guest' && !harness.world.emptyGuestArchive) {
      const passes = harness.world.state.archivedTickets
        .filter((_, idx) => idx % 2 === 0)
        .map((tk) => ({
          id: `gp-${tk.id}`,
          ticketCode: tk.code,
          queueCode: tk.queueCode,
          queueName: tk.queueName,
          storeName: harness.world.state.store.displayName,
          subQueueName: tk.subQueueName,
          guestName: tk.guestName,
          status: tk.status,
          calledByIdentity: tk.calledByIdentity,
          orderItems: tk.orderItems,
          orderTotalMinor: tk.orderTotalMinor,
          currency: harness.world.state.store.currency,
          createdAtMs: tk.createdAtMs,
          endedAtMs: tk.completedAtMs ?? tk.cancelledAtMs ?? tk.createdAtMs,
        }));
      seed['qalart.v2.guestArchivedPasses'] = JSON.stringify(passes);
    }
    return seed;
  }, [
    harness.world.emptyGuestArchive,
    harness.world.extraGuestStates,
    harness.world.showRatingPrompt,
    harness.world.state.activeGuestTicketId,
    harness.world.state.archivedTickets,
    harness.world.state.store.currency,
    harness.world.state.store.displayName,
    parsed.role,
  ]);

  // Install in-memory storage BEFORE QalartApp mounts so child effects read seeded ticket state
  // and never persist preferences or sessions to real localStorage.
  const restoreStorage = useMemo(() => {
    if (!mounted) return () => undefined;
    const restore = installInMemoryStorage(storageSeed);
    if (parsed.scenario?.id === 'home-offline') {
      seedOfflineScreenCache(harness.world);
    }
    if (harness.world.guestSignedInOperator && parsed.role === 'guest') {
      writeCachedStore(cloneForCache(harness.world.state.store));
    }
    if (parsed.scenario?.index === 119) seedOfflineScreenCache(harness.world);
    if (parsed.scenario?.index === 119 || parsed.scenario?.index === 123) {
      const now = new Date();
      const fromMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      const toMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
      const rawOffset = now.getTimezoneOffset();
      const tzOffsetMinutes = rawOffset === 0 ? 0 : -rawOffset;
      const summary = harness.buildHubSummarySnapshot(fromMs, toMs, tzOffsetMinutes);
      writeCachedHubEntry(harness.world.state.store.ownerUid, 'day', {
        summary,
        burdensData: {
          burdens: cloneForCache(harness.world.state.burdens),
          customCategories: cloneForCache(harness.world.state.customCategories),
          presets: cloneForCache(harness.world.state.presets),
          pendingReminders: cloneForCache(
            harness.world.state.presets.filter((p) => p.isFixedMonthly && p.lastConfirmedMonth === null),
          ),
          currentMonth: now.toISOString().slice(0, 7),
        },
        fetchedAt: Date.now() - 60_000,
      });
    }
    return restore;
  }, [harness, mounted, parsed.role, parsed.scenario?.id, parsed.scenario?.index, storageSeed]);

  // A shop scenario starts inside the first queue, except the ones about the page of all queues.
  useEffect(() => {
    const sc = parsed.scenario;
    if (!mounted || !sc || sc.role !== 'operator' || sc.component === 'OperatorQueuesHome') return undefined;
    const step = sc.mode === 'taps' ? sc.steps?.[0] : undefined;
    const first = step && 'name' in step ? step.name : undefined;
    if (first === 'nav.menu' || first === 'RB7K42') return undefined;
    const deadline = Date.now() + 4000;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const band = document.querySelector<HTMLElement>('.qbm');
      if (band) band.click();
      else if (Date.now() < deadline) timer = setTimeout(look, 60);
    };
    look();
    return () => clearTimeout(timer);
  }, [mounted, parsed.scenario]);

  useEffect(() => {
    if (!mounted) return undefined;

    const handle: DemoWindowHandle = {
      scenario: parsed.scenario,
      scenarios: DEMO_SCENARIOS,
      unmapped: UNMAPPED_SCENARIOS,
      steps: parsed.scenario ? resolveDemoSteps(parsed.scenario, (key) => t(parsed.locale, key)) : [],
      locale: parsed.locale,
      world: harness.world,
      harness,
      emitDeepLink(code) {
        const target = code ?? harness.world.state.queues[0]?.code ?? 'RB7K42';
        harness.qrScannerBridge.emitDeepLink({
          code: target,
          rawPayload: buildJoinQrPayload(target),
        });
      },
      resolveSteps(scenarioIdOrIndex, loc = parsed.locale) {
        const sc = findDemoScenario(String(scenarioIdOrIndex));
        if (!sc) return [];
        return resolveDemoSteps(sc, (key) => t(loc, key));
      },
    };
    window.__QALART_DEMO__ = handle;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let observer: MutationObserver | undefined;
    if (parsed.scenario?.component === 'DeepLinkConfirmModal') {
      timer = setTimeout(() => {
        handle.emitDeepLink();
      }, 60);
    }

    const scIdx = parsed.scenario?.index;
    if (scIdx === 123) {
      harness.world.latencyMs = 5000;
    }
    if (scIdx === 86 || scIdx === 89) {
      let toggled = false;
      const runTvDemo = () => {
        if (toggled) return;
        const sw = document.querySelector<HTMLButtonElement>('[data-testid="tv-broadcast-toggle"]');
        if (!sw || sw.getAttribute('aria-checked') === 'true') return;
        toggled = true;
        observer?.disconnect();
        sw.click();
      };
      observer = new MutationObserver(runTvDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runTvDemo();
    } else if (scIdx === 95) {
      let triggered = false;
      const lowLabel = t(parsed.locale, 'catalog.lowStockLabel');
      const runLowDemo = () => {
        if (triggered) return;
        const btn = Array.from(document.querySelectorAll<HTMLButtonElement>('.chs button')).find(
          (b) => b.textContent?.includes(lowLabel),
        );
        if (!btn) return;
        triggered = true;
        observer?.disconnect();
        if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
      };
      observer = new MutationObserver(runLowDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runLowDemo();
    } else if (scIdx === 105) {
      let triggered = false;
      const runVariantDemo = () => {
        if (triggered) return;
        const dialog = document.querySelector<HTMLElement>('[data-testid="catalog-item-editor"]');
        if (!dialog) return;
        const addBtn = dialog.querySelector<HTMLButtonElement>('button.lk');
        if (!addBtn) return;
        triggered = true;
        observer?.disconnect();
        addBtn.click();
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const scroller = dialog.querySelector<HTMLElement>('.scroll.pb');
            if (scroller) scroller.scrollTop = 900;
          });
        });
      };
      observer = new MutationObserver(runVariantDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runVariantDemo();
    } else if (scIdx === 113 || scIdx === 114 || scIdx === 115) {
      let triggered = false;
      const runCsvDemo = () => {
        if (triggered) return;
        const input = document.querySelector<HTMLInputElement>('[data-testid="csv-file-input"]');
        if (!input || typeof DataTransfer === 'undefined') return;
        triggered = true;
        observer?.disconnect();
        const escCsv = (val: string) => (/[",\r\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val);
        const catName = (id: string) => harness.world.state.categories.find((c) => c.id === id)?.name ?? 'Cafe';
        // Exact 10-column schema: Category,Name,Price,Track Stock,Stock,Low Stock Threshold,Cost Price,Variants,Available,Description
        const existingRows = harness.world.state.items.slice(0, 5).map(
          (it) =>
            `${escCsv(catName(it.categoryId))},${escCsv(it.name)},${it.price},${it.trackStock ? 'yes' : 'no'},${it.trackStock ? (it.stock ?? 0) : ''},${it.trackStock ? (it.lowStockThreshold ?? '') : ''},${it.costPrice ?? ''},,yes,`,
        );
        const newNames =
          parsed.locale === 'ar'
            ? [
                ['قهوة وشاي', 'كورتادو', '15', '5'],
                ['قهوة وشاي', 'سبانش لاتيه', '22', '7'],
                ['قهوة وشاي', 'كيمكس', '24', '8'],
                ['باردة', 'آيس أمريكانو', '14', '3'],
                ['باردة', 'ليموناضة نعناع', '17', '4'],
                ['باردة', 'كولد برو', '20', '6'],
                ['مخبوزات', 'دانيش توت', '14', '5'],
                ['حلويات', 'سان سيباستيان', '28', '10'],
                ['حلويات', 'كوكي شوكولاتة', '11', '3'],
              ]
            : [
                ['Coffee & tea', 'Cortado', '15', '5'],
                ['Coffee & tea', 'Spanish Latte', '22', '7'],
                ['Coffee & tea', 'Chemex', '24', '8'],
                ['Cold', 'Iced Americano', '14', '3'],
                ['Cold', 'Mint Lemonade', '17', '4'],
                ['Cold', 'Cold Brew', '20', '6'],
                ['Bakery', 'Berry Danish', '14', '5'],
                ['Sweets', 'San Sebastian', '28', '10'],
                ['Sweets', 'Choco Cookie', '11', '3'],
              ];
        const newRows = newNames.map(([c, n, p, cost]) => `${c},${n},${p},no,,,${cost},,yes,`);
        const errorRows = [
          'Bakery,Overpriced,1000000000,no,,,,,yes,',
          'Cold,,18,no,,,,,yes,',
        ];
        const header = generateSampleCsv().split('\n')[0]!.replace(/\r$/, '');
        const csvText = [header, ...existingRows, ...newRows, ...errorRows].join('\r\n');
        const file = new File([csvText], 'menu-demo.csv', { type: 'text/csv' });
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        if (scIdx === 114 || scIdx === 115) {
          const tryCommit = () => {
            const commit = document.querySelector<HTMLButtonElement>(
              '[data-testid="csv-import-commit"]',
            );
            if (!commit || commit.disabled) return false;
            if (scIdx === 114) harness.world.latencyMs = 5000;
            observer?.disconnect();
            commit.click();
            return true;
          };
          observer = new MutationObserver(() => {
            tryCommit();
          });
          observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['disabled'],
            characterData: true,
          });
          timer = setTimeout(() => {
            if (!tryCommit()) observer?.disconnect();
          }, 800);
        }
      };
      observer = new MutationObserver(runCsvDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runCsvDemo();
    } else if (scIdx === 118) {
      let setDone = false;
      const runRangeDemo = () => {
        if (setDone) return;
        const fromInput = document.querySelector<HTMLInputElement>(
          `input[type="date"][aria-label="${t(parsed.locale, 'hub.fromDate')}"]`,
        );
        if (!fromInput) return;
        setDone = true;
        observer?.disconnect();
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(fromInput, '2025-01-01');
        fromInput.dispatchEvent(new Event('input', { bubbles: true }));
        fromInput.dispatchEvent(new Event('change', { bubbles: true }));
      };
      observer = new MutationObserver(runRangeDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runRangeDemo();
    } else if (scIdx === 134) {
      let picked = false;
      const runStockDemo = () => {
        if (picked) return;
        const itemBtns = document.querySelectorAll<HTMLButtonElement>('.v3-lki-btn');
        if (itemBtns.length === 0) return;
        picked = true;
        observer?.disconnect();
        const targetBtn = itemBtns[Math.min(2, itemBtns.length - 1)];
        targetBtn?.click();
        timer = setTimeout(() => {
          const qtyInput = document.querySelector<HTMLInputElement>(
            `input[aria-label="${t(parsed.locale, 'burden.quantityLabel')}"]`,
          );
          const unitInput = document.querySelector<HTMLInputElement>(
            `input[aria-label="${t(parsed.locale, 'burden.unitPriceLabel')}"]`,
          );
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          if (qtyInput && setter) {
            setter.call(qtyInput, '20');
            qtyInput.dispatchEvent(new Event('input', { bubbles: true }));
            qtyInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
          if (unitInput && setter) {
            setter.call(unitInput, '9');
            unitInput.dispatchEvent(new Event('input', { bubbles: true }));
            unitInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }, 80);
      };
      observer = new MutationObserver(runStockDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runStockDemo();
    } else if (scIdx === 141 || scIdx === 142) {
      let triggered = false;
      const runExportDemo = () => {
        if (triggered) return;
        const dlg = document.querySelector<HTMLElement>(
          `[role="dialog"][aria-label="${t(parsed.locale, 'export.sheetTitle')}"]`,
        );
        const btn = dlg?.querySelector<HTMLButtonElement>('.foot .bt.p');
        if (!btn) return;
        triggered = true;
        observer?.disconnect();
        if (scIdx === 141) harness.world.latencyMs = 5000;
        timer = setTimeout(() => btn.click(), 120);
      };
      observer = new MutationObserver(runExportDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runExportDemo();
    }

    return () => {
      if (timer) clearTimeout(timer);
      observer?.disconnect();
      delete window.__QALART_DEMO__;
      harness.world.dispose();
      restoreStorage();
    };
  }, [harness, mounted, parsed.scenario, restoreStorage]);

  const demoTvBoardBridge = useMemo<QalartTvBoardBridge>(
    () => ({
      async start() {
        return {
          ok: true,
          ip: '192.168.1.24',
          port: 8080,
          token: 'demo',
          url: 'http://192.168.1.24:8080',
          detectedIps: ['192.168.1.24', '10.0.0.12'],
        };
      },
      async stop() {
        return { ok: true };
      },
      async pushState() {
        return { ok: true, clients: 2 };
      },
      async announceCall(options) {
        return { ok: true, expiresAtMs: Date.now() + (options.durationMs ?? 10_000), clients: 2 };
      },
      onStopped() {
        return () => undefined;
      },
    }),
    [],
  );

  const demoTvAnnouncement = useMemo(() => {
    if (parsed.scenario?.index !== 89) return null;
    const caller = DEMO_BUSINESS_SPECS[parsed.spec].caller;
    const sub = harness.world.state.subQueues[0];
    return {
      ticketCode: '043',
      calledByIdentity: parsed.locale === 'ar' ? caller[0] : caller[1],
      subQueueName: sub?.name ?? null,
    };
  }, [harness.world.state.subQueues, parsed.locale, parsed.scenario?.index, parsed.spec]);

  const demoSuggestedCost = useMemo(() => {
    if (parsed.scenario?.index !== 120) return null;
    const firstItem = harness.world.state.items[0];
    if (!firstItem) return null;
    return {
      catalogItemId: firstItem.id,
      itemName: firstItem.name,
      currentCostPriceMinor: firstItem.costPrice !== null ? Math.round(firstItem.costPrice * 100) : null,
      suggestedCostPriceMinor: 600,
    };
  }, [harness.world.state.items, parsed.scenario?.index]);

  if (!mounted) {
    return null;
  }

  return (
    <QalartApp
      key={`${parsed.role}-${parsed.spec}-${parsed.locale}-${parsed.themeMode}-${parsed.theme}-${parsed.standard ? 1 : 0}-${parsed.scenario?.id ?? 'default'}`}
      skipPreferencesLoad
      bootSplash={parsed.boot}
      initialOnboardingDone={parsed.onboardingDone}
      initialNotificationsEnabled={parsed.scenario?.notificationsEnabled}
      initialRole={parsed.role}
      initialGuestPassOpen={harness.world.forceGuestPassOpen}
      initialTab={parsed.scenario?.index === 82 ? 'counter_sign' : 'home'}
      initialMobileOrderOpen={harness.world.forceMobileOrderOpen}
      initialOrderCategoryId={harness.world.forceOrderCategoryId}
      initialLocale={parsed.locale}
      initialThemeMode={parsed.themeMode}
      initialTheme={parsed.theme}
      initialQueueListView={Boolean(parsed.scenario?.listView)}
      initialStageIndex={parsed.scenario?.stageIndex}
      todayStatsOverride={{ servedCount: 38, salesTotalMinor: 126400 }}
      initialHubPeriod="day"
      initialTvAnnouncement={demoTvAnnouncement}
      initialSuggestedCost={demoSuggestedCost}
      allowDemoOpenFile={parsed.scenario?.index === 142}
      authBridge={harness.authBridge}
      storeRepository={harness.storeRepository}
      queueRepository={harness.queueRepository}
      catalogRepository={harness.catalogRepository}
      teamRepository={harness.teamRepository}
      ledgerRepository={harness.ledgerRepository}
      archiveRepository={harness.archiveRepository}
      qrScannerBridge={harness.qrScannerBridge}
      alertsBridge={harness.alertsBridge}
      tvBoardBridge={demoTvBoardBridge}
    />
  );
}
