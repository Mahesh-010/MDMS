import API from "../../../services/http";
import type {
  Alert,
  AlertStatus,
  Bill,
  Setting,
  Zone,
  User,
} from "../../../shared/types";
import { getDemoZoneContext } from "./zoneMeterService";

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

export interface ZoneReportData {
  zone: Zone;
  customers: User[];
  bills: Bill[];
}

export interface ZoneSettingsData {
  zone: Zone;
  settings: Setting[];
}

async function getAll<T>(
  endpoint: string,
  filters: Record<string, string> = {},
): Promise<T[]> {
  const response = await API.get<JsonServerPage<T>>(endpoint, {
    params: { _page: 1, _per_page: 100, ...filters },
  });

  const first = response.data;
  if (first.pages <= 1) return first.data;
  const rest = await Promise.all(
    Array.from({ length: first.pages - 1 }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: { _page: index + 2, _per_page: 100, ...filters },
      }),
    ),
  );
  return [...first.data, ...rest.flatMap((page) => page.data.data)];
}

export async function getZoneReportData(): Promise<ZoneReportData> {
  const { zone } = await getDemoZoneContext();

  const [users, bills] = await Promise.all([
    getAll<User>("/users", { zoneId: zone.id }),
    getAll<Bill>("/bills", { zoneId: zone.id }),
  ]);

  return {
    zone,
    customers: users.filter(
      (user) => user.role === "customer" && user.zoneId === zone.id,
    ),
    bills: bills.filter((bill) => bill.zoneId === zone.id),
  };
}

export async function getZoneAlerts(): Promise<Alert[]> {
  const { zone } = await getDemoZoneContext();
  const alerts = await getAll<Alert>("/alerts", { zoneId: zone.id });

  return alerts
    .filter((alert) => alert.zoneId === zone.id)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
}

export async function updateZoneAlertStatus(
  alertId: string,
  status: AlertStatus,
): Promise<Alert> {
  const { zone } = await getDemoZoneContext();

  const response = await API.get<Alert>(`/alerts/${alertId}`);
  const alert = response.data;

  if (alert.zoneId !== zone.id) {
    throw new Error("This alert does not belong to your zone.");
  }

  const updated = await API.patch<Alert>(`/alerts/${alertId}`, {
    status,
  });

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
    settings: settings.filter(
      (setting) => setting.scope === "zone" && setting.zoneId === zone.id,
    ),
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
