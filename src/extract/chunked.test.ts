import { describe, expect, it } from 'vitest';
import { ContextSizeExceededError } from '../../modules/foundation-models/src/errors';
import type { RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';
import { NOTE_MAX_CHARS, type Note } from '../store/notes';
import { CHUNK_CHARS, chunkNotes, ExtractionStoppedError, extractNotes, MIN_NOTE_CHARS, WeekTooLongError } from './chunked';
import type { Respond } from './extract-week';
import type { RosterPerson } from './link';
import { DETECTION_SCHEMA, ENRICHMENT_SCHEMA, RESOLUTION_SCHEMA } from './schema';

const note = (i: number, text: string): Note => ({ id: `n${i}`, weekId: 'w', writtenOn: `2026-11-0${(i % 7) + 2}`, text, createdAt: '', updatedAt: '' });
const filler = (n: number) => 'We talked about nothing much. '.repeat(Math.ceil(n / 30)).slice(0, n);
const NAMES = /\b(Rhea|Theo|Devon|Marcus|Priya)\b/g;

/**
 * A model whose window holds `limit` prompt characters (or rejects what `tooBig` says); detects
 * the names it is shown, or the given labels.
 */
function windowRespond(limit: number, options: { labels?: readonly string[]; tooBig?: (prompt: string) => boolean } = {}) {
  const prompts: string[] = [];
  const respond: Respond = (async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
    if (req.prompt.length > limit || options.tooBig?.(req.prompt)) throw new ContextSizeExceededError('context size exceeded');
    prompts.push(req.prompt);
    const names = options.labels ? options.labels.filter((l) => req.prompt.includes(l)) : [...new Set(req.prompt.match(NAMES) ?? [])];
    let json: unknown;
    if (req.schema === DETECTION_SCHEMA)
      json = { persons: names.map((name) => ({ name, kind: 'person', kindConfidence: 0.8, relationship: '', relationshipConfidence: 0, valence: 0.1, context: name, triggeredParts: [] })) };
    else if (req.schema === ENRICHMENT_SCHEMA) json = { people: names.map((n) => ({ label: n, rosterKind: 'roster', firstName: n, nicknames: [`${n} One`, 'Chalk Bag', 'Rack Row'], traits: [] })) };
    else if (req.schema === RESOLUTION_SCHEMA) json = { knownAs: 'Nobody' };
    return { content: '', json: json as T, inputTokens: 1, outputTokens: 1, seconds: 0 };
  }) as Respond;
  return { respond, prompts };
}

/** A model that detects, chunk by chunk, the given label sets as one new person each. */
function labelSetRespond(sets: readonly (readonly string[])[]) {
  let chunk = -1;
  return (async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
    let json: unknown;
    if (req.schema === DETECTION_SCHEMA) {
      chunk += 1;
      json = { persons: sets[chunk].map((name) => ({ name, kind: 'person', kindConfidence: 0.8, relationship: '', relationshipConfidence: 0, valence: 0.1, context: name, triggeredParts: [] })) };
    } else if (req.schema === ENRICHMENT_SCHEMA) json = { people: [] };
    else json = { knownAs: 'Nobody' };
    return { content: '', json: json as T, inputTokens: 1, outputTokens: 1, seconds: 0 };
  }) as Respond;
}

describe('chunkNotes (goodparts-kzmx)', () => {
  it('groups whole notes in order up to the budget, never splitting a note', () => {
    const notes = [note(0, filler(1000)), note(1, filler(1000)), note(2, filler(NOTE_MAX_CHARS)), note(3, 'Short.'), note(4, filler(NOTE_MAX_CHARS))];
    const chunks = chunkNotes(notes);
    expect(chunks.map((c) => c.map((n) => n.id))).toEqual([['n0', 'n1'], ['n2', 'n3'], ['n4']]);
    expect(chunks.flat()).toEqual(notes);
  });

  it('keeps a small week as one chunk', () => {
    expect(chunkNotes([note(0, 'a'), note(1, 'b')])).toHaveLength(1);
    expect(CHUNK_CHARS).toBeGreaterThan(NOTE_MAX_CHARS);
  });
});

