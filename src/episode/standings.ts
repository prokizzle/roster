import type { RosterKind } from '../extract/schema';
import type { Mention } from '../store/roster-store';

/**
 * The episode's input (goodparts-0pp): the structured roster for one week and how it moved
 * against the week before. Built from stored people and mention rows only. No mention label,
 * context or relationship is copied: the episode never sees notes text, and the share text
 * carries only a title, nicknames and rank changes (wiki, roster-tracker-app).
 */

export type Standing = 'new' | 'moved up' | 'holding' | 'slipped' | 'back on the roster' | 'off the roster';
export type Mood = 'warm' | 'mixed' | 'cool';

export interface CastPerson {
  id: string;
  nickname: string | null;
  kind: RosterKind;
  traits: readonly string[];
}

export interface CastEntry {
  personId: string;
  nickname: string;
  kind: RosterKind;
  traits: string[];
  /** Linked mentions this week. */
  mentions: number;
  mood: Mood;
  /** 1-based rank this week; null when off the roster. */
  rank: number | null;
  lastRank: number | null;
  standing: Standing;
}

export interface EpisodeInput {
  weekStartsOn: string;
  /** Ranked, best first. */
  cast: CastEntry[];
  /** Ranked last week, unmentioned this week. */
  offRoster: CastEntry[];
  /** Roster people mentioned this week who have no nickname yet; they are left out, not named. */
  skippedWithoutNickname: number;
}

export interface EpisodeWeeks {
  weekStartsOn: string;
  people: readonly CastPerson[];
  thisWeek: readonly Mention[];
  lastWeek: readonly Mention[] | null;
  /** Weeks before last week, any order. */
  earlierWeeks: readonly (readonly Mention[])[];
}

const WARM = 0.3;
const COOL = -0.3;

interface Tally {
  mentions: number;
  valenceSum: number;
  valenceCount: number;
}

function tally(mentions: readonly Mention[]): Map<string, Tally> {
  const out = new Map<string, Tally>();
  for (const m of mentions) {
    if (!m.personId) continue;
    const t = out.get(m.personId) ?? { mentions: 0, valenceSum: 0, valenceCount: 0 };
    const valence = m.valence === null ? t : { valenceSum: t.valenceSum + m.valence, valenceCount: t.valenceCount + 1 };
    out.set(m.personId, { mentions: t.mentions + 1, valenceSum: valence.valenceSum, valenceCount: valence.valenceCount });
  }
  return out;
}

const meanValence = (t: Tally): number => (t.valenceCount === 0 ? 0 : t.valenceSum / t.valenceCount);
const moodOf = (t: Tally): Mood => {
  const mean = meanValence(t);
  return mean >= WARM ? 'warm' : mean <= COOL ? 'cool' : 'mixed';
};

/** Roster people with a nickname, ranked by mentions, then warmth, then nickname. */
function rank(people: readonly CastPerson[], tallies: Map<string, Tally>): { person: CastPerson; tally: Tally }[] {
  return people
    .filter((p): p is CastPerson & { nickname: string } => p.kind === 'roster' && p.nickname !== null && tallies.has(p.id))
    .map((person) => ({ person, tally: tallies.get(person.id) as Tally }))
    .sort((a, b) => b.tally.mentions - a.tally.mentions || meanValence(b.tally) - meanValence(a.tally) || a.person.nickname.localeCompare(b.person.nickname));
}

export function buildEpisodeInput(weeks: EpisodeWeeks): EpisodeInput {
  const thisTallies = tally(weeks.thisWeek);
  const lastRanked = weeks.lastWeek ? rank(weeks.people, tally(weeks.lastWeek)) : [];
  const lastRankOf = new Map(lastRanked.map((r, i) => [r.person.id, i + 1]));
  const seenEarlier = new Set(weeks.earlierWeeks.flatMap((w) => w.map((m) => m.personId)).filter((id): id is string => id !== null));

  const standingFor = (id: string, thisRank: number): Standing => {
    const last = lastRankOf.get(id);
    if (last === undefined) return seenEarlier.has(id) ? 'back on the roster' : 'new';
    if (thisRank < last) return 'moved up';
    if (thisRank > last) return 'slipped';
    return 'holding';
  };

  const cast = rank(weeks.people, thisTallies).map(({ person, tally: t }, i): CastEntry => ({
    personId: person.id,
    nickname: person.nickname as string,
    kind: person.kind,
    traits: [...person.traits],
    mentions: t.mentions,
    mood: moodOf(t),
    rank: i + 1,
    lastRank: lastRankOf.get(person.id) ?? null,
    standing: standingFor(person.id, i + 1),
  }));

  const offRoster = lastRanked
    .filter(({ person }) => !thisTallies.has(person.id))
    .map(({ person, tally: t }): CastEntry => ({
      personId: person.id,
      nickname: person.nickname as string,
      kind: person.kind,
      traits: [...person.traits],
      mentions: 0,
      mood: moodOf(t),
      rank: null,
      lastRank: lastRankOf.get(person.id) ?? null,
      standing: 'off the roster',
    }));

  const skippedWithoutNickname = weeks.people.filter((p) => p.kind === 'roster' && p.nickname === null && thisTallies.has(p.id)).length;
  return { weekStartsOn: weeks.weekStartsOn, cast, offRoster, skippedWithoutNickname };
}
