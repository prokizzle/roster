/** Which Apple model answers. PCC needs the managed entitlement; see app.plugin.js. */
export type ModelTarget = 'onDevice' | 'privateCloudCompute';

export type UnavailableReason =
  | 'deviceNotEligible'
  | 'appleIntelligenceNotEnabled'
  | 'modelNotReady'
  | 'systemNotReady'
  | 'entitlementMissing'
  | 'unknown';

export type Availability = { status: 'available' } | { status: 'unavailable'; reason: UnavailableReason };

/**
 * Private Cloud Compute's per-person allotment. `resetDate` is ISO 8601 or null.
 * `entitlementMissing`: the build has no PCC entitlement, so the model was never asked.
 */
export type QuotaUsage =
  | { status: 'belowLimit'; approachingLimit: boolean; resetDate: string | null }
  | { status: 'limitReached'; resetDate: string | null }
  | { status: 'entitlementMissing' };

export interface RespondRequest {
  target: ModelTarget;
  prompt: string;
  /** System instructions for the session. */
  instructions?: string;
  /**
   * A JSON Schema (object root; string/enum, number, integer, boolean, array, $ref into $defs).
   * When given, `content` is JSON text that matches it and `json` is its parsed value.
   */
  schema?: object;
  maximumResponseTokens?: number;
  temperature?: number;
}

export interface RespondResult<T = unknown> {
  content: string;
  /** Present when the request carried a schema. */
  json?: T;
  inputTokens: number;
  outputTokens: number;
  seconds: number;
}

/** The codes the Swift side emits (ModelFailureCode in ios/Core/ModelErrorMapping.swift). */
export type FailureCode =
  | 'entitlementMissing'
  | 'quotaReached'
  | 'rateLimited'
  | 'contextSizeExceeded'
  | 'guardrailViolation'
  | 'refusal'
  | 'timeout'
  | 'networkFailure'
  | 'serviceUnavailable'
  | 'unsupportedLanguage'
  | 'unsupportedGuide'
  | 'unsupportedCapability'
  | 'unsupportedTranscript'
  | 'concurrentRequests'
  | 'assetsUnavailable'
  | 'invalidSchema'
  | 'invalidOutput'
  | 'cancelled'
  | 'unknown';

export interface NativeFailure {
  ok: false;
  code: FailureCode;
  message: string;
  resetDate?: string | null;
}

export interface NativeSuccess {
  ok: true;
  content: string;
  inputTokens: number;
  outputTokens: number;
  seconds: number;
}

export type NativeRespondResult = NativeSuccess | NativeFailure;

export interface NativeRespondRequest {
  target: ModelTarget;
  prompt: string;
  instructions?: string;
  /** The schema as JSON text; Swift parses it. */
  schema?: string;
  maximumResponseTokens?: number;
  temperature?: number;
}

export interface NativeFoundationModels {
  availability(target: ModelTarget): Promise<Availability>;
  quotaUsage(): Promise<QuotaUsage>;
  respond(request: NativeRespondRequest): Promise<NativeRespondResult>;
}
