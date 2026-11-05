# 004: On-device extraction and linking into a protected local SQLite store

Date: 2026-11-03. Bead goodparts-82q.

## Decision

The Roster's weekly extraction runs on the phone. `src/extract` turns one week of notes into
mentions and new people through the Foundation Models module's on-device `respond`, links each
mention to the roster, and `src/store` keeps roster, mentions and weeks in a SQLite database that
never leaves the device: `NSFileProtectionCompleteUntilFirstUserAuthentication` on the store
directory through the `com.apple.developer.default-data-protection` entitlement, excluded from
iCloud and iTunes backup, and wiped by delete-account. No content reaches a server or an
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
- Enrichment (kind, first name, nicknames, traits) is one call per week for the new people only.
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
