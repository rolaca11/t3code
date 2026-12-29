import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it } from "vite-plus/test";

import { createAssistDictation, type DetachedVoiceTarget } from "./assistDictation.ts";
import type { VoiceInputPhase } from "./controller.ts";

function setup(options: { readonly ready?: boolean; readonly phase?: VoiceInputPhase } = {}) {
  const registry = AtomRegistry.make();
  const readyAtom = Atom.make(options.ready ?? true).pipe(Atom.keepAlive);
  const app = {
    holdsRole: (): boolean => true,
    phase: options.phase ?? ("idle" as VoiceInputPhase),
    ownerKey: null as string | null,
    isDetached: false,
  };
  const started: DetachedVoiceTarget[] = [];
  const listeners = new Set<() => void>();
  const update = (patch: Partial<typeof app>) => {
    Object.assign(app, patch);
    for (const listener of listeners) listener();
  };
  const recording = Promise.withResolvers<DetachedVoiceTarget>();
  const dictation = createAssistDictation({
    registry,
    readyAtom,
    holdsAssistantRole: () => app.holdsRole(),
    session: () => ({
      start: async (target) => {
        started.push(target);
        update({ phase: "recording", ownerKey: target.ownerKey, isDetached: true });
        recording.resolve(target);
      },
      cancel: (ownerKey) => {
        if (app.ownerKey === ownerKey) update({ phase: "idle", isDetached: false });
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      getSnapshot: () => ({
        state: { phase: app.phase, error: null, errorAction: null },
        ownerKey: app.ownerKey,
        isDetached: app.isDetached,
      }),
    }),
  });
  return {
    app,
    dictation,
    recording: recording.promise,
    setReady: () => registry.set(readyAtom, true),
    started,
    update,
  };
}

describe("assist dictation", () => {
  it("records once without a draft, then is done when a draft takes the recording", async () => {
    const { app, dictation, recording, started } = setup();
    dictation.begin(() => {});
    dictation.begin(() => {});
    await recording;
    dictation.begin(() => {});
    expect(started).toHaveLength(1);
    expect(dictation.state()).toBe("needs-draft");
    app.isDetached = false;
    expect(dictation.state()).toBe("done");
  });

  it("holds the transcript until a draft takes the recording", async () => {
    const { dictation, recording } = setup();
    dictation.begin(() => {});
    const target = await recording;
    const steps: string[] = [];
    const draft = target.waitForDraft(new AbortController().signal).then(() => steps.push("draft"));
    await Promise.resolve();
    expect(steps).toEqual([]);
    target.detached.attach();
    await draft;
    expect(steps).toEqual(["draft"]);
  });

  it("counts as spoken once the microphone stops, before there is a transcript", async () => {
    const { dictation, recording, update } = setup();
    dictation.begin(() => {});
    const steps: string[] = [];
    const spoken = dictation.spoken().then(() => steps.push("spoken"));
    await recording;
    await Promise.resolve();
    expect(steps).toEqual([]);
    update({ phase: "transcribing" });
    await spoken;
    expect(dictation.state()).toBe("needs-draft");
  });

  it("follows a failed recording that is retried after the search gave up", async () => {
    const { dictation, recording, update } = setup();
    dictation.begin(() => {});
    await recording;
    update({ phase: "error", isDetached: false });
    dictation.drop();
    expect(dictation.state()).toBe("off");
    update({ phase: "transcribing", isDetached: true });
    expect(dictation.state()).toBe("needs-draft");
  });

  it("checks the assistant role again when the microphone opens", async () => {
    const { app, dictation, setReady, started } = setup({ ready: false });
    dictation.begin(() => {});
    const ended = dictation.spoken();
    expect(dictation.state()).toBe("needs-draft");
    app.holdsRole = () => {
      throw new TypeError("holdsAssistantRole is not a function");
    };
    setReady();
    await ended;
    expect(started).toEqual([]);
    expect(dictation.state()).toBe("off");
    dictation.begin(() => {});
    expect(dictation.state()).toBe("off");
  });

  it("records again after a recording that failed before a draft took it", async () => {
    const { app, dictation, recording, started } = setup();
    dictation.begin(() => {});
    await recording;
    Object.assign(app, { phase: "error", isDetached: false });
    expect(dictation.state()).toBe("off");
    dictation.begin(() => {});
    expect(dictation.state()).toBe("needs-draft");
    dictation.drop();
    expect(started).toHaveLength(1);
  });

  it("leaves a running dictation alone", () => {
    const { app, dictation, started } = setup({ phase: "recording" });
    dictation.begin(() => {});
    expect(dictation.state()).toBe("off");
    dictation.drop();
    expect(started).toEqual([]);
    expect(app.phase).toBe("recording");
  });

  it("stops the recording it started when no draft can take it", async () => {
    const { app, dictation, recording } = setup();
    dictation.begin(() => {});
    await recording;
    dictation.drop();
    expect(app.phase).toBe("idle");
    expect(dictation.state()).toBe("off");
  });
});
