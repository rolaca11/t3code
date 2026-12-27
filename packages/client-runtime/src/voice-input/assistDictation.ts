export interface AssistDictationReadiness {
  readonly appActive: boolean;
  readonly canStart: boolean;
  readonly busy: boolean;
}

const ASSIST_DICTATION_LIFETIME_MS = 10_000;

export function createAssistDictationRequest(
  // Any app can send Android's assist intent, so it may open the microphone only while the user has
  // chosen this app as their assistant.
  holdsAssistantRole: () => boolean,
  now: () => number = Date.now,
) {
  let pending = false;
  let requestedAt = 0;
  // Routes shown on the way to a new thread must not drop the request before it gets there.
  let reachedNewThread = false;
  const listeners = new Set<() => void>();
  const set = (next: boolean) => {
    if (pending === next) return;
    pending = next;
    for (const listener of listeners) listener();
  };
  const isFresh = (): boolean => {
    if (pending && now() - requestedAt > ASSIST_DICTATION_LIFETIME_MS) set(false);
    return pending;
  };
  return {
    // Only Android's assistant gesture may call this: links, shortcuts and notifications must
    // never be able to open the microphone.
    request: (onNewThread: boolean) => {
      requestedAt = now();
      reachedNewThread = onNewThread;
      set(true);
    },
    cancel: () => set(false),
    isPending: () => pending,
    isFresh,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    observeNavigation(onNewThread: boolean): void {
      if (onNewThread) reachedNewThread = true;
      else if (reachedNewThread) set(false);
    },
    claim(readiness: AssistDictationReadiness): boolean {
      if (!isFresh()) return false;
      if (readiness.busy) {
        set(false);
        return false;
      }
      if (!readiness.appActive || !readiness.canStart) return false;
      set(false);
      try {
        return holdsAssistantRole();
      } catch {
        return false;
      }
    },
  };
}

export type AssistDictationRequest = ReturnType<typeof createAssistDictationRequest>;
