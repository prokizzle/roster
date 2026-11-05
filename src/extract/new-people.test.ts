import { describe, expect, it } from 'vitest';
import { foldIntoNewPeople, matchEnrichment, type ProvisionalPerson } from './new-people';

const fold = (labels: string[]): { people: ProvisionalPerson[]; indexes: number[] } => {
  let people: ProvisionalPerson[] = [];
  const indexes: number[] = [];
  for (const label of labels) {
    const next = foldIntoNewPeople(people, label);
    people = next.people;
    indexes.push(next.index);
  }
  return { people, indexes };
};

describe('foldIntoNewPeople', () => {
  it('folds kin words onto one person and keeps each label', () => {
    const { people, indexes } = fold(['Mom', 'my mother']);
    expect(people.map((p) => p.labels)).toEqual([['Mom', 'my mother']]);
    expect(indexes).toEqual([0, 0]);
  });

  it('folds a later mention that shares the one name', () => {
    expect(fold(['Marcus', 'Marcus the ER nurse']).indexes).toEqual([0, 0]);
  });

  it('keeps a repeated label once', () => {
    expect(fold(['Rhea', 'rhea']).people.map((p) => p.labels)).toEqual([['Rhea']]);
  });

  it('never folds on a shared descriptor alone', () => {
    expect(fold(['Rhea from the gym', 'Theo from the gym']).indexes).toEqual([0, 1]);
    expect(fold(['the barista', "the barista's sister"]).indexes).toEqual([0, 1]);
  });

  it('keeps two CJK names apart', () => {
    expect(fold(['李明', '王芳']).indexes).toEqual([0, 1]);
  });

  it('starts a new person when a name matches two of this week’s people', () => {
    expect(fold(['Sam from work', 'Sam from the gym', 'Sam']).indexes).toEqual([0, 1, 2]);
  });

  it('never folds a possessive into the person it names (both orders)', () => {
    expect(fold(['Priya', "Priya's sister"]).indexes).toEqual([0, 1]);
    expect(fold(["Priya's sister", 'Priya']).indexes).toEqual([0, 1]);
    expect(fold(['Marcus', 'Marcus\u2019s sister']).indexes).toEqual([0, 1]);
    expect(fold(['Marcus', "Marcus' sister"]).indexes).toEqual([0, 1]);
  });

  it('never folds unnamed descriptors that differ only in dropped words', () => {
    expect(fold(['the gym guy', 'the gym girl']).indexes).toEqual([0, 1]);
  });

  it('never folds labels that differ only in an initial or in guy and girl', () => {
    expect(fold(['Aunt J', 'Aunt M']).indexes).toEqual([0, 1]);
    expect(fold(['Dr. K', 'Dr. J']).indexes).toEqual([0, 1]);
    expect(fold(['Gym Guy', 'Gym Girl']).indexes).toEqual([0, 1]);
    expect(fold(['Aunt J', 'aunt J']).indexes).toEqual([0, 0]);
  });

  it('keeps the order a possessive gives the words', () => {
    expect(fold(["Mom's sister", "my sister's mom"]).indexes).toEqual([0, 1]);
    expect(fold(["Mom's sister", "my mom's sister"]).indexes).toEqual([0, 0]);
  });

  it('never folds a kin title into a longer compound title', () => {
    expect(fold(['Mom', 'Mother-in-law']).indexes).toEqual([0, 1]);
    expect(fold(['Mother-in-law', 'Mom']).indexes).toEqual([0, 1]);
  });

  it('folds a possessive label on a name the person is called by, or the same words (goodparts-yark)', () => {
    expect(fold(["Priya's sister Ana", 'Ana']).indexes).toEqual([0, 0]);
    expect(fold(['Ana', "Priya's sister Ana"]).indexes).toEqual([0, 0]);
    expect(fold(["Marcus' sister", "Marcus's sister"]).indexes).toEqual([0, 0]);
    expect(fold(["Ana's sister", 'Ana']).indexes).toEqual([0, 1]);
    expect(fold(["Marcus Reed's sister", 'Marcus Reed']).indexes).toEqual([0, 1]);
    expect(fold(['Marcus Reed', "Marcus Reed's sister"]).indexes).toEqual([0, 1]);
    expect(fold(["Aunt Rosa's son", 'Aunt Rosa']).indexes).toEqual([0, 1]);
    expect(fold(["J's sister", 'my sister']).indexes).toEqual([0, 1]);
    expect(fold(["J's sister", "M's sister"]).indexes).toEqual([0, 1]);
    expect(fold(["Marcus de Silva's sister", 'Marcus']).indexes).toEqual([0, 1]);
    expect(fold(['Marcus', "Marcus de Silva's sister"]).indexes).toEqual([0, 1]);
    expect(fold(["Mom's sister", "my mother's sister"]).indexes).toEqual([0, 0]);
    expect(fold(["Mom's sister", "My mother's sister"]).indexes).toEqual([0, 0]);
    expect(fold(["Priya's Aunt", 'Aunt']).indexes).toEqual([0, 1]);
    expect(fold(['Aunt', "Priya's Aunt"]).indexes).toEqual([0, 1]);
  });

  it('lets a bare label join one with an initial, never two initials (goodparts-yark)', () => {
    expect(fold(['Aunt J', 'Aunt']).indexes).toEqual([0, 0]);
    expect(fold(['Aunt', 'Aunt J', 'Aunt M']).indexes).toEqual([0, 0, 1]);
    expect(fold(['Aunt (J)', 'Aunt M']).indexes).toEqual([0, 1]);
    expect(fold(['Dr. K.', 'Dr. J.']).indexes).toEqual([0, 1]);
    expect(fold(['Aunt J', 'Aunt Rosa']).indexes).toEqual([0, 1]);
    expect(fold(['Aunt Rosa', 'Aunt J']).indexes).toEqual([0, 1]);
    expect(fold(['Aunt J', 'Aunt Jo']).indexes).toEqual([0, 0]);
    expect(fold(['I. Reed', 'M. Reed']).indexes).toEqual([0, 1]);
    expect(fold(['A. Reed', 'M. Reed']).indexes).toEqual([0, 1]);
  });

  it('does not take an article for an initial (goodparts-yark)', () => {
    expect(fold(['Marcus', 'Marcus, a nurse']).indexes).toEqual([0, 0]);
    expect(fold(['A friend from work', 'Aunt J']).indexes).toEqual([0, 1]);
    expect(fold(['the friend from work J', 'A friend from work J']).indexes).toEqual([0, 0]);
  });

  it('does not let a bare name bridge two qualified people', () => {
    expect(fold(['Sam', 'Sam from work', 'Sam from the gym']).indexes).toEqual([0, 0, 1]);
  });

  it('does not change the people it was given', () => {
    const before: ProvisionalPerson[] = [{ labels: ['Mom'] }];
    foldIntoNewPeople(before, 'my mother');
    expect(before).toEqual([{ labels: ['Mom'] }]);
  });
});

