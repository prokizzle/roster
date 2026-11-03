import { describe, expect, it } from 'vitest';
import type { Mention } from '../store/roster-store';
import { buildEpisodeInput, type CastPerson } from './standings';

const person = (id: string, nickname: string | null, kind: CastPerson['kind'] = 'roster'): CastPerson => ({
  id, nickname, kind, traits: [`trait-${id}`],
});
const mention = (personId: string | null, valence: number | null = 0): Mention => ({
  id: `${personId}-${Math.random()}`, weekId: 'w', personId, label: 'x', relationship: '', context: 'raw notes text', valence, link: { kind: 'linked', personId: personId ?? '' },
});

const people = [person('a', 'Deadlift Spotter'), person('b', 'Night Shift'), person('c', 'Fourth Street'), person('d', 'The Architect'), person('m', null, 'family'), person('f', 'Spreadsheet', 'friend')];

describe('buildEpisodeInput', () => {
  it('ranks roster people by mentions, then warmth, and names the standing against last week', () => {
    const thisWeek = [mention('a', 0.5), mention('a', 0.5), mention('b', -0.5), mention('d', 0.1), mention('d', 0.3), mention('m'), mention('f', 1)];
    const lastWeek = [mention('b'), mention('b'), mention('a'), mention('c')];
    const input = buildEpisodeInput({ weekStartsOn: '2026-09-14', people, thisWeek, lastWeek, earlierWeeks: [] });
    expect(input.cast.map((c) => [c.nickname, c.rank, c.standing])).toEqual([
      ['Deadlift Spotter', 1, 'moved up'],
      ['The Architect', 2, 'new'],
      ['Night Shift', 3, 'slipped'],
    ]);
    expect(input.cast[0].mood).toBe('warm');
    expect(input.cast[2].mood).toBe('cool');
    expect(input.cast[1].mood).toBe('mixed');
    expect(input.offRoster.map((c) => c.nickname)).toEqual(['Fourth Street']);
  });

  it('breaks a mention tie by warmth, then by nickname', () => {
    const input = buildEpisodeInput({ weekStartsOn: '2026-09-14', people, thisWeek: [mention('b', 0.9), mention('a', 0.1), mention('c', 0.1)], lastWeek: null, earlierWeeks: [] });
    expect(input.cast.map((c) => c.nickname)).toEqual(['Night Shift', 'Deadlift Spotter', 'Fourth Street']);
    expect(input.cast.every((c) => c.standing === 'new')).toBe(true);
  });

  it('says holding, and back on the roster for someone absent last week but seen before', () => {
    const input = buildEpisodeInput({
      weekStartsOn: '2026-09-21', people,
      thisWeek: [mention('a'), mention('a'), mention('c')],
      lastWeek: [mention('a'), mention('a'), mention('b')],
      earlierWeeks: [[mention('c')]],
    });
    expect(input.cast.map((c) => [c.nickname, c.standing])).toEqual([['Deadlift Spotter', 'holding'], ['Fourth Street', 'back on the roster']]);
    expect(input.offRoster.map((c) => [c.nickname, c.standing])).toEqual([['Night Shift', 'off the roster']]);
  });

  it('leaves out friends, family, unlinked mentions and anyone without a nickname, and carries no notes text', () => {
    const input = buildEpisodeInput({ weekStartsOn: '2026-09-14', people, thisWeek: [mention('m'), mention('f'), mention(null), mention('a')], lastWeek: null, earlierWeeks: [] });
    expect(input.cast.map((c) => c.nickname)).toEqual(['Deadlift Spotter']);
    expect(input.skippedWithoutNickname).toBe(0);
    expect(JSON.stringify(input)).not.toContain('raw notes text');
  });

  it('counts a roster person without a nickname as skipped', () => {
    const input = buildEpisodeInput({ weekStartsOn: '2026-09-14', people: [person('z', null)], thisWeek: [mention('z')], lastWeek: null, earlierWeeks: [] });
    expect(input.cast).toEqual([]);
    expect(input.skippedWithoutNickname).toBe(1);
  });
});
