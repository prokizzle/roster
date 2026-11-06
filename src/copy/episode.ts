/**
 * The Episode tab, in the voice (goodparts-9yfm). Where the episode is written (your phone or
 * Private Cloud Compute) is a fact and stays exact in the progress lines.
 */
export const EPISODE_COPY = {
  opening: 'Pulling up your roster, babe',
  progress: {
    reading: 'Reading your week. Taking notes.',
    choosingPath: 'Deciding where to write this',
    'writing:onDevice': "Writing this week's episode on your phone",
    'writing:privateCloudCompute': "Writing this week's episode on Private Cloud Compute",
    done: 'Done',
  },
  empty: "No week to recap yet. Give me a week of notes and I'll give you an episode.",
  /** Shown when the failure carries no message of its own. */
  failed: "The episode didn't get written. Try again in a moment, babe.",
  saveFailed: "The episode couldn't be saved on this phone. Try again.",
  tryAgain: 'Try again',
  share: 'Share this week',
  /** TestFlight only (config/sample-week.ts). */
  writeSample: 'Write a sample week',
} as const;

/** The TestFlight-only voice eval panel (decision 010); the report itself is `eval/voice-eval.ts`. */
export const VOICE_EVAL_COPY = {
  run: 'Run the voice eval',
  running: (done: number, total: number): string => `Running the voice eval. Week ${Math.min(done + 1, total)} of ${total}.`,
  share: 'Share the report',
  failed: "The eval didn't finish. Try again.",
} as const;

/**
 * The template recap (decision 010): the episode when the model refuses the week. Written from the
 * standings alone, in the voice, so a refusal is never an error on screen.
 */
export const TEMPLATE_RECAP = {
  title: 'Just the Standings, Babe',
  /** Sentence per standing; `{n}` is the nickname. */
  standing: {
    'moved up': '{n} moved up. Noted.',
    holding: "{n} is holding. Don't get comfortable.",
    slipped: '{n} slipped. I said nothing.',
    new: "{n} is new this week. We'll see.",
    'off the roster': '{n} is off the roster. Moment of silence.',
    'back on the roster': '{n} is back on the roster. Bold.',
  },
  nobodyLeft: 'Nobody gets cut.',
  closing: "I'm keeping the commentary to myself this week. Next week, I talk.",
} as const;
