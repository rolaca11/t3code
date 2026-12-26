import { useNavigation } from "@react-navigation/native";
import { createAssistDictationRequest } from "@t3tools/client-runtime/voice-input";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { isAppActive, subscribeAppState } from "../../lib/appState";

export const assistDictation = createAssistDictationRequest();

export function useAssistDictation(input: {
  readonly enabled: boolean;
  readonly canStart: boolean;
  readonly busy: boolean;
  readonly start: () => void;
}): void {
  const navigation = useNavigation();
  const pending = useSyncExternalStore(assistDictation.subscribe, assistDictation.isPending);
  const start = useEffectEvent(input.start);
  const { enabled, canStart, busy } = input;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the microphone once for Android's assistant gesture when this composer can take it
  useEffect(() => {
    if (!pending || !enabled) return;
    const claim = () => {
      if (!navigation.isFocused()) return;
      if (assistDictation.claim({ appActive: isAppActive(), canStart, busy })) start();
    };
    claim();
    if (!assistDictation.isPending()) return;
    const stopAppState = subscribeAppState(claim);
    const stopFocus = navigation.addListener("focus", claim);
    return () => {
      stopAppState();
      stopFocus();
    };
  }, [navigation, pending, enabled, canStart, busy]);
}
