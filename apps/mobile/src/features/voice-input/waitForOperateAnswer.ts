import { sessionDeniesScope } from "@t3tools/client-runtime/state/session";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession, sessionHasScope } from "../../state/session";
import { workspaceConnections } from "../../state/workspace";

const operateAnsweredAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    const session = get(environmentSession.sessionStateAtom(environmentId));
    const connected = get(workspaceConnections.environmentsAtom).some(
      (environment) =>
        environment.environmentId === environmentId && environment.connectionState === "connected",
    );
    return (
      !connected ||
      sessionHasScope(session, AuthOrchestrationOperateScope) ||
      sessionDeniesScope(session, AuthOrchestrationOperateScope)
    );
  }).pipe(Atom.withLabel(`mobile:operate-answered:${environmentId}`)),
);

export function waitForOperateAnswer(
  environmentId: EnvironmentId,
  signal: AbortSignal,
): Promise<void> {
  return Effect.runPromise(
    AtomRegistry.toStream(appAtomRegistry, operateAnsweredAtom(environmentId)).pipe(
      Stream.filter(Boolean),
      Stream.runHead,
      Effect.timeoutOption("10 seconds"),
      Effect.asVoid,
    ),
    { signal },
  ).catch(() => {});
}
