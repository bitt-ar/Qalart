import { beforeEach, describe, expect, it, vi } from 'vitest';

const pluginMocks = vi.hoisted(() => ({
  setStatusBarStyle: vi.fn(async () => ({ applied: true })),
  isNativePlatform: vi.fn(() => true),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: pluginMocks.isNativePlatform },
  registerPlugin: () => ({
    setStatusBarStyle: pluginMocks.setStatusBarStyle,
  }),
}));

import { capacitorAlertsBridge } from '@/lib/alerts';

describe('alerts bridge setStatusBarStyle', () => {
  beforeEach(() => {
    pluginMocks.isNativePlatform.mockReturnValue(true);
    pluginMocks.setStatusBarStyle.mockClear();
  });

  it('keeps old call shapes and forwards bar colours when given', async () => {
    await capacitorAlertsBridge.setStatusBarStyle(true);
    expect(pluginMocks.setStatusBarStyle).toHaveBeenLastCalledWith({ dark: true, navDark: true });

    await capacitorAlertsBridge.setStatusBarStyle(false, true);
    expect(pluginMocks.setStatusBarStyle).toHaveBeenLastCalledWith({ dark: false, navDark: true });

    await capacitorAlertsBridge.setStatusBarStyle(false, false, '#fff9ef', '#123456');
    expect(pluginMocks.setStatusBarStyle).toHaveBeenLastCalledWith({
      dark: false,
      navDark: false,
      statusBarColor: '#fff9ef',
      navigationBarColor: '#123456',
    });
  });
});
