import API from "../../../services/http";
import type {
  Alert,
  Bill,
  ConsumptionPointRecord,
  Meter,
  MeterStatus,
  User,
  Zone,
} from "../../../shared/types";

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

export interface ZoneContext {
  zone: Zone;
  admin: User;
}

export interface ZoneMeterRecord {
  meter: Meter;
  owner: User | null;
}

export interface ZoneDashboardData {
  context: ZoneContext;
  customers: User[];
  meters: Meter[];
  bills: Bill[];
  alerts: Alert[];
  monthlyConsumption: number;
}

export interface ZoneMeterDetails extends ZoneMeterRecord {
  zone: Zone;
  bills: Bill[];
  alerts: Alert[];
}

/**
 * Fetches every page from a JSON Server collection.
 */
async function getAll<T>(
  endpoint: string,
  filters: Record<string, string> = {},
): Promise<T[]> {
  const firstResponse = await API.get<JsonServerPage<T>>(endpoint, {
    params: {
      _page: 1,
      _per_page: 100,
      ...filters,
    },
  });

  const firstPage = firstResponse.data;
  const totalPages = firstPage.pages ?? 1;

  if (totalPages <= 1) {
    return firstPage.data;
  }

  const remainingPages = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: {
          _page: index + 2,
          _per_page: 100,
          ...filters,
        },
      }),
    ),
  );

  return [
    ...firstPage.data,
    ...remainingPages.flatMap((response) => response.data.data),
  ];
}

export async function getDemoZoneContext(): Promise<ZoneContext> {
  const saved = (() => {
    try {
      return (
        localStorage.getItem("mdms-session") ??
        sessionStorage.getItem("mdms-session")
      );
    } catch {
      return null;
    }
  })();
  const userId = saved
    ? (
        JSON.parse(saved) as {
          user?: { id?: string; role?: string; zoneId?: string | null };
        }
      ).user
    : null;
  if (!userId?.id || userId.role !== "zoneAdmin" || !userId.zoneId) {
    throw new Error("An authenticated Zone Admin session is required.");
  }

  const [adminResponse, zoneResponse] = await Promise.all([
    API.get<User>(`/users/${encodeURIComponent(userId.id)}`),
    API.get<Zone>(`/zones/${encodeURIComponent(userId.zoneId)}`),
  ]);
  const admin = adminResponse.data;
  if (admin.role !== "zoneAdmin" || admin.status !== "active" || admin.zoneId !== userId.zoneId) {
    throw new Error("The Zone Admin session is no longer active.");
  }

  if (zoneResponse.data.status !== "active") {
    throw new Error("Your assigned zone is inactive.");
  }

  return {
    admin,
    zone: zoneResponse.data,
  };
}

/**
 * Loads dashboard information for the current demo zone.
 */
export async function getZoneDashboard(): Promise<ZoneDashboardData> {
  const context = await getDemoZoneContext();

  const [users, meters, bills, alerts, consumption] = await Promise.all([
    getAll<User>("/users", { zoneId: context.zone.id }),
    getAll<Meter>("/meters", { zoneId: context.zone.id }),
    getAll<Bill>("/bills", { zoneId: context.zone.id }),
    getAll<Alert>("/alerts", { zoneId: context.zone.id }),
    getAll<ConsumptionPointRecord>("/consumption", { zoneId: context.zone.id }),
  ]);

  const zoneId = context.zone.id;

  const customers = users.filter(
    (user) => user.role === "customer" && user.zoneId === zoneId,
  );

  const zoneMeters = meters.filter((meter) => meter.zoneId === zoneId);

  const zoneBills = bills.filter((bill) => bill.zoneId === zoneId);

  const zoneAlerts = alerts.filter((alert) => alert.zoneId === zoneId);

  const latestMonthlyConsumption = consumption
    .filter(
      (point) =>
        point.scopeType === "zone" &&
        point.zoneId === zoneId &&
        point.period === "month",
    )
    .sort((a, b) => b.periodStart.localeCompare(a.periodStart))[0];

  return {
    context,
    customers,
    meters: zoneMeters,
    bills: zoneBills,
    alerts: zoneAlerts,
    monthlyConsumption: latestMonthlyConsumption?.unitsKwh ?? 0,
  };
}

/**
 * Loads all meters belonging to the current demo zone.
 */
export async function getZoneMeters(): Promise<{
  context: ZoneContext;
  records: ZoneMeterRecord[];
}> {
  const context = await getDemoZoneContext();

  const [meters, users] = await Promise.all([
    getAll<Meter>("/meters", { zoneId: context.zone.id }),
    getAll<User>("/users", { zoneId: context.zone.id }),
  ]);

  const owners = new Map(users.map((user) => [user.id, user]));

  const records = meters
    .filter((meter) => meter.zoneId === context.zone.id)
    .map((meter) => ({
      meter,
      owner: owners.get(meter.ownerId) ?? null,
    }));

  return {
    context,
    records,
  };
}

/**
 * Loads one meter and its related information.
 * A meter outside the current zone cannot be accessed.
 */
export async function getZoneMeterDetails(
  meterId: string,
): Promise<ZoneMeterDetails> {
  const context = await getDemoZoneContext();

  const [meters, users, bills, alerts] = await Promise.all([
    getAll<Meter>("/meters", { zoneId: context.zone.id }),
    getAll<User>("/users", { zoneId: context.zone.id }),
    getAll<Bill>("/bills", { zoneId: context.zone.id }),
    getAll<Alert>("/alerts", { zoneId: context.zone.id }),
  ]);

  const meter = meters.find(
    (item) => item.id === meterId && item.zoneId === context.zone.id,
  );

  if (!meter) {
    throw new Error("Meter not found in your zone.");
  }

  const owner = users.find((user) => user.id === meter.ownerId) ?? null;

  const meterBills = bills
    .filter(
      (bill) => bill.meterId === meter.id && bill.zoneId === context.zone.id,
    )
    .sort((a, b) => b.periodStart.localeCompare(a.periodStart));

  const meterAlerts = alerts
    .filter(
      (alert) => alert.meterId === meter.id && alert.zoneId === context.zone.id,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    meter,
    owner,
    zone: context.zone,
    bills: meterBills,
    alerts: meterAlerts,
  };
}

/**
 * Updates a meter only if it belongs to the current demo zone.
 */
export async function setZoneMeterStatus(
  meterId: string,
  status: MeterStatus,
): Promise<Meter> {
  const context = await getDemoZoneContext();

  const response = await API.get<Meter>(
    `/meters/${encodeURIComponent(meterId)}`,
  );

  if (response.data.zoneId !== context.zone.id) {
    throw new Error("You cannot update a meter outside your zone.");
  }

  const updateResponse = await API.patch<Meter>(
    `/meters/${encodeURIComponent(meterId)}`,
    { status },
  );

  return updateResponse.data;
}
