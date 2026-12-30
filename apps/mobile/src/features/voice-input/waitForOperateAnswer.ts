import { createOperateAnswerWait } from "@t3tools/client-runtime/voice-input";

import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession } from "../../state/session";
import { workspaceConnections } from "../../state/workspace";

export const waitForOperateAnswer = createOperateAnswerWait({
  registry: appAtomRegistry,
  environmentsAtom: workspaceConnections.environmentsAtom,
  sessionStateAtom: environmentSession.sessionStateAtom,
});
