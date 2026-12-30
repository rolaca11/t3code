import { createOperateAnswerWait } from "@t3tools/client-runtime/voice-input";

import { appAtomRegistry } from "../../state/registry.ts";
import { environmentSession } from "../../state/server.ts";
import { workspaceConnections } from "../../state/threadList.ts";

export const waitForOperateAnswer = createOperateAnswerWait({
  registry: appAtomRegistry,
  environmentsAtom: workspaceConnections.environmentsAtom,
  sessionStateAtom: environmentSession.sessionStateAtom,
});
