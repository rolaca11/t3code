import { createAssistDictationRequest } from "@t3tools/client-runtime/voice-input";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { currentAppState, onAppStateChange } from "../../platform/deviceSignals.ts";
import { t3Platform } from "../../platform/native.ts";

export const assistDictation = createAssistDictationRequest(() =>
  t3Platform().holdsAssistantRole(),
);

export function useAssistDictation(input: {
  readonly enabled: boolean;
  readonly canStart: boolean;
  readonly busy: boolean;
  readonly start: () => void;
}): void {
  const pending = useSyncExternalStore(assistDictation.subscribe, assistDictation.isPending);
  const start = useEffectEvent(input.start);
  const { enabled, canStart, busy } = input;
  useEffect(() => {
    if (!pending || !enabled) return;
    const claim = () => {
      if (assistDictation.claim({ appActive: currentAppState() === "active", canStart, busy }))
        start();
    };
    claim();
    if (assistDictation.isPending()) return onAppStateChange(claim);
  }, [pending, enabled, canStart, busy]);
}
