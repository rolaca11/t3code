import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { getMessages, msg } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { appAtomRegistry } from "../../state/atom-registry";
import { projectEnvironment } from "../../state/projects";

export async function showScratchUnavailable(): Promise<void> {
  const m = await getMessages();
  Dialog.alert(
    m(msg("Could not start without a project")),
    m(msg("No connected environment offers threads without a project.")),
  );
}

export async function createScratchProject(
  environmentId: EnvironmentId,
): Promise<EnvironmentProject | null> {
  const result = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.openScratch,
    { environmentId, input: {} },
    { reportFailure: false },
  );
  if (result._tag === "Success") return result.value;
  if (isAtomCommandInterrupted(result)) return null;
  const m = await getMessages();
  const error = squashAtomCommandFailure(result);
  Dialog.alert(
    m(msg("Could not start without a project")),
    error instanceof Error
      ? (errorDisplayMessage(error, m) ?? error.message)
      : m(msg("The folder for threads without a project could not be created.")),
  );
  return null;
}
