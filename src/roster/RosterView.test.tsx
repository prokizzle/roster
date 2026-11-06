import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StoredPerson } from '../store/roster-store';
import { ROSTER } from '../copy';
import { RosterView, type RosterViewProps } from './RosterView';
import type { RosterState } from './useRoster';

const person = (id: string, over: Partial<StoredPerson> = {}): StoredPerson => ({
  id,
  knownAs: `Zorvath the ${id}`,
  kind: 'roster',
  nickname: `nick ${id}`,
  firstName: 'Zorvath',
  traits: [],
  aliases: [`Zorvath alias ${id}`],
  pickedAt: null,
  archivedAt: null,
  ...over,
});

const ready = (people: StoredPerson[]): RosterState => ({ status: 'ready', people });

function setup(state: RosterState, overrides: Partial<RosterViewProps> = {}) {
  const props: RosterViewProps = {
    state,
    lastChange: null,
    onRename: vi.fn(async () => null),
    onPick: vi.fn(async () => null),
    onUnpick: vi.fn(async () => null),
    onUndo: vi.fn(async () => null),
    loadHistory: vi.fn(async () => [{ mentionId: 'm1', weekStartsOn: '2026-11-02', relationship: 'date', context: 'Tacos after the gym.' }]),
    onRetry: vi.fn(),
    ...overrides,
  };
  const view = render(<RosterView {...props} />);
  return { props, ...view };
}

const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

