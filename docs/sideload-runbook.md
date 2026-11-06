# The Roster: personal sideload build (goodparts-oak6, decision 012)

The Roster is a personal app now: no App Store, no paid Apple Developer Program, no paid Expo
plan. It is built in Xcode, signed with the free Personal Team of Nick's Apple Account, and
installed on his iPhone over a cable. This page is the whole procedure. Agents prepare the
project; only Nick signs in to Xcode, and no agent touches his Apple ID.

## What the build is

- Bundle id `com.feelingmindful.roster.sideload`, from the `sideload` variant in `app.config.js`.
  `com.feelingmindful.roster` belongs to the paid team's App ID, so a Personal Team cannot sign it.
  The sideload is therefore a different app to iOS: it has its own data container. Nothing carries
  over from a TestFlight install of the Roster, and the two can sit on the phone side by side.
- The episode is free. `EXPO_PUBLIC_ROSTER_FREE_EPISODES=1` is inlined at bundle time; RevenueCat
  is never configured, the paywall never renders, and Restore Purchases has nowhere to appear.
- Private Cloud Compute is off. The plugin option `privateCloudCompute: false` wins over any
  environment, so the entitlement is never claimed and every episode is written on the device.
- EAS Update is off. There is no OTA channel; a change ships by running again from Xcode.
- Sentry's config plugin is dropped, so Xcode has no debug-symbol upload phase that could fail
  without a token. The JS SDK stays in the bundle but is off without `EXPO_PUBLIC_SENTRY_DSN`.
- Everything else is the store build: on-device extraction, the nightly `BGProcessingTask`, the
  data-protected SQLite store, the four tabs, the sample week when its flag is set.

## Personal Team limits (Apple's numbers)

- 3 sideloaded apps per device, 10 App IDs per week, 3 devices.
- A provisioning profile expires 7 days after issuance. The app then refuses to open until it is
  built and installed again from Xcode. **Re-run over the installed app; never delete it first.**
  Deleting the app deletes its container, and with it the local SQLite store: every note, person,
  nickname and episode. A re-install over the top keeps the container.
- This build claims no entitlement at all. The free Personal Team's profile carries neither
  Private Cloud Compute nor Data Protection: on 2026-11-06 Xcode refused the first device build
  with "Provisioning profile ... doesn't match the entitlements file's value for the
  com.apple.developer.default-data-protection entitlement", so the sideload variant drops that
  entitlement (goodparts-oak6). Nothing is lost: `NSFileProtectionCompleteUntilFirstUserAuthentication`
  is iOS's default class for an app's files, and `DirectoryProtection.swift` sets it on the store
  directory as a file attribute in both variants. The store build keeps the entitlement. Background
  Modes and on-device Foundation Models need no entitlement. Private Cloud Compute, push, iCloud,
  App Groups, In-App Purchase and Sign in with Apple are the capabilities a Personal Team cannot
  sign; this build uses none of them. Apple's table:
  https://developer.apple.com/help/account/reference/supported-capabilities-ios/

## Prepare the project (an agent or Nick, on the Mac)

From a clean checkout of `main` (never the main worktree parked on another branch):

```bash
cd apps/roster
PATH="$(mise where node@22)/bin:$PATH"
npm ci
node scripts/sideload-prebuild.mjs
```

The script writes `.env.local` (gitignored) with `ROSTER_VARIANT=sideload` and
`EXPO_PUBLIC_ROSTER_FREE_EPISODES=1`, runs `expo prebuild --platform ios --clean` and
`pod install`, restores `package.json` (prebuild rewrites two scripts, and `scripts` is a
fingerprint input), writes `ios/.xcode.env.local` with the node it ran and
`EXTRA_PACKAGER_ARGS="--max-workers 2"` (see below), then checks the result: the
sideload bundle id, no team, no entitlement claimed at all (the Personal Team profile carries
neither PCC nor Data Protection), the nightly task permitted, EAS Update off, no Sentry phase. It
ends with the entitlements the build claims, which is an empty list. The first run (2026-11-06)
still listed `com.apple.developer.default-data-protection`, and Xcode refused to sign it; the
sideload variant has dropped it since (goodparts-oak6).

