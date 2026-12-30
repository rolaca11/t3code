import {
  AuthOrchestrationOperateScope,
  type AuthSessionState,
  sessionGrantsScope,
} from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { msg } from "gt-i18n";

import type { PreparedConnection } from "../connection/model.ts";
import type { EnvironmentPresentation } from "../connection/presentation.ts";
import { translatableMessage } from "../errors/translatable.ts";
import { type EnvironmentCatalogState, enabledEnvironmentIds } from "../state/connections.ts";
import { sessionDeniesScope } from "../state/session.ts";
import { PAUSE_SEND_LIMIT_MILLIS } from "./assistDictation.ts";
import { createDeferredTranscriber } from "./deferredTranscriber.ts";
import { VoiceTranscriptionError, type VoiceTranscriber } from "./transcription.ts";
import { waitForAtom } from "./waitForAtom.ts";

export type VoiceConnectionState = PreparedConnection | "waiting" | "unavailable";

export function createVoiceConnectionStateAtoms(input: {
  readonly isSupported: boolean;
  readonly capability: "voiceTranscription" | "cloudVoiceTranscription";
  readonly catalogValueAtom: Atom.Atom<EnvironmentCatalogState>;
  readonly presentationAtom: (
    environmentId: EnvironmentId,
  ) => Atom.Atom<Pick<EnvironmentPresentation, "connection" | "serverConfig"> | null>;
  readonly sessionStateAtom: (
    environmentId: EnvironmentId,
  ) => Atom.Atom<AsyncResult.AsyncResult<AuthSessionState, unknown>>;
  readonly preparedConnectionValueAtom: (
    environmentId: EnvironmentId,
  ) => Atom.Atom<Option.Option<PreparedConnection>>;
}) {
  return Atom.family((environmentId: EnvironmentId) =>
    Atom.make((get): VoiceConnectionState => {
      if (!input.isSupported) return "unavailable";
      const catalog = get(input.catalogValueAtom);
      if (catalog.isReady && !new Set(enabledEnvironmentIds(catalog)).has(environmentId)) {
        return "unavailable";
      }
      const environment = get(input.presentationAtom(environmentId));
      const phase = environment?.connection.phase;
      if (phase === "error" || phase === "unsupported") return "unavailable";
      if (phase !== "connected" || !environment?.serverConfig) return "waiting";
      if (environment.serverConfig.environment.capabilities[input.capability] !== true) {
        return "unavailable";
      }
      const session = get(input.sessionStateAtom(environmentId));
      if (sessionDeniesScope(session, AuthOrchestrationOperateScope)) return "unavailable";
      if (
        !AsyncResult.isSuccess(session) ||
        !sessionGrantsScope(session.value, AuthOrchestrationOperateScope)
      ) {
        return "waiting";
      }
      return Option.getOrElse(
        get(input.preparedConnectionValueAtom(environmentId)),
        () => "waiting" as const,
      );
    }).pipe(Atom.withLabel(`${input.capability}-connection-state:${environmentId}`)),
  );
}

export function createDeferredConnectionTranscriber(
  registry: AtomRegistry.AtomRegistry,
  connectionStateAtom: Atom.Atom<VoiceConnectionState>,
  transcriberFor: (connection: PreparedConnection) => VoiceTranscriber,
  onLateConnection: () => void,
): VoiceTranscriber {
  return createDeferredTranscriber(async ({ signal }) => {
    const waitingFrom = Effect.runSync(Clock.currentTimeMillis);
    const connection = await waitForAtom(
      registry,
      connectionStateAtom,
      (state): state is Exclude<VoiceConnectionState, "waiting"> => state !== "waiting",
      signal,
    );
    if (Effect.runSync(Clock.currentTimeMillis) - waitingFrom >= PAUSE_SEND_LIMIT_MILLIS)
      onLateConnection();
    if (connection !== "unavailable") return transcriberFor(connection);
    throw new VoiceTranscriptionError({
      code: "unavailable",
      ...translatableMessage(msg("Voice transcription is not available.")),
    });
  }, "after-recording");
}
