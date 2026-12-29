import { expect, it } from "vite-plus/test";

import { createSpeechPauseDetector } from "./speechPause.ts";

const SYLLABLES = [-12, -18, -25, -14, -30, -16, -20, -13, -27, -15];

function pausedAt(noise: number, spans: ReadonlyArray<readonly ["speech" | "quiet", number]>) {
  const heardPause = createSpeechPauseDetector();
  let durationMillis = 0;
  for (const [kind, millis] of spans) {
    for (const end = durationMillis + millis; durationMillis < end;) {
      const step = durationMillis / 100;
      const level = kind === "speech" ? SYLLABLES[step % SYLLABLES.length]! : noise + (step % 3);
      durationMillis += 100;
      if (heardPause({ durationMillis, metering: level })) return durationMillis;
    }
  }
  return null;
}

it.each([-160, -55, -42])("waits for two seconds of quiet with noise at %s dB", (noise) => {
  expect(
    pausedAt(noise, [
      ["quiet", 3_000],
      ["speech", 12_000],
      ["quiet", 1_500],
      ["speech", 2_000],
      ["quiet", 5_000],
    ]),
  ).toBe(20_500);
});

it("does not stop before anyone has spoken", () => {
  expect(pausedAt(-50, [["quiet", 20_000]])).toBeNull();
  expect(
    pausedAt(-50, [
      ["speech", 100],
      ["quiet", 20_000],
    ]),
  ).toBeNull();
});
