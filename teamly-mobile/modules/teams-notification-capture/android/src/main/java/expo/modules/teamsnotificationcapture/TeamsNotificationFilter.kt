package expo.modules.teamsnotificationcapture

object TeamsNotificationFilter {
  const val TEAMS_PACKAGE_NAME = "com.microsoft.teams"
  const val DEBUG_SHELL_PACKAGE_NAME = "com.android.shell"

  fun isAllowedPackage(
    packageName: String?,
    allowDebugShellPackage: Boolean = false
  ): Boolean {
    if (packageName == TEAMS_PACKAGE_NAME) return true
    return allowDebugShellPackage && packageName == DEBUG_SHELL_PACKAGE_NAME
  }

  private val BLOCKED_CATEGORIES = setOf(
    "call",
    "voicemail",
    "alarm",
    "transport",
    "progress"
  )

  private val BLOCKED_CHANNEL_TOKENS = listOf(
    "call",
    "chat",
    "1on1",
    "one_on_one",
    "direct_message",
    "mention",
    "reaction",
    "like",
    "meeting",
    "voicemail"
  )

  private val BLOCKED_PHRASES = listOf(
    "incoming call",
    "missed call",
    "ongoing call",
    "video call",
    "audio call",
    "started a meeting",
    "meeting started",
    "reacted to your message",
    "liked your message",
    "replied to your message",
    "sent you a message",
    "mentioned you"
  )

  private val ASSIGNMENT_HEADER_REGEX = Regex("""\bassignments?\b""")

  private val ASSIGNMENT_BODY_REGEX = Regex(
    """\b(new assignment|updated assignment|assignment\s+(posted|assigned|updated|changed|due|reminder)|due date\s+(updated|changed))\b"""
  )

  fun isTeamsAssignmentNotification(
    packageName: String?,
    title: String?,
    text: String?,
    bigText: String? = null,
    subText: String? = null,
    channelId: String? = null,
    category: String? = null,
    isOngoing: Boolean = false,
    isGroupSummary: Boolean = false,
    allowDebugShellPackage: Boolean = false
  ): Boolean {
    if (!isAllowedPackage(packageName, allowDebugShellPackage)) return false
    if (isOngoing || isGroupSummary) return false

    val normalizedCategory = category?.trim()?.lowercase()
    if (normalizedCategory != null && normalizedCategory in BLOCKED_CATEGORIES) {
      return false
    }

    val normalizedChannel = channelId?.trim()?.lowercase()
    if (normalizedChannel != null && BLOCKED_CHANNEL_TOKENS.any { normalizedChannel.contains(it) }) {
      return false
    }

    val normalizedTitle = title?.trim()?.lowercase().orEmpty()
    val normalizedText = text?.trim()?.lowercase().orEmpty()
    val normalizedBigText = bigText?.trim()?.lowercase().orEmpty()
    val normalizedSubText = subText?.trim()?.lowercase().orEmpty()

    if (normalizedTitle.isBlank() &&
      normalizedText.isBlank() &&
      normalizedBigText.isBlank() &&
      normalizedSubText.isBlank()
    ) {
      return false
    }

    val combined = listOf(normalizedTitle, normalizedText, normalizedBigText, normalizedSubText)
      .filter { it.isNotBlank() }
      .joinToString(" ")

    if (BLOCKED_PHRASES.any { combined.contains(it) }) {
      return false
    }

    if (normalizedChannel != null && normalizedChannel.contains("assignment")) {
      return true
    }

    if (ASSIGNMENT_HEADER_REGEX.containsMatchIn(normalizedTitle) ||
      ASSIGNMENT_HEADER_REGEX.containsMatchIn(normalizedSubText)
    ) {
      return true
    }

    val body = listOf(normalizedText, normalizedBigText)
      .filter { it.isNotBlank() }
      .joinToString(" ")

    return ASSIGNMENT_BODY_REGEX.containsMatchIn(body)
  }
}
