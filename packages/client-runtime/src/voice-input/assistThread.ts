import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import type * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import type { ScratchThreadTarget } from "../state/scratchThread.ts";
import type { AssistDictation } from "./assistDictation.ts";
import { waitForAtom } from "./waitForAtom.ts";

const NO_DICTATION: Pick<AssistDictation, "state" | "spoken" | "allowSend" | "blockSend" | "drop"> =
  {
    state: () => "off",
    spoken: () => Promise.resolve(),
    allowSend: () => {},
    blockSend: () => {},
    drop: () => {},
  };

export function createAssistThread<TProject>(input: {
  readonly dictation: Pick<
    AssistDictation,
    "begin" | "state" | "spoken" | "allowSend" | "blockSend" | "drop"
  >;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly targetAtom: Atom.Atom<ScratchThreadTarget<TProject>>;
  readonly screen: () => string | undefined;
  readonly shownScratchDraft: () => (() => boolean) | null;
  readonly createProject: (
    environmentId: EnvironmentId,
    signal: AbortSignal,
  ) => Promise<TProject | null>;
  readonly whenNavigable: (navigate: () => void) => void;
  readonly openDraft: (project: TProject) => (() => boolean) | null;
  readonly onUnavailable: () => void;
  readonly onStillWaiting: () => void;
}) {
  let current: AbortController | null = null;

  type Target = ScratchThreadTarget<TProject>;
  const nextTarget = <Accepted extends Target>(
    accepts: (target: Target) => target is Accepted,
    signal: AbortSignal,
  ) => waitForAtom(input.registry, input.targetAtom, accepts, signal).catch(() => null);

  const findProject = async (
    signal: AbortSignal,
    isWanted: () => boolean,
    keepsLooking: () => boolean,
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
      const project = await input.createProject(target.environmentId, signal);
      if (signal.aborted) return null;
      if (project !== null || !keepsLooking()) return project;
      onCreateFailed();
      await nextTarget(
        (value): value is Target =>
          value.kind !== "create" || value.environmentId !== target.environmentId,
        signal,
      );
    }
  };

  const openDraft = async (dictation: typeof NO_DICTATION): Promise<void> => {
    current?.abort();
    const run = new AbortController();
    const { signal } = run;
    current = run;
    const showsDraft = input.shownScratchDraft();
    if (showsDraft) {
      run.abort();
      return dictation.allowSend(showsDraft);
    }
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
      dictation.blockSend();
      startedOn = input.screen();
    };
    void (dictation.state() === "off" ? Promise.resolve() : dictation.spoken())
      .then(() => Effect.runPromise(Effect.sleep("10 seconds"), { signal: search.signal }))
      .then(() => {
        startedOn ??= input.screen();
        if (search.signal.aborted || !isWanted()) return;
        if (dictation.state() === "off") {
          run.abort();
          return input.onUnavailable();
        }
        stayHere();
        input.onStillWaiting();
      })
      .catch(() => {});
    const project = await findProject(
      signal,
      isWanted,
      () => dictation.state() === "needs-draft",
      stayHere,
    );
    search.abort();
    if (signal.aborted) return;
    if (project === null || !isWanted()) {
      run.abort();
      return dictation.drop();
    }
    input.whenNavigable(() => {
      const moved = warned && startedOn !== undefined && input.screen() !== startedOn;
      const opens = isWanted() && !moved;
      run.abort();
      if (!opens) return;
      let showsDraft: (() => boolean) | null = null;
      dictation.allowSend(() => showsDraft === null || showsDraft());
      showsDraft = input.openDraft(project);
      if (showsDraft === null) dictation.drop();
    });
  };

  return {
    open(byGesture: boolean): Promise<void> {
      const { dictation } = input;
      if (byGesture) {
        dictation.begin(() => void openDraft(dictation));
        return openDraft(dictation);
      }
      const isOpening = current !== null && !current.signal.aborted;
      if (isOpening && dictation.state() === "needs-draft") return Promise.resolve();
      return openDraft(NO_DICTATION);
    },
    cancel(): void {
      current?.abort();
      current = null;
      input.dictation.drop();
    },
  };
}
