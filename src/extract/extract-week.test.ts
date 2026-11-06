import { describe, expect, it } from 'vitest';
import { ContextSizeExceededError } from '../../modules/foundation-models/src/errors';
import type { RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';
import { extractWeek, type Respond } from './extract-week';
import type { RosterPerson } from './link';
import { DETECTION_SCHEMA, ENRICHMENT_SCHEMA, RESOLUTION_SCHEMA } from './schema';

const ROSTER: RosterPerson[] = [
  { id: 'theo', knownAs: 'Theo from the gym', nickname: 'Deadlift Spotter', firstName: 'Theo', kind: 'roster', aliases: [] },
  { id: 'devon', knownAs: 'Devon from the cafe on Fourth', nickname: 'Fourth Street', firstName: 'Devon', kind: 'roster', aliases: [] },
];

const detection = (persons: unknown[]) => ({ persons });
const person = (name: string, over: Record<string, unknown> = {}) => ({
  name, kind: 'person', kindConfidence: 0.6, relationship: '', relationshipConfidence: 0, valence: 0.2, context: `about ${name}`, triggeredParts: [], ...over,
});

/** A respond() that answers by schema, records every request, and fails on anything unexpected. */
function fakeRespond(answers: { detection: unknown; resolution?: (prompt: string) => unknown; enrichment?: unknown }) {
  const calls: RespondRequest[] = [];
  const respond: Respond = async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
    calls.push(req);
    let json: unknown;
    if (req.schema === DETECTION_SCHEMA) json = answers.detection;
    else if (req.schema === RESOLUTION_SCHEMA && answers.resolution) json = answers.resolution(req.prompt);
    else if (req.schema === ENRICHMENT_SCHEMA && answers.enrichment !== undefined) json = answers.enrichment;
    else throw new Error(`unexpected call: ${JSON.stringify(req.schema).slice(0, 40)}`);
    return { content: JSON.stringify(json), json: json as T, inputTokens: 10, outputTokens: 5, seconds: 0.1 };
  };
  return { respond, calls };
}

