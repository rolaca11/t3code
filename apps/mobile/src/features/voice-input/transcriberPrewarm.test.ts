import { describe, expect, it, vi } from "vite-plus/test";

import { createTranscriberPrewarm } from "./transcriberPrewarm";

const prepared = (locale: string) => ({ locale, transcribe: async () => "" });

function setup() {
  let time = 0;
  let calls = 0;
  const prepare = vi.fn(async (_: { readonly signal: AbortSignal }) =>
    prepared(`prepared-${++calls}`),
  );
  const transcriber = { prepare };
  const prewarm = createTranscriberPrewarm(() => time);
  return {
    prepare,
    prewarm,
    transcriber,
    advance: (ms: number) => {
      time += ms;
    },
    dictate: (signal = new AbortController().signal) =>
      prewarm.apply(transcriber).prepare({ signal }),
  };
}

describe("transcriber prewarm", () => {
  it("gives one dictation the early preparation", async () => {
    const { prepare, prewarm, transcriber, dictate } = setup();
    prewarm.start(transcriber);
    prewarm.start(transcriber);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect((await dictate()).locale).toBe("prepared-1");
    expect((await dictate()).locale).toBe("prepared-2");
  });

  it("prepares again after a failed or unused early preparation", async () => {
    const { prepare, prewarm, transcriber, dictate, advance } = setup();
    prepare.mockRejectedValueOnce(new Error("busy"));
    prewarm.start(transcriber);
    expect((await dictate()).locale).toBe("prepared-1");

    prewarm.start(transcriber);
    await Promise.resolve();
    advance(10_001);
    expect((await dictate()).locale).toBe("prepared-3");
  });

  it("cancels the early preparation with its dictation", async () => {
    const { prepare, prewarm, transcriber, dictate } = setup();
    prepare.mockImplementationOnce(
      ({ signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("cancelled")));
        }),
    );
    prewarm.start(transcriber);
    const run = new AbortController();
    const result = dictate(run.signal);
    run.abort();
    await expect(result).rejects.toThrow();
    expect(prepare).toHaveBeenCalledTimes(1);
  });
});
