package expo.modules.teamsnotificationcapture

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

enum class CaptureAlertKind {
  CREATED,
  DEADLINE_SHIFTED
}

data class CaptureAlertContent(
  val kind: CaptureAlertKind,
  val title: String,
  val body: String,
  val notificationId: Int
)

object CaptureNotificationFormatter {
  private val DEADLINE_SHIFT_REGEX = Regex(
    """\b(due date\s+(updated|changed)|deadline\s+(updated|changed|moved|shifted|extended)|rescheduled|extended\s+to)\b""",
    RegexOption.IGNORE_CASE
  )

  private const val MAX_BODY_LENGTH = 240

  fun classify(item: CapturedNotification): CaptureAlertKind {
    return if (DEADLINE_SHIFT_REGEX.containsMatchIn(item.text)) {
      CaptureAlertKind.DEADLINE_SHIFTED
    } else {
      CaptureAlertKind.CREATED
    }
  }

  fun format(item: CapturedNotification): CaptureAlertContent {
    val kind = classify(item)
    val alertTitle = when (kind) {
      CaptureAlertKind.DEADLINE_SHIFTED -> "Deadline Shifted"
      CaptureAlertKind.CREATED -> "Assignment Captured"
    }
    val rawBody = listOf(item.title.trim(), item.text.trim())
      .filter { it.isNotBlank() }
      .joinToString(": ")
    val body = if (rawBody.length > MAX_BODY_LENGTH) {
      rawBody.take(MAX_BODY_LENGTH - 1) + "…"
    } else {
      rawBody
    }
    val notificationId =
      (NotificationQueueCodec.dedupKey(item).hashCode() and 0x7FFFFFFF).coerceAtLeast(1)

    return CaptureAlertContent(
      kind = kind,
      title = alertTitle,
      body = body,
      notificationId = notificationId
    )
  }
}

object CaptureNotificationPoster {
  const val CHANNEL_ID = "teamly_assignment_captures"
  const val CHANNEL_NAME = "Captured Teams Assignments"
  private const val CHANNEL_DESCRIPTION =
    "Heads-up alerts when Teamly captures a Microsoft Teams assignment or deadline shift."

  @Volatile
  private var channelCreated = false

  fun canPostNotifications(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      return true
    }
    return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
      PackageManager.PERMISSION_GRANTED
  }

  fun postIfPermitted(context: Context, item: CapturedNotification): Boolean {
    if (!canPostNotifications(context)) {
      return false
    }

    val manager =
      context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return false

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !channelCreated) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        CHANNEL_NAME,
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = CHANNEL_DESCRIPTION
      }
      manager.createNotificationChannel(channel)
      channelCreated = true
    }

    val content = CaptureNotificationFormatter.format(item)
    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    val pendingIntent = launchIntent?.let { intent ->
      PendingIntent.getActivity(
        context,
        content.notificationId,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH)
    }

    builder
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(content.title)
      .setContentText(content.body)
      .setStyle(Notification.BigTextStyle().bigText(content.body))
      .setAutoCancel(true)
      .setCategory(Notification.CATEGORY_REMINDER)

    if (pendingIntent != null) {
      builder.setContentIntent(pendingIntent)
    }

    return try {
      manager.notify(content.notificationId, builder.build())
      true
    } catch (_: SecurityException) {
      false
    }
  }
}
