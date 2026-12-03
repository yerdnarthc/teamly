import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { PaginatedResponse } from "@/types/pagination";

export interface SubjectOption {
  id: number;
  name: string;
  color: string;
}

export interface AssignmentListItem {
  id: number;
  title: string;
  due_at: string | null;
  source: "TEAMS" | "MANUAL";
  status: { id: number; code: string; label: string };
  priority: { id: number; code: string; rank: number };
  subject: SubjectOption | null;
  subtask_count: number;
  completed_subtask_count: number;
  created_at: string;
  updated_at: string;
}

export interface Subtask {
  id: number;
  title: string;
  is_done: boolean;
  sort_order: number;
}

export interface Attachment {
  id: number;
  label: string;
  url_or_drive_id: string;
  kind: string;
  added_by: "TEAMS" | "USER";
}

export interface DeadlineHistoryItem {
  id: number;
  old_due: string | null;
  new_due: string | null;
  detected_at: string;
  source: string;
}

export type AnalysisStatus = "QUEUED" | "ANALYZING" | "COMPLETED" | "FAILED";

export interface AiSummaryBrief {
  id: number;
  summary: string;
  requirements: string[];
  deadlines: string[];
  suggested_subtasks: string[];
  model: string;
  status?: AnalysisStatus;
  error_message?: string;
  created_at: string;
}

export interface AssignmentDetail {
  id: number;
  title: string;
  instructions: string;
  due_at: string | null;
  source: "TEAMS" | "MANUAL";
  teams_id: string | null;
  teams_url: string;
  status: { id: number; code: string; label: string };
  priority: { id: number; code: string; rank: number };
  subject: SubjectOption | null;
  subtasks: Subtask[];
  attachments: Attachment[];
  deadline_history: DeadlineHistoryItem[];
  ai_summary: AiSummaryBrief | null;
  created_at: string;
  updated_at: string;
}

function toDetailPreview(item: AssignmentListItem): AssignmentDetail {
  return {
    id: item.id,
    title: item.title,
    instructions: "",
    due_at: item.due_at,
    source: item.source,
    teams_id: null,
    teams_url: "",
    status: item.status,
    priority: item.priority,
    subject: item.subject,
    subtasks: [],
    attachments: [],
    deadline_history: [],
    ai_summary: null,
    created_at: item.created_at,
    updated_at: item.updated_at,
  };
}

export function findCachedAssignmentPreview(
  qc: QueryClient,
  id: string | number
): AssignmentDetail | undefined {
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) return undefined;

  const upcoming = qc.getQueryData<AssignmentListItem[]>(queryKeys.assignments.upcoming);
  const upcomingMatch = upcoming?.find((item) => item.id === numericId);
  if (upcomingMatch) {
    return toDetailPreview(upcomingMatch);
  }

  const listEntries = qc.getQueriesData<
    InfiniteData<PaginatedResponse<AssignmentListItem>>
  >({ queryKey: queryKeys.assignments.all });

  for (const [key, data] of listEntries) {
    if (key.length === 2 && key[1] === "upcoming") continue;
    if (!data?.pages) continue;
    for (const page of data.pages) {
      const found = page.results?.find((item) => item.id === numericId);
      if (found) {
        return toDetailPreview(found);
      }
    }
  }

  return undefined;
}

export function prefetchAssignmentDetail(
  qc: QueryClient,
  id: number | string
): void {
  const key = queryKeys.assignments.detail(id);
  void qc.prefetchQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await apiClient.get<AssignmentDetail>(`/assignments/${id}/`);
      return res.data;
    },
    staleTime: 1000 * 30,
  });
}

function toListPatch(updated: Partial<AssignmentDetail>): Partial<AssignmentListItem> {
  const patch: Partial<AssignmentListItem> = {};
  if (updated.title !== undefined) patch.title = updated.title;
  if (updated.due_at !== undefined) patch.due_at = updated.due_at;
  if (updated.source !== undefined) patch.source = updated.source;
  if (updated.status !== undefined) patch.status = updated.status;
  if (updated.priority !== undefined) patch.priority = updated.priority;
  if (updated.subject !== undefined) patch.subject = updated.subject;
  if (updated.updated_at !== undefined) patch.updated_at = updated.updated_at;
  if (Array.isArray(updated.subtasks)) {
    patch.subtask_count = updated.subtasks.length;
    patch.completed_subtask_count = updated.subtasks.filter((s) => s.is_done).length;
  }
  return patch;
}

