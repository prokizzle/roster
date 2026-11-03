import { describe, expect, it } from 'vitest';
import { aliasTokens, canonical, linkMention, resolveMention, type RosterPerson } from './link';

const p = (id: string, knownAs: string, over: Partial<RosterPerson> = {}): RosterPerson => ({
  id,
  knownAs,
  nickname: null,
  firstName: null,
  kind: 'roster',
  aliases: [],
  ...over,
});

const ROSTER: RosterPerson[] = [
  p('theo', 'Theo from the gym', { firstName: 'Theo', nickname: 'Deadlift Spotter' }),
  p('marcus', 'Marcus the ER nurse', { firstName: 'Marcus', nickname: 'Night Shift' }),
  p('devon', 'Devon from the cafe on Fourth', { firstName: 'Devon', nickname: 'Fourth Street' }),
  p('julian', 'Julian the architect', { firstName: 'Julian', nickname: 'The Architect' }),
  p('priya', 'my best friend Priya', { firstName: 'Priya', kind: 'friend' }),
  p('sister', 'my sister', { kind: 'family' }),
  p('mom', 'Mom', { kind: 'family', aliases: ['my mother'] }),
];

describe('canonical', () => {
  it('lowercases, strips punctuation and leading articles or possessives', () => {
    expect(canonical('  The Nurse! ')).toBe('nurse');
    expect(canonical('My sister, who is moving')).toBe('sister who is moving');
    expect(canonical('Night-shift Marcus')).toBe('night shift marcus');
  });

  it('keeps letters outside ASCII, so two CJK names stay two keys', () => {
    expect(canonical('李明')).toBe('李明');
    expect(canonical('王芳')).toBe('王芳');
    expect(canonical('李明')).not.toBe(canonical('王芳'));
    expect(canonical('Zoë Müller')).toBe('zoe muller');
  });
});

describe('aliasTokens', () => {
  it('keeps content words only', () => {
    expect(aliasTokens('the guy who spots me on deadlifts')).toEqual(['spot', 'deadlift']);
    expect(aliasTokens('Devon from the cafe on Fourth')).toEqual(['devon', 'cafe', 'fourth']);
  });

  it('folds kinship words onto one token', () => {
    expect(aliasTokens('my mother')).toEqual(['mom']);
    expect(aliasTokens('Mum')).toEqual(['mom']);
  });

  it('never stems a name: Lucas is not Luca', () => {
    expect(aliasTokens('Lucas')).toEqual(['lucas']);
    expect(aliasTokens('Andreas from accounts')).toEqual(['andreas', 'account']);
    expect(aliasTokens('deadlifts')).toEqual(['deadlift']);
    expect(resolveMention('Lucas', [p('luca', 'Luca', { firstName: 'Luca' })])).toEqual({ kind: 'new' });
  });
});

describe('resolveMention', () => {
  it('links the exact known label, a first name, and an alias', () => {
    expect(resolveMention('Marcus the ER nurse', ROSTER)).toEqual({ kind: 'linked', personId: 'marcus' });
    expect(resolveMention('Marcus', ROSTER)).toEqual({ kind: 'linked', personId: 'marcus' });
    expect(resolveMention('my mother', ROSTER)).toEqual({ kind: 'linked', personId: 'mom' });
  });

  it('links a descriptor through its content words, including the nickname', () => {
    expect(resolveMention('the nurse', ROSTER)).toEqual({ kind: 'linked', personId: 'marcus' });
    expect(resolveMention('night-shift Marcus', ROSTER)).toEqual({ kind: 'linked', personId: 'marcus' });
    expect(resolveMention('the cafe manager', ROSTER)).toEqual({ kind: 'linked', personId: 'devon' });
    expect(resolveMention('gym Theo', ROSTER)).toEqual({ kind: 'linked', personId: 'theo' });
    expect(resolveMention('the guy who spots me on deadlifts', ROSTER)).toEqual({ kind: 'linked', personId: 'theo' });
    expect(resolveMention('sister', ROSTER)).toEqual({ kind: 'linked', personId: 'sister' });
  });

  it('is new when nothing matches', () => {
    expect(resolveMention('Rhea', ROSTER)).toEqual({ kind: 'new' });
    expect(resolveMention('the barista', ROSTER)).toEqual({ kind: 'new' });
  });

  it('does not link a named mention on a shared descriptor alone', () => {
    // "Rhea from the gym" shares only "gym" with Theo; the name is nobody's, so the rules leave it open.
    expect(resolveMention('Rhea from the gym', ROSTER)).toEqual({ kind: 'new' });
    // The name decides, not the descriptor: "nurse Priya" is Priya, not Marcus the ER nurse.
    expect(resolveMention('nurse Priya', ROSTER)).toEqual({ kind: 'linked', personId: 'priya' });
    // A name that does match carries an unmatched descriptor with it.
    expect(resolveMention('Coach Theo', ROSTER)).toEqual({ kind: 'linked', personId: 'theo' });
    expect(resolveMention('Mom', [p('m', 'my mother', { kind: 'family' })])).toEqual({ kind: 'linked', personId: 'm' });
  });

  it('links a name written outside ASCII exactly', () => {
    const roster = [p('li', '李明', { firstName: '李明' }), p('wang', '王芳', { firstName: '王芳' })];
    expect(resolveMention('李明', roster)).toEqual({ kind: 'linked', personId: 'li' });
    expect(resolveMention('王芳', roster)).toEqual({ kind: 'linked', personId: 'wang' });
  });

  it('is ambiguous when two people share the only matching word', () => {
    const roster = [p('a', 'Sam from the gym', { firstName: 'Sam' }), p('b', 'Lee from the gym', { firstName: 'Lee' })];
    expect(resolveMention('the gym guy', roster)).toEqual({ kind: 'ambiguous', candidateIds: ['a', 'b'] });
    expect(resolveMention('Lee', roster)).toEqual({ kind: 'linked', personId: 'b' });
  });

  it('prefers the person with more matching words', () => {
    const roster = [p('a', 'Sam from the gym', { firstName: 'Sam' }), p('b', 'Lee from the gym', { firstName: 'Lee' })];
    expect(resolveMention('gym Lee', roster)).toEqual({ kind: 'linked', personId: 'b' });
  });
});

describe('linkMention', () => {
  const roster = [p('a', 'Sam from the gym', { firstName: 'Sam' }), p('b', 'Lee from the gym', { firstName: 'Lee' })];

  it('hands an ambiguous mention to the tie-break seam and uses its answer', async () => {
    const tieBreak = async (_name: string, ids: string[]) => ids[1];
    expect(await linkMention('the gym guy', roster, tieBreak)).toEqual({ kind: 'linked', personId: 'b' });
  });

  it('stays ambiguous when the seam declines or is absent', async () => {
    expect(await linkMention('the gym guy', roster, async () => null)).toEqual({ kind: 'ambiguous', candidateIds: ['a', 'b'] });
    expect(await linkMention('the gym guy', roster)).toEqual({ kind: 'ambiguous', candidateIds: ['a', 'b'] });
  });

  it('never calls the seam for a clear link', async () => {
    let calls = 0;
    await linkMention('Sam', roster, async () => { calls += 1; return null; });
    expect(calls).toBe(0);
  });
});
