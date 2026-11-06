import { useEffect, useRef } from 'react';

/**
 * Rewrites the episode after extraction stored new weeks (goodparts-vj8u), but only once the
 * Episode tab is on screen and no run is writing. A rewrite spends model calls (and PCC quota),
 * so a burst of note saves on the Notes tab costs one rewrite when the person looks, not one each.
 */
export function useRefreshAfterExtraction(extractedRuns: number, onScreen: boolean, busy: boolean, refresh: () => void): void {
  const seen = useRef(extractedRuns);
  useEffect(() => {
    if (extractedRuns === seen.current || !onScreen || busy) return;
    seen.current = extractedRuns;
    refresh();
  }, [extractedRuns, onScreen, busy, refresh]);
}
