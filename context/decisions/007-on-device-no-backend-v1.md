# 007 — The Roster v1 runs fully on the device, with no backend

**Status: Accepted 2026-11-05** (Nick, relayed by coordinator session goodparts-a9; bead
goodparts-f2fl, epic goodparts-3gt). Evidence: the spike `.claude/docs/ai/roster/remaining-spike.md`
(goodparts-ba11, #1397), path B. Supersedes backend decision
[038](../../../../backend/context/decisions/038-roster-fifth-app.md) for The Roster v1. Backend
decision [039](../../../../backend/context/decisions/039-roster-on-device-pipeline.md)
(the pipeline runs on the phone) still holds.

## Context

Backend decision 038 made The Roster the fifth app on the shared Supabase project: accounts,
app-scoped sessions, consent, deletion and export. The server half is built and applied in
production (goodparts-hvp, goodparts-uxd, goodparts-tqm). The app half never was: the app makes no
Supabase call, and `@supabase/supabase-js` is in `package.json` only for the pin check.

Since 038, the rest of the app moved on the phone:
- extraction, linking and the weekly episode run on the device or on Private Cloud Compute (039,
  004, 005);
- the store is excluded from iCloud backup and never syncs (004), so an account would restore no
  data;
- RevenueCat uses its own anonymous id (003), so purchases restore without our account.

An account would add a Sign in with Apple flow, a consent screen and an account-deletion flow
(App Store guideline 5.1.1(v)). It would also tie the app to project `leedktubqleobkmejral`,
which goodparts-x8fz may retire. The spike sized path A (shared backend) at about 62 hours and
path B (no backend) at about 55.

## Decision

- **No backend for v1.** The Roster makes no Supabase call, never imports
  `@supabase/supabase-js` (the package stays in `package.json` only for the pin check until
  goodparts-cdd9 removes it, before the first store build), and has no sign-in, account or
  server-side consent. Everything the person writes stays on the
  phone, except what Private Cloud Compute processes for the episode (039).
- **Notes are typed, or dictated with the system keyboard.** No voice recording, no microphone
  permission and no speech module in v1.
- **Vendors, each with its own key and none linked to a person:**
  - Sentry, errors only, with the allowlist scrub (006);
  - RevenueCat, under its anonymous id (003);
  - PostHog, anonymous, under Simple Rituals' rules
    ([SR 035](../../../simplerituals/context/decisions/035-anonymous-posthog-usage-funnel.md)):
    an event allowlist, enum or small-integer properties only, no identify, no autocapture, and
    never note content, names or nicknames. Off until `EXPO_PUBLIC_POSTHOG_KEY` is set. Its own
    decision records the allowlist (goodparts-qh4z).
- **An in-app disclosure replaces the consent ledger.** It says what stays on the phone and what
  each vendor receives (goodparts-fzhh).
- **"Delete all my data" is local.** It wipes the protected store (`wipeLocalStore()`). With no
  account there is no account-deletion flow to build.
- **The server work stays where it is.** The applied migrations (20261102000100,
  20261103000100), the no-op `delete_app_data('roster')` and bind-session's Apple audience for
  `com.feelingmindful.roster` are harmless and stay. They are removed with goodparts-x8fz if the
  project retires.

## Consequences

- goodparts-3gt.1 (withdrawal and security-notice lists) and goodparts-hso (Google `azp`) are not
  needed and close.
- `@supabase/supabase-js` leaves `apps/roster`, and the pin check and Dependabot stop listing it
  (goodparts-cdd9). Root `CLAUDE.md` follows (goodparts-vri).
- Lost: server-side kill switches (backend 034) and an export through the account. The local
  store has no export, and v1 does not need one.
- The App privacy label lists crash data, purchases and product interaction, none linked to the
  person, with no tracking and no identifiers.
- The detect-persons prompt is still generated from the worker. If the worker retires, its
  source moves into this app (goodparts-32nm).
- A later version that adds an account, sync or a server feature needs a new decision. 038 is
  the starting point, and 037 (no cross-app data use) would apply in full.

## Alternatives considered

- **Path A, the shared backend (038 as written).** Rejected for v1: about 7 more hours and an
  Apple sign-in, consent and deletion flow, for an account that restores nothing.
- **Voice recordings with on-device transcription.** Rejected for v1: a native module, a
  microphone permission and about 10 more hours. Keyboard dictation covers speaking a note.
- **No analytics.** Rejected: Nick wants the anonymous usage funnel that Simple Rituals has.
