import { describe, expect, it } from 'vitest';
import type { StoredPerson } from '../store/roster-store';
import { ROSTER, weekOf } from '../copy';
import { displayName, rosterSections } from './sections';

const p = (id: string, over: Partial<StoredPerson> = {}): StoredPerson => ({
  id,
  knownAs: `Zorvath ${id}`,
  kind: 'roster',
  nickname: `nick ${id}`,
  firstName: 'Zorvath',
  traits: [],
  aliases: [],
  pickedAt: null,
  archivedAt: null,
  ...over,
});

describe('roster sections (goodparts-xc4g)', () => {
  it('shows the nickname, or the placeholder, never the first name or label', () => {
    const people = [p('a'), p('b', { nickname: null })];
    expect(displayName(people[0], people)).toBe('nick a');
    expect(displayName(people[1], people)).toBe(ROSTER.unnamed);
  });

  it('shows the placeholder for a nickname that carries anyone’s stored name (goodparts-a81z)', () => {
    const people = [p('a', { nickname: "Zorvath's Shadow" }), p('b', { knownAs: 'Brindle the barista', firstName: null, nickname: 'Oat Milk' }), p('c', { nickname: 'Brindle Bean' })];
    expect(people.map((person) => displayName(person, people))).toEqual([ROSTER.unnamed, 'Oat Milk', ROSTER.unnamed]);
  });

  it('splits picked, open, archived roster people and everyone else', () => {
    const people = [
      p('a', { archivedAt: 't' }),
      p('b', { pickedAt: 't' }),
      p('c'),
      p('mom', { kind: 'family' }),
      p('d', { archivedAt: 't' }),
    ];
    const s = rosterSections(people);
    expect(s.picked?.id).toBe('b');
    expect(s.open.map((x) => x.id)).toEqual(['c']);
    expect(s.archived.map((x) => x.id)).toEqual(['a', 'd']);
    expect(s.others.map((x) => x.id)).toEqual(['mom']);
  });

  it('has no pick when nobody is picked', () => {
    expect(rosterSections([p('a')]).picked).toBeNull();
  });

  it('names the week a mention came from', () => {
    expect(weekOf('2026-11-02')).toBe('Week of 2 November');
  });
});
