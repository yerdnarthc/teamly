const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const SERVICE_NAME =
  "expo.modules.teamsnotificationcapture.TeamsNotificationListenerService";
const NOTIFICATION_LISTENER_ACTION =
  "android.service.notification.NotificationListenerService";
const BIND_PERMISSION =
  "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE";
const POST_NOTIFICATIONS_PERMISSION =
  "android.permission.POST_NOTIFICATIONS";

function withTeamsNotificationCapture(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    const existingPermissions = Array.isArray(manifest["uses-permission"])
      ? manifest["uses-permission"]
      : [];
    const hasPostNotifications = existingPermissions.some(
      (entry) => entry?.$?.["android:name"] === POST_NOTIFICATIONS_PERMISSION
    );
    if (!hasPostNotifications) {
      manifest["uses-permission"] = [
        ...existingPermissions,
        { $: { "android:name": POST_NOTIFICATIONS_PERMISSION } },
      ];
    }

    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(
      modConfig.modResults
    );

    const existingServices = Array.isArray(mainApplication.service)
      ? mainApplication.service
      : [];

    const filteredServices = existingServices.filter(
      (service) => service?.$?.["android:name"] !== SERVICE_NAME
    );

    filteredServices.push({
      $: {
        "android:name": SERVICE_NAME,
        "android:exported": "true",
        "android:permission": BIND_PERMISSION,
      },
      "intent-filter": [
        {
          action: [
            {
              $: {
                "android:name": NOTIFICATION_LISTENER_ACTION,
              },
            },
          ],
        },
      ],
    });

    mainApplication.service = filteredServices;
    return modConfig;
  });
}

withTeamsNotificationCapture.SERVICE_NAME = SERVICE_NAME;
withTeamsNotificationCapture.NOTIFICATION_LISTENER_ACTION =
  NOTIFICATION_LISTENER_ACTION;
withTeamsNotificationCapture.BIND_PERMISSION = BIND_PERMISSION;
withTeamsNotificationCapture.POST_NOTIFICATIONS_PERMISSION =
  POST_NOTIFICATIONS_PERMISSION;

module.exports = withTeamsNotificationCapture;
