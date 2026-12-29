import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it } from "vite-plus/test";

import type { ScratchThreadTarget } from "../state/scratchThread.ts";
import type { AssistDictation } from "./assistDictation.ts";
import { createAssistThread } from "./assistThread.ts";

const LAPTOP = EnvironmentId.make("laptop");
const SERVER = EnvironmentId.make("server");

function setup(
  initial: ScratchThreadTarget<string>,
  options: {
    readonly refuses?: true;
    readonly voice?: "off";
    readonly create?: ReadonlyArray<string | null>;
  } = {},
) {
  const registry = AtomRegistry.make();
  const targetAtom = Atom.make(initial).pipe(Atom.keepAlive);
  const log: string[] = [];
  const app = {
    screen: "home",
    voice: "off" as ReturnType<AssistDictation["state"]>,
    sends: null as boolean | null,
    navigate: (run: () => void) => run(),
  };
  const creating = Promise.withResolvers<void>();
  const created = [...(options.create ?? ["new"])];
  const thread = createAssistThread({
    dictation: {
      begin: () => {
        if (options.voice === "off" || app.voice === "needs-draft") return;
        log.push("record");
        app.voice = "needs-draft";
      },
      state: () => app.voice,
      spoken: () => Promise.resolve(),
      settleSend: (sends) => {
        app.sends ??= sends;
      },
      drop: () => {
        if (app.voice === "needs-draft") log.push("drop");
        app.voice = "off";
      },
    },
    registry,
    targetAtom,
    screen: () => app.screen,
    showsScratchDraft: () => app.screen.startsWith("draft:"),
    createProject: async (environmentId) => {
      log.push(`create ${environmentId}`);
      creating.resolve();
      return created.shift() ?? null;
    },
    whenNavigable: (navigate) => app.navigate(navigate),
    openDraft: (project) => {
      log.push(`open ${project}`);
      if (options.refuses) return false;
      app.screen = `draft:${project}`;
      app.voice = app.voice === "needs-draft" ? "done" : app.voice;
      return true;
    },
    onUnavailable: () => log.push("unavailable"),
    onStillWaiting: () => log.push("waiting"),
  });
  return {
    app,
    creating: creating.promise,
    log,
    thread,
    settle: (target: ScratchThreadTarget<string>) => registry.set(targetAtom, target),
  };
}

describe("assist thread", () => {
  it("records at once, then opens the No project draft, and stays in it on the next gesture", async () => {
    const { app, log, thread } = setup({ kind: "open", project: "cached" });
    const opened = thread.open();
    expect(log).toEqual(["record"]);
    await opened;
    expect(app.sends).toBe(true);
    await thread.open();
    expect(log).toEqual(["record", "open cached", "record"]);
  });

  it("keeps recording across screens until a machine connects, and opens one draft", async () => {
    const { app, log, settle, thread } = setup({ kind: "wait" });
    const gestures = [thread.open(), thread.open()];
    app.screen = "settings";
    settle({ kind: "create", environmentId: LAPTOP });
    await Promise.all(gestures);
    expect(log).toEqual(["record", "create laptop", "open new"]);
  });

  it("keeps the recording when creating No project fails, and tries again only after a change", async () => {
    const { creating, log, settle, thread } = setup(
      { kind: "create", environmentId: LAPTOP },
      { create: [null, "second"] },
    );
    const opened = thread.open();
    await creating;
    settle({ kind: "create", environmentId: LAPTOP });
    settle({ kind: "create", environmentId: SERVER });
    await opened;
    expect(log).toEqual(["record", "create laptop", "create server", "open second"]);
  });

  it("does not pull the user off another screen after creating No project failed", async () => {
    const { app, creating, log, settle, thread } = setup(
      { kind: "create", environmentId: LAPTOP },
      { create: [null] },
    );
    const opened = thread.open();
    await creating;
    settle({ kind: "wait" });
    await Promise.resolve();
    app.screen = "settings";
    settle({ kind: "open", project: "cached" });
    await opened;
    expect(log).toEqual(["record", "create laptop"]);
    expect(app.voice).toBe("needs-draft");
    await thread.open();
    expect(log).toEqual(["record", "create laptop", "open cached"]);
    expect(app.sends).toBe(false);
  });

  it("opens nothing once the recording was cancelled", async () => {
    const { app, log, settle, thread } = setup({ kind: "wait" });
    const opened = thread.open();
    app.voice = "done";
    settle({ kind: "open", project: "cached" });
    await opened;
    expect(log).toEqual(["record"]);
  });

  it("without a recording, opens nothing after the user moved on", async () => {
    const { app, log, settle, thread } = setup({ kind: "wait" }, { voice: "off" });
    const opened = thread.open();
    app.screen = "settings";
    settle({ kind: "open", project: "cached" });
    await opened;
    expect(log).toEqual([]);
  });

  it("drops the recording when no draft can open", async () => {
    const none = setup({ kind: "none" });
    await none.thread.open();
    expect(none.log).toEqual(["record", "unavailable", "drop"]);

    const refused = setup({ kind: "open", project: "cached" }, { refuses: true });
    await refused.thread.open();
    expect(refused.log).toEqual(["record", "open cached", "drop"]);
  });
});