describe('extractNotes (goodparts-kzmx)', () => {
  // A synthetic oversized week: seven notes at the per-note cap, a name in each, ~14,000 characters.
  const oversized = ['Rhea', 'Theo', 'Devon', 'Theo', 'Marcus', 'Priya', 'Rhea'].map((name, i) => note(i, `${name} came by. ${filler(NOTE_MAX_CHARS - 20)}`));

  it('reads every note of a week too long for one call, and makes one person of a name in two chunks', async () => {
    const { respond, prompts } = windowRespond(5000);
    const out = await extractNotes(oversized, [], { respond, nicknameExamples: [] });
    for (const n of oversized) expect(prompts.some((p) => p.includes(n.text.trim()))).toBe(true);
    expect(out.newPeople.map((p) => p.knownAs).sort()).toEqual(['Devon', 'Marcus', 'Priya', 'Rhea', 'Theo']);
    const theo = out.newPeople.findIndex((p) => p.knownAs === 'Theo');
    expect(out.mentions.filter((m) => m.label === 'Theo').map((m) => m.newPersonIndex)).toEqual([theo, theo]);
  });

  it('splits a chunk the model cannot hold, down to single notes', async () => {
    const { respond, prompts } = windowRespond(2100);
    const out = await extractNotes(oversized, [], { respond, nicknameExamples: [] });
    expect(out.newPeople).toHaveLength(5);
    for (const n of oversized) expect(prompts.some((p) => p.includes(n.text.trim()))).toBe(true);
  });

  it('shortens a single note for the model only, and leaves the given notes untouched', async () => {
    const { respond, prompts } = windowRespond(1200);
    const before = oversized.map((n) => n.text);
    const out = await extractNotes(oversized.slice(0, 1), [], { respond, nicknameExamples: [] });
    expect(out.newPeople.map((p) => p.knownAs)).toEqual(['Rhea']);
    expect(prompts.some((p) => p.includes('…'))).toBe(true);
    expect(oversized.map((n) => n.text)).toEqual(before);
  });

  it('tries the note at MIN_NOTE_CHARS before giving up, so a note just over it is still read', async () => {
    const short = note(0, `Rhea came by. ${filler(330)}TAIL`);
    const { respond, prompts } = windowRespond(5000, { tooBig: (p) => p.includes('TAIL') });
    const out = await extractNotes([short], [], { respond, nicknameExamples: [] });
    expect(out.newPeople.map((p) => p.knownAs)).toEqual(['Rhea']);
    const read = prompts.find((p) => p.includes('Rhea came by.')) ?? '';
    expect(read).toContain(`${short.text.slice(0, 40)}`);
  });

  it('gives up with WeekTooLongError when even a shortened note does not fit', async () => {
    const { respond } = windowRespond(MIN_NOTE_CHARS - 1);
    await expect(extractNotes(oversized.slice(0, 1), [], { respond, nicknameExamples: [] })).rejects.toBeInstanceOf(WeekTooLongError);
  });

  it('links to the stored roster as before, and never stores a provisional id', async () => {
    const roster: RosterPerson[] = [{ id: 'theo', knownAs: 'Theo', nickname: 'Spotter', firstName: 'Theo', kind: 'roster', aliases: [] }];
    const { respond } = windowRespond(5000);
    const out = await extractNotes(oversized, roster, { respond, nicknameExamples: [] });
    expect(out.mentions.filter((m) => m.label === 'Theo').map((m) => m.link)).toEqual([
      { kind: 'linked', personId: 'theo' },
      { kind: 'linked', personId: 'theo' },
    ]);
    expect(JSON.stringify(out)).not.toContain('provisional-new-person');
  });

  it('keeps "Sam from work" and "Sam from the gym" in different chunks two people', async () => {
    const notes = [note(0, `Lunch with Sam from work. ${filler(NOTE_MAX_CHARS - 40)}`), note(1, `Spotted Sam from the gym. ${filler(NOTE_MAX_CHARS - 40)}`)];
    const { respond } = windowRespond(5000, { labels: ['Sam from work', 'Sam from the gym'] });
    const out = await extractNotes(notes, [], { respond, nicknameExamples: [] });
    expect(out.newPeople.map((p) => p.knownAs)).toEqual(['Sam from work', 'Sam from the gym']);
    expect(out.mentions.map((m) => m.newPersonIndex)).toEqual([0, 1]);
  });

  it('folds "Theo" and "Theo the climber" across chunks into one person with both labels', async () => {
    const notes = [note(0, `Coffee with Theo. ${filler(NOTE_MAX_CHARS - 40)}`), note(1, `Theo the climber texted. ${filler(NOTE_MAX_CHARS - 40)}`)];
    const { respond } = windowRespond(5000, { labels: ['Theo the climber', 'Theo'] });
    const out = await extractNotes(notes, [], { respond, nicknameExamples: [] });
    expect(out.newPeople).toHaveLength(1);
    expect(out.newPeople[0].aliases).toEqual(expect.arrayContaining(['Theo', 'Theo the climber']));
    expect(out.mentions.every((m) => m.newPersonIndex === 0)).toBe(true);
  });

  it('fills a person in from a later chunk when the first chunk\'s enrichment missed them', async () => {
    const notes = [note(0, `Coffee with Theo. ${filler(NOTE_MAX_CHARS - 40)}`), note(1, `Theo again. ${filler(NOTE_MAX_CHARS - 40)}`)];
    let enrichments = 0;
    const base = windowRespond(5000, { labels: ['Theo'] }).respond;
    const respond: Respond = (async (req: RespondRequest) => {
      if (req.schema === ENRICHMENT_SCHEMA && ++enrichments === 1) return { content: '', json: { people: [] }, inputTokens: 1, outputTokens: 1, seconds: 0 };
      return base(req);
    }) as Respond;
    const out = await extractNotes(notes, [], { respond, nicknameExamples: [] });
    expect(out.newPeople).toHaveLength(1);
    expect(out.newPeople[0]).toMatchObject({ kind: 'roster', nickname: 'Chalk Bag', firstName: 'Theo' });
  });

  it('finds the one week person a chunk fits, so three chunks of two Sams stay two people', async () => {
    const notes = [
      note(0, `Sam and Sam from work at lunch. ${filler(NOTE_MAX_CHARS - 40)}`),
      note(1, `Sam, I mean Sam from the gym. ${filler(NOTE_MAX_CHARS - 40)}`),
      note(2, `Sam again, Sam from the gym. ${filler(NOTE_MAX_CHARS - 40)}`),
    ];
    const respond = labelSetRespond([['Sam', 'Sam from work'], ['Sam', 'Sam from the gym'], ['Sam', 'Sam from the gym']]);
    const out = await extractNotes(notes, [], { respond, nicknameExamples: [] });
    expect(out.newPeople).toHaveLength(2);
  });

  it('never keeps a nickname equal to the merged first name, and merges traits ignoring case', async () => {
    const notes = [note(0, `Theo came by. ${filler(NOTE_MAX_CHARS - 30)}`), note(1, `Theo again. ${filler(NOTE_MAX_CHARS - 30)}`)];
    const enrichments = [
      { label: 'Theo', rosterKind: 'roster', firstName: '', nicknames: ['Scout', 'Scout Two'], traits: ['Calm', 'Patient'] },
      { label: 'Theo', rosterKind: 'roster', firstName: 'Scout', nicknames: ['Spotter', 'Spotter Two'], traits: ['calm', 'Funny', 'Generous'] },
    ];
    let call = 0;
    const base = windowRespond(5000, { labels: ['Theo'] }).respond;
    const respond: Respond = (async (req: RespondRequest) => {
      if (req.schema === ENRICHMENT_SCHEMA) return { content: '', json: { people: [enrichments[call++]] }, inputTokens: 1, outputTokens: 1, seconds: 0 };
      return base(req);
    }) as Respond;
    const out = await extractNotes(notes, [], { respond, nicknameExamples: [] });
    expect(out.newPeople[0]).toMatchObject({ firstName: 'Scout', nickname: 'Spotter', traits: ['Calm', 'Patient', 'Funny', 'Generous'] });
  });

  it('never keeps a nickname that carries a word of the merged first name (goodparts-a81z)', async () => {
    const notes = [note(0, `Theo came by. ${filler(NOTE_MAX_CHARS - 30)}`), note(1, `Theo again. ${filler(NOTE_MAX_CHARS - 30)}`)];
    const enrichments = [
      { label: 'Theo', rosterKind: 'roster', firstName: '', nicknames: ['Ann Arbor', 'Quiet Ann'], traits: ['Calm', 'Patient'] },
      { label: 'Theo', rosterKind: 'roster', firstName: 'Scout Ann', nicknames: ['Spotter', 'Spotter Two'], traits: ['calm', 'Funny', 'Generous'] },
    ];
    let call = 0;
    const base = windowRespond(5000, { labels: ['Theo'] }).respond;
    const respond: Respond = (async (req: RespondRequest) => {
      if (req.schema === ENRICHMENT_SCHEMA) return { content: '', json: { people: [enrichments[call++]] }, inputTokens: 1, outputTokens: 1, seconds: 0 };
      return base(req);
    }) as Respond;
    const out = await extractNotes(notes, [], { respond, nicknameExamples: [] });
    expect(out.newPeople[0]).toMatchObject({ firstName: 'Scout Ann', nickname: 'Spotter' });
  });

  it('shows later chunks the stored roster only: an ambiguous link names stored people, never this week\'s', async () => {
    const { respond, prompts } = windowRespond(5000);
    await extractNotes(oversized, [], { respond, nicknameExamples: [] });
    const later = prompts.filter((p) => p.includes('Priya came by.'));
    expect(later.length).toBeGreaterThan(0);
    for (const p of later) expect(p).not.toMatch(/Spotter|Rhea One|Theo One/);
  });

  it('stops before the next model call once the signal fires mid-week, so no further chunk, split or retry starts (goodparts-sxxu)', async () => {
    const notes = [note(0, `Rhea. ${filler(2000)}`), note(1, `Theo. ${filler(2000)}`), note(2, `Devon. ${filler(2000)}`)];
    const controller = new AbortController();
    const inner = windowRespond(4000);
    let callsAfterAbort = 0;
    const respond: Respond = (async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
      if (controller.signal.aborted) callsAfterAbort += 1;
      const out = await inner.respond<T>(req);
      // The expiry lands while the first chunk's enrichment answer is in flight.
      if (req.schema === ENRICHMENT_SCHEMA) controller.abort();
      return out;
    }) as Respond;
    await expect(extractNotes(notes, [], { respond, nicknameExamples: [], signal: controller.signal })).rejects.toBeInstanceOf(ExtractionStoppedError);
    expect(callsAfterAbort).toBe(0);
    expect(inner.prompts.length).toBeLessThan(4);
  });

  it('runs to the end without a signal, and with one that never fires', async () => {
    const notes = [note(0, 'Rhea.'), note(1, 'Theo.')];
    const { respond } = windowRespond(10_000);
    const out = await extractNotes(notes, [], { respond, nicknameExamples: [], signal: new AbortController().signal });
    expect(out.newPeople.map((p) => p.knownAs).sort()).toEqual(['Rhea', 'Theo']);
  });

  it('lets any other error through', async () => {
    const respond: Respond = (async () => {
      throw new TypeError('bug');
    }) as Respond;
    await expect(extractNotes(oversized, [], { respond, nicknameExamples: [] })).rejects.toThrow('bug');
  });
});
