const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const SERVICE_NAME =
  "expo.modules.teamsnotificationcapture.TeamsNotificationListenerService";
const NOTIFICATION_LISTENER_ACTION =
  "android.service.notification.NotificationListenerService";
const BIND_PERMISSION =
  "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE";

function withTeamsNotificationCapture(config) {
  return withAndroidManifest(config, (modConfig) => {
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

module.exports = withTeamsNotificationCapture;
