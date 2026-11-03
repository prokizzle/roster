import { requireNativeModule } from 'expo';

export interface DirectoryProtectionStatus {
  /** Whether iOS now excludes the directory from iCloud and iTunes backup. */
  excludedFromBackup: boolean;
  /** The file-protection attribute read back, null where the platform has none. */
  protection: string | null;
}

interface NativeLocalStore {
  protectionClass: string;
  protectDirectory(path: string): Promise<{ excludedFromBackup: boolean; protection?: string | null }>;
}

let nativeModule: NativeLocalStore | undefined;
function native(): NativeLocalStore {
  nativeModule ??= requireNativeModule<NativeLocalStore>('RosterLocalStore');
  return nativeModule;
}

/** The data-protection class the native side stamps (equals the plugin's DATA_PROTECTION_CLASS). */
export function protectionClass(): string {
  return native().protectionClass;
}

/**
 * Creates `path` if needed, excludes it from backup, stamps the data-protection class, and
 * reports what holds (goodparts-82q). The local SQLite store opens inside it afterwards.
 */
export async function protectDirectory(path: string): Promise<DirectoryProtectionStatus> {
  const status = await native().protectDirectory(path);
  return { excludedFromBackup: status.excludedFromBackup, protection: status.protection ?? null };
}
