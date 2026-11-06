import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Availability } from '../../modules/foundation-models/src/types';

/**
 * Whether the on-device model can read notes right now (goodparts-fzhh). Extraction always runs
 * on the device, so on-device availability decides between "You're all set" and "Episodes need
 * Apple Intelligence". Checked on mount and again whenever the app comes back to the foreground,
 * so turning Apple Intelligence on in Settings takes effect on return, and every 30 seconds while
 * the model is still downloading. A probe that throws counts as unavailable: the fallback is
 * never an error screen.
 */

export type ModelAvailabilityStatus = 'checking' | 'available' | 'unavailable';

export interface ModelAvailability {
  status: ModelAvailabilityStatus;
  recheck(): void;
}

export type AvailabilityProbe = () => Promise<Availability>;

/** How long to wait before asking again while the model is still downloading (`modelNotReady`). */
export const MODEL_NOT_READY_RECHECK_MS = 30_000;

export function useModelAvailability(probe: AvailabilityProbe, retryMs: number = MODEL_NOT_READY_RECHECK_MS): ModelAvailability {
  const [status, setStatus] = useState<ModelAvailabilityStatus>('checking');
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const recheck = useCallback(() => {
    const run = ++latest.current;
    clearTimeout(timer.current);
    // Inside the chain, so a probe that throws before returning a promise (a missing native
    // module) counts as unavailable too, instead of escaping the effect.
    Promise.resolve()
      .then(probe)
      .then((a) => {
        // A model still downloading becomes available on its own, with the app in the
        // foreground, so keep asking; the other reasons change only through Settings.
        if (run === latest.current && a.status === 'unavailable' && a.reason === 'modelNotReady') {
          timer.current = setTimeout(recheck, retryMs);
        }
        return a.status === 'available' ? ('available' as const) : ('unavailable' as const);
      })
      .catch(() => 'unavailable' as const)
      .then((next) => {
        if (run === latest.current) setStatus(next);
      });
  }, [probe, retryMs]);

  useEffect(() => {
    recheck();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheck();
    });
    return () => {
      sub.remove();
      latest.current += 1;
      clearTimeout(timer.current);
    };
  }, [recheck]);

  return { status, recheck };
}
