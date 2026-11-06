import type { PrefsStorage } from './prefs';

/** An in-memory prefs file, for tests and for anywhere the native one is not available. */
export function memoryPrefs(initial: Record<string, string> = {}): PrefsStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => {
      data.set(k, v);
    },
    removeItemAsync: async (k) => data.delete(k),
  };
}
