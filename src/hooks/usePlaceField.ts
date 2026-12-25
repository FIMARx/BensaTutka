import { useCallback, useEffect, useMemo, useState } from 'react';
import { joinPlaces, placeFor, quickPlaces } from '../engine/placeSearch';
import { searchPlacesOnline } from '../services/externalGeo';
import type { CityHub } from '../types/fuel';

const TYPING_PAUSE_MS = 400;
const SHORTEST_SEARCH = 3;

export type PlaceFieldStatus =
  | 'chosen'
  | 'typing'
  /** Confirmed, but the search has not answered yet */
  | 'searching'
  | 'unknown'
  /** The search does not answer */
  | 'offline';

/** A field for one place: what is chosen, what is being typed and which places match it. */
export function usePlaceField(initial: CityHub) {
  const [place, setPlace] = useState(initial);
  /** Typed since the last choice; null while the chosen place is shown */
  const [typed, setTyped] = useState<string | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [answer, setAnswer] = useState<{ query: string; places: CityHub[]; failed: boolean } | null>(null);

  const query = typed?.trim() ?? '';
  const known = useMemo(() => quickPlaces(query), [query]);
  const needsSearch =
    query.length >= SHORTEST_SEARCH && !known.some((p) => p.name.toLowerCase() === query.toLowerCase());
  const answered = answer?.query === query ? answer : null;
  const isSearching = needsSearch && !answered;
  const places = useMemo(
    () => (answered ? joinPlaces(query, answered.places) : known),
    [answered, known, query]
  );

  useEffect(() => {
    if (!needsSearch) return;
    const search = new AbortController();
    const timer = window.setTimeout(() => {
      searchPlacesOnline(query, search.signal).then(
        (found) => setAnswer({ query, places: found, failed: false }),
        () => {
          if (!search.signal.aborted) setAnswer({ query, places: [], failed: true });
        }
      );
    }, TYPING_PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
      search.abort();
    };
  }, [query, needsSearch]);

  const choose = useCallback((next: CityHub) => {
    setPlace(next);
    setTyped(null);
    setIsConfirmed(false);
  }, []);

  const type = useCallback((text: string) => {
    setTyped(text);
    setIsConfirmed(false);
  }, []);

  /** Back to the place that was chosen before the typing. */
  const cancel = useCallback(() => {
    setTyped(null);
    setIsConfirmed(false);
  }, []);

  const match = typed === null ? null : placeFor(typed, places, !isSearching);

  /** Takes the best match for the typed text, at once or when the search has found it. */
  const confirm = () => {
    if (match === null) cancel();
    else if (typeof match === 'object') choose(match);
    else setIsConfirmed(true);
  };

  useEffect(() => {
    if (isConfirmed && match !== null && typeof match === 'object') choose(match);
  }, [isConfirmed, match, choose]);

  const status: PlaceFieldStatus =
    typed === null
      ? 'chosen'
      : !isConfirmed
      ? 'typing'
      : match === 'unknown'
      ? answered?.failed
        ? 'offline'
        : 'unknown'
      : 'searching';

  return { place, typed, places, isSearching, hasFailed: answered?.failed ?? false, status, choose, type, cancel, confirm };
}

export type PlaceField = ReturnType<typeof usePlaceField>;
