import { describe, expect, it } from "vite-plus/test";

import { createDeferredTranscriber } from "./deferredTranscriber.ts";
import type { VoiceTranscriber } from "./transcription.ts";

const signal = new AbortController().signal;

function setup() {
  const log: string[] = [];
  const loaded = Promise.withResolvers<VoiceTranscriber>();
  const load = () => {
    log.push("load");
    return loaded.promise;
  };
  const answer = () =>
    loaded.resolve({
      prepare: async () => ({
        locale: "hu-HU",
        start: async (uri) => {
          log.push(`listen ${uri}`);
          return "live";
        },
        transcribe: async (uri) => {
          log.push(`transcribe ${uri}`);
          return "spoken";
        },
      }),
    });
  return { answer, load, loaded, log };
}

describe("deferred transcriber", () => {
  it("looks for a machine only once the recording is finished", async () => {
    const { answer, load, log } = setup();
    const prepared = await createDeferredTranscriber(load, "after-recording").prepare({ signal });
    expect(prepared.start).toBeUndefined();
    expect(log).toEqual([]);
    const text = prepared.transcribe("voice.m4a", { signal });
    answer();
    expect(await text).toBe("spoken");
    expect(log).toEqual(["load", "transcribe voice.m4a"]);
    expect(prepared.locale).toBe("hu-HU");
  });

  it("lets recording start while on-device speech is still loading", async () => {
    const { answer, load, log } = setup();
    const prepared = await createDeferredTranscriber(load, "while-recording").prepare({ signal });
    const live = prepared.start?.("voice.pcm", { signal });
    answer();
    expect(await live).toBe("live");
    expect(log).toEqual(["load", "listen voice.pcm"]);
  });

  it("prepares again for the finished recording when the early attempt failed", async () => {
    const { answer, loaded } = setup();
    answer();
    let attempts = 0;
    const prepared = await createDeferredTranscriber(async () => {
      if (++attempts === 1) throw new Error("not ready");
      return loaded.promise;
    }, "while-recording").prepare({ signal });
    await expect(prepared.start?.("voice.pcm", { signal })).rejects.toThrow("not ready");
    expect(await prepared.transcribe("voice.pcm", { signal })).toBe("spoken");
    expect(attempts).toBe(2);
  });
});
