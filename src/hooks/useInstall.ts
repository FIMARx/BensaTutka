import { useSyncExternalStore } from 'react';
import { installKind, type InstallKind } from '../engine/install';

/** Chrome's offer to install the app. It can be used once. */
interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
}

let offer: InstallOffer | null = null;
let wasInstalled = false;
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};

// The offer comes once, soon after the start and long before the row in "Me" is on the screen
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // no window that pops up by itself
  offer = event as InstallOffer;
  changed();
});
window.addEventListener('appinstalled', () => {
  offer = null;
  wasInstalled = true;
  changed();
});

const readKind = (): InstallKind | null =>
  installKind({
    isInstalled:
      wasInstalled ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    canAsk: offer !== null,
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
  });

async function install(): Promise<void> {
  const asked = offer;
  offer = null;
  changed();
  await asked?.prompt().catch(() => undefined);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Whether and how the app can be put on the home screen of this phone. */
export function useInstall() {
  return { kind: useSyncExternalStore(subscribe, readKind), install };
}