describe('extractWeek', () => {
  it('links by the string rules without asking the model, and keeps only people', async () => {
    const { respond, calls } = fakeRespond({
      detection: detection([person('gym Theo'), person('the cafe guy'), person('Rex', { kind: 'pet' }), person('the standup', { kind: 'situation' })]),
    });
    const out = await extractWeek('Monday. Gym Theo. The cafe guy.', ROSTER, { respond, nicknameExamples: ['Aisle Seven'] });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ target: 'onDevice', schema: DETECTION_SCHEMA, temperature: 0.4 });
    expect(calls[0].instructions).toContain('You analyze a journal entry');
    expect(out.mentions.map((m) => [m.label, m.link])).toEqual([
      ['gym Theo', { kind: 'linked', personId: 'theo' }],
      ['the cafe guy', { kind: 'linked', personId: 'devon' }],
    ]);
    expect(out.newPeople).toEqual([]);
  });

  it('asks the model with the roster in the prompt for an open mention, and takes a listed name only', async () => {
    const { respond, calls } = fakeRespond({
      detection: detection([person('the barista', { relationship: 'cafe', context: 'remembered my order' }), person('Rhea')]),
      resolution: (prompt) => ({ knownAs: prompt.includes('MENTION: the barista') ? 'Devon from the cafe on Fourth' : 'Nobody' }),
      enrichment: { people: [{ label: 'Rhea', rosterKind: 'other', firstName: 'Rhea', nicknames: ['Aisle Seven', 'Night Shift'], traits: ['loud'] }] },
    });
    const out = await extractWeek('text', ROSTER, { respond, nicknameExamples: ['Aisle Seven'] });
    const resolutions = calls.filter((c) => c.schema === RESOLUTION_SCHEMA);
    expect(resolutions).toHaveLength(2);
    expect(resolutions[0].prompt).toContain('KNOWN SUBJECTS');
    expect(resolutions[0].prompt).toContain('Theo from the gym, Devon from the cafe on Fourth');
    expect(out.mentions[0].link).toEqual({ kind: 'linked', personId: 'devon' });
    expect(out.mentions[1].link).toEqual({ kind: 'new' });
    expect(out.mentions[1].newPersonIndex).toBe(0);
    expect(out.newPeople).toEqual([
      { knownAs: 'Rhea', kind: 'other', nickname: 'Aisle Seven', firstName: 'Rhea', traits: ['loud'], aliases: ['Rhea'] },
    ]);
  });

  it('keeps a model answer that names two roster rows ambiguous', async () => {
    const roster: RosterPerson[] = [
      { id: 'a', knownAs: 'Sam', nickname: null, firstName: 'Sam', kind: 'roster', aliases: [] },
      { id: 'b', knownAs: 'Sam', nickname: null, firstName: 'Sam', kind: 'friend', aliases: [] },
    ];
    const { respond } = fakeRespond({ detection: detection([person('Sam')]), resolution: () => ({ knownAs: 'Sam' }) });
    const out = await extractWeek('text', roster, { respond, nicknameExamples: [] });
    expect(out.mentions[0].link).toEqual({ kind: 'ambiguous', candidateIds: ['a', 'b'] });
  });

  it('skips the resolution call on an empty roster and enriches every new person in one call', async () => {
    const { respond, calls } = fakeRespond({
      detection: detection([person('Marcus', { relationship: 'nurse' }), person('marcus'), person('Priya', { relationship: 'best friend' })]),
      enrichment: {
        people: [
          { label: 'Marcus', rosterKind: 'roster', firstName: 'Marcus', nicknames: ['Night Shift', 'The Nurse'], traits: ['calm'] },
          { label: 'Priya', rosterKind: 'friend', firstName: 'Priya', nicknames: ['Spreadsheet Hour', 'The Planner'], traits: [] },
        ],
      },
    });
    const out = await extractWeek('text', [], { respond, nicknameExamples: ['Aisle Seven'] });
    expect(calls.map((c) => c.schema)).toEqual([DETECTION_SCHEMA, ENRICHMENT_SCHEMA]);
    expect(calls[1].prompt).toContain('NEW PEOPLE:\n- Marcus (nurse): about Marcus\n- Priya (best friend): about Priya');
    expect(out.newPeople.map((p) => [p.knownAs, p.kind, p.nickname, p.aliases])).toEqual([
      ['Marcus', 'roster', 'Night Shift', ['Marcus']],
      ['Priya', 'friend', 'Spreadsheet Hour', ['Priya']],
    ]);
    expect(out.mentions.map((m) => m.newPersonIndex)).toEqual([0, 0, 1]);
  });

  it('folds "Mom" and "my mother" into one new person on a cold start (goodparts-tws)', async () => {
    const { respond, calls } = fakeRespond({
      detection: detection([person('Mom', { relationship: 'mother' }), person('my mother', { relationship: 'mother' })]),
      enrichment: { people: [{ label: 'Mom', rosterKind: 'family', firstName: '', nicknames: ['Home Base', 'The Original'], traits: [] }] },
    });
    const out = await extractWeek('text', [], { respond, nicknameExamples: [] });
    expect(out.newPeople).toHaveLength(1);
    expect(out.newPeople[0].knownAs).toBe('Mom');
    expect(out.newPeople[0].aliases).toEqual(['Mom', 'my mother']);
    expect(out.mentions.map((m) => m.newPersonIndex)).toEqual([0, 0]);
    expect(calls.find((c) => c.schema === ENRICHMENT_SCHEMA)?.prompt).toContain('NEW PEOPLE:\n- Mom (mother): about Mom\n\nENTRY:');
  });

  it('attaches enrichment whose label the model reworded (goodparts-tws)', async () => {
    const { respond } = fakeRespond({
      detection: detection([person('Marcus', { relationship: 'nurse' })]),
      enrichment: { people: [{ label: 'Marcus (nurse)', rosterKind: 'roster', firstName: 'Marcus', nicknames: ['Night Shift', 'The Nurse'], traits: ['calm'] }] },
    });
    const out = await extractWeek('text', [], { respond, nicknameExamples: [] });
    expect(out.newPeople[0]).toMatchObject({ knownAs: 'Marcus', kind: 'roster', nickname: 'Night Shift', traits: ['calm'] });
  });

  it('picks a nickname against the stored name, not the reworded label (goodparts-a81z)', async () => {
    const { respond } = fakeRespond({
      detection: detection([person('Zorvath')]),
      enrichment: { people: [{ label: 'the climber', rosterKind: 'roster', firstName: '', nicknames: ['Zorvath Fan', 'Chalk Bag'], traits: [] }] },
    });
    const out = await extractWeek('text', [], { respond, nicknameExamples: [] });
    expect(out.newPeople[0]).toMatchObject({ knownAs: 'Zorvath', nickname: 'Chalk Bag' });
  });

  it('keeps a detected relationship out of the aliases, so "my friend" stays open later', async () => {
    const { respond } = fakeRespond({ detection: detection([person('Priya', { relationship: 'friend' })]), enrichment: { people: [] } });
    const out = await extractWeek('text', [], { respond, nicknameExamples: [] });
    expect(out.newPeople[0].aliases).toEqual(['Priya']);
    const priya: RosterPerson = { id: 'priya', ...out.newPeople[0], aliases: out.newPeople[0].aliases };
    const later = fakeRespond({ detection: detection([person('my friend')]), resolution: () => ({ knownAs: 'Nobody' }), enrichment: { people: [] } });
    const next = await extractWeek('text', [priya], { respond: later.respond, nicknameExamples: [] });
    expect(later.calls.map((c) => c.schema)).toContain(RESOLUTION_SCHEMA);
    expect(next.mentions[0].link).toEqual({ kind: 'new' });
  });

  it('sends a named mention that shares only a descriptor with the roster to the resolution call', async () => {
    const { respond, calls } = fakeRespond({
      detection: detection([person('Rhea from the gym')]),
      resolution: () => ({ knownAs: 'Nobody' }),
      enrichment: { people: [] },
    });
    const out = await extractWeek('text', ROSTER, { respond, nicknameExamples: [] });
    const resolutions = calls.filter((c) => c.schema === RESOLUTION_SCHEMA);
    expect(resolutions).toHaveLength(1);
    expect(resolutions[0].prompt).toContain('MENTION: Rhea from the gym');
    expect(out.mentions[0].link).toEqual({ kind: 'new' });
    expect(out.newPeople.map((p) => p.knownAs)).toEqual(['Rhea from the gym']);
  });

  it('keeps two CJK names as two new people', async () => {
    const { respond } = fakeRespond({ detection: detection([person('李明'), person('王芳')]), enrichment: { people: [] } });
    const out = await extractWeek('text', [], { respond, nicknameExamples: [] });
    expect(out.newPeople.map((p) => p.knownAs)).toEqual(['李明', '王芳']);
    expect(out.mentions.map((m) => m.newPersonIndex)).toEqual([0, 1]);
  });

  it('still returns a new person when enrichment leaves them out', async () => {
    const { respond } = fakeRespond({ detection: detection([person('Rhea')]), enrichment: { people: [] } });
    const out = await extractWeek('text', [], { respond, nicknameExamples: [] });
    expect(out.newPeople).toEqual([{ knownAs: 'Rhea', kind: 'other', nickname: null, firstName: null, traits: [], aliases: ['Rhea'] }]);
  });

  it('uses the tie-break seam before the model for an ambiguous mention', async () => {
    const roster: RosterPerson[] = [
      { id: 'a', knownAs: 'Sam from the gym', nickname: null, firstName: 'Sam', kind: 'roster', aliases: [] },
      { id: 'b', knownAs: 'Lee from the gym', nickname: null, firstName: 'Lee', kind: 'roster', aliases: [] },
    ];
    const { respond, calls } = fakeRespond({ detection: detection([person('the gym guy')]) });
    const out = await extractWeek('text', roster, { respond, nicknameExamples: [], tieBreak: async () => 'b' });
    expect(calls).toHaveLength(1);
    expect(out.mentions[0].link).toEqual({ kind: 'linked', personId: 'b' });
  });

  it('sums token usage across the calls', async () => {
    const { respond } = fakeRespond({ detection: detection([person('Rhea')]), enrichment: { people: [] } });
    const out = await extractWeek('text', [], { respond, nicknameExamples: [] });
    expect(out.usage).toEqual({ calls: 2, inputTokens: 20, outputTokens: 10, seconds: 0.2 });
  });
});

