import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativeFoundationModels } from './types';

const mockNative: NativeFoundationModels = {
  availability: vi.fn(),
  quotaUsage: vi.fn(),
  respond: vi.fn(),
};

vi.mock('expo', () => ({ requireNativeModule: vi.fn(() => mockNative) }));

const api = await import('./index');

beforeEach(() => {
  vi.mocked(mockNative.respond).mockReset();
  vi.mocked(mockNative.availability).mockReset();
  vi.mocked(mockNative.quotaUsage).mockReset();
});

describe('availability and quota', () => {
  it('pass through', async () => {
    vi.mocked(mockNative.availability).mockResolvedValue({ status: 'unavailable', reason: 'entitlementMissing' });
    vi.mocked(mockNative.quotaUsage).mockResolvedValue({ status: 'belowLimit', approachingLimit: false, resetDate: null });
    expect(await api.availability('privateCloudCompute')).toEqual({ status: 'unavailable', reason: 'entitlementMissing' });
    expect(mockNative.availability).toHaveBeenCalledWith('privateCloudCompute');
    expect(await api.quotaUsage()).toEqual({ status: 'belowLimit', approachingLimit: false, resetDate: null });
  });
});

describe('respond', () => {
  it('sends the schema as JSON text and parses the answer', async () => {
    vi.mocked(mockNative.respond).mockResolvedValue({
      ok: true,
      content: '{"mentions":[{"label":"the gym guy"}]}',
      inputTokens: 120,
      outputTokens: 30,
      seconds: 1.5,
    });
    const schema = { type: 'object', properties: { mentions: { type: 'array', items: { type: 'string' } } } };
    const result = await api.respond<{ mentions: { label: string }[] }>({ target: 'onDevice', prompt: 'WEEK', schema });
    expect(mockNative.respond).toHaveBeenCalledWith({ target: 'onDevice', prompt: 'WEEK', schema: JSON.stringify(schema) });
    expect(result.json?.mentions[0].label).toBe('the gym guy');
    expect(result.inputTokens).toBe(120);
  });

  it('returns plain text without a json field when there is no schema', async () => {
    vi.mocked(mockNative.respond).mockResolvedValue({ ok: true, content: 'A warm recap.', inputTokens: 1, outputTokens: 2, seconds: 0.1 });
    const result = await api.respond({ target: 'privateCloudCompute', prompt: 'ROSTER', maximumResponseTokens: 600 });
    expect(result).toEqual({ content: 'A warm recap.', inputTokens: 1, outputTokens: 2, seconds: 0.1 });
    expect(mockNative.respond).toHaveBeenCalledWith({ target: 'privateCloudCompute', prompt: 'ROSTER', maximumResponseTokens: 600 });
  });

  it('throws the typed error for a native failure', async () => {
    vi.mocked(mockNative.respond).mockResolvedValue({ ok: false, code: 'rateLimited', message: 'r', resetDate: '2026-11-03T08:00:00Z' });
    await expect(api.respond({ target: 'onDevice', prompt: 'x' })).rejects.toMatchObject({
      name: 'RateLimitedError',
      code: 'rateLimited',
      resetDate: new Date('2026-11-03T08:00:00Z'),
    });
  });

  it('throws invalidOutput when a schema answer is not JSON', async () => {
    vi.mocked(mockNative.respond).mockResolvedValue({ ok: true, content: 'not json', inputTokens: 1, outputTokens: 1, seconds: 0.1 });
    await expect(api.respond({ target: 'onDevice', prompt: 'x', schema: { type: 'object' } })).rejects.toMatchObject({ code: 'invalidOutput' });
  });
});
