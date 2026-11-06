# 004: On-device extraction and linking into a protected local SQLite store

Date: 2026-11-03. Bead goodparts-82q.

## Decision

The Roster's weekly extraction runs on the phone. `src/extract` turns one week of notes into
mentions and new people through the Foundation Models module's on-device `respond`, links each
mention to the roster, and `src/store` keeps roster, mentions and weeks in a SQLite database that
never leaves the device: `NSFileProtectionCompleteUntilFirstUserAuthentication` on the store
directory as a file attribute, backed by the `com.apple.developer.default-data-protection`
entitlement in the store build (the personal sideload of decision 012 claims no entitlement, since
a Personal Team profile does not carry Data Protection; the class is iOS's default for app files
either way), excluded from iCloud and iTunes backup, and wiped by delete-account. No content reaches a server or an
analytics or crash-reporting client; a test asserts the import graph.

## Why

- The notes are about the writer's dating life. Keeping them, and everything the model derives
  from them, on the phone is the product's privacy promise (wiki, `roster-tracker-app.md`).
- `CompleteUntilFirstUserAuthentication` (option 1, Nick, 2026-11-02) keeps the file readable
  after the first unlock, which the nightly `BGProcessingTask` (goodparts-7si) needs; `Complete`
  would lock the store while the phone sits on its charger overnight. The class is one constant
  (`DirectoryProtection.protectionClass`), mirrored by the plugin and checked by a test.
- Backup exclusion is separate from protection: a protected file still travels in an encrypted
  backup. `isExcludedFromBackup` on the store directory keeps it out; `openLocalStore` refuses to
  open when the exclusion did not stick.

## Prompts, measured on the recording host

The spike (GOO-1119) and this bead's recordings on the 3B on-device model, macOS 27.0 host,
temperature 0.4:

- Putting the roster into the detection prompt as KNOWN SUBJECTS made the model reuse known names
  and drop new people (4/5, 3/5 of a week's people; 2/5 at temperature 0). Detection therefore runs
  with no roster and the Roster's `DETECT_PERSONS_SYSTEM` (`src/extract/detect-persons-prompt.ts`;
  first copied from the worker's prompt, its own authority since goodparts-32nm), standings line
  stripped, and found 23 of 25 gold people
  across five synthetic weeks (92%).
- Linking is string rules first: exact match on a stored name, nickname, first name or alias;
  then token overlap after kin folding (mom, mother, mum are one token) and plural stemming,
  where a mention that carries a name links only to someone who shares that name ("Rhea from the
  gym" is not Theo from the gym on the strength of "gym"; it stays open); ambiguous ties go to an
  optional embedding tie-break seam, then to one small resolution call that shows the roster for
  that mention only. Embeddings are a tie-break, never the first rule. Only the labels the writer
  used become aliases; a detected relationship word is a classification, not a name.
- A week's new people are folded among themselves before they are returned (goodparts-tws,
  `src/extract/new-people.ts`), because the stored roster cannot see them: on a cold start "Mom"
  and "my mother" are one new person with both labels as aliases. The rule is stricter than
  linking to the roster: two labels meet only on the same content words after kin folding, anchored by a
  shared name or a kin title ("the gym guy" is not "the gym girl"), or on
  a shared name where one label's words contain the other's ("Marcus" and "Marcus the ER nurse").
  A shared descriptor alone never folds, nor does a possessive owner ("Priya's sister" is not
  Priya): a label with a possessive folds on the same words in the same order ("Marcus' sister"
  and "Marcus's sister", with the same owner: "J's sister" is not "my sister"), or on a name the
  person is called by ("Priya's sister Ana" and "Ana"), never the owner's: the whole owner goes,
  so "Marcus Reed's sister" is not "Marcus Reed", nor "Marcus de Silva's sister" Marcus; owners
  are kin folded, without determiners, so "Mom's sister" is "My mother's sister". A role word
  after a possessive is a relation, not a name: "Priya's Aunt" is not "Aunt". A kin title is not a name ("Mother-in-law" is not Mom). Initials (capitalised
  single letters through punctuation and possessives, "Aunt (J)", "J's"; not "a" or a
  label-initial "A") and guy/girl may not conflict: "Aunt J" is not
  "Aunt M", but a bare "Aunt" may join "Aunt J", as a bare "Sam" may join "Sam from work". A name that
  does not start with the initial contradicts it: "Aunt J" is not "Aunt Rosa", but may be "Aunt
  Jo". Line order treats an answer that names a seed, owner names included, as named. Every
  guard errs toward a split, never a merge: a mislink corrupts the roster.
  Two splits stay on purpose (goodparts-yark). A label joins a person only when it fits every
  label that person already has, so after "Sam" and "Sam from work" fold, "Sam from the gym"
  starts another person: the bare "Sam" cannot bridge two qualified people. And a label that
  fits two of the week's new people starts another rather than guessing, since either guess
  could merge two people.
- Enrichment (kind, first name, nicknames, traits) is one call per week for the new people only.
  Its answers are matched to the NEW PEOPLE seeds, not by exact label: first an exact label, then
  a label that names one seed only by the folding rule ("Marcus (nurse)" for "Marcus"; a label that
  names two seeds stays open even when one has its answer), then one that folds with the seed's
  first label alone, the NEW PEOPLE line the model was shown ("Sam (coworker)" for a seed also
  called "Sam the engineer from work"), then line
  order when the model answered once per seed and the answer shares no name with any seed's
  labels. An unmatched seed
  keeps kind `other` and no nickname.
  Traits may not copy a ranking or standings sentence; the parser drops any that is a substring of
  one.

## Fixture replay

`src/extract/extract-week.fixture.test.ts` replays the recorded detections for five weeks
through `extractWeek` and the SQLite store in order and scores 23/25 recall, no mislinks and no
cross-week split with the string rules alone. The resolution and enrichment calls are stubbed:
once the detections were recorded, every on-device request on the host, a bare "hello" included,
failed with `com.apple.SensitiveContentAnalysisML error 15` / `ModelManagerError 1013`. The
test file says so. Recording those two calls, and the TestFlight network trace, are the open
items on the bead.

## Consequences

- `expo-sqlite` joins Roster's lockfile (its fingerprint moves; nothing has shipped).
- The entitlement is a native change: the first store build after this carries it.
- Nightly wiring waits on a notes source; `extractWeek` plus the store are the unit it will call.
- Delete-account calls `wipeLocalStore()` after the server-side deletion; there is no server copy
  of the store to delete.
