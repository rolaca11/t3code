import { createAssistDictationRequest } from "@t3tools/client-runtime/voice-input";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { isAppActive, subscribeAppState } from "../../lib/appState";
import { holdsAndroidAssistantRole } from "../../native/androidLaunchIntent";

export const assistDictation = createAssistDictationRequest(holdsAndroidAssistantRole);

export function useAssistDictation(input: {
  readonly enabled: boolean;
  readonly canStart: boolean;
  readonly busy: boolean;
  readonly start: () => void;
}): void {
  const pending = useSyncExternalStore(assistDictation.subscribe, assistDictation.isPending);
  const start = useEffectEvent(input.start);
  const { enabled, canStart, busy } = input;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the microphone once for Android's assistant gesture when this composer can take it
  useEffect(() => {
    if (!pending || !enabled) return;
    const claim = () => {
      if (assistDictation.claim({ appActive: isAppActive(), canStart, busy })) start();
    };
    claim();
    if (!assistDictation.isPending()) return;
    return subscribeAppState(claim);
  }, [pending, enabled, canStart, busy]);
}
