# Roster — Agent Guide

The Roster v1 runs fully on the device, with no backend, account or sign-in (Nick, 2026-11-05;
decision 007, superseding backend 038 for v1). Business context
lives in the company wiki (`wiki/concepts/roster-tracker-app.md`); read it before product work.
The app was scaffolded in the GoodParts monorepo (goodparts-20w) and now has this repo to itself:
its own `package.json` and lockfile, no hoisting, Expo SDK 57 pins.

## Expo HAS CHANGED
Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any
Expo-API code.

## Identity
- Slug `roster`, bundle id and Android package `ch.prokes.roster`, scheme `roster`.
  The `ch.prokes.roster*` ids (bundle id, Android package, BGTask id) replaced the earlier
  company-prefixed ids. The App ID and its entitlements must be registered to the new ids, and an
  installed sideload must be removed and reinstalled.
- The personal sideload build (goodparts-oak6, decision 012) is the variant `ROSTER_VARIANT=sideload`
  in `app.config.js`: bundle id `ch.prokes.roster.sideload`, no team, EAS Update off,
  PCC off, no Sentry plugin, and the paywall off through `EXPO_PUBLIC_ROSTER_FREE_EPISODES=1`
  (`src/config/free-episodes.ts`). `scripts/sideload-prebuild.mjs` prepares its Xcode project and
  `docs/sideload-runbook.md` is the install and 7-day re-sign procedure. Unset, `app.config.js`
  returns `app.json` unchanged, so the store configuration and the fingerprint do not move. Nick
  signs in to Xcode and installs it themself; agents never touch their Apple ID. A `.env.local` in a
  checkout makes every Expo command there build the sideload variant until it is deleted.
- iOS deployment target 27.0 (`expo-build-properties`), so Foundation Models' iOS 27 APIs,
  including `PrivateCloudComputeLanguageModel`, need no availability gates.
- `runtimeVersion.policy: fingerprint`. Any lockfile change moves the runtime version and needs
  a store build; `src/` changes ship as OTA updates.

## Commands
```bash
npm install         # Node ^22.22.2 || ^24.15.0
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run test:coverage  # vitest with coverage, as CI runs it
npm run lint        # Biome, root biome.json (needs `npm ci` in tools/biome once)
node --test scripts/shared/*.test.mjs              # tests for the build scripts
node scripts/shared/check-fingerprint.mjs roster   # fingerprint floor check, both platforms
(cd modules/foundation-models && swift test)   # Swift core tests, macOS 27 host
npm start
```

CI (`.github/workflows/roster.yml`) runs the fingerprint floor check, typecheck, the
`scripts/shared` tests, lint and `test:coverage` on every PR and push to `main` except changes
only under `context/`. It does not run the Swift tests.

## Context Mesh
`context/intent/project-intent.md` first, then the numbered decisions in `context/decisions/`.

## Native modules
`modules/foundation-models/`: Apple Foundation Models (on-device and Private Cloud Compute) with a
JSON-Schema-guided `respond`, typed errors, and the PCC entitlement behind a flag that defaults off
(`README.md` there; decision 002). The same module registers the nightly `BGProcessingTask`
(`ch.prokes.roster.nightly`, external power required) and logs its runs on the phone.

## Copy and the voice (goodparts-9yfm, decision 010)
Every user-facing string lives in `src/copy/`, one bundle per surface, re-exported from
`src/copy/index.ts`; screens hold no prose of their own, so a new string goes in a bundle there.
The voice is the drama-queen best friend Nick set on 2026-11-05 (the guide is in decision 010):
shady, never cruel, "babe", no slurs, nothing past "damn" or "hell". `voice.ts` is the hard-limit
check and `all-copy.test.ts` runs every string through it and the seed pack's forbidden terms;
`facts.test.ts` pins the facts the voice wraps (disclosure claims, plan labels, Apple's
subscription sentences, the delete consequence, the note cap); `disclosure.test.ts` holds each
disclosure claim to the code. Labels a reviewer or screen reader looks for stay standard.

## Seed pack
`src/seed/seed-pack.v1.json` is the v1 seed pack (goodparts-ahy): nickname style examples, episode
tone notes and archetype illustration references, bundled in the app. Its content is copy Nick
approved; change it only with their sign-off, and keep `schema.ts` (shape, forbidden terms) and
`real-name.ts` (real-name-shaped nicknames) green. The tone lines carry the voice and its hard
limits (decision 010); `all-copy.test.ts` holds them to the same check as the app's strings. Serving it from the backend waits until a pack
must change without a store build.

