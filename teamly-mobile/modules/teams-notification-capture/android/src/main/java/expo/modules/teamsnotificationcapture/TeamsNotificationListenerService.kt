package expo.modules.teamsnotificationcapture

import android.app.Notification
import android.content.pm.ApplicationInfo
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class TeamsNotificationListenerService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    if (sbn.packageName == applicationContext.packageName) return
    val allowDebugShell = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    if (!TeamsNotificationFilter.isAllowedPackage(sbn.packageName, allowDebugShell)) return

    val store = NotificationQueueStore(applicationContext)
    if (!store.isCaptureEnabled()) return

    val notification = sbn.notification ?: return
    val extras = notification.extras
    val flags = notification.flags
    val isOngoing = (flags and Notification.FLAG_ONGOING_EVENT) != 0
    val isGroupSummary = (flags and Notification.FLAG_GROUP_SUMMARY) != 0

    val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim()
    val text = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim()
    val bigText = extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim()
    val subText = extras?.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim()
    val channelId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      notification.channelId
    } else {
      null
    }
    val category = notification.category

    val allowed = TeamsNotificationFilter.isTeamsAssignmentNotification(
      packageName = sbn.packageName,
      title = title,
      text = text,
      bigText = bigText,
      subText = subText,
      channelId = channelId,
      category = category,
      isOngoing = isOngoing,
      isGroupSummary = isGroupSummary,
      allowDebugShellPackage = allowDebugShell
    )
    if (!allowed) return

    val normalizedPackageName =
      if (allowDebugShell && sbn.packageName == TeamsNotificationFilter.DEBUG_SHELL_PACKAGE_NAME) {
        TeamsNotificationFilter.TEAMS_PACKAGE_NAME
      } else {
        sbn.packageName
      }

    val captured = CapturedNotification(
      id = "${sbn.key}:${sbn.postTime}",
      packageName = normalizedPackageName,
      title = title.orEmpty(),
      text = bigText?.takeIf { it.isNotBlank() } ?: text.orEmpty(),
      subText = subText?.takeIf { it.isNotBlank() },
      channelId = channelId?.takeIf { it.isNotBlank() },
      postedAt = sbn.postTime,
      capturedAt = System.currentTimeMillis()
    )

    val wasAdded = store.enqueue(captured)
    val foregroundListener = onNotificationCaptured
    if (wasAdded && isAppInForeground && foregroundListener != null) {
      foregroundListener.invoke(captured)
    } else if (wasAdded) {
      CaptureNotificationPoster.postIfPermitted(applicationContext, captured)
    }
  }

  companion object {
    @Volatile
    var isAppInForeground: Boolean = false

    @Volatile
    var onNotificationCaptured: ((CapturedNotification) -> Unit)? = null
  }
}
