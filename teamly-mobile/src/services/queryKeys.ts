export interface AssignmentListKeyParams {
  search: string;
  statusCode: string | null;
  priorityCode: string | null;
  subjectId: number | null;
  sortBy: string;
}

export const queryKeys = {
  assignments: {
    all: ["assignments"] as const,
    list: ({
      search,
      statusCode,
      priorityCode,
      subjectId,
      sortBy,
    }: AssignmentListKeyParams) =>
      ["assignments", search, statusCode, priorityCode, subjectId, sortBy] as const,
    upcoming: ["assignments", "upcoming"] as const,
    detail: (id: string | number) => ["assignment", String(id)] as const,
  },
  workloadMetrics: ["workload-metrics"] as const,
  subjects: ["subjects"] as const,
  academicTerms: ["academic-terms"] as const,
  aiWorkspace: ["ai-workspace"] as const,
  userProfile: ["user-profile"] as const,
  notificationPreferences: ["notification-preferences"] as const,
  notificationHistory: ["notification-history"] as const,
  syncHistory: ["sync-history"] as const,
} as const;
