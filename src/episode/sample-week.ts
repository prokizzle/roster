import type { NewMention, NewPerson, RosterStore } from '../store/roster-store';

/**
 * A synthetic roster and two extracted weeks, so a TestFlight phone can run the real episode path
 * (PCC when entitled, on device otherwise) before extraction is wired in (goodparts-0pp). Names are
 * synthetic (GOO-943): no journal data, no real people.
 *
 * Seeding is idempotent, and repeatable across weeks:
 * - People are matched by `knownAs`; a known person is never added twice.
 * - Mentions are matched by their context text. `addMentions` commits one row at a time, so a
 *   seed interrupted midway is completed on the next tap, never frozen.
 * - A week that already holds a different sample set (last run's current week, once the calendar
 *   moved on) is left exactly as it is.
 * - Only the current week is re-marked on every call, so its `extractedAt` passes the stored
 *   episode's `writtenAt` and the episode is written again rather than reused. A prior week keeps
 *   the stamp it got when first seeded.
 */
export const SAMPLE_PEOPLE: readonly NewPerson[] = [
  { knownAs: 'Theo from the gym', kind: 'roster', nickname: 'Deadlift Spotter', firstName: 'Theo', traits: ['steady', 'early riser'], aliases: ['Theo'] },
  { knownAs: 'Marcus the ER nurse', kind: 'roster', nickname: 'Night Shift', firstName: 'Marcus', traits: ['dry humour', 'unflappable'], aliases: ['Marcus'] },
  { knownAs: 'Priya from work', kind: 'friend', nickname: 'Spreadsheet Queen', firstName: 'Priya', traits: ['precise', 'generous'], aliases: ['Priya'] },
];

export interface SampleWeek {
  /** Days before the current week's Monday. */
  weeksAgo: number;
  mentions: readonly (readonly [personIndex: number, context: string, valence: number])[];
}

export const SAMPLE_WEEKS: readonly SampleWeek[] = [
  {
    weeksAgo: 1,
    mentions: [
      [0, 'Spotted my last set and then talked me out of a fourth coffee.', 0.5],
      [1, 'Texted at 3 a.m. between patients, still funnier than anyone awake.', 0.5],
      [2, 'Rebuilt the budget sheet after I broke it. Did not say a word about it.', 0.25],
    ],
  },
  {
    weeksAgo: 0,
    mentions: [
      [0, 'Skipped Tuesday without a message, which is not like him.', -0.25],
      [0, 'Back Thursday. New shoes, same spot, no explanation.', 0.25],
      [1, 'Cancelled dinner for a double shift. Third time this month.', -0.5],
      [2, 'Brought two coffees to the Monday meeting and gave me the better one.', 0.75],
    ],
  },
];

const DAY_MS = 86_400_000;
const dateOf = (iso: string): Date => new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
const isoDate = (d: Date): string => d.toISOString().slice(0, 10);
const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Today's calendar date where the phone is (YYYY-MM-DD), not the UTC date. */
export function localIsoDate(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** The Monday of the ISO week `date` (YYYY-MM-DD) falls in. */
export function mondayOf(date: string): string {
  const d = dateOf(date);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  return isoDate(new Date(d.getTime() - daysSinceMonday * DAY_MS));
}

const weeksBefore = (monday: string, weeks: number): string => isoDate(new Date(dateOf(monday).getTime() - weeks * 7 * DAY_MS));

const ALL_SAMPLE_CONTEXTS = new Set(SAMPLE_WEEKS.flatMap((w) => w.mentions.map((m) => m[1])));

/** The sample mentions `week` still lacks; none when it already holds a different sample set. */
function missingMentions(seeded: ReadonlySet<string>, sample: SampleWeek): SampleWeek['mentions'] {
  const own = new Set(sample.mentions.map((m) => m[1]));
  for (const context of seeded) if (ALL_SAMPLE_CONTEXTS.has(context) && !own.has(context)) return [];
  return sample.mentions.filter((m) => !seeded.has(m[1]));
}

async function samplePeopleIds(store: RosterStore): Promise<string[]> {
  const existing = await store.listPeople();
  const ids: string[] = [];
  for (const person of SAMPLE_PEOPLE) {
    const found = existing.find((p) => p.knownAs === person.knownAs);
    ids.push(found ? found.id : (await store.addPerson(person)).id);
  }
  return ids;
}

const toMention = (ids: readonly string[], [personIndex, context, valence]: SampleWeek['mentions'][number]): NewMention => ({
  label: SAMPLE_PEOPLE[personIndex].knownAs,
  relationship: SAMPLE_PEOPLE[personIndex].kind,
  context,
  valence,
  link: { kind: 'linked', personId: ids[personIndex] },
});

/** Seeds the sample roster and weeks; returns the current week's start date for the episode run. */
export async function seedSampleWeek(store: RosterStore, today: string = localIsoDate()): Promise<{ weekStartsOn: string }> {
  const monday = mondayOf(today);
  const ids = await samplePeopleIds(store);
  for (const sample of SAMPLE_WEEKS) {
    const week = await store.upsertWeek(weeksBefore(monday, sample.weeksAgo));
    const seeded = new Set((await store.mentionsForWeek(week.id)).map((m) => m.context));
    const missing = missingMentions(seeded, sample);
    if (missing.length > 0) await store.addMentions(week.id, missing.map((m) => toMention(ids, m)));
    // Only the current week is re-marked, so its episode is rewritten; a prior week keeps its stamp.
    if (sample.weeksAgo === 0 || week.status !== 'extracted') await store.markWeek(week.id, 'extracted');
  }
  return { weekStartsOn: monday };
}
