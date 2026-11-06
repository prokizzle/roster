import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Alert } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAYWALL_COPY, SETTINGS, versionLine } from '../copy';
import { alertConfirmDelete } from './confirm';
import { SettingsScreen } from './SettingsScreen';

const purchases = vi.hoisted(() => ({ restorePurchases: vi.fn() }));
vi.mock('react-native-purchases', () => ({ default: purchases }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));

afterEach(() => {
  vi.restoreAllMocks();
  purchases.restorePurchases.mockReset();
});

describe('SettingsScreen', () => {
  it('opens the sample week', () => {
    const onOpenSample = vi.fn();
    render(<SettingsScreen purchasesConfigured={false} onOpenSample={onOpenSample} onDeleteEverything={vi.fn()} confirm={async () => false} />);
    fireEvent.click(screen.getByRole('button', { name: SETTINGS.sample }));
    expect(onOpenSample).toHaveBeenCalled();
  });

  it('deletes nothing when the person cancels', async () => {
    const onDeleteEverything = vi.fn(async () => undefined);
    render(<SettingsScreen purchasesConfigured={false} onOpenSample={vi.fn()} onDeleteEverything={onDeleteEverything} confirm={async () => false} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: SETTINGS.deleteAll })));
    expect(onDeleteEverything).not.toHaveBeenCalled();
  });

  it('deletes everything after the confirm, and says so when it fails', async () => {
    const onDeleteEverything = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValueOnce(undefined);
    render(<SettingsScreen purchasesConfigured={false} onOpenSample={vi.fn()} onDeleteEverything={onDeleteEverything} confirm={async () => true} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: SETTINGS.deleteAll })));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(SETTINGS.deleteFailed));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: SETTINGS.deleteAll })));
    expect(onDeleteEverything).toHaveBeenCalledTimes(2);
  });
});

describe('SettingsScreen (goodparts-5uod)', () => {
  const entitled = { entitlements: { active: { episodes: { isActive: true } } } };

  it('opens the privacy and support pages', () => {
    const openUrl = vi.fn();
    render(<SettingsScreen purchasesConfigured={false} onOpenSample={vi.fn()} onDeleteEverything={vi.fn()} openUrl={openUrl} />);
    fireEvent.click(screen.getByRole('button', { name: SETTINGS.privacy }));
    fireEvent.click(screen.getByRole('button', { name: SETTINGS.support }));
    expect(openUrl.mock.calls).toEqual([['https://feelingmindful.com/apps/roster/privacy'], ['https://feelingmindful.com/apps/roster/support']]);
  });

  it('scrolls, so every row stays reachable at larger text sizes', () => {
    const { container } = render(<SettingsScreen purchasesConfigured={false} onOpenSample={vi.fn()} onDeleteEverything={vi.fn()} />);
    const deleteButton = screen.getByRole('button', { name: SETTINGS.deleteAll });
    const scroller = [...container.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto' || getComputedStyle(d).overflowY === 'scroll');
    expect(scroller?.contains(deleteButton)).toBe(true);
  });

  it('shows the app version', () => {
    render(<SettingsScreen purchasesConfigured={false} onOpenSample={vi.fn()} onDeleteEverything={vi.fn()} />);
    expect(screen.getByText(versionLine('1.0.0'))).toBeTruthy();
  });

  it('hides Restore Purchases when episodes are free (goodparts-oak6, the sideload build)', () => {
    render(<SettingsScreen episodesFree purchasesConfigured={false} onOpenSample={vi.fn()} onDeleteEverything={vi.fn()} />);
    expect(screen.queryByRole('button', { name: PAYWALL_COPY.restore })).toBeNull();
    expect(screen.getByRole('button', { name: SETTINGS.deleteAll })).toBeInTheDocument();
    expect(purchases.restorePurchases).not.toHaveBeenCalled();
  });

  it('restores purchases with the paywall\'s flow and says what it found', async () => {
    const spy = purchases.restorePurchases.mockResolvedValueOnce(entitled).mockResolvedValueOnce({ entitlements: { active: {} } }).mockRejectedValueOnce(new Error('offline'));
    render(<SettingsScreen purchasesConfigured onOpenSample={vi.fn()} onDeleteEverything={vi.fn()} />);
    for (const text of [PAYWALL_COPY.restored, PAYWALL_COPY.nothingToRestore, PAYWALL_COPY.restoreFailed]) {
      await act(async () => fireEvent.click(screen.getByRole('button', { name: PAYWALL_COPY.restore })));
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
    }
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('asks nothing of an unconfigured SDK, and says the store did not answer', async () => {
    const spy = purchases.restorePurchases;
    render(<SettingsScreen purchasesConfigured={false} onOpenSample={vi.fn()} onDeleteEverything={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: PAYWALL_COPY.restore })));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(PAYWALL_COPY.restoreFailed));
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('alertConfirmDelete', () => {
  type Button = { text: string; style: string; onPress(): void };
  const capture = () => {
    let buttons: Button[] = [];
    let options: { onDismiss?: () => void } = {};
    const spy = vi.spyOn(Alert, 'alert').mockImplementation((_t, _m, b, o) => {
      buttons = b as Button[];
      options = o as typeof options;
    });
    return { spy, press: (text: string) => buttons.find((x) => x.text === text)?.onPress(), dismiss: () => options.onDismiss?.(), buttons: () => buttons };
  };

  it('asks with the approved strings and a destructive Delete', async () => {
    const a = capture();
    const answer = alertConfirmDelete();
    expect(a.spy).toHaveBeenCalledWith(SETTINGS.confirmTitle, SETTINGS.confirmBody, expect.any(Array), expect.any(Object));
    expect(a.buttons().find((b) => b.text === SETTINGS.confirmDelete)?.style).toBe('destructive');
    a.press(SETTINGS.confirmDelete);
    await expect(answer).resolves.toBe(true);
  });

  it('answers false on Cancel or dismiss', async () => {
    const a = capture();
    const cancelled = alertConfirmDelete();
    a.press(SETTINGS.confirmCancel);
    await expect(cancelled).resolves.toBe(false);
    const dismissed = alertConfirmDelete();
    a.dismiss();
    await expect(dismissed).resolves.toBe(false);
  });
});
