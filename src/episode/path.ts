import type { Availability, ModelTarget, QuotaUsage, RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';

/**
 * Which model writes the episode (decision 039): Private Cloud Compute when the build is entitled,
 * PCC is available and the quota is below its limit; otherwise the on-device model. PCC is an
 * upgrade, never a dependency: a PCC failure or a slow PCC answer falls back to the device, so the
 * user never waits on PCC failing.
 */

export const PCC_DEADLINE_MS = 20_000;

export type EpisodeProgress = 'choosingPath' | `writing:${ModelTarget}` | 'done';

export interface PathProbes {
  availability(target: ModelTarget): Promise<Availability>;
  quotaUsage(): Promise<QuotaUsage>;
}

export async function choosePath(probes: PathProbes): Promise<ModelTarget> {
  try {
    const available = await probes.availability('privateCloudCompute');
    if (available.status !== 'available') return 'onDevice';
    const quota = await probes.quotaUsage();
    return quota.status === 'belowLimit' ? 'privateCloudCompute' : 'onDevice';
  } catch {
    return 'onDevice';
  }
}

export type Respond = <T>(request: RespondRequest) => Promise<RespondResult<T>>;

export interface FallbackDeps {
  respond: Respond;
  choosePath(): Promise<ModelTarget>;
  onProgress?(progress: EpisodeProgress): void;
  /** Called with the reason when PCC was chosen and failed, before the device is tried. */
  onFellBack?(reason: string): void;
  pccDeadlineMs?: number;
}

export interface FallbackResult<T> {
  result: RespondResult<T>;
  path: ModelTarget;
  /** Why PCC was not the answer's source after being chosen; null when it was, or was never chosen. */
  fellBack: string | null;
}

const deadline = (ms: number): { promise: Promise<never>; clear(): void } => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`PCC deadline of ${ms} ms passed`)), ms);
  });
  return { promise, clear: () => clearTimeout(timer) };
};

export async function writeWithFallback<T>(request: Omit<RespondRequest, 'target'>, deps: FallbackDeps): Promise<FallbackResult<T>> {
  deps.onProgress?.('choosingPath');
  const path = await deps.choosePath();
  let fellBack: string | null = null;
  if (path === 'privateCloudCompute') {
    deps.onProgress?.('writing:privateCloudCompute');
    const limit = deadline(deps.pccDeadlineMs ?? PCC_DEADLINE_MS);
    try {
      const result = await Promise.race([deps.respond<T>({ ...request, target: 'privateCloudCompute' }), limit.promise]);
      return { result, path, fellBack: null };
    } catch (error) {
      fellBack = error instanceof Error ? error.message : String(error);
      deps.onFellBack?.(fellBack);
    } finally {
      limit.clear();
    }
  }
  deps.onProgress?.('writing:onDevice');
  const result = await deps.respond<T>({ ...request, target: 'onDevice' });
  return { result, path: 'onDevice', fellBack };
}
