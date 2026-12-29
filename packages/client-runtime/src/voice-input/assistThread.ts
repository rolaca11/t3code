import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import type * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import type { ScratchThreadTarget } from "../state/scratchThread.ts";
import type { AssistDictation } from "./assistDictation.ts";
import { waitForAtom } from "./waitForAtom.ts";

export function createAssistThread<TProject>(input: {
  readonly dictation: Pick<AssistDictation, "begin" | "state" | "spoken" | "drop">;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly targetAtom: Atom.Atom<ScratchThreadTarget<TProject>>;
  readonly screen: () => string | undefined;
  readonly showsScratchDraft: () => boolean;
  readonly createProject: (environmentId: EnvironmentId) => Promise<TProject | null>;
  readonly whenNavigable: (navigate: () => void) => void;
  readonly openDraft: (project: TProject) => boolean;
  readonly onUnavailable: () => void;
}) {
  const { dictation } = input;
  let current: AbortController | null = null;

  type Target = ScratchThreadTarget<TProject>;
  type SettledTarget = Exclude<Target, { readonly kind: "wait" }>;
  const nextTarget = (failed: Target | null, signal: AbortSignal) =>
    waitForAtom(
      input.registry,
      input.targetAtom,
      (target): target is SettledTarget => target.kind !== "wait" && target !== failed,
      signal,
    ).catch(() => null);

  const findProject = async (
    signal: AbortSignal,
    isWanted: () => boolean,
  ): Promise<TProject | null> => {
    let failed: Target | null = null;
    for (;;) {
      const target = await nextTarget(failed, signal);
      if (target === null || !isWanted()) return null;
      if (target.kind === "open") return target.project;
      if (target.kind !== "create") {
        input.onUnavailable();
        return null;
      }
      const project = await input.createProject(target.environmentId);
      if (project !== null || dictation.state() !== "needs-draft") return project;
      failed = target;
    }
  };

  const open = async (): Promise<void> => {
    current?.abort();
    const run = new AbortController();
    const { signal } = run;
    current = run;
    dictation.begin(() => void open());
    if (input.showsScratchDraft()) return;
    const startedOn = input.screen();
    const isWanted = () => {
      if (signal.aborted) return false;
      const voice = dictation.state();
      if (voice !== "off") return voice === "needs-draft";
      return startedOn === undefined || input.screen() === startedOn;
    };
    const search = new AbortController();
    void Effect.runPromise(Effect.sleep("10 seconds"), { signal: search.signal })
      .then(() => dictation.spoken())
      .then(() => {
        if (!search.signal.aborted && isWanted()) input.onUnavailable();
      })
      .catch(() => {});
    const project = await findProject(signal, isWanted);
    search.abort();
    if (signal.aborted) return;
    if (project === null || !isWanted()) return dictation.drop();
    input.whenNavigable(() => {
      if (signal.aborted || dictation.state() === "done") return;
      if (!input.openDraft(project)) dictation.drop();
    });
  };

  return {
    open,
    cancel(): void {
      current?.abort();
      current = null;
      dictation.drop();
    },
  };
}
