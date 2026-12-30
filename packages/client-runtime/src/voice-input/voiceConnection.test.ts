import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { expect, it, vi } from "vite-plus/test";

import type { EnvironmentPresentation } from "../connection/presentation.ts";
import type { EnvironmentCatalogState } from "../state/connections.ts";
import {
  createDeferredConnectionTranscriber,
  createVoiceConnectionStateAtoms,
} from "./voiceConnection.ts";

const LAPTOP = EnvironmentId.make("laptop");
type Presentation = Pick<EnvironmentPresentation, "connection" | "serverConfig">;

const presentation = (phase: "connected" | "reconnecting" | "error", voiceTranscription: boolean) =>
  ({
    connection: { phase, error: null, traceId: null },
    serverConfig: { environment: { capabilities: { voiceTranscription } } },
  }) as Presentation;

function setup(initial: Presentation) {
  const registry = AtomRegistry.make();
  const catalogAtom = Atom.make({
    isReady: true,
    entries: new Map([[LAPTOP, { enabled: true }]]),
  } as unknown as EnvironmentCatalogState).pipe(Atom.keepAlive);
  const presentationAtom = Atom.make(initial).pipe(Atom.keepAlive);
  const stateAtom = createVoiceConnectionStateAtoms({
    isSupported: true,
    capability: "voiceTranscription",
    catalogValueAtom: catalogAtom,
    presentationAtom: () => presentationAtom,
    sessionStateAtom: () => Atom.make(AsyncResult.initial()),
    preparedConnectionValueAtom: () => Atom.make(Option.none()),
  })(LAPTOP);
  const onLateConnection = vi.fn();
  const transcribe = async () => {
    const transcriber = createDeferredConnectionTranscriber(
      registry,
      stateAtom,
      () => {
        throw new Error("not connected");
      },
      onLateConnection,
    );
    const { signal } = new AbortController();
    return (await transcriber.prepare({ signal })).transcribe("voice.m4a", { signal });
  };
  return { catalogAtom, onLateConnection, presentationAtom, registry, stateAtom, transcribe };
}

it("keeps waiting for a machine that is reconnecting, then fails once it cannot transcribe", async () => {
  const { onLateConnection, presentationAtom, registry, stateAtom, transcribe } = setup(
    presentation("reconnecting", false),
  );
  expect(registry.get(stateAtom)).toBe("waiting");
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  for (const [waited, late] of [
    [9_000, 0],
    [11_000, 1],
  ] as const) {
    registry.set(presentationAtom, presentation("reconnecting", false));
    now.mockReturnValue(0);
    const text = transcribe();
    await Promise.resolve();
    now.mockReturnValue(waited);
    registry.set(presentationAtom, presentation("connected", false));
    await expect(text).rejects.toThrow("Voice transcription is not available.");
    expect(onLateConnection).toHaveBeenCalledTimes(late);
  }
  now.mockRestore();
});

it("fails for a machine that was removed or refuses this device, and waits for one still signing in", () => {
  const { catalogAtom, presentationAtom, registry, stateAtom } = setup(
    presentation("connected", true),
  );
  expect(registry.get(stateAtom)).toBe("waiting");
  registry.set(presentationAtom, presentation("error", true));
  expect(registry.get(stateAtom)).toBe("unavailable");
  registry.set(presentationAtom, presentation("reconnecting", true));
  expect(registry.get(stateAtom)).toBe("waiting");
  registry.set(catalogAtom, { isReady: true, entries: new Map() });
  expect(registry.get(stateAtom)).toBe("unavailable");
});
