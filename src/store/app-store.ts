import { memoOpen } from './store-handle';
import { openLocalStore } from './local-store';

/**
 * The app's one store connection, shared by every screen (Notes, Episode, and the rest as they
 * land). The protected directory is checked on first open; a failed open is retried next call.
 */
export const openAppStore = memoOpen(openLocalStore);
