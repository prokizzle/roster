/**
 * Onboarding, disclosure, fallback and sample-week copy (goodparts-fzhh). The strings are the
 * coordinator's, under Nick's delegation of 2026-11-05 (bead comment). Each disclosure claim is
 * checked against the code in `copy.test.ts`; change a claim only with the code it describes.
 */

export const WELCOME = {
  title: 'Your dating life, in episodes',
  body: "Write about your week the way you'd tell a friend. The Roster builds your cast and turns each week into an episode.",
  next: 'Next',
} as const;

export const DISCLOSURE = {
  title: 'What happens to what you write',
  bullets: [
    "Your notes and your roster are read and kept on this iPhone. There's no account and no server for them.",
    "Episodes are written with Apple Intelligence, on your iPhone or on Apple's Private Cloud Compute, from nicknames, short traits and standings, never from the text of your notes.",
    // PostHog joins this bullet when goodparts-qh4z wires it; until then the app sends it nothing.
    'Crash reports go to Sentry, built to leave out what you write, names and nicknames.',
    'Purchases go through Apple and RevenueCat under an anonymous ID.',
    'You can delete everything in Settings.',
  ],
  done: 'Got it',
} as const;

export const READY = {
  title: "You're all set",
  firstNote: 'Write your first note',
  sample: 'See a sample week',
} as const;

export const MODEL_UNAVAILABLE = {
  title: 'Episodes need Apple Intelligence',
  body: "This iPhone can't use Apple Intelligence right now, so The Roster can't read your notes or write episodes yet. You can still write notes, and they'll be ready when it's on.",
  openSettings: 'Open Settings',
  sample: 'See a sample week',
} as const;

/** The Episode tab's line under the fallback, once the week's notes can be counted. */
export function noteCountRecap(count: number): string {
  return `This week: ${count} ${count === 1 ? 'note' : 'notes'}. Your episode will be written once Apple Intelligence is on.`;
}

export const SAMPLE = {
  banner: 'Sample week · Nothing here is yours.',
  close: 'Close sample',
  cast: 'The cast',
  kinds: { roster: 'On the roster', friend: 'Friend', family: 'Family', other: 'Other' },
} as const;

export const SETTINGS = {
  title: 'Settings',
  sample: 'See a sample week',
  deleteAll: 'Delete everything',
  confirmTitle: 'Delete everything?',
  confirmBody: "Your notes, roster and episodes are erased from this iPhone. This can't be undone.",
  confirmDelete: 'Delete',
  confirmCancel: 'Cancel',
  deleteFailed: "Couldn't delete everything. Try again.",
} as const;
