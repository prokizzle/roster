import { SAMPLE_PEOPLE, SAMPLE_WEEKS } from '../episode/sample-week';
import { renderEpisode } from '../episode/prompt';
import { buildEpisodeInput, type CastPerson, type EpisodeInput } from '../episode/standings';
import type { RosterKind } from '../extract/schema';
import type { Mention } from '../store/roster-store';
import { SAMPLE_EPISODE } from './sample-episode';

/**
 * The sample week a reviewer can open on any device (goodparts-fzhh). Built in memory from the
 * synthetic people and weeks the TestFlight seed uses (`episode/sample-week.ts`), so it is the
 * same cast, but nothing here opens, reads or writes the protected store, and no model runs: the
 * episode prose is bundled (`sample-episode.ts`) and the standings come from the real standings
 * code over the sample weeks.
 */

export interface SamplePerson {
  nickname: string;
  kind: RosterKind;
  traits: readonly string[];
}

export interface SampleContent {
  people: readonly SamplePerson[];
  episode: { title: string; text: string };
  /** The computed standings the bundled prose has to agree with. */
  input: EpisodeInput;
}

const SAMPLE_WEEK_STARTS_ON = 'sample';

/** One sample week as the store would hold it, in memory only. */
function mentionsFor(weekIndex: number): Mention[] {
  return SAMPLE_WEEKS[weekIndex].mentions.map(([personIndex, context, valence], i) => ({
    id: `sample-${weekIndex}-${i}`,
    weekId: `sample-${weekIndex}`,
    personId: `sample-person-${personIndex}`,
    label: SAMPLE_PEOPLE[personIndex].knownAs,
    relationship: SAMPLE_PEOPLE[personIndex].kind,
    context,
    valence,
    link: { kind: 'linked' as const, personId: `sample-person-${personIndex}` },
  }));
}

function sampleInput(): EpisodeInput {
  const people: CastPerson[] = SAMPLE_PEOPLE.map((p, i) => ({ id: `sample-person-${i}`, nickname: p.nickname, kind: p.kind, traits: p.traits }));
  const thisWeek = SAMPLE_WEEKS.findIndex((w) => w.weeksAgo === 0);
  const lastWeek = SAMPLE_WEEKS.findIndex((w) => w.weeksAgo === 1);
  return buildEpisodeInput({
    weekStartsOn: SAMPLE_WEEK_STARTS_ON,
    people,
    thisWeek: mentionsFor(thisWeek),
    lastWeek: lastWeek === -1 ? null : mentionsFor(lastWeek),
    earlierWeeks: [],
  });
}

export function sampleContent(): SampleContent {
  const input = sampleInput();
  const people = SAMPLE_PEOPLE.filter((p): p is typeof p & { nickname: string } => p.nickname !== null).map((p) => ({
    nickname: p.nickname,
    kind: p.kind,
    traits: p.traits,
  }));
  return { people, episode: { title: SAMPLE_EPISODE.title, text: renderEpisode(SAMPLE_EPISODE, input) }, input };
}
