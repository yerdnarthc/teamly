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

  fun dedupKey(item: CapturedNotification): String {
    val pkg = item.packageName.trim().lowercase()
    val title = item.title.trim().lowercase()
    val text = item.text.trim().lowercase()
    return "$pkg|$title|$text"
  }

  private fun serializeBounded(
    items: List<CapturedNotification>,
    maxSize: Int
  ): String {
    val bounded = if (items.size > maxSize) {
      items.subList(items.size - maxSize, items.size)
    } else {
      items
    }
    val array = JSONArray()
    bounded.forEach { array.put(it.toJson()) }
    return array.toString()
  }

  fun appendIfNew(
    existingJson: String?,
    item: CapturedNotification,
    maxSize: Int = MAX_QUEUE_SIZE
  ): Pair<String, Boolean> {
    val current = parse(existingJson).toMutableList()
    val candidateKey = dedupKey(item)
    val alreadyExists = current.any { existing ->
      existing.id == item.id || dedupKey(existing) == candidateKey
    }
    if (alreadyExists) {
      return (existingJson ?: "[]") to false
    }

    current.add(item)
    return serializeBounded(current, maxSize) to true
  }

  fun append(
    existingJson: String?,
    item: CapturedNotification,
    maxSize: Int = MAX_QUEUE_SIZE
  ): String {
    val current = parse(existingJson).toMutableList()
    current.add(item)
    return serializeBounded(current, maxSize)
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

  fun enqueue(item: CapturedNotification): Boolean = synchronized(LOCK) {
    val (updated, wasAdded) = NotificationQueueCodec.appendIfNew(
      prefs.getString(KEY_PENDING_QUEUE, null),
      item
    )
    if (wasAdded) {
      prefs.edit().putString(KEY_PENDING_QUEUE, updated).apply()
    }
    wasAdded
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
