'use client';

import {
  BG_PATTERNS,
  SUPPORTED_LOCALES,
  THEME_PALETTES,
  generateSampleCsv,
  t,
  type BgPattern,
  type LocaleCode,
  type ThemeMode,
  type ThemePalette,
} from '@qalart/shared';
import { useEffect, useMemo, useState } from 'react';
import { QalartApp } from '@/components/QalartApp';
import {
  writeCachedActiveQueueId,
  writeCachedCatalog,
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
  bg: BgPattern;
  standard: boolean;
  latencyMs: number;
  fail: boolean;
  offline: boolean;
  onboardingDone: boolean;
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

  const rawBg = params.get('bg') as BgPattern | null;
  const bg: BgPattern =
    rawBg && (BG_PATTERNS as readonly string[]).includes(rawBg)
      ? rawBg
      : DEMO_BUSINESS_SPECS[spec].bg;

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
    bg,
    standard,
    latencyMs,
    fail,
    offline,
    onboardingDone,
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
    if (parsed.role === 'guest' && activeTicketId) {
      const token = `demo-tok-${activeTicketId}`;
      seed['qalart.v2.guestTicketSessions'] = JSON.stringify([
        { ticketId: activeTicketId, ticketToken: token },
      ]);
      seed['qalart.v2.activeTicketId'] = activeTicketId;
      seed['qalart.v2.activeTicketToken'] = token;
    }
    return seed;
  }, [harness.world.showRatingPrompt, harness.world.state.activeGuestTicketId, parsed.role]);

  // Install in-memory storage BEFORE QalartApp mounts so child effects read seeded ticket state
  // and never persist preferences or sessions to real localStorage.
  const restoreStorage = useMemo(() => {
    if (!mounted) return () => undefined;
    const restore = installInMemoryStorage(storageSeed);
    if (parsed.scenario?.id === 'home-offline') {
      seedOfflineScreenCache(harness.world);
    }
    return restore;
  }, [harness, mounted, parsed.scenario?.id, storageSeed]);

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
          rawPayload: `qalart://join?code=${target}`,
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
    if (scIdx === 113 || scIdx === 114 || scIdx === 115) {
      let triggered = false;
      const runCsvDemo = () => {
        if (triggered) return;
        const input = document.querySelector<HTMLInputElement>('[data-testid="csv-file-input"]');
        if (!input || typeof DataTransfer === 'undefined') return;
        triggered = true;
        observer?.disconnect();
        const csvText = `${generateSampleCsv()}\nBakery,Overpriced,999999999,,true,5,`;
        const file = new File([csvText], 'menu-demo.csv', { type: 'text/csv' });
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        if (scIdx === 114 || scIdx === 115) {
          timer = setTimeout(() => {
            if (scIdx === 114) harness.world.latencyMs = 5000;
            const commit = document.querySelector<HTMLButtonElement>('[data-testid="csv-import-commit"]');
            commit?.click();
          }, 180);
        }
      };
      observer = new MutationObserver(runCsvDemo);
      observer.observe(document.body, { childList: true, subtree: true });
      runCsvDemo();
    }

    return () => {
      if (timer) clearTimeout(timer);
      observer?.disconnect();
      delete window.__QALART_DEMO__;
      harness.world.dispose();
      restoreStorage();
    };
  }, [harness, mounted, parsed.scenario, restoreStorage]);

  if (!mounted) {
    return null;
  }

  return (
    <QalartApp
      key={`${parsed.role}-${parsed.spec}-${parsed.locale}-${parsed.themeMode}-${parsed.theme}-${parsed.standard ? 1 : 0}-${parsed.scenario?.id ?? 'default'}`}
      skipPreferencesLoad
      initialOnboardingDone={parsed.onboardingDone}
      initialRole={parsed.role}
      initialLocale={parsed.locale}
      initialThemeMode={parsed.themeMode}
      initialTheme={parsed.theme}
      initialBg={parsed.bg}
      initialQueueListView={Boolean(parsed.scenario?.listView)}
      initialStageIndex={parsed.scenario?.stageIndex}
      todayStatsOverride={{ servedCount: 38, salesTotalMinor: 126400 }}
      authBridge={harness.authBridge}
      storeRepository={harness.storeRepository}
      queueRepository={harness.queueRepository}
      catalogRepository={harness.catalogRepository}
      teamRepository={harness.teamRepository}
      ledgerRepository={harness.ledgerRepository}
      archiveRepository={harness.archiveRepository}
      qrScannerBridge={harness.qrScannerBridge}
      alertsBridge={harness.alertsBridge}
    />
  );
}
