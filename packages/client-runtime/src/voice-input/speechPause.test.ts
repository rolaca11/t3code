import { expect, it } from "vite-plus/test";

import { createSpeechPauseDetector } from "./speechPause.ts";

const SYLLABLES = [-22, -18, -25, -24, -30, -16, -20, -33, -27, -25];

function pausedAt(
  noise: number,
  spans: ReadonlyArray<
    readonly [
      (
        | "speech"
        | "soft"
        | "murmur"
        | "quiet"
        | "rustle"
        | "chatter"
        | "tick"
        | "fan"
        | "bump"
        | "silent"
        | "missed"
      ),
      number,
    ]
  >,
) {
  const heardPause = createSpeechPauseDetector();
  let durationMillis = 0;
  for (const [kind, millis] of spans) {
    if (kind === "missed") durationMillis += millis;
    else {
      for (const end = durationMillis + millis; durationMillis < end;) {
        const step = durationMillis / 100;
        const metering = {
          speech: SYLLABLES[step % SYLLABLES.length]!,
          soft: -36 + (step % 3),
          murmur: SYLLABLES[step % SYLLABLES.length]! - 30,
          quiet: noise + (step % 3),
          rustle: step % 2 === 0 ? -49 : -58,
          chatter: step % 2 === 0 ? -42 : -52,
          tick: step % 10 === 5 ? -32 : -54,
          fan: step % 10 === 5 ? -20 : -40 + (step % 3),
          bump: -2,
          silent: -160,
        }[kind];
        durationMillis += 100;
        const heard = heardPause({ durationMillis, metering });
        if (heard) return `${heard} at ${durationMillis}`;
      }
    }
  }
  return null;
}

it.each([-160, -55, -42])("stops after two seconds of quiet with noise at %s dB", (noise) => {
  expect(
    pausedAt(noise, [
      ["speech", 12_000],
      ["quiet", 1_500],
      ["speech", 2_000],
      ["quiet", 5_000],
    ]),
  ).toBe("pause at 17400");
});

it("sends a short command that starts with the recording", () => {
  expect(
    pausedAt(-55, [
      ["speech", 600],
      ["quiet", 5_000],
    ]),
  ).toBe("pause at 2500");
});

it("does not take soft speech after a bump, or audio it missed, for a pause", () => {
  expect(
    pausedAt(-50, [
      ["bump", 300],
      ["speech", 12_000],
    ]),
  ).toBeNull();
  expect(
    pausedAt(-50, [
      ["speech", 1_000],
      ["missed", 2_100],
      ["quiet", 1_500],
      ["speech", 3_000],
    ]),
  ).toBeNull();
  expect(
    pausedAt(-55, [
      ["speech", 1_600],
      ["murmur", 6_000],
    ]),
  ).toBeNull();
});

it.each([-50, -30])("gives up after ten seconds of nothing but noise at %s dB", (noise) => {
  expect(
    pausedAt(noise, [
      ["quiet", 400],
      ["missed", 500],
      ["bump", 100],
      ["quiet", 20_000],
    ]),
  ).toBe("silence at 10000");
});

it("gives up on noise that changed early on, or never gets loud enough to be speech", () => {
  expect(
    pausedAt(-34, [
      ["silent", 1_000],
      ["quiet", 20_000],
    ]),
  ).toBe("silence at 11600");
  expect(
    pausedAt(-35, [
      ["quiet", 2_500],
      ["bump", 100],
      ["quiet", 20_000],
    ]),
  ).toBe("silence at 10000");
  expect(pausedAt(-50, [["rustle", 20_000]])).toBe("silence at 10000");
  expect(pausedAt(-50, [["tick", 20_000]])).toBe("silence at 10000");
  expect(pausedAt(-50, [["fan", 20_000]])).toBe("silence at 10000");
});

it("does not send what it heard once the speech is long over", () => {
  expect(
    pausedAt(-50, [
      ["speech", 2_000],
      ["rustle", 4_000],
      ["quiet", 3_000],
    ]),
  ).toBe("silence at 8000");
  expect(
    pausedAt(-50, [
      ["speech", 2_000],
      ["rustle", 5_200],
      ["bump", 100],
      ["rustle", 700],
      ["quiet", 3_000],
    ]),
  ).toBe("silence at 10000");
  expect(
    pausedAt(-46, [
      ["soft", 2_000],
      ["rustle", 6_400],
      ["quiet", 3_000],
    ]),
  ).toBe("silence at 10400");
  expect(
    pausedAt(-56, [
      ["soft", 2_000],
      ["chatter", 20_000],
      ["quiet", 3_000],
    ]),
  ).toBe("silence at 23700");
});
