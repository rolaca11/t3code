import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { resolveScratchThreadTarget } from "./scratchThread.ts";

const LAPTOP = EnvironmentId.make("laptop");
const SERVER = EnvironmentId.make("server");
type Input = Parameters<typeof resolveScratchThreadTarget>[0];
type Machine = Input["environments"][number];

const machine = (environmentId: EnvironmentId, patch: Partial<Machine> = {}): Machine => ({
  environmentId,
  isEnabled: true,
  connectionState: "connecting",
  connectionError: null,
  ...patch,
});
const scratch = (environmentId: EnvironmentId) => ({
  environmentId,
  isScratch: true as const,
  archivedAt: null,
});
const resolve = (input: Partial<Input>) =>
  resolveScratchThreadTarget({
    cachesRead: true,
    environments: [machine(SERVER), machine(LAPTOP)],
    serverConfigs: new Map([
      [LAPTOP, { scratchWorkspaceRoot: "/laptop" }],
      [SERVER, { scratchWorkspaceRoot: "/server" }],
    ]),
    projects: [],
    threads: [
      { environmentId: SERVER, updatedAt: "2026-01-01T00:00:00Z" },
      { environmentId: LAPTOP, updatedAt: "2026-01-02T00:00:00Z" },
    ],
    ...input,
  });

describe("resolveScratchThreadTarget", () => {
  it("opens the last used machine's cached No project before anything connects", () => {
    const projects = [scratch(SERVER), scratch(LAPTOP)];
    expect(resolve({ projects })).toEqual({ kind: "open", project: projects[1] });
    expect(resolve({ projects, cachesRead: false })).toEqual({ kind: "wait" });
  });

  it("waits for the last used machine to create its first No project", () => {
    const projects = [scratch(SERVER)];
    expect(resolve({ projects })).toEqual({ kind: "wait" });
    expect(
      resolve({
        projects,
        environments: [machine(SERVER), machine(LAPTOP, { connectionState: "connected" })],
      }),
    ).toEqual({ kind: "create", environmentId: LAPTOP });
  });

  it("prefers a reachable machine, and still opens an unreachable one when it is the only choice", () => {
    const projects = [scratch(SERVER), scratch(LAPTOP)];
    const environments = [
      machine(SERVER),
      machine(LAPTOP, { connectionState: "reconnecting", connectionError: "Timed out" }),
    ];
    expect(resolve({ projects, environments })).toEqual({ kind: "open", project: projects[0] });
    expect(resolve({ projects, environments: environments.slice(1) })).toEqual({
      kind: "open",
      project: projects[1],
    });
  });

  it("never offers a regular project", () => {
    expect(
      resolve({
        projects: [{ environmentId: LAPTOP, archivedAt: null }],
        environments: [machine(LAPTOP, { connectionState: "connected" })],
        serverConfigs: new Map([[LAPTOP, { scratchWorkspaceRoot: null }]]),
      }),
    ).toEqual({ kind: "none" });
  });
});
