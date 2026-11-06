import { describe, expect, it } from 'vitest';
import { findStoredNames, scrubStoredNames, storedNameTerms } from './names';

const people = [
  { id: 'a', knownAs: 'Theo from the gym', nickname: 'Deadlift Spotter', firstName: 'Theo', aliases: ['gym Theo', 'the gym guy'] },
  { id: 'b', knownAs: 'Marcus the ER nurse', nickname: 'Night Shift', firstName: null, aliases: ['the nurse'] },
  { id: 'c', knownAs: 'the cafe manager', nickname: null, firstName: 'Devon', aliases: [] },
  { id: 'd', knownAs: 'Mom', nickname: null, firstName: null, aliases: ['my mother'] },
];

describe('storedNameTerms', () => {
  it('takes first names and name-shaped words from how the writer refers to each person', () => {
    const terms = storedNameTerms(people).map((t) => t.term).sort();
    expect(terms).toEqual(['Devon', 'Marcus', 'Theo']);
  });

  it('keeps names with apostrophes, hyphens, inner capitals and other scripts', () => {
    const terms = storedNameTerms([
      { id: 'a', knownAs: "O'Neil from work", nickname: null, firstName: null, aliases: ['Anne-Marie', 'McKay', 'DeLaCruz'] },
      { id: 'b', knownAs: 'André', nickname: null, firstName: '李明', aliases: [] },
    ]).map((t) => t.term).sort();
    expect(terms).toEqual(["O'Neil", 'Anne-Marie', 'André', 'DeLaCruz', 'McKay', '李明'].sort());
  });

  it('ignores a blank first name and keeps an explicit one even when it is a label word', () => {
    const terms = storedNameTerms([
      { id: 'a', knownAs: 'the gym guy', nickname: null, firstName: '   ', aliases: [] },
      { id: 'b', knownAs: 'An from the gym', nickname: null, firstName: 'An', aliases: [] },
    ]).map((t) => t.term);
    expect(terms).toEqual(['An']);
  });

  it('keeps a first name that is also a word in someone else’s nickname', () => {
    const terms = storedNameTerms([
      { id: 'a', knownAs: 'Chase', nickname: null, firstName: 'Chase', aliases: [] },
      { id: 'b', knownAs: 'the film guy', nickname: 'Chase Scene', firstName: null, aliases: [] },
    ]).map((t) => t.term);
    expect(terms).toEqual(['Chase']);
  });
});

describe('findStoredNames', () => {
  it('matches whole words, case-insensitively, and ignores substrings', () => {
    expect(findStoredNames('theo and Marcus met Theodore', people)).toEqual(['Theo', 'Marcus']);
  });
});

describe('scrubStoredNames', () => {
  it('replaces a stored name with that person’s nickname, or "someone" when there is none', () => {
    const out = scrubStoredNames('Theo texted. marcus cancelled. Devon was late.', people);
    expect(out.text).toBe('Deadlift Spotter texted. Night Shift cancelled. someone was late.');
    expect(out.replaced).toEqual(['Theo', 'marcus', 'Devon']);
  });

  it('replaces a first name two people share with "someone", not the first person’s nickname', () => {
    const ppl = [
      { id: 'a', knownAs: 'Sam from work', nickname: 'Spreadsheet', firstName: 'Sam', aliases: [] },
      { id: 'b', knownAs: 'Sam the neighbour', nickname: 'Porch Light', firstName: 'Sam', aliases: [] },
    ];
    expect(scrubStoredNames('Sam called twice.', ppl).text).toBe('someone called twice.');
    expect(storedNameTerms(ppl).find((t) => t.term === 'Sam')?.personId).toBeNull();
  });

  it('returns the text unchanged when nothing matches', () => {
    expect(scrubStoredNames('Night Shift slipped.', people)).toEqual({ text: 'Night Shift slipped.', replaced: [] });
  });

  it('scrubs accented and CJK names, inside unspaced CJK text too', () => {
    const ppl = [
      { id: 'a', knownAs: 'André', nickname: 'Corner Table', firstName: 'André', aliases: [] },
      { id: 'b', knownAs: '李明', nickname: 'Early Bird', firstName: '李明', aliases: [] },
    ];
    expect(scrubStoredNames('André showed up. 李明发了短信。Andrés did not.', ppl).text).toBe('Corner Table showed up. Early Bird发了短信。Andrés did not.');
  });

  it('leaves a nickname whole even when a word of it is another person’s first name', () => {
    const ppl = [
      { id: 'a', knownAs: 'Chase', nickname: 'Quiet Hours', firstName: 'Chase', aliases: [] },
      { id: 'b', knownAs: 'the film guy', nickname: 'Chase Scene', firstName: null, aliases: [] },
    ];
    const out = scrubStoredNames('Chase Scene moved up. Chase texted.', ppl);
    expect(out.text).toBe('Chase Scene moved up. Quiet Hours texted.');
    expect(out.replaced).toEqual(['Chase']);
    expect(findStoredNames('Chase Scene and Chase', ppl)).toEqual(['Chase']);
  });

  it('keeps every stored spelling of a short name, so a lowercase firstName still catches "Sam"', () => {
    const ppl = [{ id: 'a', knownAs: 'Sam from work', nickname: 'Spreadsheet', firstName: 'sam', aliases: [] }];
    expect(scrubStoredNames('Sam called. sam again.', ppl).text).toBe('Spreadsheet called. Spreadsheet again.');
  });

  it('leaves "Don\'t" alone when Don is a stored name, and still scrubs the possessive and the verbal contractions', () => {
    const ppl = [{ id: 'a', knownAs: 'Don', nickname: 'Corner Office', firstName: 'Don', aliases: [] }];
    expect(scrubStoredNames("Don't get comfortable. Don texted. Don's phone. Don’ll call, Don'd know, Don're late.", ppl).text).toBe(
      "Don't get comfortable. Corner Office texted. Corner Office's phone. Corner Office’ll call, Corner Office'd know, Corner Office're late.",
    );
    expect(findStoredNames("Don't get comfortable.", ppl)).toEqual([]);
  });

  it('treats straight and curly apostrophes as the same name', () => {
    const ppl = [{ id: 'a', knownAs: "O'Neil from upstairs", nickname: 'Upstairs', firstName: "O'Neil", aliases: [] }];
    expect(scrubStoredNames('O’Neil knocked.', ppl).text).toBe('Upstairs knocked.');
    expect(findStoredNames('O’Neil knocked.', ppl)).toEqual(["O'Neil"]);
    const curly = [{ id: 'b', knownAs: 'the drummer', nickname: 'Hi Hat', firstName: 'D’Angelo', aliases: [] }];
    expect(scrubStoredNames("D'Angelo played.", curly).text).toBe('Hi Hat played.');
  });

  it('does not protect a nickname that is itself a stored first name', () => {
    const ppl = [{ id: 'a', knownAs: 'Theo from the gym', nickname: 'Theo', firstName: 'Theo', aliases: [] }];
    expect(scrubStoredNames('Theo moved up.', ppl).text).toBe('someone moved up.');
    expect(findStoredNames('Theo moved up.', ppl)).toEqual(['Theo']);
  });

  it('matches a short name only as written, so "An" does not eat every "an"', () => {
    const ppl = [{ id: 'a', knownAs: 'An from the gym', nickname: 'Rack Row', firstName: 'An', aliases: [] }];
    expect(scrubStoredNames('An texted an hour later.', ppl).text).toBe('Rack Row texted an hour later.');
  });
});
