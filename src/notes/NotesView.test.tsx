import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NOTE_MISSING_MESSAGE, type Note } from '../store/notes';
import { NotesView, type NotesViewProps } from './NotesView';
import type { WeekNotesState } from './useWeekNotes';

const note = (id: string, writtenOn: string, text: string): Note => ({ id, weekId: 'w', writtenOn, text, createdAt: '', updatedAt: '' });
const readyState = (notes: Note[]): WeekNotesState => ({ status: 'ready', weekStartsOn: '2026-11-02', weekId: 'w', notes });

function setup(state: WeekNotesState, overrides: Partial<NotesViewProps> = {}) {
  const props: NotesViewProps = {
    state,
    onAdd: vi.fn(async () => null),
    onUpdate: vi.fn(async () => null),
    onRemove: vi.fn(async () => null),
    onRetry: vi.fn(),
    ...overrides,
  };
  render(<NotesView {...props} />);
  return props;
}

const input = () => screen.getByRole('textbox') as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(input(), { target: { value: text } });
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

describe('NotesView (goodparts-4h8f)', () => {
  it('shows a spinner while loading, and a retry when the notes did not open', () => {
    setup({ status: 'loading' });
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('retries when the notes did not open', () => {
    const props = setup({ status: 'failed' });
    expect(screen.getByText("Your notes wouldn't open. Rude.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(props.onRetry).toHaveBeenCalled();
  });

  it('shows the week, an empty state, and a Save that waits for text', async () => {
    const props = setup(readyState([]));
    expect(screen.getByText('This week')).toBeInTheDocument();
    expect(screen.getByText('2–8 Nov')).toBeInTheDocument();
    expect(screen.getByText("No notes yet this week. I'm waiting.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save note' })).toHaveAttribute('aria-disabled', 'true');
    type('  ');
    await press('Save note');
    expect(props.onAdd).not.toHaveBeenCalled();
  });

  it('saves a new note and clears the box', async () => {
    const props = setup(readyState([]));
    type('Gym, then a walk.');
    await press('Save note');
    expect(props.onAdd).toHaveBeenCalledWith('Gym, then a walk.');
    expect(input().value).toBe('');
  });

  it('keeps the draft and shows the message when a save fails', async () => {
    setup(readyState([]), { onAdd: vi.fn(async () => "That didn't save. Try again, babe.") });
    type('Gym.');
    await press('Save note');
    expect(screen.getByRole('alert')).toHaveTextContent("That didn't save. Try again, babe.");
    expect(input().value).toBe('Gym.');
  });

  it('lists notes with their day, and edits one in the box', async () => {
    const props = setup(readyState([note('a', '2026-11-03', 'Coffee with Spotter.')]));
    expect(screen.getByText('Tue 3 Nov')).toBeInTheDocument();
    expect(screen.getByText('Coffee with Spotter.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(input().value).toBe('Coffee with Spotter.');
    type('Coffee, and he paid.');
    await press('Save changes');
    expect(props.onUpdate).toHaveBeenCalledWith('a', 'Coffee, and he paid.');
    expect(screen.getByRole('button', { name: 'Save note' })).toBeInTheDocument();
  });

  it('cancels an edit without saving', () => {
    const props = setup(readyState([note('a', '2026-11-03', 'Coffee.')]));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(input().value).toBe('');
    expect(props.onUpdate).not.toHaveBeenCalled();
  });

  it('asks before deleting, and keeps the note on Keep', async () => {
    const props = setup(readyState([note('a', '2026-11-03', 'Coffee.')]));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete this note? Gone for good.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByText('Delete this note? Gone for good.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await press('Delete');
    expect(props.onRemove).toHaveBeenCalledWith('a');
  });

  it('leaves edit mode when the note being edited is deleted', async () => {
    setup(readyState([note('a', '2026-11-03', 'Coffee.')]));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await press('Delete');
    expect(input().value).toBe('');
    expect(screen.getByRole('button', { name: 'Save note' })).toBeInTheDocument();
  });

  it('locks the box and every row action while a save is in flight', async () => {
    let finish: (value: string | null) => void = () => {};
    setup(readyState([note('a', '2026-11-03', 'Coffee.')]), {
      onAdd: vi.fn(() => new Promise<string | null>((resolve) => { finish = resolve; })),
    });
    type('Gym.');
    await press('Save note');
    expect(input()).toHaveAttribute('readonly');
    for (const name of ['Save note', 'Edit', 'Delete']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
    }
    await act(async () => finish(null));
    expect(input()).not.toHaveAttribute('readonly');
    expect(input().value).toBe('');
    expect(screen.getByRole('button', { name: 'Edit' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('turns an edit of a deleted note into a new note, keeping the text', async () => {
    const props = setup(readyState([note('a', '2026-11-03', 'Coffee.')]), { onUpdate: vi.fn(async () => NOTE_MISSING_MESSAGE) });
    await press('Edit');
    type('Coffee, and he paid.');
    await press('Save changes');
    expect(screen.getByRole('alert')).toHaveTextContent(NOTE_MISSING_MESSAGE);
    expect(screen.getByRole('textbox', { name: 'New note' })).toHaveValue('Coffee, and he paid.');
    await press('Save note');
    expect(props.onAdd).toHaveBeenCalledWith('Coffee, and he paid.');
  });

  it('unlocks and keeps the draft when a save throws instead of returning a message', async () => {
    setup(readyState([]), { onAdd: vi.fn(async () => Promise.reject(new Error('boom'))) });
    type('Gym.');
    await press('Save note');
    expect(input()).not.toHaveAttribute('readonly');
    expect(input().value).toBe('Gym.');
    expect(screen.getByRole('alert')).toHaveTextContent("That didn't save. Try again, babe.");
  });
});
