package expo.modules.teamsnotificationcapture

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TeamsNotificationCaptureModule : Module() {
  private val reactContext: Context?
    get() = appContext.reactContext

  override fun definition() = ModuleDefinition {
    Name("TeamsNotificationCapture")

    Events(EVENT_NOTIFICATION_CAPTURED)

    OnActivityEntersForeground {
      TeamsNotificationListenerService.isAppInForeground = true
    }

    OnActivityEntersBackground {
      TeamsNotificationListenerService.isAppInForeground = false
    }

    OnStartObserving(EVENT_NOTIFICATION_CAPTURED) {
      if (appContext.currentActivity != null) {
        TeamsNotificationListenerService.isAppInForeground = true
      }
      TeamsNotificationListenerService.onNotificationCaptured = { captured ->
        sendEvent(EVENT_NOTIFICATION_CAPTURED, captured.toMap())
      }
    }

    OnStopObserving(EVENT_NOTIFICATION_CAPTURED) {
      TeamsNotificationListenerService.onNotificationCaptured = null
    }

    OnDestroy {
      TeamsNotificationListenerService.isAppInForeground = false
      TeamsNotificationListenerService.onNotificationCaptured = null
    }

    Function("isSupported") {
      true
    }

    Function("isNotificationAccessGranted") {
      val context = reactContext ?: return@Function false
      isListenerEnabled(context)
    }

    AsyncFunction("openNotificationAccessSettings") {
      val context = reactContext ?: return@AsyncFunction false
      val listenerIntent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      try {
        context.startActivity(listenerIntent)
        true
      } catch (_: ActivityNotFoundException) {
        try {
          val fallbackIntent = Intent(Settings.ACTION_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          context.startActivity(fallbackIntent)
          true
        } catch (_: ActivityNotFoundException) {
          false
        }
      }
    }

    Function("isCaptureEnabled") {
      val context = reactContext ?: return@Function false
      NotificationQueueStore(context).isCaptureEnabled()
    }

    Function("setCaptureEnabled") { enabled: Boolean ->
      val context = reactContext ?: return@Function
      NotificationQueueStore(context).setCaptureEnabled(enabled)
    }

    AsyncFunction("drainPendingNotifications") {
      val context = reactContext ?: return@AsyncFunction emptyList<Map<String, Any?>>()
      NotificationQueueStore(context).drainAll().map { it.toMap() }
    }
  }

  private fun isListenerEnabled(context: Context): Boolean {
    val flat = Settings.Secure.getString(
      context.contentResolver,
      "enabled_notification_listeners"
    ) ?: return false
    val expected = ComponentName(context, TeamsNotificationListenerService::class.java)
    return flat.split(":").any { entry ->
      ComponentName.unflattenFromString(entry) == expected
    }
  }

  companion object {
    private const val EVENT_NOTIFICATION_CAPTURED = "onNotificationCaptured"
  }
}
