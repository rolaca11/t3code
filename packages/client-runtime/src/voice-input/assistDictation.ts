import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import {
  voiceInputBlocksSubmission,
  type VoiceDraftSnapshot,
  type VoiceInputState,
} from "./controller.ts";

export interface DetachedVoiceTarget {
  readonly ownerKey: string;
  readonly detached: {
    readonly attach: () => void;
    readonly mayRecord: () => boolean;
    readonly maySend: () => boolean;
  };
  readonly open: () => void;
  readonly readDraft: () => VoiceDraftSnapshot;
  readonly commitDraft: () => void;
  readonly waitForDraft: (signal: AbortSignal) => Promise<void>;
}

interface DetachedVoiceSession {
  readonly start: (target: DetachedVoiceTarget) => Promise<void>;
  readonly cancel: (ownerKey: string) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => {
    readonly state: VoiceInputState;
    readonly ownerKey: string | null;
    readonly isDetached: boolean;
  };
}

export interface AssistDictation {
  readonly begin: (open: () => void) => void;
  readonly state: () => "off" | "needs-draft" | "done";
  readonly spoken: () => Promise<void>;
  readonly settleSend: (sends: boolean) => void;
  readonly drop: () => void;
}

let nextRecording = 0;

export function createAssistDictation(input: {
  readonly registry: AtomRegistry.AtomRegistry;
  readonly readyAtom: Atom.Atom<boolean>;
  readonly holdsAssistantRole: () => boolean;
  readonly session: () => DetachedVoiceSession;
}): AssistDictation {
  let run: {
    readonly target: DetachedVoiceTarget;
    readonly waiting: AbortController;
    started: boolean;
    sends: boolean | null;
  } | null = null;

  const holdsRole = () => {
    try {
      return input.holdsAssistantRole();
    } catch {
      return false;
    }
  };
  const mayRecord = () =>
    !voiceInputBlocksSubmission(input.session().getSnapshot().state) && holdsRole();
  const state = () => {
    if (run === null) return "off";
    if (!run.started) return "needs-draft";
    const { state: voice, ownerKey, isDetached } = input.session().getSnapshot();
    if (ownerKey !== run.target.ownerKey) return "done";
    if (isDetached) return "needs-draft";
    return voice.phase === "error" ? "off" : "done";
  };
  const end = () => {
    run?.waiting.abort();
    run = null;
  };

  return {
    state,
    spoken() {
      const own = run;
      const speaking = () => {
        if (own === null || run !== own) return false;
        const { phase } = input.session().getSnapshot().state;
        return !own.started || phase === "preparing" || phase === "recording";
      };
      if (own === null || !speaking()) return Promise.resolve();
      return new Promise((resolve) => {
        const finish = () => {
          unsubscribe();
          resolve();
        };
        const unsubscribe = input.session().subscribe(() => {
          if (!speaking()) finish();
        });
        own.waiting.signal.addEventListener("abort", finish, { once: true });
      });
    },
    begin(open) {
      if (state() === "needs-draft") return;
      end();
      if (!mayRecord()) return;
      const ownerKey = `assist:${++nextRecording}`;
      const attached = Promise.withResolvers<void>();
      const own: NonNullable<typeof run> = {
        waiting: new AbortController(),
        started: false,
        sends: null,
        target: {
          ownerKey,
          detached: {
            attach: attached.resolve,
            mayRecord: holdsRole,
            maySend: () => own.sends === true,
          },
          open,
          readDraft: () => ({ ownerKey, text: "", selection: { start: 0, end: 0 } }),
          commitDraft: () => {},
          waitForDraft: (signal: AbortSignal) => {
            if (signal.aborted) return Promise.resolve();
            signal.addEventListener("abort", () => attached.resolve(), { once: true });
            return attached.promise;
          },
        },
      };
      run = own;
      void Effect.runPromise(
        AtomRegistry.toStream(input.registry, input.readyAtom).pipe(
          Stream.filter(Boolean),
          Stream.runHead,
          Effect.timeoutOption("10 seconds"),
          Effect.map(Option.isSome),
        ),
        { signal: own.waiting.signal },
      )
        .catch(() => false)
        .then((ready) => {
          if (run !== own) return;
          if (!ready || !mayRecord()) return end();
          own.started = true;
          void input.session().start(own.target);
          if (state() === "done") end();
        });
    },
    settleSend(sends) {
      if (run) run.sends ??= sends;
    },
    drop() {
      if (run?.started) {
        const current = state();
        if (current === "off") return;
        if (current === "needs-draft") input.session().cancel(run.target.ownerKey);
      }
      end();
    },
  };
}
