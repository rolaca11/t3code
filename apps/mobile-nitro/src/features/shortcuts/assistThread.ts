import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import { resolveScratchThreadTarget } from "@t3tools/client-runtime/state/scratch-thread";
import { sessionDeniesScope } from "@t3tools/client-runtime/state/session";
import { EMPTY_SHELL_STATE } from "@t3tools/client-runtime/state/shell";
import { createAssistThread } from "@t3tools/client-runtime/voice-input";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import * as Atom from "effect/reactivity/Atom";

import {
  activeNavigationRouteAtom,
  newChatWasRefused,
  openNewChatWithDraft,
  whenRootNavigationReady,
} from "../../navigation/rootNavigation.ts";
import { environmentCatalog, environmentShell } from "../../state/environments.ts";
import { beginScratchNewChat, newChatDraftAtom } from "../../state/newChat.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { environmentSession } from "../../state/server.ts";
import { environmentServerConfigsAtom, workspaceConnections } from "../../state/threadList.ts";
import { environmentProjects, environmentThreadShells } from "../../state/threads.ts";
import {
  createScratchProject,
  showScratchUnavailable,
  showScratchWaiting,
} from "../newChat/scratchProject.ts";
import { assistDictation } from "../voice/assistDictation.ts";

const shellCachesReadAtom = Atom.make((get) => {
  const catalog = get(environmentCatalog.catalogValueAtom);
  if (!catalog.isReady) return false;
  return [...enabledEnvironmentIds(catalog)]
    .map((environmentId) => get(environmentShell.stateValueAtom(environmentId)))
    .every((state) => state !== EMPTY_SHELL_STATE);
}).pipe(Atom.withLabel("nitro:assist-shell-caches-read"));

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
).pipe(Atom.withLabel("nitro:assist-scratch-thread-target"));

const activeRoute = () => appAtomRegistry.get(activeNavigationRouteAtom);

function showsScratchDraft(): boolean {
  if (activeRoute().name !== "NewChat") return false;
  const draft = appAtomRegistry.get(newChatDraftAtom);
  return appAtomRegistry
    .get(environmentProjects.projectsAtom)
    .some(
      (project) =>
        project.isScratch === true &&
        project.environmentId === draft?.environmentId &&
        project.id === draft.projectId,
    );
}

export const assistThread = createAssistThread({
  dictation: assistDictation,
  registry: appAtomRegistry,
  targetAtom: scratchThreadTargetAtom,
  screen: () => {
    const { name, threadRef } = activeRoute();
    if (name === null) return undefined;
    const threadId =
      name === "NewChat" ? appAtomRegistry.get(newChatDraftAtom)?.threadId : threadRef?.threadId;
    return `${name}:${threadRef?.environmentId}:${threadId}`;
  },
  showsScratchDraft,
  createProject: createScratchProject,
  whenNavigable: whenRootNavigationReady,
  openDraft: (project) => {
    beginScratchNewChat(project);
    openNewChatWithDraft();
    return !newChatWasRefused();
  },
  onStillWaiting: showScratchWaiting,
  onUnavailable: () => {
    if (appAtomRegistry.get(workspaceConnections.environmentsAtom).length > 0) {
      showScratchUnavailable();
    }
  },
});
