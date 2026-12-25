import { createAssistDictationRequest } from "@t3tools/client-runtime/voice-input";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { useAppActive } from "../../lib/screenState.ts";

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
  useEffect(() => {
    if (!pending || !enabled) return;
    if (assistDictation.claim({ appActive, canStart, busy })) start();
  }, [pending, enabled, canStart, busy, appActive]);
}
