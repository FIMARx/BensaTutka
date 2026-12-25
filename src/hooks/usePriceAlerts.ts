import { useCallback, useEffect, useState } from 'react';
import { unseenAlerts, type PriceAlert } from '../engine/priceAlerts';
import { showBrowserNotification } from '../services/notifications';
import { STORAGE_KEYS, localStore } from '../services/storage';

const REMEMBERED_ALERTS = 60;

/**
 * Picks the alert to show: each one once, one at a time. An open alert goes away by itself when it
 * is no longer true. Nothing new is shown while `isReady` is false.
 */
export function usePriceAlerts(
  alerts: PriceAlert[],
  { isReady, notifies }: { isReady: boolean; notifies: boolean }
) {
  const [seenIds, setSeenIds] = useState<string[]>(() => localStore.read(STORAGE_KEYS.seenAlerts, []));
  const [openId, setOpenId] = useState<string | null>(null);

  const markSeen = useCallback((seen: PriceAlert[]) => {
    const ids = seen.map((alert) => alert.id);
    setSeenIds((prev) => [...prev.filter((id) => !ids.includes(id)), ...ids].slice(-REMEMBERED_ALERTS));
  }, []);

  useEffect(() => localStore.write(STORAGE_KEYS.seenAlerts, seenIds), [seenIds]);

  const open = alerts.find((alert) => alert.id === openId) ?? null;
  const next = open || !isReady ? null : (unseenAlerts(alerts, seenIds).at(0) ?? null);

  useEffect(() => {
    if (!next) return;
    markSeen([next]);
    setOpenId(next.id);
    if (notifies && document.visibilityState === 'hidden') void showBrowserNotification(next);
  }, [next, notifies, markSeen]);

  const close = useCallback(() => setOpenId(null), []);

  return { open, close, markSeen };
}
