import { createAssistDictation } from "@t3tools/client-runtime/voice-input";
import * as Atom from "effect/reactivity/Atom";

import { currentAppState, onAppStateChange } from "../../platform/deviceSignals.ts";
import { t3Platform } from "../../platform/native.ts";
import { preferencesLoadedAtom } from "../../state/preferences.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { voiceGrantReadyAtom } from "../../state/voice.ts";
import { globalVoiceSession } from "./voiceSession.ts";

const appActiveAtom = Atom.make((get) => {
  get.addFinalizer(onAppStateChange((state) => get.setSelf(state === "active")));
  return currentAppState() === "active";
}).pipe(Atom.withLabel("nitro:assist-app-active"));

const readyAtom = Atom.make((get) => {
  const settingsRead = get(preferencesLoadedAtom) && get(voiceGrantReadyAtom);
  return get(appActiveAtom) && settingsRead;
}).pipe(Atom.withLabel("nitro:assist-dictation-ready"));

export const assistDictation = createAssistDictation({
  registry: appAtomRegistry,
  readyAtom,
  holdsAssistantRole: () => t3Platform().holdsAssistantRole(),
  session: () => globalVoiceSession,
});
