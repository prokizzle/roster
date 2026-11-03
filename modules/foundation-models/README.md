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
Default off, so builds sign before Apple grants the entitlement. The same flag writes
`RosterPrivateCloudComputeEntitled` into Info.plist; the native side refuses PCC with
`entitlementMissing` before touching the model when it is false, because an unentitled PCC
call can trap the process on iOS (on the GOO-1119 macOS host it threw `LanguageModelError -1`
wrapping `ModelManagerServices.ModelManagerError 1046`, which the mapper also catches).

Once granted: set the env flag in the EAS profile, or pass the option in app.json. Either
moves Roster's fingerprint (a new entitlement is a native change), so it is a store build.

## Tests

```bash
cd apps/roster && npm test                                   # vitest: wrapper, errors, plugin
cd apps/roster/modules/foundation-models && swift test       # Swift Testing: schema builder, error mapping (macOS 27 host)
```

`Package.swift` exists for `swift test` only; the pod compiles the same `ios/Core` files. Keep
framework-touching code in `ios/RosterFoundationModelsModule.swift` and pure logic in `ios/Core`,
as BecomingOne's packages do with Tuist.

## Not here

Background task registration (`BGProcessingTask`, external power) is goodparts-7si. Streaming,
tool calling and transcripts are not exposed; add them when a caller needs them.
