/**
 * The Roster tab's strings (goodparts-xc4g), in the drama-queen best friend's voice (decision 010). Facts stay exact: the 40-character nickname cap, that a pick archives the rest of
 * the roster and keeps their history, that undo puts the change back. Tab names, section and kind
 * labels are names, not voice; "Try again", "Cancel" and "Undo" stay standard. A person is only ever
 * shown by nickname; one with none is `unnamed`, never a first name or the model's label.
 */
export const ROSTER = {
  title: 'Roster',
  loading: 'Pulling up the roster.',
  loadFailed: "Your roster won't open. Rude.",
  retry: 'Try again',
  empty: "No one here yet, babe. Write about your week and I'll cast everyone once I've read your notes.",
  unnamed: 'Nickname pending',
  sections: {
    picked: 'Your pick',
    open: 'On the roster',
    others: 'Friends and family',
    archived: 'Archived',
  },
  kinds: { roster: 'On the roster', friend: 'Friend', family: 'Family', other: 'Other' },
  back: 'Back to the roster',
  nicknameLabel: 'Nickname',
  rename: 'Rename',
  save: 'Save',
  cancel: 'Cancel',
  pick: 'Pick them',
  unpick: 'Undo pick',
  pickedBadge: 'Picked',
  archivedBadge: 'Archived',
  traits: 'Traits',
  history: 'The receipts',
  noHistory: 'No receipts yet. Suspicious.',
  undo: 'Undo',
  renamed: 'New name, who dis.',
  picked: 'Picked. The rest of the roster is archived, receipts kept.',
  unpicked: "Pick undone. The whole roster's back in play.",
  undone: 'Undone. We never speak of it.',
  nicknameEmpty: 'They need a nickname, babe.',
  nicknameTooLong: "Too long. Keep it to 40 characters. It's a nickname, not a memoir.",
  nicknameRealName: 'That looks like a real name. Nicknames only, babe.',
  personMissing: "They're not on your roster anymore. Moving on.",
  pickKind: 'Only someone on the roster can be picked. Leave your family out of this.',
  resetting: "Everything's being deleted. Hold that thought.",
  saveFailed: "That didn't save. Try again.",
} as const;

/** "Week of 2 November": the week a mention came from. */
export function weekOf(startsOn: string): string {
  const [y, m, d] = startsOn.split('-').map(Number);
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  return `Week of ${d} ${month}`;
}
