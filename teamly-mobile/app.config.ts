import type { ConfigContext, ExpoConfig } from "expo/config";

type AppVariant = "development" | "preview" | "production";

const variant = (process.env.APP_VARIANT as AppVariant) || "development";
const isProduction = variant === "production";
const isPreview = variant === "preview";

const appName = isProduction
  ? "Teamly"
  : isPreview
    ? "Teamly (Preview)"
    : "Teamly (Dev)";

const appId = isProduction
  ? "com.yerdnarthc.teamly"
  : isPreview
    ? "com.yerdnarthc.teamly.preview"
    : "com.yerdnarthc.teamly.dev";

const scheme = isProduction
  ? "teamly"
  : isPreview
    ? "teamly-preview"
    : "teamly-dev";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: appName,
  slug: "teamly-mobile",
  owner: "yerdnarthc",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#0f172a",
  scheme,
  ios: {
    supportsTablet: true,
    backgroundColor: "#0f172a",
    bundleIdentifier: appId,
  },
  android: {
    package: appId,
    backgroundColor: "#0f172a",
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: "./assets/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "@react-native-community/datetimepicker",
  ],
  runtimeVersion: {
    policy: "appVersion",
  },
  updates: {
    url: "https://u.expo.dev/8523e276-a740-4eac-ae5d-049290adaa97",
  },
  extra: {
    ...config.extra,
    eas: {
      projectId: "8523e276-a740-4eac-ae5d-049290adaa97",
    },
  },
});
