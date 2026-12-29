import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { msg } from "gt-i18n";

import { m } from "../../i18n/messages.ts";
import { projectEnvironment } from "../../state/projects.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { alert } from "../../ui/uikit.ts";

export function showScratchUnavailable(): void {
  alert(
    m(msg("Could not start without a project")),
    m(msg("No connected environment offers threads without a project.")),
  );
}

export function showScratchWaiting(): void {
  alert(
    m(msg("Waiting for an environment")),
    m(
      msg(
        "Your recording is kept until an environment connects, then it goes into a new thread. If you open another screen first, use the assistant gesture again to go to that thread.",
      ),
    ),
  );
}

export async function createScratchProject(
  environmentId: EnvironmentId,
  signal?: AbortSignal,
): Promise<EnvironmentProject | null> {
  const result = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.openScratch,
    { environmentId, input: {} },
    { reportFailure: false },
  );
  if (result._tag === "Success") return result.value;
  if (isAtomCommandInterrupted(result) || signal?.aborted) return null;
  const error = squashAtomCommandFailure(result);
  alert(
    m(msg("Could not start without a project")),
    error instanceof Error
      ? (errorDisplayMessage(error, m) ?? error.message)
      : m(msg("The folder for threads without a project could not be created.")),
  );
  return null;
}
