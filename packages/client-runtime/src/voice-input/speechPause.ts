const PAUSE_MILLIS = 2_000;
const LONGEST_PAUSE_MILLIS = 5_000;
const SILENCE_MILLIS = 10_000;
const SPEECH_MILLIS = 300;
const SPEECH_SPAN_MILLIS = 1_000;
const LONGEST_SAMPLE_MILLIS = 100;
const MISSED_AUDIO_MILLIS = 600;
const QUIETEST_DECIBELS = -60;
const SPEECH_DECIBELS = -45;
const SPEECH_ABOVE_QUIET_DECIBELS = 8;
const QUIET_SPREAD_DECIBELS = 7;
const VOICED_SPREAD_DECIBELS = 10;
const HANDLING_MILLIS = 300;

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
  let voicedAt = 0;
  let isSpeechOver = false;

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
    const sustained = sustainedLevel(
      samples.filter(
        (sample) => at - sample.at < SPEECH_SPAN_MILLIS && sample.at > HANDLING_MILLIS,
      ),
    );
    voice = Math.max(voice, sustained);
    if (sustained >= voice - VOICED_SPREAD_DECIBELS) voicedAt = at;
    if (voice >= SPEECH_DECIBELS && at - voicedAt >= LONGEST_PAUSE_MILLIS) isSpeechOver = true;
    if (at - heardFrom < PAUSE_MILLIS) return null;

    const ranked = loudestFirst(samples);
    const [loudest, ...rest] = ranked;
    const top = loudest?.at === at ? level : (rest[0]?.level ?? level);
    const lowest = rest.at(-1)?.level ?? level;
    const bottom = lowest === QUIETEST_DECIBELS ? (rest.at(-2)?.level ?? lowest) : lowest;
    if (
      top - bottom < QUIET_SPREAD_DECIBELS &&
      voice >= Math.max(SPEECH_DECIBELS, top + SPEECH_ABOVE_QUIET_DECIBELS)
    )
      return isSpeechOver ? "silence" : "pause";

    const background = ranked[Math.floor(ranked.length * 0.8)]?.level ?? level;
    const loud = Math.max(SPEECH_DECIBELS, background + QUIET_SPREAD_DECIBELS);
    if (sustained >= loud) steadyFrom = at - SPEECH_SPAN_MILLIS;
    const silentFrom = voice < SPEECH_DECIBELS ? heardFrom : steadyFrom;
    if (at - silentFrom < SILENCE_MILLIS) return null;
    return samples.some((sample) => at - sample.at < SPEECH_MILLIS && sample.level >= loud)
      ? null
      : "silence";
  };
}
