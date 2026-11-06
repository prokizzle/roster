import { describe, expect, it } from 'vitest';
import { NICKNAME_MAX_CHARS } from '../store/people';
import { ROSTER } from './roster';

const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

describe('Roster copy (goodparts-xc4g, voiced to goodparts-9yfm)', () => {
  it('states the nickname cap the store enforces', () => {
    expect(ROSTER.nicknameTooLong).toContain(String(NICKNAME_MAX_CHARS));
  });

  it('keeps the standard labels standard', () => {
    expect([ROSTER.retry, ROSTER.cancel, ROSTER.undo]).toEqual(['Try again', 'Cancel', 'Undo']);
  });

  it('says a pick archives the rest and keeps their history', () => {
    expect(ROSTER.picked).toMatch(/archived/);
    expect(ROSTER.picked).toMatch(/receipts kept/);
  });

  it('has no streak, score or count language', () => {
    for (const s of strings(ROSTER)) expect(s).not.toMatch(/streak|score|points?\b|\d+ (days?|weeks?)/i);
  });
});
