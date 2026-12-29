const { AndroidConfig, withAndroidManifest, withMainApplication } = require("expo/config-plugins");

const GESTURE_ALIAS = "expo.modules.t3nativecontrols.AssistantGesture";
const ASSISTANT_PROCESS = `
  private val isAssistantProcess: Boolean
    get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
      Application.getProcessName().endsWith(":assistant")
`;
const RETURN_IN_ASSISTANT_PROCESS = "\n    if (isAssistantProcess) return";

function insertAfter(contents, anchor, insertion) {
  const index = contents.indexOf(anchor);
  if (index === -1) {
    throw new Error(
      `withAndroidAssistant: could not find "${anchor}" in MainApplication — the Expo template changed; update the plugin anchors.`,
    );
  }
  const end = index + anchor.length;
  if (contents.startsWith(insertion, end)) return contents;
  return contents.slice(0, end) + insertion + contents.slice(end);
}

module.exports = function withAndroidAssistant(config) {
  config = withAndroidManifest(config, (nextConfig) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(nextConfig.modResults);
    const aliases = (application["activity-alias"] ??= []);
    if (!aliases.some((alias) => alias.$["android:name"] === GESTURE_ALIAS)) {
      aliases.push({
        $: {
          "android:name": GESTURE_ALIAS,
          "android:exported": "false",
          "android:targetActivity": ".MainActivity",
        },
      });
    }
    return nextConfig;
  });
  return withMainApplication(config, (nextConfig) => {
    if (nextConfig.modResults.language !== "kt") {
      throw new Error("withAndroidAssistant: MainApplication must be Kotlin.");
    }
    let contents = nextConfig.modResults.contents;
    if (!contents.includes("import android.os.Build\n")) {
      contents = insertAfter(
        contents,
        "import android.app.Application",
        "\nimport android.os.Build",
      );
    }
    contents = insertAfter(
      contents,
      "class MainApplication : Application(), ReactApplication {\n",
      ASSISTANT_PROCESS,
    );
    contents = insertAfter(contents, "super.onCreate()", RETURN_IN_ASSISTANT_PROCESS);
    contents = insertAfter(
      contents,
      "super.onConfigurationChanged(newConfig)",
      RETURN_IN_ASSISTANT_PROCESS,
    );
    nextConfig.modResults.contents = contents;
    return nextConfig;
  });
};
