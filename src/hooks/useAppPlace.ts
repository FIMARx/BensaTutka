import { useSyncExternalStore } from 'react';
import { readAddress } from '../engine/appAddress';
import { createPlaceStore } from '../engine/placeStore';

const initialAddress = readAddress(new URL(window.location.href));

/** The fuel in a shared link, read before the address changes. */
export const linkedFuel = initialAddress.fuel;

/** True when opened from the /ilmoita home-screen quick-report shortcut. */
export const linkedOpenReport = Boolean(initialAddress.openReport);

export const placeStore = createPlaceStore({
  href: () => window.location.href,
  state: () => window.history.state as unknown,
  push: (state, url) => window.history.pushState(state, '', url),
  replace: (state, url) => window.history.replaceState(state, '', url),
  go: (steps) => window.history.go(steps),
  onPop(listener) {
    window.addEventListener('popstate', listener);
    return () => window.removeEventListener('popstate', listener);
  },
});

/** The page and station on the screen. They are also the browser's address and Back steps. */
export function useAppPlace() {
  const place = useSyncExternalStore(placeStore.subscribe, placeStore.getPlace);
  return { place, go: placeStore.go };
}
