import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { describe, expect, it, vi } from 'vitest';
import { AppShell, type TabScreens } from './AppShell';
import { PlaceholderScreen } from './PlaceholderScreen';

function Counter({ name, onMount }: { name: string; onMount?: () => void }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    onMount?.();
  }, [onMount]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name} +1`} onPress={() => setCount((c) => c + 1)}>
      <Text>{`${name} ${count}`}</Text>
    </Pressable>
  );
}

function screensWith(onEpisodeMount = vi.fn()): TabScreens {
  return {
    notes: () => <Counter name="notes" />,
    roster: () => <Counter name="roster" />,
    episode: () => <Counter name="episode" onMount={onEpisodeMount} />,
    settings: () => <Counter name="settings" />,
  };
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('AppShell', () => {
  it('opens on Notes with all four tabs and only Notes selected', () => {
    render(<AppShell screens={screensWith()} />);
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label'))).toEqual(['Notes', 'Roster', 'Episode', 'Settings']);
    expect(tab('Notes')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Episode')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('notes 0')).toBeVisible();
  });

  it('does not mount a screen until its tab is opened', () => {
    const onEpisodeMount = vi.fn();
    render(<AppShell screens={screensWith(onEpisodeMount)} />);
    expect(screen.queryByText('episode 0')).toBeNull();
    expect(onEpisodeMount).not.toHaveBeenCalled();
    fireEvent.click(tab('Episode'));
    expect(screen.getByText('episode 0')).toBeVisible();
    expect(onEpisodeMount).toHaveBeenCalledTimes(1);
  });

  it('switches the visible section and the selected tab', () => {
    render(<AppShell screens={screensWith()} />);
    fireEvent.click(tab('Settings'));
    expect(tab('Settings')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Notes')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('settings 0')).toBeVisible();
    expect(screen.getByText('notes 0')).not.toBeVisible();
  });

  it('keeps a visited screen mounted, with its state, and does not remount it on return', () => {
    const onEpisodeMount = vi.fn();
    render(<AppShell screens={screensWith(onEpisodeMount)} />);
    fireEvent.click(screen.getByRole('button', { name: 'notes +1' }));
    fireEvent.click(tab('Episode'));
    fireEvent.click(tab('Roster'));
    fireEvent.click(tab('Notes'));
    expect(screen.getByText('notes 1')).toBeVisible();
    fireEvent.click(tab('Episode'));
    expect(onEpisodeMount).toHaveBeenCalledTimes(1);
  });

  it('hides inactive panels from assistive technology', () => {
    render(<AppShell screens={screensWith()} />);
    fireEvent.click(tab('Roster'));
    expect(screen.getByTestId('tab-panel-notes')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('tab-panel-roster')).not.toHaveAttribute('aria-hidden', 'true');
  });

  it('can open on another tab', () => {
    render(<AppShell screens={screensWith()} initialTab="episode" />);
    expect(tab('Episode')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('episode 0')).toBeVisible();
  });
});

describe('PlaceholderScreen', () => {
  it('names the section and says it is not built yet', () => {
    render(<PlaceholderScreen title="Roster" />);
    expect(screen.getByRole('heading', { name: 'Roster' })).toBeInTheDocument();
    expect(screen.getByText('Not built yet. Patience, babe.')).toBeInTheDocument();
  });
});
