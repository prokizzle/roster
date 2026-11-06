import { fireEvent, render, screen } from '@testing-library/react';
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EpisodesEntitlementState } from '../purchases/useEpisodesEntitlement';

const entitlement = vi.hoisted(() => ({ state: { status: 'loading', entitled: false } as EpisodesEntitlementState }));
const useEntitlement = vi.hoisted(() => vi.fn());
vi.mock('../purchases/useEpisodesEntitlement', () => ({ useEpisodesEntitlement: (configured: boolean) => useEntitlement(configured) ?? entitlement.state }));
vi.mock('../episode/EpisodeScreen', () => ({ EpisodeScreen: () => <Text>the episode</Text>, EpisodeUnavailable: () => <Text>needs Apple Intelligence</Text> }));

const paywall = vi.hoisted(() => ({ offerings: { status: 'error' as const }, selected: 'annual' as const, busy: 'idle' as const, notice: null, select: vi.fn(), purchase: vi.fn(), restore: vi.fn(), retry: vi.fn() }));
vi.mock('./usePaywall', () => ({ usePaywall: () => paywall }));

const linking = vi.hoisted(() => ({ openURL: vi.fn(() => Promise.resolve()) }));
vi.mock('react-native', async (importOriginal) => ({ ...(await importOriginal<typeof import('react-native')>()), Linking: linking }));

import { EpisodeGate } from './EpisodeGate';
import { PAYWALL_LINKS } from './links';

const gateProps = { purchasesConfigured: true, model: 'available', onOpenSample: vi.fn(), onOpenSettings: vi.fn() } as const;

describe('EpisodeGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('waits while the model check runs, whatever the entitlement says', () => {
    entitlement.state = { status: 'ready', entitled: true };
    render(<EpisodeGate {...gateProps} model="checking" />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByText('the episode')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Babe. You need the episodes.' })).toBeNull();
  });

  it('without Apple Intelligence shows that fallback at once, never the paywall or the entitlement spinner', () => {
    for (const state of [
      { status: 'ready', entitled: false } as const,
      { status: 'ready', entitled: true } as const,
      { status: 'unavailable', entitled: false } as const,
      { status: 'loading', entitled: false } as const,
    ]) {
      entitlement.state = state;
      const r = render(<EpisodeGate {...gateProps} model="unavailable" />);
      expect(screen.getByText('needs Apple Intelligence')).toBeInTheDocument();
      expect(screen.queryByRole('progressbar')).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Babe. You need the episodes.' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Restore Purchases' })).toBeNull();
      expect(screen.queryByText('the episode')).toBeNull();
      r.unmount();
    }
  });

  it('shows progress, not the paywall, until the entitlement is known', () => {
    entitlement.state = { status: 'loading', entitled: false };
    render(<EpisodeGate {...gateProps} />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Babe. You need the episodes.' })).toBeNull();
    expect(screen.queryByText('the episode')).toBeNull();
  });

  it('shows the paywall without the entitlement, and the episode with it', () => {
    entitlement.state = { status: 'ready', entitled: false };
    const locked = render(<EpisodeGate {...gateProps} />);
    expect(screen.getByRole('heading', { name: 'Babe. You need the episodes.' })).toBeInTheDocument();
    expect(screen.queryByText('the episode')).toBeNull();
    locked.unmount();
    entitlement.state = { status: 'ready', entitled: true };
    render(<EpisodeGate {...gateProps} />);
    expect(screen.getByText('the episode')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Babe. You need the episodes.' })).toBeNull();
  });

  it('stays locked, with Restore visible, when purchases are off or RevenueCat cannot be read', () => {
    for (const state of [
      { status: 'unavailable', entitled: false } as const,
      { status: 'error', entitled: false } as const,
    ]) {
      entitlement.state = state;
      const r = render(<EpisodeGate {...gateProps} purchasesConfigured={state.status !== 'unavailable'} />);
      expect(screen.getByRole('button', { name: 'Restore Purchases' })).toBeInTheDocument();
      expect(screen.queryByText('the episode')).toBeNull();
      r.unmount();
    }
  });

  it('Not now folds the paywall to a locked note that reopens it', () => {
    entitlement.state = { status: 'ready', entitled: false };
    render(<EpisodeGate {...gateProps} />);
    fireEvent.click(screen.getByRole('button', { name: "Not now. I'm in denial." }));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText(/Notes, roster and nicknames are free, because I'm generous\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Babe. You need the episodes.' }));
    expect(screen.getByRole('heading', { name: 'Babe. You need the episodes.' })).toBeInTheDocument();
  });

  describe('with free episodes (goodparts-oak6, the sideload build)', () => {
    const free = { ...gateProps, episodesFree: true, purchasesConfigured: false } as const;

    it('shows the episode with purchases off, and asks RevenueCat nothing', () => {
      entitlement.state = { status: 'unavailable', entitled: false };
      render(<EpisodeGate {...free} />);
      expect(screen.getByText('the episode')).toBeInTheDocument();
      expect(screen.queryByRole('progressbar')).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Babe. You need the episodes.' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Restore Purchases' })).toBeNull();
      expect(useEntitlement).toHaveBeenCalledWith(false);
      expect(useEntitlement).not.toHaveBeenCalledWith(true);
    });

    it('still passes purchases off to the entitlement hook when a key is configured by mistake', () => {
      entitlement.state = { status: 'ready', entitled: false };
      render(<EpisodeGate {...free} purchasesConfigured />);
      expect(screen.getByText('the episode')).toBeInTheDocument();
      expect(useEntitlement).toHaveBeenCalledWith(false);
    });

    it('keeps the Apple Intelligence fallback and the model check ahead of the episode', () => {
      entitlement.state = { status: 'unavailable', entitled: false };
      const off = render(<EpisodeGate {...free} model="unavailable" />);
      expect(screen.getByText('needs Apple Intelligence')).toBeInTheDocument();
      expect(screen.queryByText('the episode')).toBeNull();
      off.unmount();
      render(<EpisodeGate {...free} model="checking" />);
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
      expect(screen.queryByText('the episode')).toBeNull();
    });
  });

  it('opens the Terms and Privacy links', () => {
    entitlement.state = { status: 'ready', entitled: false };
    render(<EpisodeGate {...gateProps} />);
    fireEvent.click(screen.getByRole('link', { name: 'Terms of Use' }));
    fireEvent.click(screen.getByRole('link', { name: 'Privacy Policy' }));
    expect(linking.openURL).toHaveBeenNthCalledWith(1, PAYWALL_LINKS.terms);
    expect(linking.openURL).toHaveBeenNthCalledWith(2, PAYWALL_LINKS.privacy);
  });
});
