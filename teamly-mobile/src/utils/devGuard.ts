import Constants from "expo-constants";

const DEV_SCHEME = "teamly-dev";
const DEV_ANDROID_PACKAGE = "com.yerdnarthc.teamly.dev";

/**
 * Dual-variant guard ensuring developer-only UI and sandbox services are only
 * active in __DEV__ builds targeting the Teamly (Dev) variant.
 */
export function isTeamlyDevBuild(): boolean {
  if (typeof __DEV__ === "undefined" || __DEV__ !== true) {
    return false;
  }

  const envVariant = process.env.APP_VARIANT?.trim();
  if (envVariant && envVariant !== "development") {
    return false;
  }

  const scheme = Constants.expoConfig?.scheme;
  if (typeof scheme === "string" && scheme.length > 0 && scheme !== DEV_SCHEME) {
    return false;
  }

  const androidPkg = Constants.expoConfig?.android?.package;
  if (
    typeof androidPkg === "string" &&
    androidPkg.length > 0 &&
    androidPkg !== DEV_ANDROID_PACKAGE
  ) {
    return false;
  }

  return true;
}
