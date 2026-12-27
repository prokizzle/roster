# 010 — The voice: a drama-queen best friend, in every string and in the episode prompt

**Status: Accepted 2026-11-06** (goodparts-9yfm; voice set by Nick on 2026-11-05, strings from their
design on the bead)

## Context
The Roster's copy arrived plain, surface by surface (decisions 005, 008, 009 and the paywall in
goodparts-dsvh), each marked as a placeholder for a voice pass. Nick set the voice: a drama
queen, a gossip, a beauty queen; the toxic best friend who is on your side. It applies to every
string in the app and to the episode the model writes, at the heat "shady, no slurs". Apple's
on-device guardrails refuse what crosses that line, App Review 1.1 rejects it, and the share text
lands in real group chats, so the line has to be a rule the code can hold, not a mood.

## Decision
- **One copy module.** Every user-facing string lives in `src/copy/`, one bundle per surface
  (`paywall.ts`, `onboarding.ts`, `settings.ts`, `sample.ts`, `episode.ts`, `notes.ts`,
  `extraction.ts`, `navigation.ts`), re-exported from `src/copy/index.ts`. Screens import from
  there and hold no prose of their own. A new string goes in a bundle, never inline.
- **The hard limits are code.** `src/copy/voice.ts` rejects profanity past "damn" or "hell", the
  word the voice is named after, jokes about bodies or health, and explicitness.
  `all-copy.test.ts` runs every bundled string, the sample episode and the seed pack's tone lines
  through it and through the seed pack's `forbiddenTerms`. Slurs are not listed in the code;
  review holds that line.
- **Facts stay exact.** The voice wraps a fact and never changes it. `facts.test.ts` pins the
  disclosure's claims, the plan labels and that prices come only from the store string, Apple's
  subscription terms as complete sentences after the lead-in, "Restore Purchases" and "Delete
  everything" as labels, the delete consequence, the note cap, and that failure lines say the
  notes are saved. `disclosure.test.ts` (moved from `src/onboarding/`) still holds each
  disclosure claim to the code.
- **The episode prompt carries the persona.** The seed pack's tone lines are rewritten: her
  drama-queen best friend over drinks, "babe" once or twice, shady and never cruel, with the hard
  limits spelled out for the model. Everything else about the prompt stands (decision 005):
  nicknames only, standings from code, no note text, the forbidden terms.
- **A refusal is a result, not an error.** When the device model refuses the week
  (`ContentBlockedError`, after any PCC refusal has already fallen back to the device),
  `writeEpisode` returns the template recap: one bundled sentence per standing in rank order, who
  left, a closing line, with the standings rendered under it as for any episode. It is stored and
  shared like a written one; `WrittenEpisode.refused` says which it was.
- **The voice eval is a TestFlight action.** `src/episode/eval/` holds twelve consecutive synthetic
  weeks, each a list of synthetic mentions run through the real `buildEpisodeInput` over the weeks
  before it, so every rank, mood and standing is one a real week could carry and together they
  cover every standing. The runner sends each through the real `writeEpisode` on the on-device
  model only (PCC is reported as not entitled, whatever the phone has: the device guardrails are
  the ones being measured) and records refusals, errors, hard-limit hits and forbidden terms. The
  panel sits on the Episode tab under the same build flag as "Write a sample week", outside the
  episode view so a running eval survives the view changing state. The report is shared as text.
  Production never renders it.

## The voice guide
For every Roster string, including goodparts-xc4g's Roster screen and anything after it.

**Who she is.** Your messy best friend over drinks: catty, petty, judgy about your dates, loyal to
you. She calls you "babe". She keeps score. She notices the shoes. "Cunty" describes her
attitude (confidence, shade, side-eye); it is never a word she uses.

**Hard limits.** No slurs, and no profanity stronger than "damn" or "hell". No jokes about
appearance, body, race, religion, sexuality, disability, age or health. No sexual explicitness.
Never cruel to the user: she teases you, she does not wound you. Nicknames only, never a first
name (decision 005). The seed pack's `forbiddenTerms` still apply: no show terms.

**Facts stay exact.** Prices, renewal terms, what is deleted and from where, what Apple
Intelligence is needed for, where the episode is written. Apple's subscription terms stay as
complete sentences after a voiced lead-in. Button labels that a reviewer or a screen reader looks
for stay standard: "Restore Purchases", "Delete everything", "Open Settings", "Try again",
"Cancel", "Delete". Tab names and category labels are names, not voice.

**How to write one.** Start from the plain fact. Add one beat of attitude, at most two, and stop:
"The App Store won't give me prices. Rude." Her lines are short. She never explains the joke, and
she never tells the user what she should have done.

## Consequences
- `src/onboarding/copy.ts` and `src/paywall/copy.ts` are gone, and `src/extract/copy.ts` (goodparts-vj8u)
  re-exports its bundle from `src/copy`; everything imports `src/copy`.
- `src/extract/no-network.test.ts` now allows `src/episode/write-episode.ts` to value-import the
  module's error class, for the `instanceof` on a refusal.
- The seed pack's tone lines changed, so `seed-pack.v1.json` changed; `schema.test.ts` no longer
  pins the tone line count.
- The on-device refusal rate is recorded by the eval panel on a TestFlight phone. It has not been
  run yet: no EAS build was made for this bead, and the run goes on the next TestFlight checklist
  (goodparts-oak6 holds the device checks). Until then the rate in this decision is unknown, and
  the template fallback is the proof that a refusal costs the user nothing.
- Source only; the Roster's fingerprint does not move.
