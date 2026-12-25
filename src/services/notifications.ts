import { writeAddress } from '../engine/appAddress';
import type { PriceAlert } from '../engine/priceAlerts';

/** Shows an alert as a notification of the browser, for a page that is open but not in view. */
export async function showBrowserNotification(alert: PriceAlert): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options = {
    body: alert.message,
    tag: alert.id,
    icon: '/icon.svg',
    data: { url: writeAddress({ tab: 'map', stationId: alert.stationId ?? null }) },
  };
  try {
    // Phones show notifications only through the service worker. A private window has none.
    const worker = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    if (worker?.active) await worker.showNotification(alert.title, options);
    else new Notification(alert.title, options).onclick = () => window.focus();
  } catch {
    // The alert is shown in the app too
  }
}
