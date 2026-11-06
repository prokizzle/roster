import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Alert } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS } from '../onboarding/copy';
import { alertConfirmDelete } from './confirm';
import { SettingsScreen } from './SettingsScreen';

afterEach(() => vi.restoreAllMocks());

describe('SettingsScreen', () => {
  it('opens the sample week', () => {
    const onOpenSample = vi.fn();
    render(<SettingsScreen onOpenSample={onOpenSample} onDeleteEverything={vi.fn()} confirm={async () => false} />);
    fireEvent.click(screen.getByRole('button', { name: SETTINGS.sample }));
    expect(onOpenSample).toHaveBeenCalled();
  });

  it('deletes nothing when the person cancels', async () => {
    const onDeleteEverything = vi.fn(async () => undefined);
    render(<SettingsScreen onOpenSample={vi.fn()} onDeleteEverything={onDeleteEverything} confirm={async () => false} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: SETTINGS.deleteAll })));
    expect(onDeleteEverything).not.toHaveBeenCalled();
  });

  it('deletes everything after the confirm, and says so when it fails', async () => {
    const onDeleteEverything = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValueOnce(undefined);
    render(<SettingsScreen onOpenSample={vi.fn()} onDeleteEverything={onDeleteEverything} confirm={async () => true} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: SETTINGS.deleteAll })));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(SETTINGS.deleteFailed));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: SETTINGS.deleteAll })));
    expect(onDeleteEverything).toHaveBeenCalledTimes(2);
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