describe('extractWeek with a roster too big for one resolution call (goodparts-xa7f)', () => {
  // Synthetic: a long roster whose names alone overflow the resolution window, which the note does not.
  const BIG: RosterPerson[] = [
    ...Array.from({ length: 80 }, (_, i) => ({ id: `p${i}`, knownAs: `Person number ${i} from the long list`, nickname: null, firstName: null, kind: 'friend' as const, aliases: [] })),
    ...ROSTER,
  ];
  const LIMIT = 900;

  /** Resolution over a window of LIMIT prompt characters; names the listed subject the predicate picks. */
  function windowed(pick: (listed: string[]) => string) {
    const resolutionPrompts: string[] = [];
    const { respond } = fakeRespond({
      detection: detection([person('the barista', { relationship: 'cafe', context: 'remembered my order' })]),
      resolution: (prompt) => {
        if (prompt.length > LIMIT) throw new ContextSizeExceededError('context size exceeded');
        resolutionPrompts.push(prompt);
        const listed = BIG.map((p) => p.knownAs).filter((k) => prompt.includes(k));
        return { knownAs: pick(listed) };
      },
      enrichment: { people: [] },
    });
    return { respond, resolutionPrompts };
  }

  it('asks over parts of the roster instead of failing the week, and offers the answer without picking it', async () => {
    const { respond, resolutionPrompts } = windowed((listed) => (listed.includes('Devon from the cafe on Fourth') ? 'Devon from the cafe on Fourth' : ''));
    const out = await extractWeek('Coffee. The barista remembered my order.', BIG, { respond, nicknameExamples: [] });
    // Not linked: the part that answered empty may have held two cafe people.
    expect(out.mentions[0].link).toEqual({ kind: 'ambiguous', candidateIds: ['devon'] });
    expect(resolutionPrompts.length).toBeGreaterThan(1);
    // Every stored person was shown to the model in some part.
    for (const p of BIG) expect(resolutionPrompts.some((q) => q.includes(p.knownAs))).toBe(true);
  });

  it('keeps a mention ambiguous when two parts each name someone', async () => {
    const { respond } = windowed((listed) => listed.find((k) => k === 'Person number 3 from the long list' || k === 'Devon from the cafe on Fourth') ?? '');
    const out = await extractWeek('Coffee. The barista remembered my order.', BIG, { respond, nicknameExamples: [] });
    expect(out.mentions[0].link).toEqual({ kind: 'ambiguous', candidateIds: ['p3', 'devon'] });
  });

  it('leaves the mention to the string rules when one person never fit, even if another part answered', async () => {
    const huge = { id: 'huge', knownAs: `Someone ${'very '.repeat(200)}long`, nickname: null, firstName: null, kind: 'friend' as const, aliases: [] };
    const { respond } = fakeRespond({
      detection: detection([person('the barista')]),
      resolution: (prompt) => {
        if (prompt.length > LIMIT) throw new ContextSizeExceededError('context size exceeded');
        return { knownAs: prompt.includes('Devon from the cafe on Fourth') ? 'Devon from the cafe on Fourth' : '' };
      },
      enrichment: { people: [] },
    });
    const out = await extractWeek('Coffee. The barista.', [...BIG, huge], { respond, nicknameExamples: [] });
    expect(out.mentions[0].link).toEqual({ kind: 'new' });
  });

  it('falls back to the string rules when even one person does not fit, never to a too-long week', async () => {
    const { respond } = fakeRespond({
      detection: detection([person('the barista')]),
      resolution: () => {
        throw new ContextSizeExceededError('context size exceeded');
      },
      enrichment: { people: [] },
    });
    const out = await extractWeek('Coffee. The barista.', BIG, { respond, nicknameExamples: [] });
    expect(out.mentions[0].link).toEqual({ kind: 'new' });
  });
});
