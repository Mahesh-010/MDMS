import API from "../../services/http";
import type { AuditLog } from "../types";

export interface AuditEventInput {
  userId: string;
  zoneId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}

export async function recordAuditEvent(input: AuditEventInput): Promise<AuditLog> {
  const record: AuditLog = {
    id: `audit-${crypto.randomUUID()}`,
    userId: input.userId,
    zoneId: input.zoneId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    details: input.details,
    createdAt: new Date().toISOString(),
  };
  return (await API.post<AuditLog>("/auditLogs", record)).data;
}

/** Audit writes must never make the user-facing action fail after it succeeded. */
export function recordAuditEventBestEffort(input: AuditEventInput): void {
  void recordAuditEvent(input).catch((error: unknown) => {
    console.error("Failed to save audit event:", error);
  });
}

/**
 * Standard audit helper: logAudit(userId, action, resource, status)
 */
export function logAudit(
  userId: string,
  action: string,
  resource: string,
  status: "success" | "failure" | string = "success",
): void {
  recordAuditEventBestEffort({
    userId: userId || "system",
    action,
    entityType: resource,
    entityId: resource,
    details: `${action} on ${resource} (${status})`,
  });
}
