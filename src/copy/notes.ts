/**
 * The Notes tab, in the voice (goodparts-9yfm). Button labels stay plain: they are actions, and
 * screen readers read them by name.
 */
export const NOTES_COPY = {
  title: 'This week',
  empty: "No notes yet this week. I'm waiting.",
  placeholder: "What happened? Type it, or tap the keyboard's microphone and tell me.",
  newNote: 'New note',
  editNote: 'Edit note',
  save: 'Save note',
  saveChanges: 'Save changes',
  cancel: 'Cancel',
  edit: 'Edit',
  delete: 'Delete',
  keep: 'Keep',
  confirmDelete: 'Delete this note? Gone for good.',
  failedOpen: "Your notes wouldn't open. Rude.",
  tryAgain: 'Try again',
  saveFailed: "That didn't save. Try again, babe.",
  noteMissing: 'That note was already deleted, so the change was not saved. Your text is still here to save as a new one.',
  noteEmpty: 'A note needs words, babe.',
  /** `max` is NOTE_MAX_CHARS; the number is a fact and stays exact. */
  noteTooLong: (max: number): string => `Babe. ${max} characters max per note.`,
} as const;