export function reconcileAssignmentMutation(
  qc: QueryClient,
  updated: Partial<AssignmentDetail> & { id: number }
): void {
  if (updated?.id) {
    qc.setQueryData<AssignmentDetail>(
      queryKeys.assignments.detail(updated.id),
      (prev) => {
        if (!prev) {
          return updated.status && updated.priority
            ? (updated as AssignmentDetail)
            : undefined;
        }
        return { ...prev, ...updated };
      }
    );

    const listPatch = toListPatch(updated);
    if (Object.keys(listPatch).length > 0) {
      qc.setQueriesData<InfiniteData<PaginatedResponse<AssignmentListItem>>>(
        { queryKey: queryKeys.assignments.all },
        (old) => {
          if (!old?.pages) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              results: page.results.map((item) =>
                item.id === updated.id ? { ...item, ...listPatch } : item
              ),
            })),
          };
        }
      );

      qc.setQueryData<AssignmentListItem[]>(queryKeys.assignments.upcoming, (old) =>
        old?.map((item) =>
          item.id === updated.id ? { ...item, ...listPatch } : item
        )
      );
    }
  }

  qc.invalidateQueries({ queryKey: queryKeys.assignments.all });
  qc.invalidateQueries({ queryKey: queryKeys.workloadMetrics });
  qc.invalidateQueries({ queryKey: queryKeys.subjects });
  qc.invalidateQueries({ queryKey: queryKeys.aiWorkspace });
  qc.invalidateQueries({ queryKey: queryKeys.notificationHistory });
}

export function patchAssignmentSubtaskCounts(
  qc: QueryClient,
  assignmentId: number,
  totalCount: number,
  completedCount: number
): void {
  qc.setQueriesData<InfiniteData<PaginatedResponse<AssignmentListItem>>>(
    { queryKey: queryKeys.assignments.all },
    (old) => {
      if (!old?.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          results: page.results.map((item) =>
            item.id === assignmentId
              ? {
                  ...item,
                  subtask_count: totalCount,
                  completed_subtask_count: completedCount,
                }
              : item
          ),
        })),
      };
    }
  );

  qc.setQueryData<AssignmentListItem[]>(queryKeys.assignments.upcoming, (old) =>
    old?.map((item) =>
      item.id === assignmentId
        ? {
            ...item,
            subtask_count: totalCount,
            completed_subtask_count: completedCount,
          }
        : item
    )
  );
}

export function optimisticallyRemoveAssignment(
  qc: QueryClient,
  assignmentId: number
): () => void {
  void qc.cancelQueries({ queryKey: queryKeys.assignments.all });
  const prevLists = qc.getQueriesData<
    InfiniteData<PaginatedResponse<AssignmentListItem>>
  >({ queryKey: queryKeys.assignments.all });
  const prevUpcoming = qc.getQueryData<AssignmentListItem[]>(
    queryKeys.assignments.upcoming
  );
  const prevDetail = qc.getQueryData<AssignmentDetail>(
    queryKeys.assignments.detail(assignmentId)
  );

  qc.setQueriesData<InfiniteData<PaginatedResponse<AssignmentListItem>>>(
    { queryKey: queryKeys.assignments.all },
    (old) => {
      if (!old?.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          count: Math.max(0, page.count - (page.results.some((i) => i.id === assignmentId) ? 1 : 0)),
          results: page.results.filter((item) => item.id !== assignmentId),
        })),
      };
    }
  );

  qc.setQueryData<AssignmentListItem[]>(queryKeys.assignments.upcoming, (old) =>
    old?.filter((item) => item.id !== assignmentId)
  );

  qc.removeQueries({ queryKey: queryKeys.assignments.detail(assignmentId) });

  return () => {
    for (const [key, data] of prevLists) {
      qc.setQueryData(key, data);
    }
    if (prevUpcoming !== undefined) {
      qc.setQueryData(queryKeys.assignments.upcoming, prevUpcoming);
    }
    if (prevDetail !== undefined) {
      qc.setQueryData(queryKeys.assignments.detail(assignmentId), prevDetail);
    }
  };
}

export function invalidateAfterSync(qc: QueryClient): void {
  qc.invalidateQueries({ queryKey: queryKeys.assignments.all });
  qc.invalidateQueries({ queryKey: queryKeys.workloadMetrics });
  qc.invalidateQueries({ queryKey: queryKeys.subjects });
  qc.invalidateQueries({ queryKey: queryKeys.academicTerms });
  qc.invalidateQueries({ queryKey: queryKeys.aiWorkspace });
  qc.invalidateQueries({ queryKey: queryKeys.syncHistory });
  qc.invalidateQueries({ queryKey: queryKeys.notificationHistory });
}
