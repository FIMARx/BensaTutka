import { useEffect, useSyncExternalStore } from 'react';
import type { Loadable, LoadState } from '../engine/loadable';

/** Loads a part of the app while `wanted`, and again when a lost connection is back. */
export function useLoadable<T>(part: Loadable<T>, wanted = true): LoadState<T> {
  const state = useSyncExternalStore(part.subscribe, part.state);
  const { problem } = state;

  useEffect(() => {
    if (wanted) void part.load();
  }, [part, wanted]);

  useEffect(() => {
    if (!wanted || !problem) return;
    const retry = () => void part.load();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [part, wanted, problem]);

  return state;
}