describe('matchEnrichment', () => {
  const seeds: ProvisionalPerson[] = [{ labels: ['Marcus'] }, { labels: ['Priya'] }];

  it('matches an exact label', () => {
    expect(matchEnrichment(seeds, [{ label: 'Priya' }, { label: 'Marcus' }])).toEqual([1, 0]);
  });

  it('matches a reworded label by its name', () => {
    expect(matchEnrichment(seeds, [{ label: 'Marcus (nurse)' }])).toEqual([0, undefined]);
  });

  it('matches any label the seed folded in', () => {
    expect(matchEnrichment([{ labels: ['Mom', 'my mother'] }], [{ label: 'my mother' }])).toEqual([0]);
  });

  it('falls back to line order only when every seed got exactly one answer', () => {
    expect(matchEnrichment(seeds, [{ label: 'the nurse' }, { label: 'the planner' }])).toEqual([0, 1]);
    expect(matchEnrichment(seeds, [{ label: 'the planner' }])).toEqual([undefined, undefined]);
  });

  it('never places an answer by line order when it shares a name with a seed', () => {
    const two: ProvisionalPerson[] = [{ labels: ['Marcus', 'Marcus the ER nurse'] }, { labels: ['Priya'] }];
    expect(matchEnrichment(two, [{ label: 'Marcus' }, { label: 'Marcus from work' }])).toEqual([0, undefined]);
  });

  it('matches a decorated answer to the label the model was shown (goodparts-yark)', () => {
    const multi: ProvisionalPerson[] = [{ labels: ['Sam', 'Sam the engineer from work'] }, { labels: ['Priya'] }];
    expect(matchEnrichment(multi, [{ label: 'Sam (coworker)' }])).toEqual([0, undefined]);
    expect(matchEnrichment([{ labels: ['Sam', 'Sam J'] }], [{ label: 'Sam M' }])).toEqual([undefined]);
    expect(matchEnrichment([{ labels: ['Marcus Reed'] }], [{ label: "Marcus Reed's sister" }])).toEqual([undefined]);
  });

  it('gives each seed one answer at most', () => {
    expect(matchEnrichment(seeds, [{ label: 'Marcus' }, { label: 'Marcus again' }])).toEqual([0, undefined]);
  });

  it('leaves a label that names two seeds unmatched', () => {
    const two: ProvisionalPerson[] = [{ labels: ['Sam from work'] }, { labels: ['Sam from the gym'] }];
    expect(matchEnrichment(two, [{ label: 'Sam' }])).toEqual([undefined, undefined]);
     expect(matchEnrichment(two, [{ label: 'Sam from work' }, { label: 'Sam' }])).toEqual([0, undefined]);
  });
});
