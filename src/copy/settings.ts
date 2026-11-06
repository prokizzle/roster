/**
 * Settings, in the voice (goodparts-9yfm, goodparts-5uod). "Delete everything" is the label the
 * disclosure promises; it stays. Restore Purchases reuses the paywall's strings (PAYWALL_COPY).
 */
export const SETTINGS = {
  title: 'Settings',
  sample: 'See a sample week',
  deleteAll: 'Delete everything',
  confirmTitle: 'Burn it all down?',
  confirmBody: 'Your notes, roster and episodes are erased from this iPhone. No undo, no takebacks.',
  confirmDelete: 'Delete',
  confirmCancel: 'Cancel',
  deleteFailed: "Couldn't delete everything. Of course. Try again.",
  /** Standard labels, like Restore Purchases on the paywall: reviewers look for them. */
  privacy: 'Privacy Policy',
  support: 'Support',
} as const;

/** The app's version under the links: the number stays exact (goodparts-5uod). */
export function versionLine(version: string): string {
  return `The Roster ${version}. Still your favorite.`;
}