## Purchases
`src/purchases/`: RevenueCat for the paid weekly episode (goodparts-22y, decision 003); the sideload
build skips all of it (`episodesFree` on `EpisodeGate`, decision 012). Its own
RevenueCat project, entitlement `episodes`. The app never sets a RevenueCat app user id, so the
shared Supabase uid cannot reach RevenueCat; a test enforces it. `useEpisodesEntitlement` stays
locked until CustomerInfo says the entitlement is active. The public key is EAS env
`EXPO_PUBLIC_RC_IOS_KEY`. Products wait for App Store Connect (Paid Applications Schedule).
`App.tsx` calls `configurePurchases()` once at start and hands the result to the gate.

## Paywall (goodparts-dsvh)
`src/paywall/`: `EpisodeGate` is the Episode tab. It shows a spinner until the entitlement is
known, the paywall while `episodes` is inactive, and `EpisodeScreen` once it is active. "Not now"
folds the paywall to the free line plus a button back to it; the tab has nothing else to show.
`usePaywall` reads the current offering, matches the two packages by App Store product id
(`catalog.ts`), asks RevenueCat whether this account is eligible for the annual plan's free week
(the trial strings appear only then; unknown counts as no), runs one purchase or restore at a time
and reports the outcome (restored, nothing to restore, failed, or pending for Ask to Buy); unlocking
itself comes from `useEpisodesEntitlement` following CustomerInfo. Restore Purchases stays visible
in every state, prices included or not; "Not now" is disabled while a purchase or restore runs. The strings live in `src/copy/paywall.ts`
(decision 010); prices come from each package's `priceString` and are never written in code
(`src/copy/facts.test.ts` pins that and the plan labels). Order: the gate takes the root's one model check (`ShellActions.model`,
goodparts-fzhh) and shows `EpisodeUnavailable` first, so nobody sees a paywall for something
their phone cannot run; then the paywall; then `EpisodeScreen`.

## Extraction and the local store (goodparts-82q)
`src/extract/` turns one week of notes into mentions and new people on the phone: detection with
`DETECT_PERSONS_SYSTEM` (`detect-persons-prompt.ts`, owned by this app since goodparts-32nm;
rewording it needs a new detection recording), string-rule linking (`link.ts`), one resolution call per open mention and one enrichment call per
week. `src/store/` is the SQLite store (roster, aliases, weeks, mentions) behind a `SqlDriver`;
`local-store.ts` opens it on the phone under data protection and backup exclusion, and
`wipeLocalStore()` is the delete-account hook. Nothing in either folder may import a network or
analytics client (`no-network.test.ts`). `extract-week.fixture.test.ts` replays recorded on-device
outputs for five synthetic weeks; decision 004 records what was measured and what is stubbed.
`extraction-runner.ts` (goodparts-vj8u, decision 009) runs it over every pending week on each note
save, app open, return to the foreground and nightly task, single-flight on the shared store;
`weeks.revision` (migration 4) keeps a week saved mid-run pending. A pending week with no notes
left but with mentions is cleared, its stored episode deleted, and the run counts in `extractedRuns`
so a mounted Episode tab rewrites (goodparts-tyaw); an always-empty week changes nothing. Its status
line copy is in `src/extract/copy.ts`.

