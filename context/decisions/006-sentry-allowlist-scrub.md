# 006 — Sentry error monitoring, with events rebuilt from an allowlist

**Status: Accepted 2026-11-03** (goodparts-3gt.3; project and scope set by the coordinator)

## Context
The Roster keeps private notes about other people: their names, the nicknames the person gives
them, and what happened. None of that may reach a vendor. The errors worth seeing are the
Foundation Models module's typed failures (`FailureCode`), which say why an episode could not be
written. Simple Rituals and GoodParts scrub Sentry events with a denylist. A denylist misses a new
field by default; here a missed field would be a note about a third party.

## Decision
- Sentry project `roster-ios` (org `feeling-mindful`), error monitoring only. The DSN is EAS env
  `EXPO_PUBLIC_SENTRY_DSN` on the roster EAS project (development, preview, production), never
  in the repo. No DSN, no Sentry.
- `@sentry/react-native` ~7.11.0, Simple Rituals' Expo 57 pin, in this lockfile only.
- Refused: session replay (integration filtered, no replay rate set), screenshots, the view
  hierarchy, default PII, console breadcrumbs, tracing, profiling, logs. Transactions are dropped.
- `src/observability/scrub.ts` rebuilds every event and breadcrumb from an allowlist:
  - tags and extras: `error_class`, `code` (a `FailureCode`) and `stage` (`ROSTER_STAGES`);
  - exceptions: the class name (allowlisted, else `Error`), the code as the value, and the
    frames' code locations, never the message;
  - breadcrumbs: `roster` (stage and code), Sentry's event markers (id only), and HTTP calls
    (method, status, URL origin). Every other category is dropped.
  A scrub that throws drops the event or breadcrumb.
- `reportError(error, stage)` is how the app reports a caught error; a typed model error carries
  its code.
- Source map upload is off (`SENTRY_DISABLE_AUTO_UPLOAD`) until it is set up for `roster-ios`;
  `metro.config.js` already stamps the bundle's debug ID.

## Consequences
- An event says which class, code and stage failed, and where in the code. It never says what
  the person wrote. Debugging a generic JS error relies on the stack, not its message.
- Native crashes are sent by the native SDK without passing through `beforeSend`; the project's
  server-side scrubbing covers those.
- A new stage or error class is added to `scrub.ts` before it is reported; until then it is sent
  as `Error` with no stage.
