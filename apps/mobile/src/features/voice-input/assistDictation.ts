import { createAssistDictationRequest } from "@t3tools/client-runtime/voice-input";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { useAppActive } from "../../lib/appState";

export const assistDictation = createAssistDictationRequest();

export function useAssistDictation(input: {
  readonly enabled: boolean;
  readonly canStart: boolean;
  readonly busy: boolean;
  readonly start: () => void;
}): void {
  const pending = useSyncExternalStore(assistDictation.subscribe, assistDictation.isPending);
  const appActive = useAppActive();
  const start = useEffectEvent(input.start);
  const { enabled, canStart, busy } = input;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the microphone once for Android's assistant gesture when this composer can take it
  useEffect(() => {
    if (!pending || !enabled) return;
    if (assistDictation.claim({ appActive, canStart, busy })) start();
  }, [pending, enabled, canStart, busy, appActive]);
}
