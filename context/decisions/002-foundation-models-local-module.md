# 002: Foundation Models as a local Expo module under apps/roster/modules

Date: 2026-11-02. Bead goodparts-8kk.

## Decision

The Swift module that calls Apple Foundation Models (on-device `SystemLanguageModel` and
`PrivateCloudComputeLanguageModel`) lives at `apps/roster/modules/foundation-models/`, as an
Expo local module picked up by autolinking's default `modules/` directory. It is not a package
under `apps/becomingone/packages/`-style `packages/` with a `file:` dependency, and not a shared
root package.

## Why

- Only Roster uses it, and only Roster targets iOS 27, where PCC exists. A root package would
  invite a GoodParts or BecomingOne import that cannot ship on their deployment targets.
- A local module needs no `package.json` dependency, so Roster's lockfile does not change and
  the license gate sees nothing new. The native code still moves Roster's fingerprint; Roster
  has shipped nothing, so that costs nothing today.
- The TypeScript lives beside the Swift and runs under Roster's own vitest and tsc. BecomingOne's
  packages each carry their own Jest; one test runner per app is simpler.
- `expo-ai` 0.1.2 was ruled out in GOO-1119: no PCC surface, and it targets Expo 58, outside the
  Expo 57 pin policy.

## Shape

- `ios/Core/`: pure Swift (JSON Schema to `DynamicGenerationSchema`, error to code mapping).
  A `Package.swift` compiles exactly these files so `swift test` runs on a macOS 27 host without
  a prebuild. BecomingOne does the same split with Tuist.
- `ios/RosterFoundationModelsModule.swift`: the ExpoModulesCore bridge. Model failures return as
  `{ ok: false, code, message, resetDate }` records; `src/errors.ts` turns them into typed
  error classes. Expo's `Exception` carries only a code and a reason, and `resetDate` has to
  survive the bridge.
- `app.plugin.js`: the PCC entitlement behind a flag that defaults off (plugin option or
  `ROSTER_PCC_ENTITLEMENT=1`), mirrored into Info.plist so the native side can refuse PCC before
  an unentitled call. Granted 2026-11-02; on in the `testflight` EAS profile, off elsewhere.

## Consequences

- Turning the entitlement on is a native change: a store build, not an OTA.
- Swift tests are local only until a macOS runner exists, like BecomingOne's Tuist tests.
- goodparts-7si adds the background task; goodparts-82q consumes `respond` for extraction.
