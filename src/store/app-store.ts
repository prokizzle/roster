import { openLocalStore, wipeLocalStore } from './local-store';
import { sharedStore } from './shared-store';

/**
 * The app's one store connection, shared by every screen (Notes, Episode, and the rest as they
 * land) and by "Delete everything". The protected directory is checked on first open; a failed
 * open is retried next call; a wipe closes the connection first, and the next open starts empty.
 */
export const appStore = sharedStore(() => openLocalStore(), wipeLocalStore);
export const openAppStore = (): ReturnType<typeof appStore.open> => appStore.open();
