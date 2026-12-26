/** Once-per-release "What's New" card (ported from DigiKaveri whats-new.js). */

export interface AppRelease {
  id: string;
  titleFi: string;
  titleEn: string;
  itemsFi: string[];
  itemsEn: string[];
}

export const WHATS_NEW_STORAGE_KEY = 'bensatutka:whats-new-seen';

export const APP_RELEASES: readonly AppRelease[] = [
  {
    id: '2026-12-27',
    titleFi: 'Bensabaari, kyselyt & oma ulkoasu',
    titleEn: 'Driver Lounge, Live Polls & Custom Themes',
    itemsFi: [
      'Bensabaari-livechat: keskustele hinnoista, liitä aseman hintakortti, luo kyselyitä ja pyyhkäise vastataksesi',
      'Oma ulkoasu Asetuksissa: HSV-värivalitsin, 7 taustasävyä, oma fontti ja kulmien pyöristys',
      'Julkiset kuskiprofiilit (/kuski/nimimerkki), some-merkit ja Suomen #1–100 kunniamerkit',
      'Autotallissa nyt reaaliaikainen ajokeli ja älykäs talvikeli (+12 %) -suositus',
    ],
    itemsEn: [
      'Driver Lounge live chat: discuss prices, attach station price cards, post live polls & swipe right to reply',
      'Appearance Customizer in Settings: in-app HSV color picker, 7 surface palettes, custom fonts & button corners',
      'Public Driver Profiles (/kuski/handle), social brand badges & Finland #1–100 honor badges',
      'Live driving weather in Garage with automatic Winter Mode (+12%) suggestion',
    ],
  },
];

export function latestRelease(): AppRelease | null {
  return APP_RELEASES[0] ?? null;
}

export function unseenRelease(seenId: string | null): AppRelease | null {
  const latest = latestRelease();
  return latest && latest.id !== seenId ? latest : null;
}

export function readSeenReleaseId(): string | null {
  try {
    return localStorage.getItem(WHATS_NEW_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markReleaseSeen(id: string): void {
  try {
    localStorage.setItem(WHATS_NEW_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}
