/**
 * First run, in the voice (goodparts-9yfm; strings from Nick's design on the bead). Each
 * disclosure claim is checked against the code in `disclosure.test.ts`; the voice wraps the
 * claims and never changes them. Change a claim only with the code it describes.
 */

export const WELCOME = {
  title: "Spill. I'll keep score.",
  body: "Tell me about your week like you would over drinks. I'll cast everyone, give them nicknames and turn it into an episode.",
  next: 'Next',
} as const;

export const DISCLOSURE = {
  title: 'Where the tea goes',
  bullets: [
    "Your notes and your roster stay on this iPhone. There's no account and no server. What happens here stays here.",
    "Episodes are written with Apple Intelligence, on your iPhone or on Apple's Private Cloud Compute, from nicknames, short traits and standings. Never from your actual notes.",
    // PostHog joins this bullet when goodparts-qh4z wires it; until then the app sends it nothing.
    'Crash reports go to Sentry, built to leave out what you write, names and nicknames.',
    'Purchases go through Apple and RevenueCat under an anonymous ID.',
    'Need a clean slate? Delete everything in Settings.',
  ],
  done: 'Got it',
} as const;

export const READY = {
  title: "You're in, babe.",
  firstNote: 'Write your first note',
  sample: 'See a sample week',
} as const;

export const MODEL_UNAVAILABLE = {
  title: 'Ugh. No Apple Intelligence.',
  body: "This iPhone can't use Apple Intelligence right now, so I can't read your notes or write episodes yet. Write anyway. I'll catch up the second it's on.",
  openSettings: 'Open Settings',
  sample: 'See a sample week',
} as const;

/** The Episode tab's line under the fallback, once the week's notes can be counted. */
export function noteCountRecap(count: number): string {
  return `This week: ${count} ${count === 1 ? 'note' : 'notes'}. I'll write the episode once Apple Intelligence is on.`;
}
