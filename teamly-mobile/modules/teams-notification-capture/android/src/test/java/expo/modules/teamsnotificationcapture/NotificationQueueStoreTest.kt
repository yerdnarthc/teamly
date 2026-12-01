package expo.modules.teamsnotificationcapture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationQueueStoreTest {
  private fun sample(index: Int) = CapturedNotification(
    id = "key-$index:${1000L + index}",
    packageName = TeamsNotificationFilter.TEAMS_PACKAGE_NAME,
    title = "Assignments",
    text = "Assignment $index posted",
    subText = "CS 101",
    channelId = "edu_assignments",
    postedAt = 1000L + index,
    capturedAt = 2000L + index
  )

  @Test
  fun roundTripsFifoOrder() {
    var raw: String? = null
    raw = NotificationQueueCodec.append(raw, sample(1))
    raw = NotificationQueueCodec.append(raw, sample(2))

    val parsed = NotificationQueueCodec.parse(raw)
    assertEquals(2, parsed.size)
    assertEquals("key-1:1001", parsed[0].id)
    assertEquals("key-2:1002", parsed[1].id)
    assertEquals("CS 101", parsed[0].subText)
    assertEquals("edu_assignments", parsed[0].channelId)
  }

  @Test
  fun evictsOldestEntriesWhenExceedingMaxSize() {
    var raw: String? = null
    for (i in 1..55) {
      raw = NotificationQueueCodec.append(raw, sample(i), maxSize = 50)
    }

    val parsed = NotificationQueueCodec.parse(raw)
    assertEquals(50, parsed.size)
    assertEquals("key-6:1006", parsed.first().id)
    assertEquals("key-55:1055", parsed.last().id)
  }

  @Test
  fun handlesMalformedJsonGracefully() {
    assertTrue(NotificationQueueCodec.parse("not-valid-json").isEmpty())
    assertTrue(NotificationQueueCodec.parse(null).isEmpty())
  }
}
