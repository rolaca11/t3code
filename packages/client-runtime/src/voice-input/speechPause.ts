const PAUSE_MILLIS = 2_000;
const SPEECH_MILLIS = 300;
const SPEECH_SPAN_MILLIS = 1_000;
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
    millis += sample.millis;
    if (millis >= SPEECH_MILLIS) return sample.level;
  }
  return QUIETEST_DECIBELS;
}

export function createSpeechPauseDetector(): (sample: {
  readonly durationMillis: number;
  readonly metering: number | undefined;
}) => boolean {
  let samples: ReadonlyArray<Sample> = [];
  let heardFrom = 0;
  let last = 0;
  let voice = QUIETEST_DECIBELS;

  return ({ durationMillis: at, metering }) => {
    const millis = at - last;
    if (metering === undefined || Number.isNaN(metering) || millis <= 0) return false;
    last = at;
    if (millis > MISSED_AUDIO_MILLIS) {
      heardFrom = at;
      samples = [];
      return false;
    }
    const level = Math.max(metering, QUIETEST_DECIBELS);
    samples = [...samples.filter((sample) => at - sample.at < PAUSE_MILLIS), { at, millis, level }];
    voice = Math.max(
      voice,
      sustainedLevel(samples.filter((sample) => at - sample.at < SPEECH_SPAN_MILLIS)),
    );
    if (at - heardFrom < PAUSE_MILLIS) return false;

    const [loudest, ...rest] = loudestFirst(samples);
    const top = loudest?.at === at ? level : (rest[0]?.level ?? level);
    const bottom = rest.at(-1)?.level ?? level;
    return (
      top - bottom < QUIET_SPREAD_DECIBELS &&
      voice >= Math.max(SPEECH_DECIBELS, top + SPEECH_ABOVE_QUIET_DECIBELS)
    );
  };
}
