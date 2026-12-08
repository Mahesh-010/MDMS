import API from "../../../services/http";
import type {
  Alert,
  AlertStatus,
  AlertSeverity,
  Bill,
  BillDay,
  Meter,
  Setting,
  Zone,
  User,
} from "../../../shared/types";
import type { ZoneMeterDailyReading } from "../../../shared/services/consumptionAnalytics";
import { getDemoZoneContext } from "./zoneMeterService";

interface JsonServerPage<T> {
  pages: number;
  items: number;
  data: T[];
}

export interface ZoneReportData {
  zone: Zone;
  customers: User[];
  meters: Meter[];
  bills: Bill[];
  dailyReadings: ZoneMeterDailyReading[];
}

export interface ZoneSettingsData {
  zone: Zone;
  settings: Setting[];
}

export interface ZoneAlertQuery {
  severity: AlertSeverity | "all";
  status: AlertStatus | "all";
}

export interface ZoneAlertStats {
  total: number;
  open: number;
  acknowledged: number;
  resolved: number;
}

async function getAll<T>(
  endpoint: string,
  filters: Record<string, string> = {},
): Promise<T[]> {
  const response = await API.get<JsonServerPage<T>>(endpoint, {
    params: { ...filters, _page: 1, _per_page: 100 },
  });

  const firstPage = response.data;
  const remaining = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.pages - 1) }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: {
          ...filters,
          _page: index + 2,
          _per_page: 100,
        },
      }),
    ),
  );

  return [
    ...firstPage.data,
    ...remaining.flatMap((page) => page.data.data),
  ];
}

export async function getZoneReportData(): Promise<ZoneReportData> {
  const { zone } = await getDemoZoneContext();

  const [customers, bills, meters] = await Promise.all([
    getAll<User>("/users", { role: "customer", zoneId: zone.id }),
    getAll<Bill>("/bills", { zoneId: zone.id }),
    getAll<Meter>("/meters", { zoneId: zone.id }),
  ]);
  const billIds = bills.map((bill) => bill.id);
  const billDays = billIds.length
    ? await getAll<BillDay>("/billDays", {
        _where: JSON.stringify({
          billId: { in: billIds },
        }),
      })
    : [];
  const billsById = new Map(bills.map((bill) => [bill.id, bill]));
  const meterIds = new Set(meters.map((meter) => meter.id));
  const dailyReadings = billDays.flatMap((day) => {
    const bill = billsById.get(day.billId);
    if (!bill || bill.zoneId !== zone.id || !meterIds.has(bill.meterId)) {
      return [];
    }

    return [{
      id: day.id,
      zoneId: bill.zoneId,
      meterId: bill.meterId,
      periodStart: day.date,
      unitsKwh: day.unitsConsumedKwh,
    }];
  });

  return {
    zone,
    customers,
    meters,
    bills,
    dailyReadings,
  };
}

async function getZoneAlertCount(
  zoneId: string,
  status?: AlertStatus,
): Promise<number> {
  const where: Record<string, unknown> = {
    zoneId: { eq: zoneId },
  };
  if (status) where.status = { eq: status };

  const response = await API.get<JsonServerPage<Alert>>("/alerts", {
    params: {
      _where: JSON.stringify(where),
      _page: 1,
      _per_page: 1,
    },
  });
  return response.data.items;
}

export async function getZoneAlerts(query: ZoneAlertQuery): Promise<{
  alerts: Alert[];
  stats: ZoneAlertStats;
  totalItems: number;
}> {
  const { zone } = await getDemoZoneContext();
  const where: Record<string, unknown> = {
    zoneId: { eq: zone.id },
  };
  if (query.severity !== "all") {
    where.severity = { eq: query.severity };
  }
  if (query.status !== "all") {
    where.status = { eq: query.status };
  }

  const firstPage = await API.get<JsonServerPage<Alert>>("/alerts", {
    params: {
      _where: JSON.stringify(where),
      _sort: "-createdAt",
      _page: 1,
      _per_page: 100,
    },
  });
  const remaining = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.data.pages - 1) }, (_, index) =>
      API.get<JsonServerPage<Alert>>("/alerts", {
        params: {
          _where: JSON.stringify(where),
          _sort: "-createdAt",
          _page: index + 2,
          _per_page: 100,
        },
      }),
    ),
  );
  const [total, open, acknowledged, resolved] = await Promise.all([
    getZoneAlertCount(zone.id),
    getZoneAlertCount(zone.id, "open"),
    getZoneAlertCount(zone.id, "acknowledged"),
    getZoneAlertCount(zone.id, "resolved"),
  ]);
  const alerts = [
    ...firstPage.data.data,
    ...remaining.flatMap((page) => page.data.data),
  ];

  return {
    alerts,
    stats: { total, open, acknowledged, resolved },
    totalItems: firstPage.data.items,
  };
}

export interface ZoneAlertUpdateInput {
  status: AlertStatus;
  note: string;
}

export async function updateZoneAlertStatus(
  alertId: string,
  input: ZoneAlertUpdateInput,
): Promise<Alert> {
  const trimmedNote = input.note.trim();
  if (!trimmedNote) {
    throw new Error("A note is required to update this alert.");
  }

  const { zone, admin } = await getDemoZoneContext();

  const response = await API.get<Alert>(`/alerts/${encodeURIComponent(alertId)}`);
  const alert = response.data;

  if (alert.zoneId !== zone.id) {
    throw new Error("This alert does not belong to your zone.");
  }

  const updatedAt = new Date().toISOString();
  const updated = await API.patch<Alert>(
    `/alerts/${encodeURIComponent(alertId)}`,
    {
      status: input.status,
      note: trimmedNote,
      updatedBy: admin.id,
      updatedAt,
    },
  );

  return updated.data;
}

export async function getZoneSettings(): Promise<ZoneSettingsData> {
  const { zone } = await getDemoZoneContext();
  const settings = await getAll<Setting>("/settings", {
    scope: "zone",
    zoneId: zone.id,
  });

  return {
    zone,
    settings,
  };
}

export async function updateZoneSetting(
  settingId: string,
  value: string | number | boolean,
): Promise<Setting> {
  const { zone } = await getDemoZoneContext();

  const response = await API.get<Setting>(`/settings/${settingId}`);
  const setting = response.data;

  if (setting.scope !== "zone" || setting.zoneId !== zone.id) {
    throw new Error("This setting does not belong to your zone.");
  }

  const updated = await API.patch<Setting>(`/settings/${settingId}`, {
    value,
  });

  return updated.data;
}
