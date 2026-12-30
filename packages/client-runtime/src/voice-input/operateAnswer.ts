import { AuthOrchestrationOperateScope, type AuthSessionState } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { sessionDeniesScope } from "../state/session.ts";

export function createOperateAnswerWait(input: {
  readonly registry: AtomRegistry.AtomRegistry;
  readonly environmentsAtom: Atom.Atom<
    ReadonlyArray<{ readonly environmentId: EnvironmentId; readonly connectionState: string }>
  >;
  readonly sessionStateAtom: (
    environmentId: EnvironmentId,
  ) => Atom.Atom<AsyncResult.AsyncResult<AuthSessionState, unknown>>;
}) {
  const answeredAtom = Atom.family((environmentId: EnvironmentId) =>
    Atom.make((get) => {
      const session = get(input.sessionStateAtom(environmentId));
      const connected = get(input.environmentsAtom).some(
        (environment) =>
          environment.environmentId === environmentId &&
          environment.connectionState === "connected",
      );
      return (
        !connected ||
        AsyncResult.isSuccess(session) ||
        sessionDeniesScope(session, AuthOrchestrationOperateScope)
      );
    }).pipe(Atom.withLabel(`voice:operate-answered:${environmentId}`)),
  );

  return (environmentId: EnvironmentId, signal: AbortSignal): Promise<void> =>
    Effect.runPromise(
      AtomRegistry.toStream(input.registry, answeredAtom(environmentId)).pipe(
        Stream.filter(Boolean),
        Stream.runHead,
        Effect.timeoutOption("10 seconds"),
        Effect.asVoid,
      ),
      { signal },
    ).catch(() => {});
}
