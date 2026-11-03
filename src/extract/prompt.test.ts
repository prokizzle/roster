import { describe, expect, it } from 'vitest';
import { KNOWN_SUBJECTS_HEADER } from './detect-persons-prompt';
import {
  buildDetectionUser,
  buildEnrichmentUser,
  buildResolutionUser,
  enrichmentInstructions,
  knownSubjectsFor,
  RESOLUTION_INSTRUCTIONS,
  stripStandings,
} from './prompt';

const WEEK = [
  'Monday. Theo from the gym spotted me on deadlifts again.',
  '',
  'Sunday wrap. Standings this week: the architect, then gym guy, then the nurse.',
  '',
].join('\n');

describe('stripStandings', () => {
  it('drops the weekly wrap line and collapses the blank it leaves', () => {
    expect(stripStandings(WEEK)).toBe('Monday. Theo from the gym spotted me on deadlifts again.');
  });

  it('drops a bare Standings line too, case-insensitively', () => {
    expect(stripStandings('Hello.\n\nSTANDINGS: a, then b.\n')).toBe('Hello.');
  });

  it('keeps a sentence that merely contains the word', () => {
    const text = 'He asked about the standings in the office pool.';
    expect(stripStandings(text)).toBe(text);
  });
});

describe('buildDetectionUser', () => {
  it("is the worker's user message with no parts, no known list, and the entry stripped", () => {
    expect(buildDetectionUser(WEEK)).toBe(
      'DETECTED PARTS: none detected\n\n' +
        'JOURNAL ENTRY:\n"""\nMonday. Theo from the gym spotted me on deadlifts again.\n"""',
    );
  });
});

describe('resolution prompt', () => {
  it("puts the roster under the worker's KNOWN SUBJECTS header, then the mention", () => {
    const user = buildResolutionUser({ name: 'the barista', relationship: '', context: 'made me laugh' }, ['Devon from the cafe on Fourth', 'Mom']);
    expect(user).toBe(`${KNOWN_SUBJECTS_HEADER} Devon from the cafe on Fourth, Mom\n\nMENTION: the barista\nCONTEXT: made me laugh`);
    expect(buildResolutionUser({ name: 'M', relationship: 'nurse', context: 'x' }, ['Mom'])).toContain('MENTION: M (nurse)');
  });

  it('asks for the listed name verbatim or an empty string', () => {
    expect(RESOLUTION_INSTRUCTIONS).toContain('EXACTLY as listed');
    expect(RESOLUTION_INSTRUCTIONS).toContain('empty string');
    expect(RESOLUTION_INSTRUCTIONS).toContain('{ "knownAs": "string" }');
  });
});

describe('knownSubjectsFor', () => {
  it('lists each person as the model knows them, in roster order', () => {
    expect(
      knownSubjectsFor([
        { knownAs: 'Marcus the ER nurse' },
        { knownAs: 'my sister' },
      ]),
    ).toEqual(['Marcus the ER nurse', 'my sister']);
  });
});

describe('enrichment prompt', () => {
  it('carries the seed-pack nickname examples and the roster kinds', () => {
    const text = enrichmentInstructions(['The Nurse', 'Aisle Seven']);
    expect(text).toContain('The Nurse, Aisle Seven');
    for (const kind of ['roster', 'friend', 'family', 'other']) expect(text).toContain(`"${kind}"`);
    expect(text).toContain('never copy');
  });

  it('lists the new people with their contexts above the stripped entry', () => {
    const user = buildEnrichmentUser(WEEK, [
      { name: 'Priya', relationship: 'best friend', context: 'came over' },
    ]);
    expect(user).toContain('NEW PEOPLE:\n- Priya (best friend): came over\n');
    expect(user).toContain('ENTRY:\n"""\nMonday.');
    expect(user).not.toContain('Standings');
  });
});
