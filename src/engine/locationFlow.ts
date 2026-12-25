export interface LocationFix {
  lat: number;
  lng: number;
  accuracyM: number;
}

/**
 * Asks the browser for the position. While its permission question stays unanswered the browser
 * calls neither callback, so the app needs its own limit: `onGiveUp` runs once, on failure or after
 * `giveUpMs`. A position that arrives afterwards is still reported, with `late` set.
 * Returns a function that stops all callbacks.
 */
export function startLocating(options: {
  geolocation: Pick<Geolocation, 'getCurrentPosition'> | undefined;
  giveUpMs: number;
  onPosition: (fix: LocationFix, late: boolean) => void;
  onGiveUp: () => void;
}): () => void {
  let state: 'waiting' | 'given-up' | 'done' = 'waiting';
  const timer = setTimeout(giveUp, options.giveUpMs);

  function giveUp() {
    if (state !== 'waiting') return;
    state = 'given-up';
    clearTimeout(timer);
    options.onGiveUp();
  }

  if (options.geolocation) {
    options.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (state === 'done') return;
        const late = state === 'given-up';
        state = 'done';
        clearTimeout(timer);
        options.onPosition(
          { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy },
          late
        );
      },
      giveUp,
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 60_000 }
    );
  } else giveUp();

  return () => {
    state = 'done';
    clearTimeout(timer);
  };
}
