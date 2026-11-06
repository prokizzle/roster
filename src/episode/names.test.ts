import { describe, expect, it } from 'vitest';
import { findStoredNames, nicknameCarriesName, scrubStoredNames, showsNickname, shownNickname, storedNameTerms } from './names';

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

  it('scrubs another person’s first name even inside a nickname: no shared text carries a first name (goodparts-a81z)', () => {
    const ppl = [
      { id: 'a', knownAs: 'Chase', nickname: 'Quiet Hours', firstName: 'Chase', aliases: [] },
      { id: 'b', knownAs: 'the film guy', nickname: 'Chase Scene', firstName: null, aliases: [] },
    ];
    const out = scrubStoredNames('Chase Scene moved up. Chase texted.', ppl);
    expect(out.text).toBe('Quiet Hours Scene moved up. Quiet Hours texted.');
    expect(out.replaced).toEqual(['Chase', 'Chase']);
    expect(findStoredNames('Chase Scene and Chase', ppl)).toEqual(['Chase', 'Chase']);
    expect(shownNickname(ppl[1], ppl)).toBeNull();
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

describe('nicknameCarriesName', () => {
  const ppl = [
    { id: 'a', knownAs: 'Zorvath from the climbing gym', nickname: null, firstName: 'Zorvath', aliases: [] },
    { id: 'b', knownAs: 'the bassist', nickname: null, firstName: 'Quelby Ann', aliases: [] },
    { id: 'c', knownAs: 'Brindle the barista', nickname: null, firstName: null, aliases: [] },
    { id: 'd', knownAs: 'the pilot', nickname: null, firstName: 'Bo', aliases: [] },
  ];

  it.each([
    ['Zorvath', 'the name itself'],
    ["Zorvath's Fan", 'a possessive'],
    ['Zorvath’s Fan', 'a curly possessive'],
    ['zorvath-fan', 'a hyphenated, lowercased form'],
    ['ZORVATH FAN', 'upper case'],
    ['Quelby Ann', 'a multi-word first name'],
    ['Ann Arbor', 'one word of a multi-word first name'],
    ['Brindle Bean', 'a name-shaped word of a label'],
    ['bo knows', 'a short name in another casing'],
  ])('refuses %s (%s)', (nickname) => {
    expect(nicknameCarriesName(nickname, ppl)).toBe(true);
  });

  it.each(['Chalk Bag', 'The Belayer', 'Zorvathian Era', 'Bolt Hanger', "Don't Text Back"])('accepts %s', (nickname) => {
    expect(nicknameCarriesName(nickname, ppl)).toBe(false);
  });

  it('accepts anything when nobody has a stored name', () => {
    expect(nicknameCarriesName('Zorvath', [])).toBe(false);
  });
});

describe('shownNickname', () => {
  it('shows a nickname that carries no stored name and hides one that does', () => {
    const ppl = [
      { id: 'a', knownAs: 'Zorvath from the gym', nickname: "Zorvath's Shadow", firstName: null, aliases: [] },
      { id: 'b', knownAs: 'the barista', nickname: 'Oat Milk', firstName: 'Brindle', aliases: [] },
    ];
    expect(shownNickname(ppl[0], ppl)).toBeNull();
    expect(shownNickname(ppl[1], ppl)).toBe('Oat Milk');
    expect(shownNickname({ ...ppl[1], nickname: null }, ppl)).toBeNull();
  });
});

describe('scrubStoredNames with a nickname that carries a name', () => {
  it('scrubs the name inside the nickname instead of keeping the nickname whole', () => {
    const ppl = [{ id: 'a', knownAs: 'Zorvath from the gym', nickname: "Zorvath's Shadow", firstName: 'Zorvath', aliases: [] }];
    const out = scrubStoredNames("Zorvath's Shadow struck again.", ppl);
    expect(out.text).not.toMatch(/zorvath/i);
  });

  it('scrubs one word of a multi-word first name', () => {
    const ppl = [{ id: 'a', knownAs: 'the bassist', nickname: 'Low End', firstName: 'Quelby Ann', aliases: [] }];
    expect(scrubStoredNames('Ann was late; Quelby Ann was later.', ppl).text).toBe('Low End was late; Low End was later.');
  });
});

describe('casing of carried names (goodparts-a81z review)', () => {
  it('keeps every part of a first name stored in lower or upper case', () => {
    for (const firstName of ['quelby ann', 'QUELBY ANN', 'quelby Ann']) {
      const ppl = [{ id: 'a', knownAs: 'the bassist', nickname: null, firstName, aliases: [] }];
      for (const nickname of ['Quelby Fan', 'quelby fan', 'Ann Arbor']) expect(nicknameCarriesName(nickname, ppl)).toBe(true);
    }
  });

  it('refuses a short name in any casing inside a nickname', () => {
    const ppl = [{ id: 'a', knownAs: 'the pilot', nickname: null, firstName: 'bo', aliases: [] }];
    expect(nicknameCarriesName('Bo Knows', ppl)).toBe(true);
    expect(nicknameCarriesName('BO KNOWS', ppl)).toBe(true);
    expect(nicknameCarriesName('Bolt Hanger', ppl)).toBe(false);
  });

  it('scrubs a short name as a carrying nickname spells it, and still leaves prose "an" alone', () => {
    const ppl = [
      { id: 'a', knownAs: 'the pilot', nickname: 'bo knows', firstName: 'Bo', aliases: [] },
      { id: 'b', knownAs: 'the climber', nickname: 'Rack Row', firstName: 'An', aliases: [] },
    ];
    const out = scrubStoredNames('bo knows was late. An texted an hour later.', ppl);
    expect(out.text).toBe('someone knows was late. Rack Row texted an hour later.');
    expect(findStoredNames('bo knows', ppl)).toEqual(['Bo']);
  });
});

describe('carrying-nickname spans (goodparts-a81z review round 2)', () => {
  it('scrubs a carrying nickname in any casing without touching the same short word in prose', () => {
    const ppl = [
      { id: 'a', knownAs: 'the climber', nickname: 'an arbor', firstName: 'An', aliases: [] },
      { id: 'b', knownAs: 'the barista', nickname: 'Oat Milk', firstName: null, aliases: [] },
    ];
    expect(scrubStoredNames('Oat Milk stayed an hour. An Arbor left.', ppl).text).toBe('Oat Milk stayed an hour. someone Arbor left.');
    expect(findStoredNames('Oat Milk stayed an hour.', ppl)).toEqual([]);
    expect(findStoredNames('AN ARBOR left.', ppl)).toEqual(['An']);
  });

  it('catches the reverse casing: nickname "Bo Knows", text "bo knows"', () => {
    const ppl = [{ id: 'a', knownAs: 'the pilot', nickname: 'Bo Knows', firstName: 'Bo', aliases: [] }];
    expect(scrubStoredNames('bo knows was late.', ppl).text).toBe('someone knows was late.');
    expect(findStoredNames('bo knows was late.', ppl)).toEqual(['Bo']);
  });
});

describe('overlapping nicknames (goodparts-a81z review round 3)', () => {
  it('gives a carrying nickname precedence over a clean one it starts with', () => {
    const ppl = [
      { id: 'a', knownAs: 'the pilot', nickname: 'Chalk Bag Bo', firstName: 'Bo', aliases: [] },
      { id: 'b', knownAs: 'the climber', nickname: 'Chalk Bag', firstName: null, aliases: [] },
    ];
    expect(scrubStoredNames('Chalk Bag bo was late. Chalk Bag was not.', ppl).text).toBe('Chalk Bag someone was late. Chalk Bag was not.');
    expect(findStoredNames('Chalk Bag bo was late.', ppl)).toEqual(['Bo']);
  });

  it('shows a nickname only as words of its own', () => {
    expect(showsNickname('Nobody moved.', 'Bo')).toBe(false);
    expect(showsNickname('bo moved.', 'Bo')).toBe(true);
    expect(showsNickname('Bo’s week.', "Bo's")).toBe(true);
  });
});


describe('carrying spans at a different offset (goodparts-2kd7)', () => {
  const ppl = [
    { id: 'a', knownAs: 'the pilot', nickname: 'Chalk Bag Bo', firstName: 'Bo', aliases: [] },
    { id: 'b', knownAs: 'the climber', nickname: 'The Chalk Bag', firstName: null, aliases: [] },
  ];

  it('scrubs the name in a carrying span that a clean nickname starts before', () => {
    expect(scrubStoredNames('The Chalk Bag bo was late.', ppl).text).toBe('The Chalk Bag someone was late.');
    expect(scrubStoredNames('The Chalk Bag was early.', ppl).text).toBe('The Chalk Bag was early.');
  });

  it('finds the name there too, in order of appearance', () => {
    expect(findStoredNames('The Chalk Bag bo was late.', ppl)).toEqual(['Bo']);
    expect(findStoredNames('Bo left; then The Chalk Bag bo came.', ppl)).toEqual(['Bo', 'Bo']);
  });
});

describe('overlapping carriers and full names (goodparts-2kd7 review)', () => {
  it('scrubs every name where two carrying nicknames overlap', () => {
    const ppl = [
      { id: 'a', knownAs: 'the pilot', nickname: 'Chalk Bag Bo', firstName: 'Bo', aliases: [] },
      { id: 'b', knownAs: 'the climber', nickname: 'Bag Bo An', firstName: 'An', aliases: [] },
      { id: 'c', knownAs: 'the barista', nickname: 'The Chalk', firstName: null, aliases: [] },
    ];
    const text = 'The Chalk Bag bo an was late, an hour late.';
    expect(findStoredNames(text, ppl)).toEqual(['Bo', 'An']);
    const out = scrubStoredNames(text, ppl).text;
    expect(out).toBe('The Chalk Bag someone someone was late, an hour late.');
    expect(findStoredNames(out, ppl)).toEqual([]);
  });

  it('keeps a full first name whole when a carrying nickname holds one part of it', () => {
    const ppl = [{ id: 'a', knownAs: 'the pilot', nickname: 'Li Knows', firstName: 'Bo Li', aliases: [] }];
    const text = 'bo li knows was late.';
    expect(findStoredNames(text, ppl)).toEqual(['Bo Li']);
    const out = scrubStoredNames(text, ppl).text;
    expect(out).toBe('someone knows was late.');
    expect(findStoredNames(out, ppl)).toEqual([]);
  });
});

describe('self-overlapping carrier (goodparts-2kd7 review round 2)', () => {
  it('scrubs every occurrence of a carrying nickname that overlaps itself', () => {
    const ppl = [
      { id: 'a', knownAs: 'the pilot', nickname: 'Bo Bo', firstName: 'Bo', aliases: [] },
      { id: 'b', knownAs: 'the climber', nickname: 'The Bo', firstName: null, aliases: [] },
    ];
    const text = 'The bo bo bo was late.';
    expect(findStoredNames(text, ppl)).toEqual(['Bo', 'Bo', 'Bo']);
    const out = scrubStoredNames(text, ppl).text;
    expect(out).toBe('The someone someone someone was late.');
    expect(findStoredNames(out, ppl)).toEqual([]);
  });
});
