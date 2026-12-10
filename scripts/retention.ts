import axios from "axios";
import { logAudit } from "./lib/audit";

const API_BASE_URL = process.env.API_BASE_URL ?? "http://localhost:3001";

interface SettingRecord {
  key: string;
  scope: string;
  value: unknown;
}

function getRetentionDays(
  settings: SettingRecord[],
  keys: string[],
  fallback: number,
): number {
  for (const key of keys) {
    const match = settings.find((s) => s.key === key && s.scope === "enterprise");
    if (match) {
      const num = Number(match.value);
      if (Number.isFinite(num) && num > 0) return num;
    }
  }
  return fallback;
}

function isOlderThan(isoDate: string | undefined, cutoffMs: number): boolean {
  if (!isoDate) return false;
  const ts = new Date(isoDate).getTime();
  return Number.isFinite(ts) && ts < cutoffMs;
}

export async function runRetention(): Promise<{
  readingsRemoved: number;
  notificationsRemoved: number;
  auditLogsRemoved: number;
}> {
  const settingsRes = await axios.get<SettingRecord[]>(`${API_BASE_URL}/settings`);
  const settings = settingsRes.data;

  const dataDays = getRetentionDays(
    settings,
    ["retention.dataDays", "dataRetentionDays", "retention.readingsDays"],
    90,
  );
  const auditDays = getRetentionDays(
    settings,
    ["retention.auditLogDays", "auditLogRetentionDays"],
    365,
  );

  const nowMs = Date.now();
  const dataCutoff = nowMs - dataDays * 86_400_000;
  const auditCutoff = nowMs - auditDays * 86_400_000;

  const [readingsRes, notificationsRes, auditLogsRes] = await Promise.all([
    axios.get<Array<{ id: string; recordedAt?: string }>>(
      `${API_BASE_URL}/meterReadings`,
    ),
    axios.get<Array<{ id: string; createdAt?: string }>>(
      `${API_BASE_URL}/notifications`,
    ),
    axios.get<Array<{ id: string; timestamp?: string; createdAt?: string }>>(
      `${API_BASE_URL}/auditLogs`,
    ),
  ]);

  let readingsRemoved = 0;
  for (const r of readingsRes.data) {
    if (isOlderThan(r.recordedAt, dataCutoff)) {
      await axios.delete(`${API_BASE_URL}/meterReadings/${encodeURIComponent(r.id)}`);
      readingsRemoved += 1;
    }
  }

  let notificationsRemoved = 0;
  for (const n of notificationsRes.data) {
    if (isOlderThan(n.createdAt, dataCutoff)) {
      await axios.delete(`${API_BASE_URL}/notifications/${encodeURIComponent(n.id)}`);
      notificationsRemoved += 1;
    }
  }

  let auditLogsRemoved = 0;
  for (const a of auditLogsRes.data) {
    if (isOlderThan(a.timestamp ?? a.createdAt, auditCutoff)) {
      await axios.delete(`${API_BASE_URL}/auditLogs/${encodeURIComponent(a.id)}`);
      auditLogsRemoved += 1;
    }
  }

  await logAudit(
    "system",
    "retention_cleanup",
    "System",
    `readings:${readingsRemoved},notifications:${notificationsRemoved},auditLogs:${auditLogsRemoved}`,
    "success",
  );

  console.log(
    `[retention] Removed: readings=${readingsRemoved}, notifications=${notificationsRemoved}, auditLogs=${auditLogsRemoved}`,
  );
  return { readingsRemoved, notificationsRemoved, auditLogsRemoved };
}

runRetention().catch((error) => {
  console.error("[retention] Error:", error);
  process.exit(1);
});
