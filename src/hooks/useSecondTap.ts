import { useEffect, useState } from 'react';

const REMEMBERED_MS = 3_500;

/** For deleting with two taps: the id that has been tapped once. It is forgotten after a moment. */
export function useSecondTap() {
  const [tappedId, setTappedId] = useState<string | null>(null);
  useEffect(() => {
    if (!tappedId) return;
    const timer = window.setTimeout(() => setTappedId(null), REMEMBERED_MS);
    return () => window.clearTimeout(timer);
  }, [tappedId]);
  return [tappedId, setTappedId] as const;
}
