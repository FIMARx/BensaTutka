import { useSyncExternalStore } from 'react';
import { layoutOf, type Layout } from '../engine/layout';

function subscribe(listener: () => void) {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

const read = () => layoutOf(window.innerWidth, window.innerHeight);

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, read);
}
