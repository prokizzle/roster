# 012 — The Roster is a personal sideloaded app

**Status: Accepted 2026-11-06** (goodparts-oak6; Nick's direction of 2026-11-06)

## Context
GoodParts, Simple Rituals, Shanks Awareness Training and BecomingOne are coming down, and with
them the paid Apple Developer Program and the paid Expo plan. The Roster stays, for Nick alone.
The internal TestFlight build this bead was scoped for needs the paid team: `com.feelingmindful.roster`
is that team's App ID, the Private Cloud Compute entitlement was granted to it, and TestFlight
itself is a program feature. Nick's phone needs a build that none of that touches.

## Decision
- The Roster ships as a sideload: a local Xcode build signed by the free Personal Team of Nick's
  Apple Account, installed and re-signed over a cable. No App Store, no TestFlight, no EAS build.
  `apps/roster/docs/sideload-runbook.md` is the procedure; Nick signs in to Xcode themself and no
  agent touches their Apple ID.
- `app.config.js` wraps `app.json` and adds one variant, `ROSTER_VARIANT=sideload`: bundle id and
  Android package `com.feelingmindful.roster.sideload`, no `appleTeamId`, `updates.enabled: false`,
  the Foundation Models plugin with `privateCloudCompute: false` (the option wins over
  `ROSTER_PCC_ENTITLEMENT`), and no Sentry config plugin. Unset, it returns `app.json` byte for
  byte, so the store configuration and its fingerprint (489053df, 75 sources) do not move;
  `src/config/app-config.test.ts` holds both halves.
- The paywall is a bundle-time switch, `EXPO_PUBLIC_ROSTER_FREE_EPISODES=1`
  (`src/config/free-episodes.ts`). With it on, `App.tsx` never calls `configurePurchases`,
  `EpisodeGate` renders the episode where the paywall would be and passes purchases-off to the
  entitlement hook, and Settings drops its Restore Purchases row, so RevenueCat is never configured
  or read and Restore appears nowhere.
  No EAS profile sets the flag or the variant; `free-episodes.test.ts` holds that.
- `scripts/sideload-prebuild.mjs` prepares the Xcode project: it writes `.env.local` with the two
  switches (Expo CLI loads it for prebuild and for Xcode's bundle phase, where `EXPO_PUBLIC_*` is
  inlined), runs `expo prebuild --platform ios --clean`, restores `package.json`, which prebuild
  rewrites and which is a fingerprint input, writes `ios/.xcode.env.local`, and refuses a result
  that is not the sideload build. It is not an npm script, for the same fingerprint reason.
- Episodes run on the device only. The sideload never claims the PCC entitlement, so the native
  module answers `entitlementMissing` and `choosePath` picks the device, as decision 005 provides.

## Consequences
- The build claims no entitlement. This decision first kept
  `com.apple.developer.default-data-protection` on the belief that a Personal Team signs it; Xcode
  refused the first device build on 2026-11-06 ("Provisioning profile ... doesn't match the
  entitlements file's value for the com.apple.developer.default-data-protection entitlement"), so
  the Personal Team profile does not carry Data Protection, and the sideload variant drops the
  entitlement (goodparts-oak6). The store variant keeps it. Protection does not change: the class
  is iOS's default for an app's files, and `DirectoryProtection.swift` sets it as a file attribute
  on the store directory in both variants. `scripts/sideload-prebuild.mjs` refuses any entitlement
  claim, and `app-config.test.ts` and `plugin.test.ts` pin the drop. Nothing left in the build
  needs the paid team. PCC, push, iCloud, App Groups, In-App Purchase and Sign in with Apple are
  what a Personal Team cannot sign; the sideload uses none.
- Apple's limits apply: 3 sideloaded apps per device, 10 App IDs a week, a profile that expires
  after 7 days. The re-sign is a run from Xcode over the installed app. Deleting the app first
  deletes its container and the local SQLite store with it; the runbook says so twice.
- The sideload is a different app to iOS. A TestFlight install's data does not carry over.
- The store surfaces stay in the tree unchanged: `eas.json`, the production-profile tests, the
  paywall and RevenueCat code. Removing them is a later bead, if it comes.
- `.env.local` in a checkout turns every Expo command there into the sideload variant until it
  is deleted; the runbook and the fingerprint note warn.
