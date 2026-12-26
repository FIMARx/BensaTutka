import { useCallback, useEffect, useRef, useState } from 'react';
import { createAutoRefresh, onPageWake } from '../engine/autoRefresh';
import { applyPriceChanges, type LivePrices, type PriceChange } from '../engine/livePrices';
import {
  fetchEditedStationPerks,
  fetchLivePrices,
  fetchStationPrices,
  subscribeToPriceChanges,
  usesCachedPriceFeed,
} from '../services/bensatutkaDb';
import { isSupabaseConfigured } from '../services/supabaseClient';
import type { StationPerk } from '../types/fuel';

export type LiveStatus = 'connecting' | 'connected' | 'offline';

/** The reported prices and services, kept up to date while the page is open. */
export function useLivePrices() {
  const [prices, setPrices] = useState<LivePrices>({});
  const [perks, setPerks] = useState<Record<string, StationPerk[]>>({});
  const [status, setStatus] = useState<LiveStatus>(isSupabaseConfigured ? 'connecting' : 'offline');
  const refreshAll = useRef(async () => {});
  /** Changes that arrive while all prices are being read are newer than what is being read. */
  const arrivedMeanwhile = useRef<PriceChange[] | null>(null);

  const apply = useCallback((changes: PriceChange[]) => {
    arrivedMeanwhile.current?.push(...changes);
    setPrices((prev) => applyPriceChanges(prev, changes));
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const updates = createAutoRefresh({
      load: async () => {
        const arrived: PriceChange[] = [];
        arrivedMeanwhile.current = arrived;
        // Without the edited services the app still shows the ones it came with.
        void fetchEditedStationPerks().then(setPerks, () => {});
        const loaded = await fetchLivePrices();
        if (arrivedMeanwhile.current === arrived) arrivedMeanwhile.current = null;
        setPrices(applyPriceChanges(loaded, arrived));
      },
      onStatus: setStatus,
    });
    refreshAll.current = updates.refresh;
    void updates.refresh();
    const stopWaking = onPageWake(updates.wake);
    // Production uses the 60s Cloudflare Worker price snapshot (/api/prices.json) to avoid the
    // 200-connection Supabase Realtime ceiling; local dev/previews keep Realtime subscriptions.
    let unsubscribe: () => void;
    if (usesCachedPriceFeed()) {
      const timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') void updates.refresh();
      }, 60_000);
      unsubscribe = () => window.clearInterval(timer);
    } else {
      unsubscribe = subscribeToPriceChanges({
        onChange: (change) => apply([change]),
        onReconnect: () => void updates.refresh(),
      });
    }
    return () => {
      unsubscribe();
      stopWaking();
      updates.stop();
    };
  }, [apply]);

  /** Reads one station again. Returns its prices, or null when they could not be read. */
  const refreshStation = useCallback(
    async (stationId: string): Promise<PriceChange[] | null> => {
      try {
        const current = await fetchStationPrices(stationId);
        apply(current);
        return current;
      } catch {
        void refreshAll.current();
        return null;
      }
    },
    [apply]
  );

  const refresh = useCallback(() => void refreshAll.current(), []);

  const retry = useCallback(() => {
    if (!isSupabaseConfigured) return;
    setStatus('connecting');
    refresh();
  }, [refresh]);

  const setStationPerks = useCallback((stationId: string, next: StationPerk[]) => {
    setPerks((prev) => ({ ...prev, [stationId]: next }));
  }, []);

  return { prices, perks, status, refresh, retry, refreshStation, setStationPerks };
}
