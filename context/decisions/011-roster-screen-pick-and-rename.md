# 011 — The Roster screen: nicknames, rename and the pick

**Status: Accepted 2026-11-05** (goodparts-xc4g)

## Context
The roster had no screen. The wiki says picking a partner is "a state she can set and undo
(others archive, roster can reopen with history)", any "days since" count is a quiet milestone and
never a streak, and screens show nicknames only, with first names stored privately.

## Decision
- The Roster tab lists people in four sections: the pick, the open roster, friends and family,
  and the archive. Each person is shown by nickname; a person with none is "No nickname yet".
  The first name, the model's `knownAs` label and the aliases are never rendered; tests hold that.
- The detail view shows the kind, traits and every mention's context with its week, newest first.
  No counts, streaks or scores appear anywhere on the tab.
  Receipts and traits are stored model text, so `scrubStoredNames` replaces each stored first
  name in them with that person's nickname, or "someone", before display; the store keeps the original.
- The list reloads when the tab comes on screen and when extraction finishes a run while it is open.
- Rename trims the nickname and refuses an empty one, one over 40 characters, one
  `looksLikeRealName` flags, or one that carries a stored name: anyone's first name or one word
  of it, or a name-shaped word in a label or alias, in any case, possessive or hyphenated
  (`nicknameCarriesName`). A stored nickname that carries one, from extraction or an undo, is
  shown as the placeholder (`ROSTER.unnamed`) and never cast in an episode (goodparts-a81z). The
  old nickname is not kept as an alias. Aliases are the writer's labels and feed the name
  scrubber, which would mask the nickname after an undo. A note that still uses an old nickname
  links by the other rules or goes to the resolution call.
- Pick applies to `kind = 'roster'` only. One UPDATE sets `picked_at` on that person and
  `archived_at` on every other roster person, so the pick and the archive cannot commit apart on the
  shared connection. A second pick replaces the first. Undo pick clears both columns across the
  roster. Friends and family are never archived.
- Undo covers the last change only: a rename restores the previous nickname (or none); a pick restores the earlier pick, or unpicks; an undone pick re-picks.
- Archiving hides nobody from extraction: `listPeople` returns everyone, so the nightly run keeps
  linking archived people instead of adding them again (agreed with goodparts-vj8u).
- Schema v5 adds the two columns. Write refusals (`NicknameError`, `PersonMissingError`,
  `PickKindError`, `StoreResetError`) show a message and are not reported; anything else goes to
  Sentry under the `roster` stage with its error class only.

## Consequences
- Someone extracted after a pick lands on the open roster, not the archive.
- The strings are `ROSTER` in `src/copy/roster.ts`, voiced to decision 010; `all-copy.test.ts` holds them to its hard limits.
  Every tab now has its screen, so `PlaceholderScreen` and its only bundle, `src/copy/navigation.ts`,
  are gone; decision 010's bundle list now has `roster.ts` in that place.
- Source only: no package or native change, so the fingerprint does not move.
