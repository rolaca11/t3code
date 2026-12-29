import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import type { EnvironmentConnectionPhase } from "../connection/presentation.ts";
import type { EnvironmentProject } from "./models.ts";

type ScratchProject = Pick<EnvironmentProject, "environmentId" | "isScratch" | "archivedAt">;

export type ScratchThreadTarget<TProject> =
  | { readonly kind: "open"; readonly project: TProject }
  | { readonly kind: "create"; readonly environmentId: EnvironmentId }
  | { readonly kind: "wait" }
  | { readonly kind: "none" };

interface ScratchThreadEnvironment {
  readonly environmentId: EnvironmentId;
  readonly isEnabled: boolean;
  readonly connectionState: EnvironmentConnectionPhase;
  readonly connectionError: string | null;
}

export function latestThreadEnvironmentIds<Id extends string>(
  threads: ReadonlyArray<{ readonly environmentId: Id; readonly updatedAt: string }>,
): ReadonlyArray<Id> {
  const latest = new Map<Id, string>();
  for (const thread of threads) {
    if (thread.updatedAt > (latest.get(thread.environmentId) ?? "")) {
      latest.set(thread.environmentId, thread.updatedAt);
    }
  }
  return Array.from(latest.keys()).sort((left, right) =>
    (latest.get(right) ?? "").localeCompare(latest.get(left) ?? ""),
  );
}

function isUnreachable({ connectionState, connectionError }: ScratchThreadEnvironment): boolean {
  if (connectionState === "connected") return false;
  return (
    connectionState === "offline" ||
    connectionState === "error" ||
    connectionState === "unsupported" ||
    connectionError !== null
  );
}

export function resolveScratchThreadTarget<TProject extends ScratchProject>(input: {
  readonly cachesRead: boolean;
  readonly deniesOperate: (environmentId: EnvironmentId) => boolean;
  readonly environments: ReadonlyArray<ScratchThreadEnvironment>;
  readonly serverConfigs: ReadonlyMap<
    EnvironmentId,
    { readonly scratchWorkspaceRoot?: string | null | undefined }
  >;
  readonly projects: ReadonlyArray<TProject>;
  readonly threads: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly updatedAt: string;
  }>;
}): ScratchThreadTarget<TProject> {
  if (!input.cachesRead) return { kind: "wait" };
  const recent = latestThreadEnvironmentIds(input.threads);
  const rank = ({ environmentId }: ScratchThreadEnvironment) => {
    const index = recent.indexOf(environmentId);
    return index === -1 ? recent.length : index;
  };
  const environments = input.environments
    .filter((environment) => environment.isEnabled)
    .sort(
      (left, right) =>
        Number(isUnreachable(left)) - Number(isUnreachable(right)) || rank(left) - rank(right),
    );
  let connecting = false;
  let offline = false;
  for (const environment of environments) {
    const { environmentId } = environment;
    const connected = environment.connectionState === "connected";
    if (connected && input.deniesOperate(environmentId)) continue;
    const project = input.projects.find(
      (candidate) =>
        candidate.environmentId === environmentId &&
        candidate.isScratch === true &&
        candidate.archivedAt == null,
    );
    const unreachable = isUnreachable(environment);
    if (project) return unreachable && connecting ? { kind: "wait" } : { kind: "open", project };
    const config = input.serverConfigs.get(environmentId);
    if (config !== undefined && config.scratchWorkspaceRoot == null) continue;
    if (unreachable) {
      offline = true;
      continue;
    }
    if (config !== undefined && connected) {
      return { kind: "create", environmentId };
    }
    connecting = true;
  }
  return { kind: connecting || offline ? "wait" : "none" };
}
