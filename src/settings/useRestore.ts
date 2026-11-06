import { useCallback, useEffect, useRef, useState } from 'react';
import { type RestoreResult, restorePurchases } from '../purchases/restore';

export interface RestoreController {
  restoring: boolean;
  result: RestoreResult | null;
  restore(): void;
}

/** Settings' Restore Purchases: one at a time, its result kept to show (goodparts-5uod). */
export function useRestore(configured: boolean): RestoreController {
  const [restoring, setRestoring] = useState(false);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const mounted = useRef(true);
  // The ref, not the state, guards against a second tap in the same tick.
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const restore = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRestoring(true);
    setResult(null);
    void restorePurchases(configured).then((next) => {
      inFlight.current = false;
      if (!mounted.current) return;
      setRestoring(false);
      setResult(next);
    });
  }, [configured]);

  return { restoring, result, restore };
}
