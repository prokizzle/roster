# Roster — Agent Guide

The Roster is the fifth app on the shared Supabase project (Nick, 2026-11-02). Business context
lives in the company wiki (`wiki/concepts/roster-tracker-app.md`); read it before product work.
This folder is the app's scaffold (goodparts-20w). It has its own `package.json` and lockfile,
no hoisting, Expo SDK 57 pins; see the monorepo root `CLAUDE.md` for why.

## Expo HAS CHANGED
Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any
Expo-API code.

## Identity
- Slug `roster`, bundle id and Android package `com.feelingmindful.roster`, scheme `roster`.
- iOS deployment target 27.0 (`expo-build-properties`), so Foundation Models' iOS 27 APIs,
  including `PrivateCloudComputeLanguageModel`, need no availability gates.
- `runtimeVersion.policy: fingerprint`. Any lockfile change moves the runtime version and needs
  a store build; `src/` changes ship as OTA updates.

## Commands
```bash
npm install         # Node ^22.22.2 || ^24.15.0
npm run typecheck   # tsc --noEmit
npm test            # vitest run
(cd modules/foundation-models && swift test)   # Swift core tests, macOS 27 host
npm start
```

## Context Mesh
`context/intent/project-intent.md` first, then the numbered decisions in `context/decisions/`.

## Native modules
`modules/foundation-models/`: Apple Foundation Models (on-device and Private Cloud Compute) with a
JSON-Schema-guided `respond`, typed errors, and the PCC entitlement behind a flag that defaults off
(`README.md` there; decision 002). Background task registration is goodparts-7si.

## What is not here yet
- Supabase client, anonymous sign-in and bind-session: goodparts-tqm.
- Biome lint: the root `biome.json` and the `biome` workflow do not include this folder yet;
  goodparts-024 adds it, with the `lint` script.
- CI wiring (detect step, path filters, license gate list, supabase-js pin, Dependabot): goodparts-024.
- The on-device Foundation Models / Private Cloud Compute Expo module: goodparts-8kk.
- The App Store Connect record and the `submit` block in `eas.json`: Nick.
