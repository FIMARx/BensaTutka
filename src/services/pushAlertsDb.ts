import type { FuelType } from '../types/fuel';
import { supabase } from './supabaseClient';

/** Public VAPID application server key (safe public browser identifier, paired with private key in Supabase). */
export const VAPID_PUBLIC_KEY =
  'BB-M3rOY_4w-A_A9U5WGoLWkwsc-nemlHrFrLGldovgnIa-8PywRbWepjlF-r1996vU-CPZt1ImABSuky_bVzoU';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosNeedsHomeScreen(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const standalone =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return isIos && !standalone;
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function subscribeToBackgroundPush(): Promise<
  { ok: true; endpoint: string } | { ok: false; error: string }
> {
  if (!isWebPushSupported()) return { ok: false, error: 'unsupported' };
  if (!supabase) return { ok: false, error: 'no_backend' };

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, error: 'denied' };

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh ?? '';
  const auth = json.keys?.auth ?? '';
  if (!sub.endpoint || !p256dh || !auth) return { ok: false, error: 'invalid_subscription' };

  const { data, error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: navigator.userAgent.slice(0, 160),
  });
  if (error || !(data as { ok?: boolean } | null)?.ok) {
    return { ok: false, error: 'save_failed' };
  }
  return { ok: true, endpoint: sub.endpoint };
}

export async function unsubscribeFromBackgroundPush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return true;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => {});
  if (supabase) {
    await supabase.rpc('remove_push_subscription', { p_endpoint: endpoint });
  }
  return true;
}

export async function syncBackgroundAlertRules(rules: {
  favoriteStationIds: string[];
  targetFuel: FuelType;
  targetPrice: number | null;
  hikeTown: string;
  hikeEnabled: boolean;
  leagueResultEnabled?: boolean;
}): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('save_alert_rules', { p_rules: rules });
  if (error) return false;
  return Boolean((data as { ok?: boolean } | null)?.ok);
}
