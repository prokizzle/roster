import { describe, expect, it, vi } from 'vitest';
import { StoreResetError, sharedStore } from './shared-store';
import type { RosterStore } from './roster-store';

const fakeStore = (name: string) => ({ name }) as unknown as RosterStore;

describe('sharedStore', () => {
  it('opens once and shares the connection', async () => {
    const open = vi.fn(async () => fakeStore('a'));
    const handle = sharedStore(open, vi.fn());
    const [a, b] = await Promise.all([handle.open(), handle.open()]);
    expect(a).toBe(b);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens again after a rejected open', async () => {
    const open = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValueOnce(fakeStore('b'));
    const handle = sharedStore(open, vi.fn());
    await expect(handle.open()).rejects.toThrow('locked');
    await expect(handle.open()).resolves.toEqual({ name: 'b' });
  });

  it('wipes the open connection, then opens a fresh one', async () => {
    const first = fakeStore('first');
    const open = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(fakeStore('second'));
    const wipe = vi.fn(async () => undefined);
    const handle = sharedStore(open, wipe);
    await handle.open();
    await handle.wipe();
    expect(wipe).toHaveBeenCalledWith(first);
    await expect(handle.open()).resolves.toEqual({ name: 'second' });
  });

  it('still wipes the file when nothing was opened, or the open failed', async () => {
    const wipe = vi.fn(async () => undefined);
    await sharedStore(vi.fn(), wipe).wipe();
    expect(wipe).toHaveBeenLastCalledWith(undefined);
    const failing = sharedStore(vi.fn().mockRejectedValue(new Error('no')), wipe);
    await failing.open().catch(() => undefined);
    await failing.wipe();
    expect(wipe).toHaveBeenLastCalledWith(undefined);
  });

  it('refuses an open asked for during a wipe, so a queued note save never writes the fresh store', async () => {
    let finishWipe: () => void = () => undefined;
    const open = vi.fn(async () => fakeStore(`s${open.mock.calls.length}`));
    const wipe = vi.fn(() => new Promise<void>((resolve) => (finishWipe = resolve)));
    const handle = sharedStore(open, wipe);
    await handle.open();
    const wiping = handle.wipe();
    await expect(handle.open()).rejects.toBeInstanceOf(StoreResetError);
    expect(open).toHaveBeenCalledTimes(1);
    finishWipe();
    await wiping;
    await expect(handle.open()).resolves.toEqual({ name: 's2' });
  });

  it('opens again after a failed wipe, and the wipe caller sees the failure', async () => {
    const open = vi.fn(async () => fakeStore('x'));
    const handle = sharedStore(open, vi.fn().mockRejectedValueOnce(new Error('busy')));
    await expect(handle.wipe()).rejects.toThrow('busy');
    await expect(handle.open()).resolves.toEqual({ name: 'x' });
  });
});
