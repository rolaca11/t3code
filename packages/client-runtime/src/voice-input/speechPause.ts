const PAUSE_MILLIS = 2_000;
const SPEECH_MILLIS = 300;
const SPEECH_GAP_MILLIS = 500;
const NOISE_WINDOW_MILLIS = 8_000;
const NOISE_PERCENTILE = 0.1;
const QUIETEST_DECIBELS = -60;
const SPEECH_DECIBELS = -45;
const SPEECH_ABOVE_NOISE_DECIBELS = 12;
const QUIET_ABOVE_NOISE_DECIBELS = 6;
const QUIET_SHARE_OF_RANGE = 0.35;
const QUIET_BELOW_LOUDEST_DECIBELS = 10;
const LOUDEST_DECAY_PER_SECOND = 1;

export function createSpeechPauseDetector(): (sample: {
  readonly durationMillis: number;
  readonly metering: number | undefined;
}) => boolean {
  let recent: ReadonlyArray<{ readonly at: number; readonly level: number }> = [];
  let last = 0;
  let loudest = QUIETEST_DECIBELS;
  let spokenMillis = 0;
  let quietMillis = 0;

  return ({ durationMillis: at, metering }) => {
    const elapsed = at - last;
    if (metering === undefined || Number.isNaN(metering) || elapsed <= 0) return false;
    last = at;
    const level = Math.max(metering, QUIETEST_DECIBELS);
    recent = [...recent.filter((entry) => at - entry.at < NOISE_WINDOW_MILLIS), { at, level }];
    const sorted = recent.map((entry) => entry.level).sort((left, right) => left - right);
    const noise = sorted[Math.floor((sorted.length - 1) * NOISE_PERCENTILE)] ?? level;
    loudest = Math.max(level, loudest - (elapsed / 1_000) * LOUDEST_DECAY_PER_SECOND);

    const isQuiet =
      level <
      Math.min(
        loudest - QUIET_BELOW_LOUDEST_DECIBELS,
        noise + Math.max(QUIET_ABOVE_NOISE_DECIBELS, (loudest - noise) * QUIET_SHARE_OF_RANGE),
      );
    quietMillis = isQuiet ? quietMillis + elapsed : 0;
    if (spokenMillis < SPEECH_MILLIS) {
      if (level >= Math.max(SPEECH_DECIBELS, noise + SPEECH_ABOVE_NOISE_DECIBELS)) {
        spokenMillis += elapsed;
      } else if (quietMillis >= SPEECH_GAP_MILLIS) spokenMillis = 0;
    }
    return spokenMillis >= SPEECH_MILLIS && quietMillis >= PAUSE_MILLIS;
  };
}