## The weekly episode (goodparts-0pp)
`src/episode/` writes the latest extracted week's episode from the structured roster only
(`standings.ts` ranks and names the movement; no notes text reaches the prompt), with the seed
pack's tone as instructions (`prompt.ts`). `path.ts` picks Private Cloud Compute when available and
under quota, else the device, and falls back to the device on a PCC error or a 20 s deadline.
`names.ts` scrubs every stored first name from the answer before it is rendered or saved
(`episodes` table, schema v2, with the weeks it read at their revisions in `episode_inputs`, schema
v6; `episode-inputs.ts` decides when the saved copy is stale, goodparts-4uq0). `nicknameCarriesName`
is the one check for a nickname holding a stored name (whole, possessive, hyphenated, any case, or
one word of a multi-word first name): rename refuses such a nickname, enrichment drops it, and the
Roster tab and the episode cast treat the person as unnamed (`shownNickname`, goodparts-a81z). A
saved episode that carries a stored name is written again. A refusal from the device model becomes the template recap
(`template.ts`: one voiced sentence per standing, from the standings alone), stored and shared like
any episode, never an error (decision 010). `EpisodeScreen` is the Episode tab: progress while
writing, the text and a share sheet when ready. Decision 005. Episode fixtures are not recorded yet
(the host model is down); tests script `respond`. `src/episode/eval/` is the voice eval: twelve
synthetic weeks, built through `buildEpisodeInput`, through the real `writeEpisode` on the device
model only, counting refusals, hard-limit hits and forbidden terms; its panel sits on the Episode
tab under the TestFlight-only sample-week flag, outside `EpisodeView`, and shares the report as text.

## Navigation (goodparts-n4lq)
`src/navigation/`: a four-tab shell (Notes, Roster, Episode, Settings), opening on Notes, built
on plain React Native with no navigation library, so it adds no native module and leaves the
fingerprint alone. `tabs.ts` is the tab list. `AppShell` mounts a screen on its tab's first open
and keeps it mounted while hidden, so the episode is not rewritten and a draft is not lost on a
tab switch. `App.tsx` passes the screens. Every tab now has its screen.
Use RN's `role`/`aria-*` props, not `accessibilityState`: react-native-web, which the tests
render through, maps only the former.

## Notes (goodparts-4h8f)
`src/notes/` is the Notes tab: this week's notes, typed or dictated with the keyboard's microphone.
There is no audio recording and no speech module (decision 007). Each note is dated the day it was
written and filed under that day's week (`notes` table, schema v3, `src/store/notes.ts`); a note
holds at most `NOTE_MAX_CHARS` characters. Adding, editing or removing one sets its week back to
`pending`, so the nightly run extracts it again. `weekNotesText()` joins a week's notes into the
text `extractWeek` reads. `useWeekNotes` loads and writes; `NotesView` is presentational. Notes
and Episode share one connection, `openAppStore` (`src/store/app-store.ts`). A failed write is
reported under the `notes` stage with its error class only; the text never leaves the phone.

## Roster (goodparts-xc4g)
`src/roster/` is the Roster tab: people under their nicknames in four sections (the pick, the open
roster, friends and family, the archive), a detail view with each mention's context by week, rename,
and the pick, each with one-step undo. Decision 011. Never render `firstName`, `knownAs` or an alias;
a person without a nickname shows `ROSTER.unnamed`. No counts, streaks or scores. The writes are in
`src/store/people.ts` (schema v5: `people.picked_at`, `people.archived_at`); a pick archives the other
roster people in one statement. `listPeople` returns archived people too, so extraction keeps
linking them. `useRoster` reloads each time the tab comes on screen. The strings are `ROSTER` in
`src/copy/roster.ts` (decision 010).

## Error monitoring
`src/observability/`: Sentry, project `roster-ios`, errors only (goodparts-3gt.3, decision 006).
Off unless the build has EAS env `EXPO_PUBLIC_SENTRY_DSN`. `scrub.ts` rebuilds every event and
breadcrumb from an allowlist (error class, `FailureCode`, stage); no note, name or nickname may
reach Sentry, and `scrub.test.ts` holds that. Report caught errors with `reportError(error, stage)`.
Never add a replay, trace or profile sample rate: the SDK starts the feature for any number, 0
included.

## What is not here yet
- No Supabase client, by design (decision 007). `@supabase/supabase-js` left the app in
  goodparts-cdd9; `src/config/no-backend.test.ts` fails if any `@supabase/*` package returns.
- Settings has only the sample week and "Delete everything" (goodparts-fzhh, decision 008) until
  goodparts-5uod. Notes covers the current week only; there is no list of past weeks yet.
- The recorded episode fixture.
- The privacy page `PAYWALL_LINKS.privacy` points at; the store build waits for it (and Nick's text).
- Sentry source map upload: `SENTRY_DISABLE_AUTO_UPLOAD` is on in every profile.
- Biome does not lint `modules/*/src` yet; the root `biome.json` covers `src` and `scripts` only.
- The App Store Connect record and the `submit` block in `eas.json`: Nick.
