package expo.modules.teamsnotificationcapture

import android.content.Context
import org.json.JSONArray

object NotificationQueueCodec {
  const val MAX_QUEUE_SIZE = 50

  fun parse(rawJson: String?): List<CapturedNotification> {
    if (rawJson.isNullOrBlank()) return emptyList()
    return try {
      val array = JSONArray(rawJson)
      buildList {
        for (i in 0 until array.length()) {
          val obj = array.optJSONObject(i) ?: continue
          CapturedNotification.fromJson(obj)?.let { add(it) }
        }
      }
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun append(
    existingJson: String?,
    item: CapturedNotification,
    maxSize: Int = MAX_QUEUE_SIZE
  ): String {
    val current = parse(existingJson).toMutableList()
    current.add(item)
    val bounded = if (current.size > maxSize) {
      current.subList(current.size - maxSize, current.size)
    } else {
      current
    }

    val array = JSONArray()
    bounded.forEach { array.put(it.toJson()) }
    return array.toString()
  }
}

class NotificationQueueStore(context: Context) {
  private val prefs = context.applicationContext.getSharedPreferences(
    PREFS_NAME,
    Context.MODE_PRIVATE
  )

  fun isCaptureEnabled(): Boolean = synchronized(LOCK) {
    prefs.getBoolean(KEY_CAPTURE_ENABLED, false)
  }

  fun setCaptureEnabled(enabled: Boolean) = synchronized(LOCK) {
    prefs.edit().putBoolean(KEY_CAPTURE_ENABLED, enabled).apply()
  }

  fun enqueue(item: CapturedNotification) = synchronized(LOCK) {
    val updated = NotificationQueueCodec.append(
      prefs.getString(KEY_PENDING_QUEUE, null),
      item
    )
    prefs.edit().putString(KEY_PENDING_QUEUE, updated).apply()
  }

  fun drainAll(): List<CapturedNotification> = synchronized(LOCK) {
    val items = NotificationQueueCodec.parse(prefs.getString(KEY_PENDING_QUEUE, null))
    if (items.isNotEmpty() || prefs.contains(KEY_PENDING_QUEUE)) {
      prefs.edit().remove(KEY_PENDING_QUEUE).apply()
    }
    items
  }

  companion object {
    private val LOCK = Any()
    private const val PREFS_NAME = "teamly_notification_capture"
    private const val KEY_CAPTURE_ENABLED = "capture_enabled"
    private const val KEY_PENDING_QUEUE = "pending_notifications"
  }
}
