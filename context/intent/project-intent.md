# Project intent: The Roster

A private app for a woman dating several people at once. Notes she types or dictates with the
keyboard become a roster of the people she is seeing, shown under nicknames; each week becomes a
standalone episode she can share as plain text to her own group chat. Nothing she writes is
readable by us: extraction and linking run on the phone, and the weekly episode runs on Apple's
Private Cloud Compute when the entitlement allows, otherwise on the phone (GOO-1119 findings,
Nick's decision 2026-11-02). v1 has no backend, no account and no sign-in ([decision 007](../decisions/007-on-device-no-backend-v1.md),
Nick 2026-11-05): purchases go through RevenueCat's anonymous id, and the seed pack ships in the app.

Locked by Nick (wiki `roster-tracker-app.md`): nicknames on screen, first names stored
privately; no social sharing, only a text she sends herself; no "safety" or "red flags"
framing; archetype illustrations, never a real person's photo.
