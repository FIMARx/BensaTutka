import { useEffect, useSyncExternalStore } from 'react';
import { createAutoRefresh, onPageWake } from '../engine/autoRefresh';
import { readEmailLink, type EmailLink } from '../engine/emailLink';
import {
  deleteFillUp,
  fetchCurrentDriver,
  fetchCurrentUserBundle,
  saveGarage,
  sendFillUp,
  signOutFromSupabase,
} from '../services/bensatutkaDb';
import { createDriverStore } from '../services/driverStore';
import { localStore } from '../services/storage';
import { supabase } from '../services/supabaseClient';

export const driverStore = createDriverStore(
  {
    fetchBundle: fetchCurrentUserBundle,
    fetchDriver: fetchCurrentDriver,
    saveGarage,
    sendFillUp,
    deleteFillUp,
    signOut: signOutFromSupabase,
  },
  localStore
);

/** Read before the sign-in library clears it from the address. */
let openedFromEmail = readEmailLink(window.location.hash);

/** The driver's data. `onEmailLink` must be stable; it is called once when a link in an email opened the app. */
export function useDriver(onEmailLink: (link: EmailLink) => void) {
  const state = useSyncExternalStore(driverStore.subscribe, driverStore.getState);

  useEffect(() => {
    if (!supabase) return;
    const tellAboutLink = (link: EmailLink) => {
      if (openedFromEmail !== link) return;
      openedFromEmail = null;
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      onEmailLink(link);
    };
    if (openedFromEmail === 'expired') tellAboutLink('expired');

    const updates = createAutoRefresh({ load: driverStore.load });
    void updates.refresh();
    const stopWaking = onPageWake(updates.wake);

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        tellAboutLink('recovery');
      } else if (event === 'SIGNED_IN') {
        // Also sent each time the tab is opened again, when there is nothing new to read.
        if (session?.user.id !== driverStore.getState().account?.id) void updates.refresh();
        tellAboutLink('confirmed');
      } else if (event === 'USER_UPDATED') {
        void driverStore.refreshDriver().catch(() => {});
      } else if (event === 'SIGNED_OUT') {
        driverStore.forgetAccount();
      }
    });

    return () => {
      data.subscription.unsubscribe();
      stopWaking();
      updates.stop();
    };
  }, [onEmailLink]);

  return state;
}
