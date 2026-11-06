import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { ExtractionRunner, ExtractionState } from './extraction-runner';

/** The runner's state, for a screen to show. */
export function useExtractionState(runner: ExtractionRunner): ExtractionState {
  return useSyncExternalStore(runner.subscribe, runner.getState);
}

/** Extracts pending weeks when the app shell opens and whenever the app returns to the foreground. */
export function useExtractionOnOpen(runner: ExtractionRunner): void {
  useEffect(() => {
    void runner.request();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void runner.request();
    });
    return () => subscription.remove();
  }, [runner]);
}
