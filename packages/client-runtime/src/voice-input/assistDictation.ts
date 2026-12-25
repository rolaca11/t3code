export interface AssistDictationReadiness {
  readonly appActive: boolean;
  readonly canStart: boolean;
  readonly busy: boolean;
}

const ASSIST_DICTATION_LIFETIME_MS = 10_000;

export function createAssistDictationRequest(now: () => number = Date.now) {
  let pending = false;
  let requestedAt = 0;
  const listeners = new Set<() => void>();
  const set = (next: boolean) => {
    if (pending === next) return;
    pending = next;
    for (const listener of listeners) listener();
  };
  return {
    // Only Android's assistant gesture may call this: links, shortcuts and notifications must
    // never be able to open the microphone.
    request: () => {
      requestedAt = now();
      set(true);
    },
    isPending: () => pending,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    observeNavigation(onNewThread: boolean): void {
      if (!onNewThread) set(false);
    },
    claim(readiness: AssistDictationReadiness): boolean {
      if (!pending) return false;
      if (readiness.busy || now() - requestedAt > ASSIST_DICTATION_LIFETIME_MS) {
        set(false);
        return false;
      }
      if (!readiness.appActive || !readiness.canStart) return false;
      set(false);
      return true;
    },
  };
}

export type AssistDictationRequest = ReturnType<typeof createAssistDictationRequest>;
