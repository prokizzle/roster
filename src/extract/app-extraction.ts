import { availability, respond } from '../../modules/foundation-models/src';
import { reportError } from '../observability/sentry';
import { loadSeedPack } from '../seed';
import { appStore } from '../store/app-store';
import { createExtractionRunner } from './extraction-runner';

/** The app's one extraction runner, on the shared, wipe-aware store (goodparts-vj8u). */
export const appExtraction = createExtractionRunner({
  store: appStore,
  respond,
  availability,
  nicknameExamples: () => loadSeedPack().nicknames.examples.map((e) => e.nickname),
  reportError: (error) => reportError(error, 'extraction'),
});
