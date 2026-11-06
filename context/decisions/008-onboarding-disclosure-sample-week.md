# 008 — Onboarding, the data disclosure, the Apple Intelligence fallback and the sample week

**Status: Accepted 2026-11-05** (goodparts-fzhh; copy and design by the coordinator, under Nick's
delegation of 2026-11-05)

## Context
The Roster reads notes about other people with the on-device model and keeps them on the phone.
A first run has to say so before the first note is written, and say it truthfully. Not every
iPhone has Apple Intelligence turned on, and App Review may use one that does not, so the app
needs a screen for that case that is not an error, and a way to see what an episode looks like
without writing a week of notes.

## Decision
- First run: welcome, then the disclosure (five bullets, shown once), then "You're all set" or,
  when the on-device model is unavailable, "Episodes need Apple Intelligence" with "Write your
  first note", "Open Settings" and "See a sample week". The Episode tab shows the same fallback,
  without the first-note action, whenever the model is unavailable.
- Availability is checked on the on-device target only, since extraction never runs anywhere else.
  It is checked again each time the app returns to the foreground. A probe that throws counts as
  unavailable.
- The disclosure's claims are tests (`src/onboarding/copy.test.ts`): no network client or backend
  SDK in the app, the episode prompt carries no note text, Sentry events lose names and text,
  RevenueCat gets no app user id, Settings has "Delete everything". Change a claim with its code.
- PostHog is not wired, so the third bullet names Sentry only. goodparts-qh4z adds PostHog to it
  when it wires the SDK; the test fails if a PostHog package arrives first.
- The "onboarding seen" flag lives in its own kv file (`roster-prefs.db`, expo-sqlite's
  kv-store), outside the protected store: it holds nothing personal, and onboarding shows before
  the store opens. An unreadable flag shows onboarding again.
- "Delete everything" (Settings, after a destructive confirm) closes and deletes the store through
  the app's one shared connection (`src/store/app-store.ts`), clears the flag and returns to
  the welcome screen.
- The sample week is in memory: the TestFlight seed's synthetic cast and weeks, standings from the
  real standings code, and bundled prose ("New Shoes, Same Spot") whose standings a test pins to
  the computed ones. It never opens the store and runs no model, in every build. The TestFlight
  "Write a sample week" action, which does write the store, stays QA-only.

## Consequences
- `expo-sqlite/kv-store` ships inside the existing `expo-sqlite`, so the fingerprint does not move.
- The Episode tab's fallback counts this week's notes read-only (it never creates the week) each
  time the tab comes on screen or the app returns to the foreground; with no count, no line.
- The paywall (goodparts-dsvh) sits after the fallback: model unavailable, then not entitled, then
  the episode.
