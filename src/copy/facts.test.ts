import { describe, expect, it } from 'vitest';
import { NOTE_MAX_CHARS } from '../store/notes';
import { EPISODE_COPY } from './episode';
import { EXTRACTION_COPY } from './extraction';
import { NOTES_COPY } from './notes';
import { DISCLOSURE, MODEL_UNAVAILABLE, noteCountRecap } from './onboarding';
import { PAYWALL_COPY, planLabel, primaryLabel } from './paywall';
import { SETTINGS } from './settings';

/**
 * The voice wraps the facts and never changes them (decision 010). These pin the phrases a
 * reviewer, a lawyer or the person deleting her data relies on. `disclosure.test.ts` holds the
 * disclosure's claims to the code; this file holds their wording.
 */
describe('the facts under the voice', () => {
  it('paywall: prices come only from the store string, and the plan labels say what the price buys', () => {
    expect(planLabel('annual', '$29.99', true)).toBe('Annual · $29.99 a year · first week free');
    expect(planLabel('annual', '$29.99', false)).toBe('Annual · $29.99 a year');
    expect(planLabel('monthly', '€4,99', true)).toBe('Monthly · €4,99 a month');
    expect(JSON.stringify(PAYWALL_COPY)).not.toMatch(/\d\.\d\d|\$|USD/);
  });

  it('paywall: the free week is promised only when it applies, and Restore Purchases keeps its standard label', () => {
    expect(primaryLabel('annual', true)).toBe('Start my free week');
    expect(primaryLabel('annual', false)).toBe('Subscribe');
    expect(primaryLabel('monthly', true)).toBe('Subscribe');
    expect(PAYWALL_COPY.restore).toBe('Restore Purchases');
  });

  it("paywall: Apple's subscription terms are complete sentences after the lead-in", () => {
    expect(PAYWALL_COPY.legal).toContain('Payment is charged to your Apple Account when you confirm.'.replace('Payment', 'payment'));
    expect(PAYWALL_COPY.legal).toContain('The subscription renews automatically unless you cancel at least 24 hours before the end of the period.');
    expect(PAYWALL_COPY.legal).toContain('Manage it in your Apple Account settings.');
  });

  it('paywall: a failed purchase says no charge was made; a pending one says the episodes unlock on approval', () => {
    expect(PAYWALL_COPY.purchaseFailed).toMatch(/weren't charged/);
    expect(PAYWALL_COPY.purchasePending).toMatch(/approval/);
    expect(PAYWALL_COPY.purchasePending).toMatch(/unlock/);
    expect(PAYWALL_COPY.nothingToRestore).toMatch(/Apple Account/);
  });

  it('disclosure: five bullets, each keeping its claim', () => {
    expect(DISCLOSURE.bullets).toHaveLength(5);
    expect(DISCLOSURE.bullets[0]).toMatch(/stay on this iPhone/);
    expect(DISCLOSURE.bullets[0]).toMatch(/no account and no server/);
    expect(DISCLOSURE.bullets[1]).toMatch(/Apple Intelligence, on your iPhone or on Apple's Private Cloud Compute/);
    expect(DISCLOSURE.bullets[1]).toMatch(/nicknames, short traits and standings/);
    expect(DISCLOSURE.bullets[1]).toMatch(/Never from your actual notes/);
    expect(DISCLOSURE.bullets[2]).toMatch(/Sentry/);
    expect(DISCLOSURE.bullets[2]).toMatch(/leave out what you write, names and nicknames/);
    expect(DISCLOSURE.bullets[3]).toMatch(/Apple and RevenueCat under an anonymous ID/);
    expect(DISCLOSURE.bullets[4]).toMatch(/Delete everything in Settings/);
  });

  it('fallback: says what Apple Intelligence is needed for, what still works, and counts the notes exactly', () => {
    expect(MODEL_UNAVAILABLE.title).toMatch(/Apple Intelligence/);
    expect(MODEL_UNAVAILABLE.body).toMatch(/can't use Apple Intelligence right now/);
    expect(MODEL_UNAVAILABLE.body).toMatch(/Write anyway/);
    expect(MODEL_UNAVAILABLE.openSettings).toBe('Open Settings');
    expect(noteCountRecap(1)).toMatch(/^This week: 1 note\./);
    expect(noteCountRecap(3)).toMatch(/^This week: 3 notes\./);
    expect(noteCountRecap(3)).toMatch(/once Apple Intelligence is on/);
  });

  it('settings: the delete consequence names what is erased, from where, and that it cannot be undone', () => {
    expect(SETTINGS.deleteAll).toBe('Delete everything');
    expect(SETTINGS.confirmBody).toMatch(/notes, roster and episodes are erased from this iPhone/);
    expect(SETTINGS.confirmBody).toMatch(/No undo/);
    expect(SETTINGS.confirmDelete).toBe('Delete');
    expect(SETTINGS.confirmCancel).toBe('Cancel');
  });

  it('notes: the cap is the real cap, and a lost edit says the text is kept', () => {
    expect(NOTES_COPY.noteTooLong(NOTE_MAX_CHARS)).toContain(`${NOTE_MAX_CHARS} characters`);
    expect(NOTES_COPY.noteMissing).toMatch(/was not saved/);
    expect(NOTES_COPY.noteMissing).toMatch(/text is still here/);
  });

  it('episode and extraction: the progress lines name where the writing happens; failures say the notes are saved', () => {
    expect(EPISODE_COPY.progress['writing:onDevice']).toMatch(/on your phone$/);
    expect(EPISODE_COPY.progress['writing:privateCloudCompute']).toMatch(/on Private Cloud Compute$/);
    expect(EXTRACTION_COPY.progress(0, 3)).toContain('Week 1 of 3');
    expect(EXTRACTION_COPY.progress(5, 3)).toContain('Week 3 of 3');
    expect(EXTRACTION_COPY.blocked).toMatch(/Apple Intelligence wouldn't read some of your notes/);
    expect(EXTRACTION_COPY.model).toMatch(/They're saved/);
    expect(EXTRACTION_COPY.error).toMatch(/They're saved/);
    // goodparts-54ld: a past week's line keeps the guardrail fact and the saved promise, names the week.
    expect(EXTRACTION_COPY.pastWeek.blocked('2026-10-26')).toMatch(/Apple Intelligence wouldn't read some of your notes from the week of 26 October.*They're saved/);
    expect(EXTRACTION_COPY.pastWeek.tooLong('2026-10-26')).toMatch(/the week of 26 October.*They're saved/);
    expect(EXTRACTION_COPY.pastWeek.model('2026-10-26')).toMatch(/the week of 26 October.*They're saved/);
  });
});
