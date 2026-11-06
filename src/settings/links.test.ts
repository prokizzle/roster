import { describe, expect, it } from 'vitest';
import { SETTINGS_LINKS } from './links';

describe('SETTINGS_LINKS (goodparts-5uod)', () => {
  it('points at the Roster privacy and support pages', () => {
    expect(SETTINGS_LINKS).toEqual({
      privacy: 'https://feelingmindful.com/apps/roster/privacy',
      support: 'https://feelingmindful.com/apps/roster/support',
    });
  });
});
