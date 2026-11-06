# 005: The weekly episode is written from the structured roster, on the phone, upgraded to Private Cloud Compute

Date: 2026-11-03. Bead goodparts-0pp. Builds on backend decision 039 and roster decision 004.

## Decision

`src/episode` writes one episode per extracted week from the structured roster alone: nicknames,
roster kind, traits, how often each person came up, a mood word from mention valence, and the
rank against the week before (moved up, holding, slipped, new this week, back on the roster, off
the roster). No mention label, context or relationship reaches the prompt. The model answers a
title and a body; the share text appends the standings in plain words, written by code. The
seed pack's tone lines and forbidden terms (goodparts-ahy) are the instructions.

The path is chosen per episode: Private Cloud Compute when `availability('privateCloudCompute')`
is available and `quotaUsage()` is below its limit, otherwise the on-device model. A PCC call that
rejects, or passes a 20-second deadline, falls back to the device in the same run and the result
records why. The device path's failure is the only one the user sees.

Every answer is scrubbed before it is rendered or saved: each stored first name, and each
name-shaped word in how the writer refers to a person ("Theo from the gym", "gym Theo"), is
replaced by that person's nickname, or "someone". Nickname words are never scrub terms. A test
feeds the model a name and asserts the episode does not carry it.

The written episode is saved in the store (`episodes` table, schema version 2) so opening the app
shows it without a rewrite. With it go the weeks it read, each at the note revision it was read at
(`episode_inputs`, schema version 6, goodparts-4uq0): its own week, the calendar week before and
every earlier extracted week. The saved copy is reused only while those still describe the weeks
the episode would be built from now. A week joining or leaving, a revision moving, or a week
extracted again after the episode was written, rewrites it; so a re-extraction of an older week
counts, and so does an extraction that lands while the model is writing, because each revision is
read before that week's mentions. When the nightly job has not written it, the screen shows each
phase (reading, picking where to write, writing on the phone or on PCC) while the model runs.

## Why

- Structured input is the privacy line decision 039 drew: the episode is the one artefact she
  shares, and it must not be able to quote her notes. Standings come from code so they are
  always right; GOO-1119 saw the model keep them right too, but code is free.
- PCC is an upgrade, not a dependency (039). Probing first, then racing a deadline, is what
  "the user never waits on PCC failing" means in code; the entitlement is still not granted, so
  the probes answer `entitlementMissing` on every current build and the path is the device.
- Scrubbing the answer, not only the prompt, is the only way the no-first-name rule is a
  property of the output rather than a hope about the model.

## What is stubbed

The episode fixtures are not recorded: the recording host's on-device model has refused every
request since the 82q detections were recorded (`SensitiveContentAnalysisML error 15`). Tests
drive `writeEpisode` with a scripted `respond`; GOO-1119's recorded on-device episode (14.6 s,
279 in / 141 out tokens) is the measured reference. Recording a synthetic week's episode, and the
TestFlight run, stay open on the bead.

## Consequences

- The paywall (goodparts-22y) wraps `EpisodeScreen` when products exist; the screen itself has
  no entitlement gate yet.
- Once PCC is granted, nothing in `src/episode` changes: the probes start answering `available`.
- Rewriting an episode (after a re-extraction of any week it read) replaces the stored row and its
  inputs; there is no history. Episodes saved before schema version 6 have no inputs and are
  rewritten once.
