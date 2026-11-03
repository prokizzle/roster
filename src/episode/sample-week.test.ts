// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { nodeSqliteDriver } from '../store/test/node-sqlite-driver';
import { openRosterStore } from '../store/roster-store';
import { localIsoDate, mondayOf, SAMPLE_PEOPLE, SAMPLE_WEEKS, seedSampleWeek } from './sample-week';

async function freshStore(now: () => string) {
  let n = 0;
  return openRosterStore(nodeSqliteDriver(), { newId: () => `id-${++n}`, now });
}

describe('localIsoDate', () => {
  it('is the calendar date where the phone is, not UTC', () => {
    expect(localIsoDate(new Date(2026, 10, 3, 23, 30))).toBe('2026-11-03');
    expect(localIsoDate(new Date(2026, 0, 1, 0, 10))).toBe('2026-01-01');
  });
});

describe('mondayOf', () => {
  it('is the Monday of the ISO week the date falls in', () => {
    expect(mondayOf('2026-11-03')).toBe('2026-11-02');
    expect(mondayOf('2026-11-02')).toBe('2026-11-02');
    expect(mondayOf('2026-11-08')).toBe('2026-11-02');
    expect(mondayOf('2026-11-09')).toBe('2026-11-09');
  });
});

describe('seedSampleWeek', () => {
  it('seeds synthetic people with nicknames and two extracted weeks ending in this one', async () => {
    const store = await freshStore(() => '2026-11-03T00:00:00.000Z');
    const { weekStartsOn } = await seedSampleWeek(store, '2026-11-03');
    expect(weekStartsOn).toBe('2026-11-02');
    const people = await store.listPeople();
    expect(people.length).toBe(SAMPLE_PEOPLE.length);
    expect(people.every((p) => p.nickname && p.nickname.trim().length > 0)).toBe(true);
    const weeks = await store.listWeeks();
    expect(weeks.map((w) => [w.startsOn, w.status])).toEqual([
      ['2026-10-26', 'extracted'],
      ['2026-11-02', 'extracted'],
    ]);
    for (const w of weeks) expect((await store.mentionsForWeek(w.id)).length).toBeGreaterThan(0);
    await store.close();
  });

  it('is idempotent for people and mentions, and re-marks the week so the episode is rewritten', async () => {
    let tick = 0;
    const store = await freshStore(() => new Date(Date.UTC(2026, 10, 3, 0, 0, tick++)).toISOString());
    await seedSampleWeek(store, '2026-11-03');
    const before = await store.listWeeks();
    const thisWeek = before.find((w) => w.startsOn === '2026-11-02');
    if (!thisWeek) throw new Error('week missing');
    const mentionsBefore = (await store.mentionsForWeek(thisWeek.id)).length;
    await seedSampleWeek(store, '2026-11-03');
    expect((await store.listPeople()).length).toBe(SAMPLE_PEOPLE.length);
    expect((await store.mentionsForWeek(thisWeek.id)).length).toBe(mentionsBefore);
    const after = (await store.listWeeks()).find((w) => w.startsOn === '2026-11-02');
    expect(after?.extractedAt).not.toBe(thisWeek.extractedAt);
    expect(String(after?.extractedAt) > String(thisWeek.extractedAt)).toBe(true);
    const prior = (await store.listWeeks()).find((w) => w.startsOn === '2026-10-26');
    expect(prior?.extractedAt).toBe(before.find((w) => w.startsOn === '2026-10-26')?.extractedAt);
    await store.close();
  });

  it('completes a partially seeded week instead of freezing it', async () => {
    const store = await freshStore(() => '2026-11-03T00:00:00.000Z');
    const theo = await store.addPerson(SAMPLE_PEOPLE[0]);
    const week = await store.upsertWeek('2026-11-02');
    const first = SAMPLE_WEEKS[1].mentions[0];
    await store.addMentions(week.id, [{ label: theo.knownAs, relationship: 'roster', context: first[1], valence: first[2], link: { kind: 'linked', personId: theo.id } }]);
    await seedSampleWeek(store, '2026-11-03');
    const mentions = await store.mentionsForWeek(week.id);
    expect(mentions.length).toBe(SAMPLE_WEEKS[1].mentions.length);
    expect(new Set(mentions.map((m) => m.context)).size).toBe(mentions.length);
    expect((await store.listPeople()).length).toBe(SAMPLE_PEOPLE.length);
    await store.close();
  });

  it('seeded again a week later, leaves last week as it was and seeds only the new current week', async () => {
    const store = await freshStore(() => '2026-11-10T00:00:00.000Z');
    await seedSampleWeek(store, '2026-11-03');
    await seedSampleWeek(store, '2026-11-10');
    const weeks = await store.listWeeks();
    const counts: Record<string, number> = {};
    for (const w of weeks) counts[w.startsOn] = (await store.mentionsForWeek(w.id)).length;
    expect(counts).toEqual({
      '2026-10-26': SAMPLE_WEEKS[0].mentions.length,
      '2026-11-02': SAMPLE_WEEKS[1].mentions.length,
      '2026-11-09': SAMPLE_WEEKS[1].mentions.length,
    });
    expect((await store.listPeople()).length).toBe(SAMPLE_PEOPLE.length);
    await store.close();
  });
});
