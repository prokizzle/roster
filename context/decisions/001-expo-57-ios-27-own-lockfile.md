# 001 — Expo SDK 57, iOS 27 deployment target, own lockfile

**Status: Accepted 2026-11-02** (goodparts-20w, Nick)

## Context
The Roster's pipeline runs on Apple's Foundation Models (on-device model and Private Cloud
Compute), which are iOS 26 and iOS 27 APIs. The monorepo's other Expo apps are on SDK 57 with
an Expo 57 pin policy, and each keeps its own lockfile so one app's dependency change cannot
move another's fingerprint-based runtime version.

## Decision
- Expo SDK 57 pins copied from `apps/simplerituals`; no shared root lockfile.
- iOS deployment target 27.0 through `expo-build-properties`, so `PrivateCloudComputeLanguageModel`
  and the iOS 27 session APIs compile without `#available` gates. Android stays on Expo's default
  floor; it has no on-device pipeline yet (GOO-1104 is out of scope).
- `runtimeVersion.policy: fingerprint`, as in every other app here.
- EAS build images pinned by full name, never `latest`.

## Consequences
- iPhones that cannot run iOS 27 cannot install the app. That is the Apple Intelligence device
  set anyway (iPhone 15 Pro and newer).
- The license gate, the supabase-js pin check, Biome and Dependabot do not know this folder yet;
  goodparts-024 adds it.
