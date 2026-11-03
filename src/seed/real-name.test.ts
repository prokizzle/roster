import { describe, expect, it } from 'vitest';
import { looksLikeRealName } from './real-name';

describe('looksLikeRealName', () => {
  it.each([
    ['Theo from the Gym', 'name-before-preposition'],
    ['Marcus at Work', 'name-before-preposition'],
    ['Theo the Trainer', 'name-before-the'],
    ["Marcus's Place", 'possessive-name'],
    ['Dr. Patel', 'honorific'],
    ['Mr Big', 'honorific'],
    ['J. from Tuesdays', 'initial'],
  ])('flags %s as %s', (nickname, reason) => {
    expect(looksLikeRealName(nickname)).toBe(reason);
  });

  it.each(['The Nurse', 'Night Shift', 'Gym Guy', 'Aisle Seven', 'Oat Milk', 'Rooftop', 'The Architect', 'Tuesday Trivia', 'Cheapskate'])(
    'accepts %s',
    (nickname) => {
      expect(looksLikeRealName(nickname)).toBeNull();
    },
  );
});
