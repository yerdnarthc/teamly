import { QueryClient } from "@tanstack/react-query";
import {
  findCachedAssignmentPreview,
  optimisticallyRemoveAssignment,
  patchAssignmentSubtaskCounts,
  reconcileAssignmentMutation,
  type AssignmentListItem,
} from "../assignmentCache";
import { queryKeys } from "../queryKeys";

function makeListItem(id: number): AssignmentListItem {
  return {
    id,
    title: `Assignment ${id}`,
    due_at: "2026-12-10T10:00:00Z",
    source: "MANUAL",
    status: { id: 1, code: "NOT_STARTED", label: "Not Started" },
    priority: { id: 2, code: "MEDIUM", rank: 2 },
    subject: { id: 3, name: "CS 101", color: "#2563eb" },
    subtask_count: 2,
    completed_subtask_count: 1,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  };
}

describe("assignmentCache", () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it("builds a detail preview from cached feed or upcoming lists", () => {
    qc.setQueryData(queryKeys.assignments.upcoming, [makeListItem(42)]);
    const preview = findCachedAssignmentPreview(qc, "42");
    expect(preview).toMatchObject({
      id: 42,
      title: "Assignment 42",
      subject: { id: 3, name: "CS 101", color: "#2563eb" },
      subtasks: [],
      ai_summary: null,
    });
  });

  it("defensively merges partial mutation responses and updates subtask counts", () => {
    const listKey = queryKeys.assignments.list({
      search: "",
      statusCode: null,
      priorityCode: null,
      subjectId: null,
      sortBy: "due_asc",
    });
    qc.setQueryData(listKey, {
      pages: [{ count: 1, next: null, previous: null, results: [makeListItem(10)] }],
      pageParams: [1],
    });
    qc.setQueryData(queryKeys.assignments.detail(10), {
      ...makeListItem(10),
      instructions: "Original",
      teams_id: null,
      teams_url: "",
      subtasks: [],
      attachments: [],
      deadline_history: [],
      ai_summary: null,
    });

    reconcileAssignmentMutation(qc, { id: 10, title: "Updated Title" });
    expect(
      (qc.getQueryData(queryKeys.assignments.detail(10)) as { title: string; instructions: string }).title
    ).toBe("Updated Title");
    expect(
      (qc.getQueryData(queryKeys.assignments.detail(10)) as { instructions: string }).instructions
    ).toBe("Original");

    patchAssignmentSubtaskCounts(qc, 10, 5, 4);
    const updatedPage = (qc.getQueryData(listKey) as { pages: { results: AssignmentListItem[] }[] }).pages[0];
    expect(updatedPage.results[0].subtask_count).toBe(5);
    expect(updatedPage.results[0].completed_subtask_count).toBe(4);
  });

  it("optimistically removes assignment and rolls back cleanly", () => {
    qc.setQueryData(queryKeys.assignments.upcoming, [makeListItem(7), makeListItem(8)]);
    const rollback = optimisticallyRemoveAssignment(qc, 7);
    expect(
      (qc.getQueryData(queryKeys.assignments.upcoming) as AssignmentListItem[]).map((i) => i.id)
    ).toEqual([8]);

    rollback();
    expect(
      (qc.getQueryData(queryKeys.assignments.upcoming) as AssignmentListItem[]).map((i) => i.id)
    ).toEqual([7, 8]);
  });
});
