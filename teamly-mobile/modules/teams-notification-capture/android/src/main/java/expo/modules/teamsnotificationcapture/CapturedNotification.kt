package expo.modules.teamsnotificationcapture

import org.json.JSONObject

data class CapturedNotification(
  val id: String,
  val packageName: String,
  val title: String,
  val text: String,
  val subText: String?,
  val channelId: String?,
  val postedAt: Long,
  val capturedAt: Long
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("id", id)
    put("packageName", packageName)
    put("title", title)
    put("text", text)
    put("subText", subText ?: JSONObject.NULL)
    put("channelId", channelId ?: JSONObject.NULL)
    put("postedAt", postedAt)
    put("capturedAt", capturedAt)
  }

  fun toMap(): Map<String, Any?> = mapOf(
    "id" to id,
    "packageName" to packageName,
    "title" to title,
    "text" to text,
    "subText" to subText,
    "channelId" to channelId,
    "postedAt" to postedAt,
    "capturedAt" to capturedAt
  )

  companion object {
    fun fromJson(obj: JSONObject): CapturedNotification? {
      val id = obj.optString("id", "")
      val packageName = obj.optString("packageName", "")
      if (id.isBlank() || packageName.isBlank()) return null

      return CapturedNotification(
        id = id,
        packageName = packageName,
        title = obj.optString("title", ""),
        text = obj.optString("text", ""),
        subText = obj.optString("subText", "").takeIf { !obj.isNull("subText") && it.isNotBlank() },
        channelId = obj.optString("channelId", "").takeIf { !obj.isNull("channelId") && it.isNotBlank() },
        postedAt = obj.optLong("postedAt", 0L),
        capturedAt = obj.optLong("capturedAt", 0L)
      )
    }
  }
}
