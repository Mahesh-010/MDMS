/**
 * Phase 3 Meter Reading Simulator & Alert Engine
 *
 * Usage:
 *   1. Start JSON Server: npm run server
 *   2. Run simulator:   npm run simulate
 */
import axios from "axios";
import type { Alert, AlertRule } from "../src/shared/types/phase3";
import { logAudit } from "./lib/audit";

const API_BASE_URL = process.env.API_BASE_URL ?? "http://localhost:3001";

interface MeterRecord {
  id: string;
  ownerId: string;
  zoneId: string;
  serialNumber?: string;
  status: string;
}

interface ReadingRecord {
  id: string;
  meterId: string;
  ownerId: string;
  zoneId: string;
  consumptionKwh: number;
  recordedAt: string;
}

interface SettingRecord {
  key: string;
  scope: string;
  zoneId?: string | null;
  value: unknown;
}

interface UserRecord {
  id: string;
  role: string;
  zoneId?: string | null;
  preferences?: {
    emailNotifications?: boolean;
    smsNotifications?: boolean;
  };
}

function getZoneThreshold(
  settings: SettingRecord[],
  zoneId: string,
  key: string,
  fallback: number,
): number {
  const zoneSetting = settings.find(
    (s) => s.key === key && s.scope === "zone" && s.zoneId === zoneId,
  );
  const enterpriseSetting = settings.find(
    (s) => s.key === key && s.scope === "enterprise",
  );
  const raw = zoneSetting?.value ?? enterpriseSetting?.value;
  const num = Number(raw);
  return Number.isFinite(num) ? num : fallback;
}

function generateRealisticConsumption(now: Date): number {
  const hour = now.getHours();
  const isPeak = (hour >= 6 && hour <= 9) || (hour >= 18 && hour <= 22);
  const base = isPeak ? 2.4 : 0.9;
  const variation = (Math.random() - 0.5) * 0.6;
  const isSpike = Math.random() < 0.05;
  const value = isSpike ? base * 4.5 : Math.max(0.05, base + variation);
  return Number(value.toFixed(2));
}

async function createAlertIfNew(
  existingAlerts: Alert[],
  meter: MeterRecord,
  rule: AlertRule,
  severity: "critical" | "warning",
  details: string,
  users: UserRecord[],
): Promise<void> {
  const hasActive = existingAlerts.some(
    (a) =>
      a.meterId === meter.id &&
      a.rule === rule &&
      (a.status === "Open" || a.status === "Acknowledged"),
  );
  if (hasActive) return;

  const now = new Date().toISOString();
  const newAlert: Alert = {
    id: `alert-${crypto.randomUUID()}`,
    meterId: meter.id,
    zoneId: meter.zoneId,
    rule,
    severity,
    status: "Open",
    note: details,
    createdAt: now,
  };

  await axios.post(`${API_BASE_URL}/alerts`, newAlert);
  existingAlerts.push(newAlert);

  if (severity === "critical") {
    const zoneAdmins = users.filter(
      (u) => u.role === "zoneAdmin" && u.zoneId === meter.zoneId,
    );
    for (const admin of zoneAdmins) {
      await axios.post(`${API_BASE_URL}/notifications`, {
        id: `notif-${crypto.randomUUID()}`,
        userId: admin.id,
        channel: "in-app",
        content: `[CRITICAL] Meter ${meter.id} (${rule}): ${details}`,
        read: false,
        sent: true,
        createdAt: now,
      });
    }
  }

  const customer = users.find((u) => u.id === meter.ownerId);
  const smsEnabled = customer?.preferences?.smsNotifications ?? false;

  await axios.post(`${API_BASE_URL}/notifications`, {
    id: `notif-${crypto.randomUUID()}`,
    userId: meter.ownerId,
    channel: "in-app",
    content: `Alert on your meter ${meter.id} (${rule}): ${details}`,
    read: false,
    sent: true,
    createdAt: now,
  });

  if (smsEnabled) {
    await axios.post(`${API_BASE_URL}/messages`, {
      id: `msg-${crypto.randomUUID()}`,
      userId: meter.ownerId,
      channel: "sms",
      content: `MDMS Alert (${rule}) for meter ${meter.id}: ${details}`,
      read: false,
      sent: true,
      createdAt: now,
    });
  }

  await logAudit("system", "alert_created", "Alert", newAlert.id, "success");
  console.log(`[simulator] Created ${severity} ${rule} alert for meter ${meter.id}`);
}

