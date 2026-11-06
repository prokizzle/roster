import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Pressable, Text } from 'react-native';
import { describe, expect, it, vi } from 'vitest';
import type { Availability } from '../../modules/foundation-models/src/types';
import { DISCLOSURE, READY, SAMPLE, WELCOME } from '../onboarding/copy';
import { hasSeenOnboarding, markOnboardingSeen } from '../onboarding/prefs';
import { memoryPrefs } from '../onboarding/memory-prefs';
import type { SharedStore } from '../store/shared-store';
import { Root, type RootDeps, type ShellActions } from './Root';

const available = async (): Promise<Availability> => ({ status: 'available' });

function setup(over: Partial<RootDeps> = {}) {
  const store: SharedStore = { open: vi.fn(), wipe: vi.fn(async () => undefined) };
  const deps: RootDeps = { prefs: memoryPrefs(), probe: available, store, openSettings: vi.fn(), ...over };
  let actions: ShellActions | undefined;
  const renderShell = (a: ShellActions) => {
    actions = a;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Shell sample" onPress={a.openSample}>
        <Text>Tabs</Text>
      </Pressable>
    );
  };
  render(<Root deps={deps} renderShell={renderShell} />);
  return { deps, store, actions: () => actions };
}

describe('Root', () => {
  it('runs onboarding on first launch and remembers it', async () => {
    const { deps } = setup();
    fireEvent.click(await screen.findByRole('button', { name: WELCOME.next }));
    fireEvent.click(screen.getByRole('button', { name: DISCLOSURE.done }));
    fireEvent.click(await screen.findByRole('button', { name: READY.firstNote }));
    expect(screen.getByText('Tabs')).toBeInTheDocument();
    await waitFor(async () => expect(await hasSeenOnboarding(deps.prefs)).toBe(true));
  });

  it('opens straight to the tabs once onboarding was seen', async () => {
    const prefs = memoryPrefs();
    await markOnboardingSeen(prefs);
    const { actions } = setup({ prefs });
    expect(await screen.findByText('Tabs')).toBeInTheDocument();
    await waitFor(() => expect(actions()?.model).toBe('available'));
  });

  it('shows onboarding when the prefs file cannot be read', async () => {
    const prefs = { ...memoryPrefs(), getItemAsync: async () => Promise.reject(new Error('io')) };
    setup({ prefs });
    expect(await screen.findByRole('heading', { name: WELCOME.title })).toBeInTheDocument();
  });

  it('lays the sample week over the tabs and closes it', async () => {
    const prefs = memoryPrefs();
    await markOnboardingSeen(prefs);
    setup({ prefs });
    fireEvent.click(await screen.findByRole('button', { name: 'Shell sample' }));
    expect(screen.getByText(SAMPLE.banner)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: SAMPLE.close }));
    expect(screen.queryByText(SAMPLE.banner)).toBeNull();
  });

  it('"Delete everything" wipes the store, clears the flag and starts over', async () => {
    const prefs = memoryPrefs();
    await markOnboardingSeen(prefs);
    const { store, actions } = setup({ prefs });
    await screen.findByText('Tabs');
    await act(async () => actions()?.deleteEverything());
    expect(store.wipe).toHaveBeenCalled();
    expect(await hasSeenOnboarding(prefs)).toBe(false);
    expect(screen.getByRole('heading', { name: WELCOME.title })).toBeInTheDocument();
  });

  it('leaves the tabs after a successful wipe even when the flag will not clear', async () => {
    const prefs = memoryPrefs();
    await markOnboardingSeen(prefs);
    const failing = { ...prefs, removeItemAsync: async () => Promise.reject(new Error('io')) };
    const { actions } = setup({ prefs: failing });
    await screen.findByText('Tabs');
    await act(async () => actions()?.deleteEverything());
    expect(screen.queryByText('Tabs')).toBeNull();
    expect(screen.getByRole('heading', { name: WELCOME.title })).toBeInTheDocument();
  });

  it('keeps the tabs when the wipe itself fails, so Settings can say so', async () => {
    const prefs = memoryPrefs();
    await markOnboardingSeen(prefs);
    const store = { open: vi.fn(), wipe: vi.fn(async () => Promise.reject(new Error('busy'))) };
    const { actions } = setup({ prefs, store });
    await screen.findByText('Tabs');
    await act(async () => expect(actions()?.deleteEverything()).rejects.toThrow('busy'));
    expect(screen.getByText('Tabs')).toBeInTheDocument();
  });
});
