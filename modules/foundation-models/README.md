# foundation-models

Expo local module: Apple Foundation Models for The Roster, on-device and Private Cloud Compute
(goodparts-8kk). iOS 27 only; Android has no implementation and the module is not linked there.

## API (`modules/foundation-models/src`)

```ts
import { availability, quotaUsage, respond, EntitlementMissingError } from '../../modules/foundation-models/src';

await availability('onDevice');            // { status: 'available' } | { status: 'unavailable', reason }
await quotaUsage();                        // PCC: belowLimit | limitReached | entitlementMissing (build without the entitlement)
const { json, inputTokens, outputTokens, seconds } = await respond<Week>({
  target: 'onDevice',
  instructions: 'You read one week of a journal…',
  prompt: `WEEK:\n${text}`,
  schema: weekSchema,                      // JSON Schema object; the answer is constrained to it
  maximumResponseTokens: 600,
});
```

`respond` rejects with a `FoundationModelsError` subclass. `code` is one of the strings in
`ModelFailureCode` (`ios/Core/ModelErrorMapping.swift`); `EntitlementMissingError`,
`QuotaReachedError` and `RateLimitedError` have their own classes, and the last two carry
`resetDate`. PCC quota and rate limiting are different walls: quota is an allotment you run
out of, rate limiting a speed cap you wait out.

## Schema subset

Object root with `properties`, `required`, `description`, `additionalProperties: false`; `string`
with optional `enum`; `number`, `integer`, `boolean`; `array` with `items`, `minItems`,
`maxItems`; `$ref` into `$defs` or `definitions` (each prefix resolves against its own table;
the same name in both is rejected). `title`, `$comment`, `$schema` and `$id` are ignored. Every
other keyword (`pattern`, `minimum`, `format`…) and every `required` name without a property is
`InvalidSchemaError`, so an answer never silently violates a constraint the caller wrote. A
referenced definition becomes a named dependency when it is an object or a string enum; a
primitive or array definition is inlined, and one that reaches itself while being inlined is
refused (`cyclicReference`); only a named definition may refer to itself. Property order is the `required` list in its written
order, then the rest sorted by name, because `JSONSerialization` drops key order.

## Private Cloud Compute entitlement

`app.plugin.js` writes `com.apple.developer.private-cloud-compute` only when asked: the plugin
option `privateCloudCompute: true`, or `ROSTER_PCC_ENTITLEMENT=1` in the build environment.
Default off, so a build whose provisioning profile lacks the entitlement still signs. The same flag writes
`RosterPrivateCloudComputeEntitled` into Info.plist; the native side refuses PCC with
`entitlementMissing` before touching the model when it is false, because an unentitled PCC
call can trap the process on iOS (on the GOO-1119 macOS host it threw `LanguageModelError -1`
wrapping `ModelManagerServices.ModelManagerError 1046`, which the mapper also catches).

Apple granted the entitlement on 2026-11-02 and it is enabled on the App ID. The `testflight`
profile in `eas.json` sets the flag and builds for store distribution, uploaded to internal
TestFlight only. The `production` profile, the store build, sets it too (goodparts-45ac);
`development` and `preview` leave it off. The device-build train is version
0.1.0 with the build number managed by EAS (`appVersionSource: remote`); 1.0.0 stays for the
store. Confirm a signed build with
`codesign -d --entitlements :- Payload/Roster.app 2>&1 | grep -A1 private-cloud-compute` (the
`-d` summary goes to stderr, the entitlements to stdout; merge them).

Codesign proves the entitlement is in the binary, not that `respond()` reaches PCC on a phone. For
that, the `testflight` profile also sets `EXPO_PUBLIC_ROSTER_SAMPLE_WEEK=1`
(`src/config/sample-week.ts`): the episode screen then shows "Write a sample week", which seeds a
synthetic roster (`src/episode/sample-week.ts`) and runs the real episode path, and a diagnostics
line under the episode names the path that wrote it, any PCC fallback reason and, on failure, the
typed error. Production and preview bundles never set the flag and render neither.

## Tests

```bash
npm test                                                     # vitest, from the repo root: wrapper, errors, plugin
cd modules/foundation-models && swift test                   # Swift Testing: schema builder, error mapping, nightly task coordinator (macOS 27 host)
```

`Package.swift` exists for `swift test` only; the pod compiles the same `ios/Core` files. Keep
framework-touching code in `ios/RosterFoundationModelsModule.swift` and pure logic in `ios/Core`,
as BecomingOne's packages do with Tuist.

## Nightly background task (goodparts-7si)

One `BGProcessingTask`, identifier `com.feelingmindful.roster.nightly`, with
`requiresExternalPower = true` and no network requirement (expo-background-task hardcodes external
power off, hence the native registration). The production name is used from the start: the
permitted list lives in Info.plist, so a rename later costs a store build.

- `RosterNightlyTaskAppDelegateSubscriber` registers the handler in `didFinishLaunching`, as
  BGTaskScheduler requires, and closes any run the previous process left open as `interrupted`.
- The handler resubmits the request first (floor: 20 hours), then starts a run. `scheduleNightlyTask()`
  from JS submits the first one; `cancelNightlyTask()` withdraws it.
- `NightlyTaskCoordinator` (Core, tested) hands each run to JS exactly once. A run that starts
  before JS has subscribed (a cold background launch) waits natively and is delivered when the
  first listener attaches, or when JS pulls `pendingRuns()` on subscribe. The five-minute native
  timeout starts at delivery, not at the task start.
- `subscribeNightlyTask(handler)` attaches both event listeners, then pulls pending runs, and
  dedupes by `runId`. The handler returns `'completed'` or `'failed'` (optionally with a detail
  string); a throw is `failed` with the message. Its `AbortSignal` fires when iOS expires the task.
- Every run is logged locally to `<Application Support>/roster/nightly-task.jsonl`: a start line and
  one end line with duration and outcome (`completed`, `failed`, `expired`, `timedOut`,
  `interrupted`). `readNightlyLog(limit)` returns the newest lines. No content is logged.
- The config plugin adds the identifier to `BGTaskSchedulerPermittedIdentifiers` and `processing`
  to `UIBackgroundModes`, both unconditionally and idempotently.

Whether the model runs inside the task is open until goodparts-eqg's device nights report; if it
cannot, the nightly step moves to app open and the log says so.

To exercise the task on a debug build, pause in the debugger after `scheduleNightlyTask()` and run
`e -l objc -- (void)[[BGTaskScheduler sharedScheduler] _simulateLaunchForTaskWithIdentifier:@"com.feelingmindful.roster.nightly"]`.

## Not here

Streaming, tool calling and transcripts are not exposed; add them when a caller needs them.

## Local store protection (goodparts-82q)

`RosterLocalStoreModule` (`ios/RosterLocalStoreModule.swift`, logic in `ios/Core/DirectoryProtection.swift`)
exports one constant and one function:

```ts
import { protectionClass, protectDirectory } from '../../modules/foundation-models/src';

protectionClass();                          // 'NSFileProtectionCompleteUntilFirstUserAuthentication'
await protectDirectory(path);               // creates it, excludes it from backup, stamps the class
// -> { excludedFromBackup: boolean, protection: string | null }
```

`src/store/local-store.ts` calls it on the SQLite directory before opening the database and
refuses to open when `excludedFromBackup` comes back false. The config plugin always writes
`com.apple.developer.default-data-protection` with the same class, from one constant each side;
`plugin.test.ts` greps the Swift to keep them equal. Decision 004 has the reasoning.
