import type { StoredPerson } from '../store/roster-store';
import { ROSTER } from '../copy';
import { type EpisodePerson, shownNickname } from '../episode/names';

/**
 * The name a person is shown under: their nickname, never a first name or the model's label. A
 * nickname that carries anyone's stored name (goodparts-a81z) shows the placeholder instead.
 */
export const displayName = (person: Pick<StoredPerson, 'nickname'>, people: readonly EpisodePerson[]): string => shownNickname(person, people) ?? ROSTER.unnamed;

export interface RosterSections {
  picked: StoredPerson | null;
  /** Roster people still in play. */
  open: StoredPerson[];
  /** Friends, family and others: never picked, never archived. */
  others: StoredPerson[];
  /** Roster people a pick archived; their history stays. */
  archived: StoredPerson[];
}

/** Splits the store's people for the list, keeping the store's order inside each section. */
export function rosterSections(people: readonly StoredPerson[]): RosterSections {
  const roster = people.filter((p) => p.kind === 'roster');
  return {
    picked: roster.find((p) => p.pickedAt !== null) ?? null,
    open: roster.filter((p) => p.pickedAt === null && p.archivedAt === null),
    others: people.filter((p) => p.kind !== 'roster'),
    archived: roster.filter((p) => p.pickedAt === null && p.archivedAt !== null),
  };
}
