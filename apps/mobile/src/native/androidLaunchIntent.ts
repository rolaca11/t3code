import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type AndroidAssistLaunch = "gesture" | "app";

interface AndroidLaunchIntentControls {
  consumeLaunchIntent?(kind: "url" | "shortcut" | "notification"): Promise<boolean> | boolean;
  consumeAssistLaunch?(): Promise<AndroidAssistLaunch | null>;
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

const assistNative =
  typeof native?.consumeAssistLaunch === "function" && typeof native.addListener === "function"
    ? native
    : null;

export async function consumeAndroidAssistLaunch(): Promise<AndroidAssistLaunch | null> {
  return (await assistNative?.consumeAssistLaunch?.()) ?? null;
}

export function addAndroidAssistListener(listener: () => void): () => void {
  const subscription = assistNative?.addListener?.("onAssist", listener);
  return () => subscription?.remove();
}
