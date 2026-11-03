import type { FailureCode, NativeFailure } from './types';

/** Base class: every failure from the native side. `code` is stable; `message` is safe to log. */
export class FoundationModelsError extends Error {
  readonly code: FailureCode;
  /** When the framework said to try again; only `rateLimited` and `quotaReached` carry one. */
  readonly resetDate: Date | null;

  constructor(code: FailureCode, message: string, resetDate: Date | null = null) {
    super(message);
    this.name = 'FoundationModelsError';
    this.code = code;
    this.resetDate = resetDate;
  }
}

/** The build has no com.apple.developer.private-cloud-compute entitlement, or Apple refused it. */
export class EntitlementMissingError extends FoundationModelsError {
  constructor(message: string) {
    super('entitlementMissing', message);
    this.name = 'EntitlementMissingError';
  }
}

/** Private Cloud Compute's per-person quota is used up until `resetDate`. */
export class QuotaReachedError extends FoundationModelsError {
  constructor(message: string, resetDate: Date | null) {
    super('quotaReached', message, resetDate);
    this.name = 'QuotaReachedError';
  }
}

/** Throttled by the framework; back off until `resetDate` (may be null). */
export class RateLimitedError extends FoundationModelsError {
  constructor(message: string, resetDate: Date | null) {
    super('rateLimited', message, resetDate);
    this.name = 'RateLimitedError';
  }
}

/** The prompt plus the answer did not fit the model's context window. */
export class ContextSizeExceededError extends FoundationModelsError {
  constructor(message: string) {
    super('contextSizeExceeded', message);
    this.name = 'ContextSizeExceededError';
  }
}

/** Apple's safety classifier blocked the prompt or the answer, or the model itself declined. */
export class ContentBlockedError extends FoundationModelsError {
  constructor(code: 'guardrailViolation' | 'refusal', message: string) {
    super(code, message);
    this.name = 'ContentBlockedError';
  }
}

/** A schema this module cannot express; a programmer error, never retried. */
export class InvalidSchemaError extends FoundationModelsError {
  constructor(message: string) {
    super('invalidSchema', message);
    this.name = 'InvalidSchemaError';
  }
}

function parseResetDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The typed error for a native failure record. Unknown codes still become a FoundationModelsError. */
export function errorFromFailure(failure: NativeFailure): FoundationModelsError {
  const resetDate = parseResetDate(failure.resetDate);
  switch (failure.code) {
    case 'entitlementMissing':
      return new EntitlementMissingError(failure.message);
    case 'quotaReached':
      return new QuotaReachedError(failure.message, resetDate);
    case 'rateLimited':
      return new RateLimitedError(failure.message, resetDate);
    case 'contextSizeExceeded':
      return new ContextSizeExceededError(failure.message);
    case 'guardrailViolation':
    case 'refusal':
      return new ContentBlockedError(failure.code, failure.message);
    case 'invalidSchema':
      return new InvalidSchemaError(failure.message);
    default:
      return new FoundationModelsError(failure.code, failure.message, resetDate);
  }
}
