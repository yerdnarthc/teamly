import type { ConfigContext } from "expo/config";

import getAppConfig from "../app.config";

const baseContext: ConfigContext = {
  projectRoot: "/repo/teamly-mobile",
  staticConfigPath: null,
  packageJsonPath: null,
  config: {},
};

describe("app.config", () => {
  let originalVariant: string | undefined;

  beforeEach(() => {
    originalVariant = process.env.APP_VARIANT;
  });

  afterEach(() => {
    if (originalVariant === undefined) {
      delete process.env.APP_VARIANT;
    } else {
      process.env.APP_VARIANT = originalVariant;
    }
  });

  it("defaults to development when APP_VARIANT is unset", () => {
    delete process.env.APP_VARIANT;

    const config = getAppConfig(baseContext);

    expect(config.name).toBe("Teamly (Dev)");
    expect(config.scheme).toBe("teamly-dev");
    expect(config.android?.package).toBe("com.yerdnarthc.teamly.dev");
    expect(config.ios?.bundleIdentifier).toBe("com.yerdnarthc.teamly.dev");
  });

  it("defaults to development when APP_VARIANT is empty", () => {
    process.env.APP_VARIANT = "";

    const config = getAppConfig(baseContext);

    expect(config.name).toBe("Teamly (Dev)");
    expect(config.scheme).toBe("teamly-dev");
    expect(config.android?.package).toBe("com.yerdnarthc.teamly.dev");
    expect(config.ios?.bundleIdentifier).toBe("com.yerdnarthc.teamly.dev");
  });

  it("resolves explicit development variant metadata", () => {
    process.env.APP_VARIANT = "development";

    const config = getAppConfig(baseContext);

    expect(config.name).toBe("Teamly (Dev)");
    expect(config.scheme).toBe("teamly-dev");
    expect(config.android?.package).toBe("com.yerdnarthc.teamly.dev");
    expect(config.ios?.bundleIdentifier).toBe("com.yerdnarthc.teamly.dev");
  });

  it("resolves preview variant metadata", () => {
    process.env.APP_VARIANT = "preview";

    const config = getAppConfig(baseContext);

    expect(config.name).toBe("Teamly (Preview)");
    expect(config.scheme).toBe("teamly-preview");
    expect(config.android?.package).toBe("com.yerdnarthc.teamly.preview");
    expect(config.ios?.bundleIdentifier).toBe("com.yerdnarthc.teamly.preview");
  });

  it("resolves production variant metadata", () => {
    process.env.APP_VARIANT = "production";

    const config = getAppConfig(baseContext);

    expect(config.name).toBe("Teamly");
    expect(config.scheme).toBe("teamly");
    expect(config.android?.package).toBe("com.yerdnarthc.teamly");
    expect(config.ios?.bundleIdentifier).toBe("com.yerdnarthc.teamly");
  });

  it("preserves plugins, updates, runtimeVersion, and merged config.extra", () => {
    process.env.APP_VARIANT = "preview";

    const config = getAppConfig({
      ...baseContext,
      config: {
        extra: {
          customFlag: true,
        },
      },
    });

    expect(config.plugins).toEqual([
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
    ]);
    expect(config.runtimeVersion).toEqual({ policy: "appVersion" });
    expect(config.updates).toEqual({
      url: "https://u.expo.dev/8523e276-a740-4eac-ae5d-049290adaa97",
    });
    expect(config.extra).toEqual({
      customFlag: true,
      eas: {
        projectId: "8523e276-a740-4eac-ae5d-049290adaa97",
      },
    });
  });

  it("throws a descriptive error for an unrecognized APP_VARIANT typo", () => {
    process.env.APP_VARIANT = "prevew";

    expect(() => getAppConfig(baseContext)).toThrow(
      /Invalid APP_VARIANT "prevew".*development.*preview.*production/
    );
  });

  it("throws an error when APP_VARIANT is whitespace-only", () => {
    process.env.APP_VARIANT = "   ";

    expect(() => getAppConfig(baseContext)).toThrow(/Invalid APP_VARIANT "   "/);
  });

  it("throws an error when APP_VARIANT matches an Object.prototype key", () => {
    process.env.APP_VARIANT = "toString";

    expect(() => getAppConfig(baseContext)).toThrow(
      /Invalid APP_VARIANT "toString"/
    );
  });
});
