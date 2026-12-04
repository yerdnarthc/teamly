import { apiClient } from "@/services/apiClient";
import { isGraphSandboxEnabled } from "@/utils/devGuard";

export type GraphSandboxAction =
  | "drop_assignment"
  | "shift_deadline"
  | "update_instructions"
  | "upgrade_notification"
  | "reset";

export interface GraphSandboxLastAction {
  action: GraphSandboxAction;
  summary: string;
  target_assignment_id: string | null;
  target_title: string | null;
  revision: number;
  at: string;
}

export interface GraphSandboxStatus {
  enabled: boolean;
  revision: number;
  anchor_at: string;
  class_count: number;
  baseline_assignment_count: number;
  active_assignment_count: number;
  dropped_count: number;
  remaining_pool_count: number;
  shifted_deadline_count: number;
  updated_instructions_count: number;
  notification_upgrade_enabled: boolean;
  last_action: GraphSandboxLastAction | null;
}

export interface GraphSandboxMutateResponse {
  action: GraphSandboxAction;
  summary: string;
  sandbox: GraphSandboxStatus;
}

export interface GraphSyncReport {
  created_count: number;
  updated_count: number;
  unchanged_count: number;
  events_emitted: number;
  result: "SUCCESS" | "PARTIAL" | "FAILED";
  message: string;
}

function assertDevBuild(): void {
  if (!isGraphSandboxEnabled()) {
    throw new Error("Graph sandbox is disabled outside Teamly Dev/Preview builds.");
  }
}

export function isDemoFallbackDisabledError(err: unknown): boolean {
  const maybeErr = err as {
    response?: { status?: number; data?: { error_code?: string } };
  };
  const status = maybeErr?.response?.status;
  const errorCode = maybeErr?.response?.data?.error_code;
  return status === 403 || errorCode === "demo_fallback_disabled";
}

export async function fetchGraphSandboxStatus(): Promise<GraphSandboxStatus> {
  assertDevBuild();
  const res = await apiClient.get<GraphSandboxStatus>("/sync/demo/status/");
  return res.data;
}

export async function mutateGraphSandbox(
  action: GraphSandboxAction,
  seed?: number
): Promise<GraphSandboxMutateResponse> {
  assertDevBuild();
  const body = seed === undefined ? { action } : { action, seed };
  const res = await apiClient.post<GraphSandboxMutateResponse>(
    "/sync/demo/mutate/",
    body
  );
  return res.data;
}

export async function runGraphSandboxSync(): Promise<GraphSyncReport> {
  assertDevBuild();
  const res = await apiClient.post<GraphSyncReport>(
    "/sync/teams/",
    undefined,
    { timeout: 60000 }
  );
  return res.data;
}
