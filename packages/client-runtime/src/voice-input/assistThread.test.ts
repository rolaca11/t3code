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
    readonly create?: ReadonlyArray<string | null | Promise<null>>;
  } = {},
) {
  const registry = AtomRegistry.make();
  const targetAtom = Atom.make(initial).pipe(Atom.keepAlive);
  const log: string[] = [];
  const app = {
    screen: "home",
    voice: "off" as ReturnType<AssistDictation["state"]>,
    maySend: () => false,
    sendBlocked: false,
    navigate: (run: () => void) => run(),
  };
  const creating = Promise.withResolvers<void>();
  const created = [...(options.create ?? ["new"])];
  const showsScreen = () => {
    const opened = app.screen;
    return () => app.screen === opened;
  };
  const thread = createAssistThread({
    dictation: {
      begin: () => {
        if (app.voice === "needs-draft") return;
        log.push("record");
        app.voice = "needs-draft";
      },
      state: () => app.voice,
      spoken: () => Promise.resolve(),
      allowSend: (showsDraft) => {
        app.maySend = showsDraft;
      },
      blockSend: () => {
        app.sendBlocked = true;
      },
      drop: () => {
        if (app.voice === "needs-draft") log.push("drop");
        app.voice = "off";
      },
    },
    registry,
    targetAtom,
    screen: () => app.screen,
    shownScratchDraft: () => (app.screen.startsWith("draft:") ? showsScreen() : null),
    createProject: (environmentId) => {
      log.push(`create ${environmentId}`);
      creating.resolve();
      return Promise.resolve(created.shift() ?? null);
    },
    whenNavigable: (navigate) => app.navigate(navigate),
    openDraft: (project) => {
      log.push(`open ${project}`);
      if (options.refuses) return null;
      app.screen = `draft:${project}`;
      app.voice = app.voice === "needs-draft" ? "done" : app.voice;
      return showsScreen();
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
    const opened = thread.open(true);
    expect(log).toEqual(["record"]);
    await opened;
    expect(app.maySend()).toBe(true);
    await thread.open(true);
    expect(log).toEqual(["record", "open cached", "record"]);
    app.screen = "draft:other";
    expect(app.maySend()).toBe(false);
  });

  it("keeps recording across screens until a machine connects, and opens one draft", async () => {
    const { app, log, settle, thread } = setup({ kind: "wait" });
    const gestures = [thread.open(true), thread.open(true)];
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
    const opened = thread.open(true);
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
    const opened = thread.open(true);
    await creating;
    settle({ kind: "wait" });
    await Promise.resolve();
    app.screen = "settings";
    settle({ kind: "open", project: "cached" });
    await opened;
    expect(log).toEqual(["record", "create laptop"]);
    expect(app.voice).toBe("needs-draft");
    await thread.open(true);
    expect(log).toEqual(["record", "create laptop", "open cached"]);
    expect(app.sendBlocked).toBe(true);
  });

  it("ignores a failed creation from a gesture that a new one replaced", async () => {
    const failing = Promise.withResolvers<null>();
    const { app, creating, log, settle, thread } = setup(
      { kind: "create", environmentId: LAPTOP },
      { create: [failing.promise] },
    );
    const first = thread.open(true);
    await creating;
    settle({ kind: "open", project: "cached" });
    await thread.open(true);
    app.voice = "needs-draft";
    failing.resolve(null);
    await first;
    expect(app.sendBlocked).toBe(false);
    expect(log).toEqual(["record", "create laptop", "open cached"]);
  });

  it("opens the draft without recording when another app asked for it", async () => {
    const { log, thread } = setup({ kind: "open", project: "cached" });
    await thread.open(false);
    expect(log).toEqual(["open cached"]);
  });

  it("leaves a recording and its send alone when another app asks for a draft", async () => {
    const { app, log, settle, thread } = setup({ kind: "wait" });
    const opened = thread.open(true);
    await thread.open(false);
    app.screen = "draft:other";
    app.voice = "done";
    await thread.open(false);
    expect(app.maySend()).toBe(false);
    app.screen = "home";
    settle({ kind: "open", project: "cached" });
    await opened;
    await thread.open(false);
    expect(log).toEqual(["record", "open cached"]);
    expect(app.maySend()).toBe(false);
  });

  it("opens nothing once the recording was cancelled", async () => {
    const { app, log, settle, thread } = setup({ kind: "wait" });
    const opened = thread.open(true);
    app.voice = "done";
    settle({ kind: "open", project: "cached" });
    await opened;
    expect(log).toEqual(["record"]);
  });

  it("without a recording, opens nothing after the user moved on", async () => {
    const { app, log, settle, thread } = setup({ kind: "wait" });
    const opened = thread.open(false);
    app.screen = "settings";
    settle({ kind: "open", project: "cached" });
    await opened;
    expect(log).toEqual([]);
  });

  it("drops the recording when no draft can open", async () => {
    const none = setup({ kind: "none" });
    await none.thread.open(true);
    expect(none.log).toEqual(["record", "unavailable", "drop"]);

    const refused = setup({ kind: "open", project: "cached" }, { refuses: true });
    await refused.thread.open(true);
    expect(refused.log).toEqual(["record", "open cached", "drop"]);
  });
});
