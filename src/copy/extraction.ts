/**
 * The extraction status line on the Notes tab (goodparts-vj8u), in the voice (goodparts-9yfm).
 * "Apple Intelligence wouldn't read some of your notes" is a fact about the guardrails; it stays.
 */
export const EXTRACTION_COPY = {
  running: "Reading your notes. Don't rush me.",
  progress: (done: number, total: number): string => `Reading your notes. Week ${Math.min(done + 1, total)} of ${total}.`,
  blocked: "Apple Intelligence wouldn't read some of your notes, so they aren't in your roster yet. Edit them and I'll try again.",
  /** No "Try again": a retry fails the same way. The facts stay: saved, and editing reopens it. */
  tooLong: "This week is too much, even for Apple Intelligence on this iPhone, even in pieces. Your notes are saved. Shorten or delete one and I'll read the week again.",
  model: "Couldn't read your notes this time. They're saved. Try again.",
  error: "Something went wrong reading your notes. They're saved, I promise. Try again.",
  tryAgain: 'Try again',
} as const;
