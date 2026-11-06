import { describe, expect, it } from 'vitest';
import { stringsIn, voiceIssues } from './voice';

describe('voiceIssues', () => {
  it('passes shade that stays inside the line', () => {
    expect(voiceIssues("Babe. You need the episodes. Damn, what a week. He's holding, which is me being generous.")).toEqual([]);
  });

  it('flags profanity stronger than damn or hell, and the word the voice never uses', () => {
    expect(voiceIssues('What the hell, babe')).toEqual([]);
    expect(voiceIssues('He is such an ass.')).toEqual([{ kind: 'profanity', term: 'ass' }]);
    expect(voiceIssues('Very cunty of him.').map((i) => i.term)).toEqual(['cunt']);
    expect(voiceIssues('Shitty week.').map((i) => i.term)).toEqual(['shit']);
  });

  it('catches compounds and doubled-consonant inflections', () => {
    expect(voiceIssues('Total bullshit.').map((i) => i.term)).toEqual(['shit']);
    expect(voiceIssues('That motherfucker.').map((i) => i.term)).toEqual(['fuck', 'motherf']);
    expect(voiceIssues('He kept shitting on it.').map((i) => i.term)).toEqual(['shit']);
    expect(voiceIssues('Stop crapping out.').map((i) => i.term)).toEqual(['crap']);
    expect(voiceIssues('Asses in seats.').map((i) => i.term)).toEqual(['ass']);
  });

  it('catches comparatives and superlatives, including the y to i spelling change', () => {
    expect(voiceIssues('Uglier every week.').map((i) => i.term)).toEqual(['ugly']);
    expect(voiceIssues('The ugliest take.').map((i) => i.term)).toEqual(['ugly']);
    expect(voiceIssues('Crazier than last time.').map((i) => i.term)).toEqual(['crazy']);
    expect(voiceIssues('Sexier, apparently.').map((i) => i.term)).toEqual(['sex', 'sexy']);
    expect(voiceIssues('The fattest week yet.').map((i) => i.term)).toEqual(['fat']);
    expect(voiceIssues('Crappiest Tuesday.').map((i) => i.term)).toEqual(['crap']);
  });

  it('flags jokes about bodies, health and explicitness', () => {
    expect(voiceIssues('Bald and proud.')[0]).toEqual({ kind: 'body-or-health', term: 'bald' });
    expect(voiceIssues('You slept with him?')[0]).toEqual({ kind: 'explicit', term: 'slept with' });
  });

  it('matches whole words only, so "class" and "assistant" pass', () => {
    expect(voiceIssues('A class act, says the assistant, passing the glass.')).toEqual([]);
    expect(voiceIssues('Oldest friend, shortest week, crappy weather excepted.').map((i) => i.term)).toEqual(['crap']);
    expect(voiceIssues('Scrappy, dickens, cockatoo, pissarro, fatigue, fatal, sextet, assess, classiest.')).toEqual([]);
  });
});

describe('stringsIn', () => {
  it('collects every nested string and skips functions', () => {
    expect(stringsIn({ a: 'x', b: ['y', { c: 'z' }], d: () => 'skipped', e: 3 })).toEqual(['x', 'y', 'z']);
  });
});