If Xcode's build fails in "Bundle React Native code and images" with only `Command
PhaseScriptExecution failed with a nonzero exit code`, read the phase's full output (Report
navigator, expand the step). On 2026-11-06 the hidden line was `react-native-xcode.sh: line 164:
<pid> Killed: 9 ... export:embed ...`: the kernel killed Metro for memory. The phase runs
`export:embed --reset-cache`, a cold start with one transform worker per core, and the Mac's swap
was full. The prebuild's `--max-workers 2` in `ios/.xcode.env.local` keeps that cold start small;
the rest is the machine. Quit the simulator and idle apps before ⌘R when `vm.swapusage` shows
swap near its total.

Add `EXPO_PUBLIC_ROSTER_SAMPLE_WEEK=1` to `.env.local` before building when the sample week and the
voice eval panel are wanted on the phone.

Every run regenerates `ios/`, so the team picked in Xcode has to be picked again. Run the script
again only after a change to `app.json`, `app.config.js`, a config plugin, a native module or the
lockfile. A change under `src/` needs no new prebuild: Xcode bundles the JavaScript on each build.

While `.env.local` exists, every Expo command in that checkout builds the sideload variant; delete
the file before measuring the store fingerprint (`node scripts/check-fingerprint.mjs roster` from
the repo root) or running an EAS build from that checkout.

## Install (Nick only)

1. `open ios/Roster.xcworkspace` (the workspace, not the project: CocoaPods).
2. Xcode → Settings → Accounts: your Apple Account is signed in. No agent does this step.
3. Select the `Roster` target → Signing & Capabilities: tick "Automatically manage signing", choose
   your **Personal Team**. Xcode registers the App ID and makes the 7-day profile.
4. Product → Scheme → Edit Scheme → Run → Build Configuration: **Release**. A Debug build loads its
   JavaScript from a Metro server on the Mac and shows the dev launcher without one; Release embeds
   the bundle so the app runs on its own.
5. First install only, on the phone: Settings → Privacy & Security → Developer Mode → on. The phone
   restarts and asks once more to turn it on. Without Developer Mode a development-signed app,
   Release build included, does not launch and Xcode stops at the run step.
6. Plug in the iPhone, pick it as the run destination, Product → Run (⌘R).
7. First install only: on the phone, Settings → General → VPN & Device Management → your Apple
   Account → Trust. Then launch the app from the Home Screen.

## Re-sign (every 7 days, or sooner after a change)

Open the workspace, make sure the iPhone is the destination, ⌘R. The new build installs over the
old one and the data stays. Do not delete the app from the Home Screen first: that loses the store.
Take a note in the app before and after the first re-sign to confirm it survived.

## Verify on the device

The bead's checklist, in the order the app presents it:

- [ ] First run: onboarding and the disclosure, then the Notes tab; Apple Intelligence on.
- [ ] Apple Intelligence off (Settings → Apple Intelligence & Siri): the Episode tab shows the
      fallback, never a paywall, and never a spinner.
- [ ] Notes: type a note, dictate a note with the keyboard microphone, edit, delete.
- [ ] Extraction on the device: after a note save the week goes `pending` → `extracted`; people
      appear on the Roster under nicknames; no first name anywhere on screen.
- [ ] Roster: rename, pick, undo pick, archive section.
- [ ] Episode: writes on the device (`Written on your phone`), the share sheet works, no
      paywall, no Restore anywhere, Settings has no purchase row.
- [ ] Sample week (`EXPO_PUBLIC_ROSTER_SAMPLE_WEEK=1` in `.env.local`): opens from Settings; the
      voice eval panel runs its twelve synthetic weeks and reports the refusal rate.
- [ ] Nightly `BGProcessingTask`: there is no screen for its log. Leave the phone on power overnight
      with a `pending` week, or trigger a run from Xcode's debugger with
      `e -l objc -- (void)[[BGTaskScheduler sharedScheduler] _simulateLaunchForTaskWithIdentifier:@"com.feelingmindful.roster.nightly"]`
      while attached. Then read the log: Xcode → Window → Devices and Simulators → the iPhone →
      Roster → ⋯ → Download Container; inside it,
      `AppData/Library/Application Support/roster/nightly-task.jsonl` holds one line per run, and the
      week has turned `extracted`. A development-signed build's container downloads; a store build's
      does not.
- [ ] Data-protected store: lock the phone during extraction; it completes (the class is
      complete-until-first-unlock). After a reboot, before the first unlock, nothing runs.
- [ ] Delete everything: Settings → Delete everything → confirm → back at onboarding, Roster empty.
- [ ] 7-day expiry and re-sign: let the profile lapse, confirm the app refuses to open, re-run
      from Xcode over it, confirm the notes and roster are still there.
