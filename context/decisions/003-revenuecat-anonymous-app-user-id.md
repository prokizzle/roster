# 003 — RevenueCat in its own project, with RevenueCat's anonymous id as the app user id

**Status: Accepted 2026-11-03** (goodparts-22y; project, entitlement and products decided by the
coordinator on 2026-11-02, delegated by Nick)

## Context
The weekly episode is paid; the roster, nicknames and share text are free. The Roster signs in
to the shared Supabase project (backend decision 038), so every app sees the same
`auth.users.id`. Backend decision 037 and SIM-249 forbid giving a vendor that uid: RevenueCat
could then join one person's purchases across our apps. The episode is written on the phone
(backend decision 039), so no server needs to read the entitlement.

## Decision
- RevenueCat project `Roster` (`proj1e33eb68`) holds only this app. App Store app
  `app56c22a22e9`, bundle `com.feelingmindful.roster`. Entitlement `episodes`
  (`entl7e161a1066`).
- Products, when App Store Connect allows them: subscription group "Roster Episodes" with
  `roster_episodes_monthly` (USD 4.99) and `roster_episodes_annual` (USD 29.99, 1-week free
  trial). Not created yet: ASC refuses new in-app purchases until the Account Holder accepts the
  Paid Applications Schedule.
- The app configures RevenueCat with the public SDK key only. It passes no app user id and never
  logs a user in, so RevenueCat's anonymous id for this install is the app user id. A test in
  `src/purchases/configure.test.ts` fails if any Roster source sets one.
- The public key comes from EAS env as `EXPO_PUBLIC_RC_IOS_KEY`. With no key, purchases are off
  and the episode stays locked; there is no test-project fallback.

## Rejected
- **The Supabase uid** (`Purchases.logIn(uid)`, GoodParts' current pattern): the join 037 forbids.
- **An id we mint (random, or an HMAC of the uid) and store.** It survives a reinstall without a
  restore, but it needs a Keychain dependency or a migration for no gain today: Restore Purchases
  already carries an App Store subscription to a new install, and no server reads the entitlement.
  Revisit if one ever must (for example, deleting the RevenueCat customer with the account).

## Consequences
- A reinstall or a new phone starts a new anonymous customer; the paywall needs a Restore
  Purchases button.
- Account deletion cannot name the RevenueCat customer from the server. The anonymous customer
  holds no Supabase id, and its purchase history stays with Apple and RevenueCat.
- `react-native-purchases` is pinned at 10.12.2, Simple Rituals' Expo 57 pin. It is a native
  dependency, so it moved Roster's fingerprint; Roster has shipped nothing.
