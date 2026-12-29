import { createAssistDictation } from "@t3tools/client-runtime/voice-input";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { isAppActive, subscribeAppState } from "../../lib/appState";
import { holdsAndroidAssistantRole } from "../../native/androidLaunchIntent";
import { appAtomRegistry } from "../../state/atom-registry";
import { mobilePreferencesAtom } from "../../state/preferences";
import { voiceGrantReadyAtom } from "./voiceDestination";
import { voiceInputAtom } from "./VoiceInputProvider";

const appActiveAtom = Atom.make((get) => {
  get.addFinalizer(subscribeAppState(() => get.setSelf(isAppActive())));
  return isAppActive();
}).pipe(Atom.withLabel("mobile:assist-app-active"));

const readyAtom = Atom.make((get) => {
  const settingsRead =
    AsyncResult.isSuccess(get(mobilePreferencesAtom)) && get(voiceGrantReadyAtom);
  return get(appActiveAtom) && settingsRead;
}).pipe(Atom.withLabel("mobile:assist-dictation-ready"));

export const assistDictation = createAssistDictation({
  registry: appAtomRegistry,
  readyAtom,
  holdsAssistantRole: holdsAndroidAssistantRole,
  session: () => appAtomRegistry.get(voiceInputAtom).session,
});
