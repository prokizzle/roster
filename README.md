# The Roster

Copyright (C) 2026 Nick Prokesch. Licensed under the GNU Affero General Public License v3.0 only.

The Roster is an iOS app for keeping track of the people someone is dating. Notes typed or dictated
into the app become a roster of people shown under nicknames, and each week becomes a short episode
that can be shared as plain text. Everything runs on the phone: person extraction and linking use
Apple's on-device Foundation Models, the weekly episode uses Private Cloud Compute when the
entitlement allows and the on-device model otherwise, and notes live in a protected local SQLite
store. v1 has no backend, account or sign-in; purchases go through RevenueCat's anonymous id.

Stack: Expo SDK 57, React Native 0.86, React 19, TypeScript, expo-sqlite, Sentry (with an allowlist
scrubber) and RevenueCat. `modules/foundation-models` is a local Expo module in Swift that wraps
the Foundation Models and BackgroundTasks frameworks. The deployment target is iOS 27.

`context/` holds the product intent and numbered decisions; start with
`context/intent/project-intent.md`. `AGENTS.md` is the working guide for this repo.
`docs/sideload-runbook.md` covers the personal build signed with a free Apple Personal Team.

The people in the tests, fixtures, seed pack and sample week are synthetic.

## Related repositories

The Roster was developed in a monorepo, which has been split into these repos:

- `goodparts`: the GoodParts mobile app.
- `goodparts-web`: the GoodParts web app.
- `goodparts-backend`: the backend services. The Roster v1 does not use them.
- `becomingone`: the BecomingOne meditation app.
- `simplerituals`: the Simple Rituals habit app.
- `roster`: this repo.

## Setup and tests

Node `^22.22.2 || ^24.15.0` (see `package.json` engines; `mise.toml` pins Node 22).

```bash
npm ci                                  # app dependencies
(cd tools/biome && npm ci)              # the pinned Biome linter, once

npm run typecheck                       # tsc --noEmit
npm run lint                            # Biome, root biome.json
npm test                                # vitest
npm run test:coverage                   # vitest with coverage, as CI runs it
node --test scripts/shared/*.test.mjs   # tests for the build scripts
node scripts/shared/check-fingerprint.mjs roster   # Expo fingerprint floor check
(cd modules/foundation-models && swift test)       # Swift tests; needs a macOS 27 host
```

Running the app needs a development or sideload build on a device; the Foundation Models
features also need Apple Intelligence on that device. See `AGENTS.md` and
`docs/sideload-runbook.md`.

## License

GNU Affero General Public License v3.0 only. See `LICENSE`.
