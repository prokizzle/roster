import { describe, expect, it } from 'vitest';
import { memoOpen } from './store-handle';

describe('memoOpen', () => {
  it('opens once and shares the result', async () => {
    let opens = 0;
    const open = memoOpen(async () => ++opens);
    expect(await Promise.all([open(), open()])).toEqual([1, 1]);
    expect(await open()).toBe(1);
  });

  it('forgets a rejected open so the next call tries again', async () => {
    let opens = 0;
    const open = memoOpen(async () => {
      opens += 1;
      if (opens === 1) throw new Error('disk busy');
      return 'store';
    });
    await expect(open()).rejects.toThrow('disk busy');
    expect(await open()).toBe('store');
    expect(opens).toBe(2);
  });
});
