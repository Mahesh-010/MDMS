import axios from "axios";

const API_BASE_URL = process.env.API_BASE_URL ?? "http://localhost:3001";

export async function logAudit(
  userId: string,
  action: string,
  resource: string,
  resourceId: string,
  status: "success" | "failure" | string = "success",
): Promise<void> {
  try {
    await axios.post(`${API_BASE_URL}/auditLogs`, {
      id: `audit-${crypto.randomUUID()}`,
      userId,
      action,
      resource,
      resourceId,
      status,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[audit] Failed to write audit log:", error);
  }
}
