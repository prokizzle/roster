import { ContextSizeExceededError } from '../../modules/foundation-models/src/errors';
import { nicknameCarriesName } from '../episode/names';
import { type Note, weekNotesText } from '../store/notes';
import type { NewPerson } from '../store/roster-store';
import { type ExtractDeps, type ExtractedMention, extractWeek, type Respond, type Usage, type WeekExtraction } from './extract-week';
import { canonical, type RosterPerson } from './link';
import { foldIntoNewPeople, type ProvisionalPerson, sameNewPerson } from './new-people';
import { MAX_TRAITS } from './schema';

/**
 * A week's notes in pieces the on-device model can hold (goodparts-kzmx). Each note is capped
 * (NOTE_MAX_CHARS), but a week of them joined is not, and a week too long for the context window
 * failed on every retry. The notes are read in chunks of whole notes, in order; a chunk the model
 * still cannot hold is split, and a single note it cannot hold is shortened for the model only.
 * The stored notes are never changed.
 *
 * Every chunk links against the stored roster only. Its new people are folded into the week's by
 * the strict rules a single call uses, so "Theo" in Monday's chunk and "Theo" in Friday's are one
 * new person, and "Sam from work" and "Sam from the gym" stay two.
 */

/** Characters of joined notes per chunk to start with; the model's answer shares the window. */
export const CHUNK_CHARS = 2400;
/** Below this, a single note is not shortened further: the week cannot be read. */
export const MIN_NOTE_CHARS = 200;

/**
 * The run's signal fired while a week was in pieces (goodparts-sxxu): the nightly task's expiry or
 * its deadline. No further chunk, split or shortened retry starts; the caller leaves the week pending.
 */
export class ExtractionStoppedError extends Error {
  constructor() {
    super('extraction stopped before the next model call');
    this.name = 'ExtractionStoppedError';
  }
}

/** The deps with the run's stop; `extractNotes` checks it before every model call. */
export interface ChunkedDeps extends ExtractDeps {
  signal?: AbortSignal;
}

/** Even one note, shortened to MIN_NOTE_CHARS, does not fit the model's context window. */
export class WeekTooLongError extends Error {
  constructor() {
    super('a week of notes does not fit the on-device context window');
    this.name = 'WeekTooLongError';
  }
}

/** Whole notes, in order, grouped up to `budget` characters; a longer note is a chunk of its own. */
export function chunkNotes(notes: readonly Note[], budget = CHUNK_CHARS): Note[][] {
  const chunks: Note[][] = [];
  let current: Note[] = [];
  let size = 0;
  for (const note of notes) {
    const cost = note.writtenOn.length + note.text.length + 2;
    if (current.length > 0 && size + cost > budget) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current = [...current, note];
    size += cost;
  }
  return current.length > 0 ? [...chunks, current] : chunks;
}

/** The note shortened for the model: halved, never below MIN_NOTE_CHARS (ellipsis included). */
const shortened = (note: Note): Note | null => {
  if (note.text.length <= MIN_NOTE_CHARS) return null;
  const keep = Math.max(Math.floor(note.text.length / 2), MIN_NOTE_CHARS) - 1;
  return { ...note, text: `${note.text.slice(0, keep).trimEnd()}…` };
};

const union = (a: readonly string[], b: readonly string[]): string[] => [...a, ...b.filter((x) => !a.includes(x))];

/** Whether every label one chunk used for a person fits every label the week has for another. */
const allFit = (known: ProvisionalPerson, labels: readonly string[]): boolean =>
  labels.every((label) => known.labels.every((l) => canonical(l) === canonical(label) || sameNewPerson(l, label)));

/**
 * One person seen in two chunks. A chunk whose enrichment missed the person leaves the defaults
 * (kind `other`, no nickname); a later chunk that described them fills those in, so the person is
 * not left out of the episode. What an earlier chunk did say is kept.
 */
const mergePerson = (known: NewPerson, later: NewPerson, labels: readonly string[]): NewPerson => {
  const firstName = known.firstName ?? later.firstName;
  const aliases = union(known.aliases, labels);
  // As parseEnrichment does (goodparts-a81z): a nickname carrying the merged person's first name or
  // a name in their labels would let it through every nickname-only surface, the episode prompt among them.
  const self = { id: 'self', knownAs: known.knownAs, nickname: null, firstName, aliases };
  const safe = (n: string | null): n is string => n !== null && !nicknameCarriesName(n, [self]);
  return {
    ...known,
    kind: known.kind === 'other' ? later.kind : known.kind,
    nickname: [known.nickname, later.nickname].find(safe) ?? null,
    firstName,
    traits: unionIgnoringCase(known.traits, later.traits).slice(0, MAX_TRAITS),
    aliases,
  };
};

