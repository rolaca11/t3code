import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import type { ScratchThreadTarget } from "../state/scratchThread.ts";
import type { AssistDictationRequest } from "./assistDictation.ts";

const settledTarget = <TProject>(
  registry: AtomRegistry.AtomRegistry,
  targetAtom: Atom.Atom<ScratchThreadTarget<TProject>>,
) =>
  AtomRegistry.toStream(registry, targetAtom).pipe(
    Stream.filter((target) => target.kind !== "wait"),
    Stream.runHead,
    Effect.timeoutOption("10 seconds"),
    Effect.map(Option.flatten),
    Effect.map(Option.getOrElse((): ScratchThreadTarget<TProject> => ({ kind: "none" }))),
  );

export function createAssistThread<TProject>(input: {
  readonly dictation: Pick<AssistDictationRequest, "request" | "cancel">;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly targetAtom: Atom.Atom<ScratchThreadTarget<TProject>>;
  readonly screen: () => string | undefined;
  readonly showsScratchDraft: () => boolean;
  readonly createProject: (environmentId: EnvironmentId) => Promise<TProject | null>;
  readonly openDraft: (project: TProject) => boolean;
  readonly onUnavailable: () => void;
}) {
  let current: AbortController | null = null;
  const cancel = () => {
    current?.abort();
    current = null;
  };

  const findProject = async (
    signal: AbortSignal,
    isWanted: () => boolean,
  ): Promise<TProject | null> => {
    const target = await Effect.runPromise(settledTarget(input.registry, input.targetAtom), {
      signal,
    }).catch(() => null);
    if (target === null || !isWanted()) return null;
    if (target.kind === "open") return target.project;
    if (target.kind === "create") return await input.createProject(target.environmentId);
    input.onUnavailable();
    return null;
  };

  return {
    cancel,
    async open(): Promise<void> {
      cancel();
      const onScratchDraft = input.showsScratchDraft();
      input.dictation.request(onScratchDraft);
      if (onScratchDraft) return;
      const run = new AbortController();
      current = run;
      const startedOn = input.screen();
      const isWanted = () => !run.signal.aborted && input.screen() === startedOn;
      const project = await findProject(run.signal, isWanted);
      if (run.signal.aborted) return;
      current = null;
      if (project === null || !isWanted() || !input.openDraft(project)) input.dictation.cancel();
    },
  };
}
