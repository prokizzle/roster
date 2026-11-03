import { describe, expect, it } from 'vitest';
import {
  ContentBlockedError,
  ContextSizeExceededError,
  EntitlementMissingError,
  errorFromFailure,
  FoundationModelsError,
  InvalidSchemaError,
  QuotaReachedError,
  RateLimitedError,
} from './errors';

describe('errorFromFailure', () => {
  it('maps the missing entitlement', () => {
    const error = errorFromFailure({ ok: false, code: 'entitlementMissing', message: 'needs the entitlement' });
    expect(error).toBeInstanceOf(EntitlementMissingError);
    expect(error).toBeInstanceOf(FoundationModelsError);
    expect(error.code).toBe('entitlementMissing');
    expect(error.resetDate).toBeNull();
  });

  it('keeps the reset date on quota and rate limits', () => {
    const quota = errorFromFailure({ ok: false, code: 'quotaReached', message: 'q', resetDate: '2026-11-03T08:00:00Z' });
    expect(quota).toBeInstanceOf(QuotaReachedError);
    expect(quota.resetDate?.toISOString()).toBe('2026-11-03T08:00:00.000Z');
    const rate = errorFromFailure({ ok: false, code: 'rateLimited', message: 'r', resetDate: null });
    expect(rate).toBeInstanceOf(RateLimitedError);
    expect(rate.resetDate).toBeNull();
  });

  it('drops an unparseable reset date instead of an Invalid Date', () => {
    const rate = errorFromFailure({ ok: false, code: 'rateLimited', message: 'r', resetDate: 'soon' });
    expect(rate.resetDate).toBeNull();
  });

  it('maps the remaining typed codes', () => {
    expect(errorFromFailure({ ok: false, code: 'contextSizeExceeded', message: 'c' })).toBeInstanceOf(ContextSizeExceededError);
    expect(errorFromFailure({ ok: false, code: 'guardrailViolation', message: 'g' })).toBeInstanceOf(ContentBlockedError);
    expect(errorFromFailure({ ok: false, code: 'refusal', message: 'g' }).code).toBe('refusal');
    expect(errorFromFailure({ ok: false, code: 'invalidSchema', message: 's' })).toBeInstanceOf(InvalidSchemaError);
  });

  it('still types a code it has no class for', () => {
    const error = errorFromFailure({ ok: false, code: 'timeout', message: 't' });
    expect(error).toBeInstanceOf(FoundationModelsError);
    expect(error.code).toBe('timeout');
    expect(error.name).toBe('FoundationModelsError');
  });
});
