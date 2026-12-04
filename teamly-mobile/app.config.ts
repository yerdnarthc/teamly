import type { ConfigContext, ExpoConfig } from "expo/config";

type AppVariant = "development" | "preview" | "production";

interface VariantMetadata {
  name: string;
  appId: string;
  scheme: string;
}

const VARIANT_CONFIG: Record<AppVariant, VariantMetadata> = {
  development: {
    name: "Teamly (Dev)",
    appId: "com.yerdnarthc.teamly.dev",
    scheme: "teamly-dev",
  },
  preview: {
    name: "Teamly (Preview)",
    appId: "com.yerdnarthc.teamly.preview",
    scheme: "teamly-preview",
  },
  production: {
    name: "Teamly",
    appId: "com.yerdnarthc.teamly",
    scheme: "teamly",
  },
};

function resolveVariant(rawVariant: string | undefined): VariantMetadata {
  const variant = rawVariant || "development";

  if (!Object.prototype.hasOwnProperty.call(VARIANT_CONFIG, variant)) {
    const validVariants = Object.keys(VARIANT_CONFIG).join(", ");
    throw new Error(
      `Invalid APP_VARIANT "${variant}". Expected one of: ${validVariants}.`
    );
  }

  return VARIANT_CONFIG[variant as AppVariant];
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const { name, appId, scheme } = resolveVariant(process.env.APP_VARIANT);

  return {
    ...config,
    name,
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
        backgroundColor: "#FFFFFF",
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      predictiveBackGestureEnabled: false,
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
    },
    web: {
      favicon: "./assets/favicon.png",
    },
    plugins: [
      "expo-router",
      [
        "expo-splash-screen",
        {
          image: "./assets/splash-icon.png",
          imageWidth: 200,
          resizeMode: "contain",
          backgroundColor: "#0f172a",
        },
      ],
      "expo-secure-store",
      "expo-web-browser",
      [
        "expo-notifications",
        {
          icon: "./assets/notification-icon.png",
          color: "#2563EB",
        },
      ],
      "@react-native-community/datetimepicker",
      "./modules/teams-notification-capture/app.plugin.js",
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
  };
};
