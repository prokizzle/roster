import { describe, expect, it, vi } from 'vitest';
import { recordingRespond } from './test/recording-respond';
import type { Availability, QuotaUsage, RespondResult } from '../../modules/foundation-models/src/types';
import { choosePath, PCC_DEADLINE_MS, writeWithFallback } from './path';

const available: Availability = { status: 'available' };
const belowLimit: QuotaUsage = { status: 'belowLimit', approachingLimit: false, resetDate: null };

describe('choosePath', () => {
  it('picks Private Cloud Compute only when it is available and below quota', async () => {
    expect(await choosePath({ availability: async () => available, quotaUsage: async () => belowLimit })).toBe('privateCloudCompute');
    expect(await choosePath({ availability: async () => ({ status: 'unavailable', reason: 'entitlementMissing' }), quotaUsage: async () => belowLimit })).toBe('onDevice');
    expect(await choosePath({ availability: async () => available, quotaUsage: async () => ({ status: 'limitReached', resetDate: null }) })).toBe('onDevice');
    expect(await choosePath({ availability: async () => available, quotaUsage: async () => ({ status: 'entitlementMissing' }) })).toBe('onDevice');
  });

  it('never throws: a failing probe means on device', async () => {
    expect(await choosePath({ availability: async () => { throw new Error('native gone'); }, quotaUsage: async () => belowLimit })).toBe('onDevice');
  });
});

const ok = (content: string): RespondResult => ({ content, inputTokens: 1, outputTokens: 1, seconds: 0.1 });

describe('writeWithFallback', () => {
  const request = { prompt: 'p', instructions: 'i' };

  it('uses PCC when chosen and reports it', async () => {
    const { respond, calls } = recordingRespond(async (req) => ok(req.target));
    const out = await writeWithFallback(request, { respond, choosePath: async () => 'privateCloudCompute' });
    expect(out).toMatchObject({ path: 'privateCloudCompute', fellBack: null });
    expect(out.result.content).toBe('privateCloudCompute');
    expect(calls).toHaveLength(1);
  });

  it('falls back to the device when PCC rejects, and says why', async () => {
    const { respond, calls } = recordingRespond(async (req) => {
      if (req.target === 'privateCloudCompute') throw new Error('quota');
      return ok('device');
    });
    const out = await writeWithFallback(request, { respond, choosePath: async () => 'privateCloudCompute' });
    expect(out).toMatchObject({ path: 'onDevice', fellBack: 'quota' });
    expect(calls.map((c) => c.target)).toEqual(['privateCloudCompute', 'onDevice']);
  });

  it('does not wait on a PCC call past the deadline', async () => {
    vi.useFakeTimers();
    try {
      const { respond } = recordingRespond((req) => (req.target === 'privateCloudCompute' ? new Promise<RespondResult>(() => {}) : Promise.resolve(ok('device'))));
      const pending = writeWithFallback(request, { respond, choosePath: async () => 'privateCloudCompute' });
      await vi.advanceTimersByTimeAsync(PCC_DEADLINE_MS + 1);
      const out = await pending;
      expect(out.path).toBe('onDevice');
      expect(out.fellBack).toMatch(/deadline/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes straight to the device when that is the chosen path, and surfaces its failure', async () => {
    const progress: string[] = [];
    const { respond, calls } = recordingRespond(async () => ok('device'));
    const out = await writeWithFallback(request, { respond, choosePath: async () => 'onDevice', onProgress: (p) => progress.push(p) });
    expect(out.path).toBe('onDevice');
    expect(calls).toHaveLength(1);
    expect(progress).toEqual(['choosingPath', 'writing:onDevice']);
    await expect(writeWithFallback(request, { respond: async () => { throw new Error('model gone'); }, choosePath: async () => 'onDevice' })).rejects.toThrow('model gone');
  });
});
