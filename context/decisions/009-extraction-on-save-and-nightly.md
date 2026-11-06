# 009 — Extraction on save, on open and nightly

**Status: Accepted 2026-11-05** (goodparts-vj8u)

## Context
Notes (goodparts-4h8f) reopen their week whenever one is added, edited or deleted, and the episode
(decision 005) reads extracted weeks only. Nothing ran `extractWeek` on saved notes, and the
nightly BGProcessingTask (decision 002) had no handler.

## Decision
- One runner (`src/extract/extraction-runner.ts`, the app's in `app-extraction.ts`) extracts every
  pending week, oldest first. A note save, the app shell opening, each return to the foreground
  and the nightly task all ask it. One run at a time: a request made while one runs makes it run
  once more, so a note saved mid-run is read.
- A week re-extracts from all its notes, and its mentions are replaced, not added to. People found
  in an earlier run are linked by the roster as it stands.
- The notes are read in chunks of whole notes (`src/extract/chunked.ts`, goodparts-kzmx), since a
  week of capped notes can still exceed the on-device context window. A chunk that overflows is
  split; a single note that overflows is shortened for the model only, never in the store, down
  to `MIN_NOTE_CHARS`. Every chunk links against the stored roster only; its new people join the
  week's by the strict folding one call uses (`new-people.ts`), so "Theo" twice is one person and
  "Sam from work" and "Sam from the gym" stay two. A week that cannot fit even one shortened note
  fails as `tooLong`, with no "Try again": a retry would fail the same way, and editing its notes
  reopens it. When other weeks failed for a reason a retry can fix, theirs is the reason shown.
  The reason is stored with the failed mark (`weeks.failure_reason`, migration 7, goodparts-b7nw),
  so a retry run, the nightly one above all (a cold launch each night, with nothing remembered
  from the last), skips a `tooLong` week instead of splitting and shortening the same notes to the
  same end again, and still retries `blocked` and `model` weeks. A note change sets the week
  pending (migration 4), and a pending week is read whatever it failed as. A week that failed
  before migration 7 has no stored reason, counts as `model`, and is retried once, which stores it.
- `tooLong` is kept for overflows a shorter note can fix. The resolution call lists the whole
  stored roster, so a big roster can overflow it when the note fits (goodparts-xa7f): it is then
  asked over each half of the roster, down to one person. Over parts an answer is a candidate,
  never a pick (an empty part may hide two matches), and if any person never fit, the mention is
  left to the string rules.
- Store migration 4 adds `weeks.revision`, bumped by each note trigger. A week is marked
  extracted only at the revision its notes were read at, so a save during a run keeps it pending
  and it is read again (three tries, then the next run). The writes are not one transaction; the
  week stays pending until the last, conditional mark, so an interrupted run is redone.
- A week with no notes (a new week just opened, or its last note deleted) loses its mentions and
  stays pending, with no model call. Marked extracted, it would become the latest week and hide
  the last real episode. When it still had mentions, its stored episode was written from notes
  that are gone and is deleted with them, and the run counts as a roster change
  (`PendingRunSummary.cleared`, `extractedRuns`), so a mounted Episode tab rewrites and drops the
  stale episode and its share (goodparts-tyaw). The episode goes before the mentions, and a week
  left with an episode but no mentions still clears, so a cleanup cut short finishes on the next
  run. The change is counted as the run goes (`PendingDeps.onChange`), so a run that throws on a
  later week still publishes it. A fresh rollover week, empty from the start, changes nothing and
  publishes nothing.
- Extraction runs on the on-device model only, and not at all while it is unavailable: the notes
  wait, pending, behind the Episode tab's fallback (decision 008).
- A guardrail violation or refusal (`ContentBlockedError`) marks the week failed and shows
  "blocked"; any other model error shows "model"; anything else is reported to Sentry (stage
  `extraction`) and shows "error". All three keep the notes and offer "Try again", which retries
  failed weeks. Editing a failed week's notes reopens it. The nightly run retries failed weeks too.
- "Delete everything" may close the connection under a run. An error after a wipe has begun stops
  the run quietly; the next request opens the fresh store.
- The nightly handler is `runNow(signal)`: the task's expiry stops the run between weeks and, since
  goodparts-sxxu, inside a week too: `extractNotes` checks the signal before every model call, so
  no further chunk, split or shortened retry starts once it fires (a call already in flight finishes;
  the model is not interruptible). The week is left pending with nothing written, the summary says
  `stopped`, and the next run redoes it. The run reports `completed`, or `failed` with the reason as its detail. The native side completes a
  run after 300 s without firing that signal, so the handler also stops itself at 290 s. The app asks iOS for the
  next run at each launch; a refused request is reported, never thrown.
- The Episode tab rewrites its episode after a run extracted something, but only once the tab is
  on screen and not already writing, so a burst of saves costs one rewrite, not one per save.

## Consequences
- JavaScript only, through the existing module and config plugin: the fingerprint does not move
  (a0faff22, 98 sources).
- The status line's strings are plain placeholders in `src/extract/copy.ts`; goodparts-9yfm
  restyles them.
- A person whose only mentions were edited away stays on the roster (goodparts-bwqj).
