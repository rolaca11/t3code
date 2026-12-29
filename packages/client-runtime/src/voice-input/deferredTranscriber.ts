import type {
  PreparedVoiceTranscription,
  VoiceTranscriber,
  VoiceTranscriptionOptions,
} from "./transcription.ts";

export function createDeferredTranscriber(
  load: (options: VoiceTranscriptionOptions) => Promise<VoiceTranscriber>,
  prepares: "while-recording" | "after-recording",
): VoiceTranscriber {
  let settled: Promise<unknown> = Promise.resolve();
  return {
    prepare: async ({ signal }) => {
      let prepared: PreparedVoiceTranscription | null = null;
      const prepare = async (options: VoiceTranscriptionOptions) => {
        prepared = await (await load(options)).prepare(options);
        return prepared;
      };
      if (prepares === "after-recording") {
        return {
          get locale() {
            return prepared?.locale ?? "auto";
          },
          transcribe: async (uri, options) => (await prepare(options)).transcribe(uri, options),
        };
      }
      const early = settled.then(() => prepare({ signal }));
      settled = early.catch(() => {});
      return {
        get locale() {
          return prepared?.locale ?? "auto";
        },
        start: async (uri, options) => (await (await early).start?.(uri, options)) ?? null,
        transcribe: async (uri, options) =>
          (prepared ?? (await prepare(options))).transcribe(uri, options),
      };
    },
  };
}
