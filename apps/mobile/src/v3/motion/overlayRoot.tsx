'use client';

import { createContext, useContext } from 'react';

/**
 * Sheets and quick menus must lie above the tab bar and be measured against the whole phone,
 * wherever they are declared inside the shell. The shell provides its top `.v3` layer here.
 * Layers declared outside the shell (deep link, onboarding, lab, tests) get null and render in
 * place, so they never vanish together with a shell that is being replaced.
 */
export const OverlayRootContext = createContext<HTMLElement | null>(null);

export function useOverlayRoot(): HTMLElement | null {
  return useContext(OverlayRootContext);
}
