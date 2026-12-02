package expo.modules.teamsnotificationcapture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

  @Test
  fun appendIfNewDeduplicatesByIdAndNormalizedContent() {
    val first = sample(1)
    val (json1, added1) = NotificationQueueCodec.appendIfNew(null, first)
    assertTrue(added1)

    val sameId = first.copy(text = "Different text")
    val (json2, added2) = NotificationQueueCodec.appendIfNew(json1, sameId)
    assertFalse(added2)
    assertEquals(1, NotificationQueueCodec.parse(json2).size)

    val sameContent = first.copy(
      id = "key-999:9999",
      title = "  assignments ",
      text = "ASSIGNMENT 1 POSTED"
    )
    val (json3, added3) = NotificationQueueCodec.appendIfNew(json2, sameContent)
    assertFalse(added3)
    assertEquals(1, NotificationQueueCodec.parse(json3).size)

    val distinct = sample(2)
    val (json4, added4) = NotificationQueueCodec.appendIfNew(json3, distinct)
    assertTrue(added4)
    assertEquals(2, NotificationQueueCodec.parse(json4).size)
  }
}
