import { requireNativeModule } from 'expo';
import { errorFromFailure, FoundationModelsError } from './errors';
import type { Availability, ModelTarget, NativeFoundationModels, QuotaUsage, RespondRequest, RespondResult } from './types';

export * from './errors';
export type * from './types';

/** Lazy so importing this file never touches the native side (tests, web). */
let nativeModule: NativeFoundationModels | undefined;
function native(): NativeFoundationModels {
  nativeModule ??= requireNativeModule<NativeFoundationModels>('RosterFoundationModels');
  return nativeModule;
}

/** Whether `target` can answer right now. PCC reports `entitlementMissing` when the build has no entitlement. */
export function availability(target: ModelTarget): Promise<Availability> {
  return native().availability(target);
}

/** Private Cloud Compute's quota for the signed-in person; `entitlementMissing` on a build without the entitlement. */
export function quotaUsage(): Promise<QuotaUsage> {
  return native().quotaUsage();
}

/**
 * One generation. Rejects with a FoundationModelsError subclass (see errors.ts); never a raw
 * native rejection for a model failure.
 */
export async function respond<T = unknown>(request: RespondRequest): Promise<RespondResult<T>> {
  const { schema, ...rest } = request;
  const result = await native().respond(schema ? { ...rest, schema: JSON.stringify(schema) } : rest);
  if (!result.ok) throw errorFromFailure(result);
  const { content, inputTokens, outputTokens, seconds } = result;
  if (!schema) return { content, inputTokens, outputTokens, seconds };
  let json: T;
  try {
    json = JSON.parse(content) as T;
  } catch {
    throw new FoundationModelsError('invalidOutput', 'the model returned text that is not JSON');
  }
  return { content, json, inputTokens, outputTokens, seconds };
}

export * from './nightly';
export * from './local-store';
