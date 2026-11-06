import type { ExtractionRunner } from './extraction-runner';
import { useExtractionOnOpen } from './useExtraction';

/** Mounted with the app shell: extraction runs on open and on each return to the foreground. */
export function ExtractionOnOpen({ runner }: { runner: ExtractionRunner }) {
  useExtractionOnOpen(runner);
  return null;
}
