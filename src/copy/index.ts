/**
 * Every user-facing string in The Roster, in one module (goodparts-9yfm, decision 010). The
 * voice is the drama-queen best friend; the hard limits are `voice.ts`, and `all-copy.test.ts`
 * holds every bundle here to them. New strings go in a bundle here, never inline in a screen.
 */
export { EPISODE_COPY, TEMPLATE_RECAP, VOICE_EVAL_COPY } from './episode';
export { EXTRACTION_COPY } from './extraction';
export { NAVIGATION_COPY } from './navigation';
export { NOTES_COPY } from './notes';
export { DISCLOSURE, MODEL_UNAVAILABLE, noteCountRecap, READY, WELCOME } from './onboarding';
export { PAYWALL_COPY, type Plan, planLabel, primaryLabel } from './paywall';
export { SAMPLE } from './sample';
export { SETTINGS } from './settings';
export { stringsIn, type VoiceIssue, voiceIssues } from './voice';