/** As cleanTraits does: one spelling per trait, the first one kept. */
const unionIgnoringCase = (a: readonly string[], b: readonly string[]): string[] =>
  [...a, ...b].filter((t, i, all) => all.findIndex((o) => o.toLowerCase() === t.toLowerCase()) === i);

/**
 * Adds one chunk's new people to the week's, by the same strict folding a single call uses
 * (new-people.ts): "Mom" and "my mother" meet, "Sam from work" and "Sam from the gym" do not.
 * A chunk person joins only when all its labels fit; its labels become the person's aliases.
 * Returns the merged people and, per chunk person, their index in it.
 */
function foldChunkPeople(
  people: readonly NewPerson[],
  labels: readonly ProvisionalPerson[],
  chunk: readonly NewPerson[],
): { people: NewPerson[]; labels: ProvisionalPerson[]; indexes: number[] } {
  let nextPeople = [...people];
  let nextLabels = [...labels];
  const indexes: number[] = [];
  for (const person of chunk) {
    const own = union([person.knownAs], person.aliases);
    // Every week person all of this chunk person's labels fit; the strict fold picks among them,
    // and one that fits alone is it ("Sam" + "Sam from the gym" finds the gym Sam, not the first Sam).
    const fitting = nextLabels.flatMap((l, i) => (allFit(l, own) ? [i] : []));
    const folded = foldIntoNewPeople(nextLabels, person.knownAs).index;
    const index = fitting.includes(folded) ? folded : fitting.length === 1 ? fitting[0] : -1;
    if (index !== -1) {
      nextPeople = nextPeople.map((p, i) => (i === index ? mergePerson(p, person, own) : p));
      nextLabels = nextLabels.map((l, i) => (i === index ? { labels: union(l.labels, own) } : l));
      indexes.push(index);
    } else {
      indexes.push(nextPeople.length);
      nextPeople = [...nextPeople, person];
      nextLabels = [...nextLabels, { labels: own }];
    }
  }
  return { people: nextPeople, labels: nextLabels, indexes };
}

const addUsage = (a: Usage, b: Usage): Usage => ({
  calls: a.calls + b.calls,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  seconds: a.seconds + b.seconds,
});

/**
 * Extracts a week from its notes, chunk by chunk, as one WeekExtraction over the stored roster.
 * Once `deps.signal` fires, the next model call, whichever chunk or retry it belongs to, throws
 * ExtractionStoppedError instead; a call already in flight finishes, since the model is not interruptible.
 * A signal that fires during the week's last call stops nothing: the extraction is complete, and the
 * caller keeps it. The check guards model work, which is what the expiry forbids; the store writes
 * that follow are local and quick, and redoing a finished week next run would cost the same model calls again.
 */
export async function extractNotes(notes: readonly Note[], roster: readonly RosterPerson[], deps: ChunkedDeps): Promise<WeekExtraction> {
  const { signal, ...rest } = deps;
  const respond: Respond = (request) => {
    if (signal?.aborted) throw new ExtractionStoppedError();
    return rest.respond(request);
  };
  const chunkDeps: ExtractDeps = { ...rest, respond };
  const queue: Note[][] = chunkNotes(notes);
  let mentions: ExtractedMention[] = [];
  let newPeople: NewPerson[] = [];
  let labels: ProvisionalPerson[] = [];
  let usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, seconds: 0 };
  while (queue.length > 0) {
    const chunk = queue.shift() as Note[];
    let part: WeekExtraction;
    try {
      part = await extractWeek(weekNotesText(chunk), roster, chunkDeps);
    } catch (error) {
      if (!(error instanceof ContextSizeExceededError)) throw error;
      if (chunk.length > 1) {
        const mid = Math.ceil(chunk.length / 2);
        queue.unshift(chunk.slice(0, mid), chunk.slice(mid));
        continue;
      }
      const shorter = shortened(chunk[0]);
      if (shorter === null) throw new WeekTooLongError();
      queue.unshift([shorter]);
      continue;
    }
    const folded = foldChunkPeople(newPeople, labels, part.newPeople);
    const rebased = part.mentions.map((m) => (m.newPersonIndex === undefined ? m : { ...m, newPersonIndex: folded.indexes[m.newPersonIndex] }));
    mentions = [...mentions, ...rebased];
    newPeople = folded.people;
    labels = folded.labels;
    usage = addUsage(usage, part.usage);
  }
  return { mentions, newPeople, usage };
}
