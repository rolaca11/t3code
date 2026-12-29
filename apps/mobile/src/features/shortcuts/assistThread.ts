import { resolveScratchThreadTarget } from "@t3tools/client-runtime/state/scratch-thread";
import { sessionDeniesScope } from "@t3tools/client-runtime/state/session";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { createAssistThread } from "@t3tools/client-runtime/voice-input";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import * as Atom from "effect/reactivity/Atom";

import { rootNavigationRef, whenRootNavigationReady } from "../../lib/rootNavigation";
import { uuidv4 } from "../../lib/uuid";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentProjects } from "../../state/projects";
import { environmentServerConfigsAtom } from "../../state/server";
import { environmentSession } from "../../state/session";
import { shellCachesReadAtom } from "../../state/shell";
import { environmentThreadShells } from "../../state/threads";
import { getComposerDraftSnapshot } from "../../state/use-composer-drafts";
import { workspaceConnections } from "../../state/workspace";
import { threadSelectionDeferral } from "../layout/deferred-navigation";
import { selectWorkspaceDetail } from "../layout/workspace/workspace-detail-selection";
import { newTaskFlowKey, readNewTaskFlowState } from "../threads/new-task-flow-state";
import {
  createScratchProject,
  showScratchUnavailable,
  showScratchWaiting,
} from "../threads/scratch-project";
import {
  draftRouteIdentity,
  isDraftThreadRoute,
  type NewTaskDraftRouteParams,
} from "../threads/thread-route-state";
import { assistDictation } from "../voice-input/assistDictation";

const scratchThreadTargetAtom = Atom.make((get) =>
  resolveScratchThreadTarget({
    cachesRead: get(shellCachesReadAtom),
    deniesOperate: (environmentId) =>
      sessionDeniesScope(
        get(environmentSession.sessionStateAtom(environmentId)),
        AuthOrchestrationOperateScope,
      ),
    environments: get(workspaceConnections.environmentsAtom),
    serverConfigs: get(environmentServerConfigsAtom),
    projects: get(environmentProjects.projectsAtom),
    threads: get(environmentThreadShells.threadShellsAtom),
  }),
).pipe(Atom.withLabel("mobile:assist-scratch-thread-target"));

function topRoute() {
  const state = rootNavigationRef.isReady() ? rootNavigationRef.getRootState() : undefined;
  return state?.routes[state.index];
}

function screen(): string | undefined {
  const route = topRoute();
  if (route?.name !== "Thread") return route?.key;
  const params = route.params as ReactNavigation.RootParamList["Thread"];
  return params?.draft
    ? `${route.key}:${draftRouteIdentity(params.draft)}`
    : `${route.key}:${params?.environmentId}:${params?.threadId}`;
}

function shownScratchDraft(): (() => boolean) | null {
  const route = topRoute();
  if (!route || !isDraftThreadRoute(route)) return null;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const { draft } = route.params as { readonly draft: NewTaskDraftRouteParams };
  const flowKey = newTaskFlowKey(route);
  const draftKey =
    (flowKey === undefined ? null : readNewTaskFlowState(flowKey).draftKey) ?? first(draft.draftId);
  const shown = (draftKey ? getComposerDraftSnapshot(draftKey).project : undefined) ?? {
    environmentId: first(draft.environmentId),
    projectId: first(draft.projectId),
  };
  const isScratch = appAtomRegistry
    .get(environmentProjects.projectsAtom)
    .some(
      (project) =>
        project.isScratch === true &&
        project.environmentId === shown.environmentId &&
        project.id === shown.projectId,
    );
  const opened = screen();
  return isScratch ? () => screen() === opened : null;
}

function openScratchDraft(project: EnvironmentProject): (() => boolean) | null {
  rootNavigationRef.dispatch(
    selectWorkspaceDetail({
      name: "Thread",
      params: {
        draft: {
          requestId: uuidv4(),
          environmentId: String(project.environmentId),
          projectId: String(project.id),
        },
      },
    }),
  );
  return shownScratchDraft();
}

export const assistThread = createAssistThread({
  dictation: assistDictation,
  registry: appAtomRegistry,
  targetAtom: scratchThreadTargetAtom,
  screen,
  shownScratchDraft,
  createProject: createScratchProject,
  whenNavigable: (navigate) => whenRootNavigationReady(() => threadSelectionDeferral.run(navigate)),
  openDraft: openScratchDraft,
  onStillWaiting: () => void showScratchWaiting(),
  onUnavailable: () => {
    if (appAtomRegistry.get(workspaceConnections.environmentsAtom).length > 0) {
      void showScratchUnavailable();
    }
  },
});