async function runTick(): Promise<void> {
  const [metersRes, readingsRes, settingsRes, alertsRes, usersRes] =
    await Promise.all([
      axios.get<MeterRecord[]>(`${API_BASE_URL}/meters`),
      axios.get<ReadingRecord[]>(`${API_BASE_URL}/meterReadings`),
      axios.get<SettingRecord[]>(`${API_BASE_URL}/settings`),
      axios.get<Alert[]>(`${API_BASE_URL}/alerts`),
      axios.get<UserRecord[]>(`${API_BASE_URL}/users`),
    ]);

  const activeMeters = metersRes.data.filter(
    (m) => m.status.toUpperCase() === "ACTIVE",
  );
  const settings = settingsRes.data;
  const alerts = alertsRes.data;
  const users = usersRes.data;
  const now = new Date();

  for (const meter of activeMeters) {
    // Occasional gap (~5% chance to skip)
    if (Math.random() < 0.05) {
      continue;
    }

    const kwh = generateRealisticConsumption(now);
    const reading: ReadingRecord = {
      id: `reading-${crypto.randomUUID()}`,
      meterId: meter.id,
      ownerId: meter.ownerId,
      zoneId: meter.zoneId,
      consumptionKwh: kwh,
      recordedAt: now.toISOString(),
    };

    await axios.post(`${API_BASE_URL}/meterReadings`, reading);

    const highThreshold = getZoneThreshold(settings, meter.zoneId, "alerts.highConsumptionKwh", 8);
    const lowThreshold = getZoneThreshold(settings, meter.zoneId, "alerts.lowConsumptionKwh", 0.1);
    const maxFreqPerHour = getZoneThreshold(settings, meter.zoneId, "alerts.maxReadingsPerHour", 60);
    const inactiveDays = getZoneThreshold(settings, meter.zoneId, "alerts.inactiveDays", 3);

    if (kwh >= highThreshold) {
      await createAlertIfNew(
        alerts,
        meter,
        "HIGH",
        "critical",
        `High consumption ${kwh} kWh (threshold ${highThreshold} kWh).`,
        users,
      );
    } else if (kwh <= lowThreshold) {
      await createAlertIfNew(
        alerts,
        meter,
        "LOW",
        "warning",
        `Low consumption ${kwh} kWh (threshold ${lowThreshold} kWh).`,
        users,
      );
    }

    const oneHourAgo = now.getTime() - 3_600_000;
    const meterReadings = readingsRes.data.filter((r) => r.meterId === meter.id);
    const recentCount = meterReadings.filter(
      (r) => new Date(r.recordedAt).getTime() >= oneHourAgo,
    ).length + 1;

    if (recentCount > maxFreqPerHour) {
      await createAlertIfNew(
        alerts,
        meter,
        "FREQUENCY",
        "warning",
        `Abnormal reading frequency: ${recentCount} readings in the last hour.`,
        users,
      );
    }

    const latestPrevious = meterReadings
      .map((r) => new Date(r.recordedAt).getTime())
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => b - a)[0];

    if (latestPrevious && now.getTime() - latestPrevious > inactiveDays * 86_400_000) {
      await createAlertIfNew(
        alerts,
        meter,
        "INACTIVE",
        "critical",
        `Meter inactive for more than ${inactiveDays} days.`,
        users,
      );
    }
  }

  console.log(`[simulator] Tick completed at ${now.toISOString()} for ${activeMeters.length} active meters.`);
}

async function loop(): Promise<void> {
  try {
    await runTick();
  } catch (error) {
    console.error("[simulator] Tick failed:", error);
  }
  const nextDelayMs = 10_000 + Math.floor(Math.random() * 20_000);
  setTimeout(() => void loop(), nextDelayMs);
}

console.log("[simulator] Starting Phase 3 simulator (10-30s interval)...");
void loop();
