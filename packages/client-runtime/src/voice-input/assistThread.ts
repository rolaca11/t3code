import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import type * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import type { ScratchThreadTarget } from "../state/scratchThread.ts";
import type { AssistDictation } from "./assistDictation.ts";
import { waitForAtom } from "./waitForAtom.ts";

export function createAssistThread<TProject>(input: {
  readonly dictation: Pick<AssistDictation, "begin" | "state" | "spoken" | "settleSend" | "drop">;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly targetAtom: Atom.Atom<ScratchThreadTarget<TProject>>;
  readonly screen: () => string | undefined;
  readonly showsScratchDraft: () => boolean;
  readonly createProject: (environmentId: EnvironmentId) => Promise<TProject | null>;
  readonly whenNavigable: (navigate: () => void) => void;
  readonly openDraft: (project: TProject) => boolean;
  readonly onUnavailable: () => void;
  readonly onStillWaiting: () => void;
}) {
  const { dictation } = input;
  let current: AbortController | null = null;

  type Target = ScratchThreadTarget<TProject>;
  const nextTarget = <Accepted extends Target>(
    accepts: (target: Target) => target is Accepted,
    signal: AbortSignal,
  ) => waitForAtom(input.registry, input.targetAtom, accepts, signal).catch(() => null);

  const findProject = async (
    signal: AbortSignal,
    isWanted: () => boolean,
    onCreateFailed: () => void,
  ): Promise<TProject | null> => {
    for (;;) {
      const target = await nextTarget((value) => value.kind !== "wait", signal);
      if (target === null || !isWanted()) return null;
      if (target.kind === "open") return target.project;
      if (target.kind !== "create") {
        input.onUnavailable();
        return null;
      }
      const project = await input.createProject(target.environmentId);
      if (project !== null || dictation.state() !== "needs-draft") return project;
      onCreateFailed();
      await nextTarget(
        (value): value is Target =>
          value.kind !== "create" || value.environmentId !== target.environmentId,
        signal,
      );
    }
  };

  const openDraft = async (): Promise<void> => {
    current?.abort();
    const run = new AbortController();
    const { signal } = run;
    current = run;
    if (input.showsScratchDraft()) return dictation.settleSend(true);
    let startedOn = input.screen();
    let warned = false;
    const isWanted = () => {
      if (signal.aborted) return false;
      const voice = dictation.state();
      if (voice !== "off") return voice === "needs-draft";
      return startedOn === undefined || input.screen() === startedOn;
    };
    const search = new AbortController();
    const stayHere = () => {
      search.abort();
      warned = true;
      dictation.settleSend(false);
      startedOn = input.screen();
    };
    void Effect.runPromise(Effect.sleep("10 seconds"), { signal: search.signal })
      .then(() => {
        startedOn ??= input.screen();
        if (dictation.state() !== "off") return dictation.spoken();
      })
      .then(() => {
        if (search.signal.aborted || !isWanted()) return;
        if (dictation.state() === "off") {
          run.abort();
          return input.onUnavailable();
        }
        stayHere();
        input.onStillWaiting();
      })
      .catch(() => {});
    const project = await findProject(signal, isWanted, stayHere);
    search.abort();
    if (signal.aborted) return;
    if (project === null || !isWanted()) return dictation.drop();
    input.whenNavigable(() => {
      const moved = warned && startedOn !== undefined && input.screen() !== startedOn;
      if (!isWanted() || moved) return;
      dictation.settleSend(true);
      if (!input.openDraft(project)) dictation.drop();
    });
  };

  return {
    open(): Promise<void> {
      dictation.begin(() => void openDraft());
      return openDraft();
    },
    cancel(): void {
      current?.abort();
      current = null;
      dictation.drop();
    },
  };
}
