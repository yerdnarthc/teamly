package expo.modules.teamsnotificationcapture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureNotificationFormatterTest {
  private fun sample(
    title: String = "CS 301 - Data Structures",
    text: String = "New assignment: Lab 4: Binary Trees. Due Nov 20 at 11:59 PM"
  ) = CapturedNotification(
    id = "key-1:1700000000000",
    packageName = TeamsNotificationFilter.TEAMS_PACKAGE_NAME,
    title = title,
    text = text,
    subText = "Assignments",
    channelId = "edu_assignments",
    postedAt = 1700000000000L,
    capturedAt = 1700000000500L
  )

  @Test
  fun formatsNewAssignmentAsCreatedAlert() {
    val content = CaptureNotificationFormatter.format(sample())
    assertEquals(CaptureAlertKind.CREATED, content.kind)
    assertEquals("Assignment Captured", content.title)
    assertEquals(
      "CS 301 - Data Structures: New assignment: Lab 4: Binary Trees. Due Nov 20 at 11:59 PM",
      content.body
    )
    assertTrue(content.notificationId > 0)
  }

  @Test
  fun classifiesDeadlineShiftPhrasesAsDeadlineShifted() {
    val content = CaptureNotificationFormatter.format(
      sample(text = "Lab 4: Binary Trees due date changed to Nov 25 at 5:00 PM")
    )
    assertEquals(CaptureAlertKind.DEADLINE_SHIFTED, content.kind)
    assertEquals("Deadline Shifted", content.title)
    assertTrue(content.body.contains("due date changed to Nov 25"))
  }

  @Test
  fun truncatesLongBodyAndKeepsDeterministicPositiveNotificationId() {
    val longText = "New assignment: " + "A".repeat(300)
    val itemA = sample(text = longText)
    val itemB = sample(text = longText).copy(id = "different-key:999")

    val formattedA = CaptureNotificationFormatter.format(itemA)
    val formattedB = CaptureNotificationFormatter.format(itemB)

    assertEquals(240, formattedA.body.length)
    assertTrue(formattedA.body.endsWith("…"))
    assertEquals(formattedA.notificationId, formattedB.notificationId)
    assertTrue(formattedA.notificationId > 0)
  }
}