describe('RosterView (goodparts-xc4g)', () => {
  it('lists people by nickname in their sections, never by first name, label or alias', () => {
    setup(
      ready([
        person('a', { pickedAt: 't' }),
        person('b', { archivedAt: 't' }),
        person('c'),
        person('mom', { kind: 'family', nickname: null }),
      ]),
    );
    for (const title of Object.values(ROSTER.sections)) expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'nick a' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ROSTER.unnamed })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Zorvath/);
  });

  it('shows no streak, count or score anywhere', async () => {
    setup(ready([person('a'), person('b')]));
    expect(document.body.textContent).not.toMatch(/\d|streak|score/i);
    await press('nick a');
    await screen.findByText('Tacos after the gym.');
    expect(document.body.textContent?.replace('Week of 2 November', '')).not.toMatch(/\d|streak|score/i);
  });

  it('opens a person with their history, newest first, and goes back', async () => {
    const { props } = setup(ready([person('a', { traits: ['calm', 'tall'] })]));
    await press('nick a');
    expect(screen.getByRole('heading', { name: 'nick a', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('calm, tall')).toBeInTheDocument();
    expect(await screen.findByText('Tacos after the gym.')).toBeInTheDocument();
    expect(screen.getByText('Week of 2 November')).toBeInTheDocument();
    expect(props.loadHistory).toHaveBeenCalledWith('a');
    expect(document.body.textContent).not.toMatch(/Zorvath/);
    await press(ROSTER.back);
    expect(screen.getByRole('heading', { name: ROSTER.title })).toBeInTheDocument();
  });

  it('shows stored first names in receipts and traits as nicknames, or "someone"', async () => {
    const people = [
      person('a', { knownAs: 'Zorvath the climber', aliases: [], firstName: 'Zorvath', traits: ['friends with Quelby'] }),
      person('b', { knownAs: 'Quelby the nurse', aliases: [], firstName: 'Quelby', nickname: 'the nurse' }),
      person('c', { knownAs: 'Brindle', aliases: [], firstName: 'Brindle', nickname: null }),
    ];
    setup(ready(people), {
      loadHistory: vi.fn(async () => [{ mentionId: 'm1', weekStartsOn: '2026-11-02', relationship: '', context: 'Zorvath met Quelby and Brindle.' }]),
    });
    await press('nick a');
    expect(await screen.findByText('nick a met the nurse and someone.')).toBeInTheDocument();
    expect(screen.getByText('friends with the nurse')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Zorvath|Quelby|Brindle/);
  });

  it('reloads the receipts when a refreshed person arrives (after a re-extraction)', async () => {
    const loadHistory = vi.fn(async () => []);
    const { props, rerender } = setup(ready([person('a')]), { loadHistory });
    await press('nick a');
    await waitFor(() => expect(loadHistory).toHaveBeenCalledTimes(1));
    rerender(<RosterView {...props} loadHistory={loadHistory} state={ready([person('a')])} />);
    await waitFor(() => expect(loadHistory).toHaveBeenCalledTimes(2));
  });

  it('a failed undo shows why and keeps Undo to try again', async () => {
    const onUndo = vi.fn(async () => ROSTER.saveFailed);
    setup(ready([person('a', { pickedAt: 't' })]), { lastChange: { kind: 'pick', previousPickId: null }, onUndo });
    await press(ROSTER.undo);
    expect(screen.getByRole('alert')).toHaveTextContent(ROSTER.saveFailed);
    expect(screen.getByRole('button', { name: ROSTER.undo })).toBeInTheDocument();
  });

  it('says so when a person has no history, or it will not load', async () => {
    setup(ready([person('a'), person('b')]), { loadHistory: vi.fn(async (id: string) => (id === 'a' ? [] : null)) });
    await press('nick a');
    expect(await screen.findByText(ROSTER.noHistory)).toBeInTheDocument();
    await press(ROSTER.back);
    await press('nick b');
    expect(await screen.findByText(ROSTER.loadFailed)).toBeInTheDocument();
  });

  it('renames from the detail; a refused nickname keeps the draft and shows why', async () => {
    const onRename = vi.fn(async (_p: StoredPerson, nickname: string) => (nickname === 'Dr Zorvath' ? ROSTER.nicknameRealName : null));
    setup(ready([person('a')]), { onRename });
    await press('nick a');
    await press(ROSTER.rename);
    const input = screen.getByRole('textbox', { name: ROSTER.nicknameLabel }) as HTMLInputElement;
    expect(input.value).toBe('nick a');
    fireEvent.change(input, { target: { value: 'Dr Zorvath' } });
    await press(ROSTER.save);
    expect(screen.getByRole('alert')).toHaveTextContent(ROSTER.nicknameRealName);
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Dr Zorvath');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'the spotter' } });
    await press(ROSTER.save);
    expect(onRename).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'a' }), 'the spotter');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a rename that throws shows the generic failure', async () => {
    setup(ready([person('a')]), { onRename: vi.fn(async () => Promise.reject(new Error('boom'))) });
    await press('nick a');
    await press(ROSTER.rename);
    await press(ROSTER.save);
    expect(screen.getByRole('alert')).toHaveTextContent(ROSTER.saveFailed);
  });

  it('a rename on a removed person keeps personMissing visible on the list after the reload (goodparts-4sff)', async () => {
    const { props, rerender } = setup(ready([person('a'), person('b')]), { onRename: vi.fn(async () => ROSTER.personMissing) });
    await press('nick a');
    await press(ROSTER.rename);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'the spotter' } });
    await press(ROSTER.save);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(ROSTER.personMissing);
    rerender(<RosterView {...props} state={ready([person('b')])} />);
    expect(screen.getByRole('button', { name: 'nick b' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(ROSTER.personMissing);
  });

  it('cancel leaves the nickname as it was', async () => {
    const { props } = setup(ready([person('a')]));
    await press('nick a');
    await press(ROSTER.rename);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'other' } });
    await press(ROSTER.cancel);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(props.onRename).not.toHaveBeenCalled();
  });

  it('offers Pick to a roster person, Undo pick to the pick, and neither to family', async () => {
    const { props } = setup(ready([person('a'), person('b', { pickedAt: 't' }), person('mom', { kind: 'family', nickname: 'mom' })]));
    await press('nick a');
    await press(ROSTER.pick);
    expect(props.onPick).toHaveBeenCalledWith('a');
    await press(ROSTER.back);
    await press('nick b');
    await press(ROSTER.unpick);
    expect(props.onUnpick).toHaveBeenCalled();
    await press(ROSTER.back);
    await press('mom');
    expect(screen.queryByRole('button', { name: ROSTER.pick })).toBeNull();
    expect(screen.queryByRole('button', { name: ROSTER.unpick })).toBeNull();
  });

  it('after a change, the bar offers Undo', async () => {
    const { props } = setup(ready([person('a', { pickedAt: 't' })]), { lastChange: { kind: 'pick', previousPickId: null } });
    expect(screen.getByRole('status')).toHaveTextContent(ROSTER.picked);
    await press(ROSTER.undo);
    expect(props.onUndo).toHaveBeenCalled();
  });

  it('shows a failed action’s message and unlocks even when an action throws', async () => {
    setup(ready([person('a')]), { onPick: vi.fn(async () => Promise.reject(new Error('boom'))) });
    await press('nick a');
    await press(ROSTER.pick);
    expect(screen.getByRole('alert')).toHaveTextContent(ROSTER.saveFailed);
    expect(screen.getByRole('button', { name: ROSTER.pick })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('returns to the list when the open person is gone after a reload', async () => {
    const { props, rerender } = setup(ready([person('a')]));
    await press('nick a');
    rerender(<RosterView {...props} state={ready([])} />);
    await waitFor(() => expect(screen.getByText(ROSTER.empty)).toBeInTheDocument());
  });

  it('loading, a failed open with retry, and an empty roster', async () => {
    const { rerender, props } = setup({ status: 'loading' });
    expect(screen.getByLabelText(ROSTER.loading)).toBeInTheDocument();
    rerender(<RosterView {...props} state={{ status: 'failed' }} />);
    await press(ROSTER.retry);
    expect(props.onRetry).toHaveBeenCalled();
    rerender(<RosterView {...props} state={ready([])} />);
    expect(screen.getByText(ROSTER.empty)).toBeInTheDocument();
  });
});
