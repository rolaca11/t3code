const PAUSE_MILLIS = 2_000;
const SILENCE_MILLIS = 10_000;
const SPEECH_MILLIS = 300;
const SPEECH_SPAN_MILLIS = 1_000;
const LONGEST_SAMPLE_MILLIS = 100;
const MISSED_AUDIO_MILLIS = 600;
const QUIETEST_DECIBELS = -60;
const SPEECH_DECIBELS = -45;
const SPEECH_ABOVE_QUIET_DECIBELS = 8;
const QUIET_SPREAD_DECIBELS = 7;

interface Sample {
  readonly at: number;
  readonly millis: number;
  readonly level: number;
}

const loudestFirst = (samples: ReadonlyArray<Sample>) =>
  [...samples].sort((left, right) => right.level - left.level);

function sustainedLevel(samples: ReadonlyArray<Sample>): number {
  let millis = 0;
  for (const sample of loudestFirst(samples)) {
    millis += Math.min(sample.millis, LONGEST_SAMPLE_MILLIS);
    if (millis >= SPEECH_MILLIS) return sample.level;
  }
  return QUIETEST_DECIBELS;
}

export function createSpeechPauseDetector(): (sample: {
  readonly durationMillis: number;
  readonly metering: number | undefined;
}) => "pause" | "silence" | null {
  let samples: ReadonlyArray<Sample> = [];
  let heardFrom = 0;
  let last = 0;
  let voice = QUIETEST_DECIBELS;
  let steadyFrom = 0;

  return ({ durationMillis: at, metering }) => {
    const millis = at - last;
    if (metering === undefined || Number.isNaN(metering) || millis <= 0) return null;
    last = at;
    if (millis > MISSED_AUDIO_MILLIS) {
      heardFrom = at;
      steadyFrom = at;
      samples = [];
      return null;
    }
    const level = Math.max(metering, QUIETEST_DECIBELS);
    samples = [...samples.filter((sample) => at - sample.at < PAUSE_MILLIS), { at, millis, level }];
    voice = Math.max(
      voice,
      sustainedLevel(samples.filter((sample) => at - sample.at < SPEECH_SPAN_MILLIS)),
    );
    if (at - heardFrom < PAUSE_MILLIS) return null;

    if (voice < SPEECH_DECIBELS) {
      const mayBeSpeaking = samples.some(
        (sample) => at - sample.at < SPEECH_MILLIS && sample.level >= SPEECH_DECIBELS,
      );
      return at - heardFrom >= SILENCE_MILLIS && !mayBeSpeaking ? "silence" : null;
    }

    const [loudest, ...rest] = loudestFirst(samples);
    const others = rest[0]?.level ?? level;
    const top = loudest?.at === at ? level : others;
    const lowest = rest.at(-1)?.level ?? level;
    const bottom = lowest === QUIETEST_DECIBELS ? (rest.at(-2)?.level ?? lowest) : lowest;
    if (others >= SPEECH_DECIBELS && others - bottom >= QUIET_SPREAD_DECIBELS) {
      steadyFrom = at - PAUSE_MILLIS;
    }
    const isFlat = top - bottom < QUIET_SPREAD_DECIBELS;
    if (isFlat && voice >= top + SPEECH_ABOVE_QUIET_DECIBELS) return "pause";
    const mayBeSpeaking = !isFlat && top >= SPEECH_DECIBELS;
    return at - steadyFrom >= SILENCE_MILLIS && !mayBeSpeaking ? "silence" : null;
  };
}
