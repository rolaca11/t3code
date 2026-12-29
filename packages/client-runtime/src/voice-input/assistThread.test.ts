import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it } from "vite-plus/test";

import type { ScratchThreadTarget } from "../state/scratchThread.ts";
import { createAssistDictationRequest } from "./assistDictation.ts";
import { createAssistThread } from "./assistThread.ts";

const LAPTOP = EnvironmentId.make("laptop");

function setup(initial: ScratchThreadTarget<string>, options: { readonly refuses?: true } = {}) {
  const registry = AtomRegistry.make();
  const targetAtom = Atom.make(initial).pipe(Atom.keepAlive);
  const dictation = createAssistDictationRequest(() => true);
  const log: string[] = [];
  const app = { screen: "home" };
  const thread = createAssistThread({
    dictation,
    registry,
    targetAtom,
    screen: () => app.screen,
    showsScratchDraft: () => app.screen.startsWith("draft:"),
    createProject: async (environmentId) => {
      log.push(`create ${environmentId}`);
      return `new on ${environmentId}`;
    },
    openDraft: (project) => {
      log.push(`open ${project}`);
      if (options.refuses) return false;
      app.screen = `draft:${project}`;
      return true;
    },
    onUnavailable: () => log.push("unavailable"),
  });
  return {
    app,
    dictation,
    log,
    thread,
    settle: (target: ScratchThreadTarget<string>) => registry.set(targetAtom, target),
  };
}

describe("assist thread", () => {
  it("opens the No project draft, then keeps dictating into the one on screen", async () => {
    const { dictation, log, thread } = setup({ kind: "open", project: "cached" });
    await thread.open();
    expect(dictation.isPending()).toBe(true);
    await thread.open();
    expect(log).toEqual(["open cached"]);
    expect(dictation.isPending()).toBe(true);
  });

  it("creates the project once its machine connects, with one draft for repeated gestures", async () => {
    const { dictation, log, settle, thread } = setup({ kind: "wait" });
    const first = thread.open();
    const second = thread.open();
    settle({ kind: "create", environmentId: LAPTOP });
    await Promise.all([first, second]);
    expect(log).toEqual(["create laptop", "open new on laptop"]);
    expect(dictation.isPending()).toBe(true);
  });

  it("drops the dictation when the user moves on before the draft can open", async () => {
    const { app, dictation, log, settle, thread } = setup({ kind: "wait" });
    const opened = thread.open();
    app.screen = "settings";
    settle({ kind: "open", project: "cached" });
    await opened;
    expect(log).toEqual([]);
    expect(dictation.isPending()).toBe(false);
  });

  it("drops the dictation when no draft can open", async () => {
    const none = setup({ kind: "none" });
    await none.thread.open();
    expect(none.log).toEqual(["unavailable"]);
    expect(none.dictation.isPending()).toBe(false);

    const refused = setup({ kind: "open", project: "cached" }, { refuses: true });
    await refused.thread.open();
    expect(refused.dictation.isPending()).toBe(false);
  });
});
