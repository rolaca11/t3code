import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

interface AndroidLaunchIntentControls {
  consumeLaunchIntent?(
    kind: "url" | "shortcut" | "notification" | "assist",
  ): Promise<boolean> | boolean;
  holdsAssistantRole?(): boolean;
  addListener?(event: "onAssist", listener: () => void): { remove(): void };
}

const native =
  Platform.OS === "android"
    ? requireOptionalNativeModule<AndroidLaunchIntentControls>("T3NativeControls")
    : null;

/**
 * Consumes the current Android activity's cold-start navigation intent once so an
 * in-process JS reload cannot replay it. Returns true on iOS and on older Android
 * binaries that do not expose `consumeLaunchIntent` yet.
 */
export async function consumeAndroidLaunchIntent(
  kind: "url" | "shortcut" | "notification",
): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  if (typeof native?.consumeLaunchIntent !== "function") return true;
  return await native.consumeLaunchIntent(kind);
}

// Older binaries resolve an unknown kind to false and never emit onAssist.
const assistNative =
  typeof native?.consumeLaunchIntent === "function" && typeof native.addListener === "function"
    ? native
    : null;

export async function consumeAndroidAssistLaunch(): Promise<boolean> {
  return (await assistNative?.consumeLaunchIntent?.("assist")) === true;
}

export function addAndroidAssistListener(listener: () => void): () => void {
  const subscription = assistNative?.addListener?.("onAssist", listener);
  return () => subscription?.remove();
}

export function holdsAndroidAssistantRole(): boolean {
  return native?.holdsAssistantRole?.() === true;
}
