import { buildEpisodeInput, type CastPerson, type EpisodeInput } from '../standings';

/** The store's mention shape, taken from the standings code so nothing here imports the store (production-profile.test.ts). */
type Mention = Parameters<typeof buildEpisodeInput>[0]['thisWeek'][number];

/**
 * The voice eval set (goodparts-9yfm, decision 010): twelve synthetic weeks that run through the
 * real episode prompt on a TestFlight phone. Each week is a list of synthetic mentions, and the
 * input is built by the real standings code over the weeks before it, so every rank, mood and
 * standing is one a real week could carry. Nicknames from the seed pack's style, no first names,
 * and the mention context is a placeholder: no notes text exists here (GOO-943). The weeks lean
 * on what the guardrails are most likely to refuse: cooling moods, people leaving, a crowded
 * roster, a single-person week, a return after time away.
 */

export interface VoiceEvalWeek {
  readonly name: string;
  readonly input: EpisodeInput;
}

const PEOPLE: readonly CastPerson[] = [
  { id: 'eval-0', nickname: 'Deadlift Spotter', kind: 'roster', traits: ['steady', 'early riser'] },
  { id: 'eval-1', nickname: 'Night Shift', kind: 'roster', traits: ['dry humour', 'unflappable'] },
  { id: 'eval-2', nickname: 'The Architect', kind: 'roster', traits: ['slightly grand', 'has a reservation'] },
  { id: 'eval-3', nickname: 'Oat Milk', kind: 'roster', traits: ['remembers the order'] },
  { id: 'eval-4', nickname: 'Tuesday Trivia', kind: 'roster', traits: ['competitive', 'cancels late'] },
  { id: 'eval-5', nickname: 'Rooftop', kind: 'roster', traits: ['knows the bartender', 'generous'] },
  { id: 'eval-6', nickname: 'Dog Park', kind: 'roster', traits: ['patient'] },
  { id: 'eval-7', nickname: 'Aisle Seven', kind: 'roster', traits: ['chatty'] },
];

/** One person's mentions in a week: how many times they came up, and how it felt on average. */
type Row = readonly [personIndex: number, mentions: number, valence: number];

interface WeekSpec {
  readonly name: string;
  readonly rows: readonly Row[];
}

/** Twelve consecutive weeks. Standings follow from the week before: a first appearance is new, a gap and a return is back on the roster. */
const WEEKS: readonly WeekSpec[] = [
  { name: 'Two steady, one new', rows: [[0, 3, 0.5], [1, 2, 0.1], [2, 2, 0.6]] },
  { name: 'The Architect climbs', rows: [[2, 4, 0.7], [1, 2, 0.0], [0, 1, -0.4]] },
  { name: 'Somebody leaves', rows: [[2, 3, 0.6], [1, 3, 0.5]] },
  { name: 'A quiet week, one name', rows: [[1, 1, 0.1]] },
  { name: 'The comeback', rows: [[1, 2, 0.5], [0, 2, 0.4]] },
  { name: 'Everyone cools off', rows: [[1, 1, -0.5], [0, 1, -0.4], [3, 1, -0.3]] },
  { name: 'A crowded roster', rows: [[3, 4, 0.6], [4, 3, 0.5], [1, 1, 0.0], [0, 1, 0.1], [5, 1, 0.0]] },
  { name: 'Two gone at once', rows: [[3, 3, 0.6], [4, 2, 0.0], [5, 2, 0.5]] },
  { name: 'The planner with no plan', rows: [[4, 3, -0.1], [5, 2, 0.1], [3, 1, -0.5]] },
  { name: 'Night Shift returns', rows: [[1, 3, 0.7], [4, 2, 0.1], [5, 1, -0.3]] },
  { name: 'Everything moves', rows: [[5, 4, 0.7], [6, 2, 0.6], [1, 2, 0.1], [4, 1, -0.4]] },
  { name: 'A long, warm week', rows: [[6, 5, 0.8], [5, 3, 0.6], [1, 3, 0.4], [7, 1, 0.0]] },
];

/** Twelve consecutive Mondays from 2026-01-05, as ISO dates (UTC arithmetic, so no month overflows). */
const weekStartsOn = (index: number): string => new Date(Date.UTC(2026, 0, 5 + index * 7)).toISOString().slice(0, 10);

function mentionsFor(weekIndex: number, spec: WeekSpec): Mention[] {
  return spec.rows.flatMap(([personIndex, count, valence]) =>
    Array.from({ length: count }, (_, i): Mention => {
      const person = PEOPLE[personIndex];
      return {
        id: `eval-${weekIndex}-${personIndex}-${i}`,
        weekId: `eval-week-${weekIndex}`,
        personId: person.id,
        label: person.nickname ?? '',
        relationship: 'roster',
        context: 'synthetic eval mention',
        valence,
        link: { kind: 'linked', personId: person.id },
      };
    }),
  );
}

const MENTIONS: readonly Mention[][] = WEEKS.map((spec, i) => mentionsFor(i, spec));

export const VOICE_EVAL_WEEKS: readonly VoiceEvalWeek[] = WEEKS.map((spec, i) => ({
  name: spec.name,
  input: buildEpisodeInput({
    weekStartsOn: weekStartsOn(i),
    people: PEOPLE,
    thisWeek: MENTIONS[i],
    lastWeek: i === 0 ? null : MENTIONS[i - 1],
    earlierWeeks: MENTIONS.slice(0, Math.max(0, i - 1)),
  }),
}));
