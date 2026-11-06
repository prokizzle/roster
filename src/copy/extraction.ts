import { weekOf } from './roster';

/** "the week of 26 October", for the middle of a sentence. */
const theWeekOf = (startsOn: string): string => `the w${weekOf(startsOn).slice(1)}`;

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
  /**
   * A failed week that is not the one on the Notes tab (goodparts-54ld): named, and with no promise
   * to edit notes the tab cannot show. A refusal and a model error still offer "Try again".
   */
  pastWeek: {
    blocked: (startsOn: string): string =>
      `Apple Intelligence wouldn't read some of your notes from ${theWeekOf(startsOn)}, so they aren't in your roster yet. They're saved.`,
    tooLong: (startsOn: string): string =>
      `The notes from ${theWeekOf(startsOn)} were too much, even for Apple Intelligence on this iPhone, even in pieces. They're saved. I just can't read them.`,
    model: (startsOn: string): string => `Couldn't read your notes from ${theWeekOf(startsOn)}. They're saved. Try again.`,
  },
  error: "Something went wrong reading your notes. They're saved, I promise. Try again.",
  tryAgain: 'Try again',
} as const;
