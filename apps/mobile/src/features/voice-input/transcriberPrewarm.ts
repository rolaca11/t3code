import {
  throwIfVoiceTranscriptionAborted,
  type PreparedVoiceTranscription,
  type VoiceTranscriber,
} from "@t3tools/client-runtime/voice-input";

const PREWARM_LIFETIME_MS = 10_000;

interface Prewarm {
  readonly prepared: Promise<PreparedVoiceTranscription>;
  readonly abort: AbortController;
  settledAt: number | null;
}

export function createTranscriberPrewarm(now: () => number = Date.now) {
  let current: Prewarm | null = null;
  const isUsable = ({ settledAt }: Prewarm) =>
    settledAt === null || now() - settledAt <= PREWARM_LIFETIME_MS;

  return {
    start(transcriber: VoiceTranscriber): void {
      if (current && isUsable(current)) return;
      const abort = new AbortController();
      const prewarm: Prewarm = {
        prepared: transcriber.prepare({ signal: abort.signal }),
        abort,
        settledAt: null,
      };
      const settle = () => {
        prewarm.settledAt = now();
      };
      void prewarm.prepared.then(settle, settle);
      current = prewarm;
    },
    apply: (transcriber: VoiceTranscriber): VoiceTranscriber => ({
      prepare: async ({ signal }) => {
        const prewarm = current;
        current = null;
        if (!prewarm || !isUsable(prewarm)) return transcriber.prepare({ signal });
        const abort = () => prewarm.abort.abort();
        signal.addEventListener("abort", abort, { once: true });
        try {
          return await prewarm.prepared;
        } catch {
          throwIfVoiceTranscriptionAborted(signal);
          return await transcriber.prepare({ signal });
        } finally {
          signal.removeEventListener("abort", abort);
        }
      },
    }),
  };
}
