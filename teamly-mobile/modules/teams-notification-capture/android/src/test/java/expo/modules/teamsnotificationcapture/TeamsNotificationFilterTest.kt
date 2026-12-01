package expo.modules.teamsnotificationcapture

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TeamsNotificationFilterTest {
  @Test
  fun acceptsTeamsAssignmentChannelNotification() {
    assertTrue(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "CS 301 - Data Structures",
        text = "Lab 4: Binary Trees is due tomorrow at 11:59 PM",
        channelId = "edu_assignments"
      )
    )
  }

  @Test
  fun acceptsAssignmentsTitleNotification() {
    assertTrue(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "Assignments",
        text = "CS 101: Problem Set 3 posted"
      )
    )
  }

  @Test
  fun acceptsNewAssignmentAndUpdatedDueDatePatterns() {
    assertTrue(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "IT 302",
        text = "New assignment: Final Project Proposal"
      )
    )
    assertTrue(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "IT 302",
        text = "Database Normalization due date changed to Nov 5"
      )
    )
  }

  @Test
  fun rejectsNonTeamsPackagesEvenWithAssignmentText() {
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.whatsapp",
        title = "Assignments",
        text = "New assignment posted in CS 301",
        channelId = "edu_assignments"
      )
    )
  }

  @Test
  fun rejectsPrivateChatsEvenWhenMentioningAssignmentWord() {
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "Juan Dela Cruz",
        text = "Hey did you finish the assignment?",
        channelId = "chat_1on1"
      )
    )
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "Maria Santos",
        text = "Can you send me the assignment notes?"
      )
    )
  }

  @Test
  fun rejectsCallsMeetingsReactionsMentionsAndOngoingSummaries() {
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "Prof. Reyes",
        text = "Incoming call",
        category = "call"
      )
    )
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "CS 301",
        text = "Prof. Reyes started a meeting",
        channelId = "meetings"
      )
    )
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "Assignments",
        text = "Juan reacted to your message"
      )
    )
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "Assignments",
        text = "New assignment posted",
        isOngoing = true
      )
    )
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "Assignments",
        text = "2 new notifications",
        isGroupSummary = true
      )
    )
    assertFalse(
      TeamsNotificationFilter.isTeamsAssignmentNotification(
        packageName = "com.microsoft.teams",
        title = "   ",
        text = ""
      )
    )
  }
}
