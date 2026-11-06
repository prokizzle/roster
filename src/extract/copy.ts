/**
 * The extraction status line on the Notes tab (goodparts-vj8u). Plain placeholders, approved as
 * such by the coordinator; goodparts-9yfm restyles every Roster string in the app's voice.
 */
export const EXTRACTION_COPY = {
  running: 'Reading your notes…',
  progress: (done: number, total: number): string => `Reading your notes… week ${Math.min(done + 1, total)} of ${total}`,
  blocked: "Apple Intelligence wouldn't read some of your notes, so they aren't in your roster yet. Editing them tries again.",
  model: "Couldn't read your notes this time. They're saved; try again.",
  error: "Something went wrong reading your notes. They're saved; try again.",
  tryAgain: 'Try again',
} as const;
