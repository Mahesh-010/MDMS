import API from "../../../services/http";
import { tariff } from "../../../shared/config/tariff";
import { calculateBill } from "../../../shared/utils/billing";
import type {
  Alert,
  Bill,
  ConsumptionPointRecord,
  Meter,
  User,
  Zone,
} from "../../../shared/types";
import type {
  EnterpriseDashboardData,
  EnterpriseDashboardSummary,
  ZonePerformance,
} from "../types/enterpriseDashboard";

interface JsonServerPage<T> {
  first: number;
  prev: number | null;
  next: number | null;
  last: number;
  pages: number;
  items: number;
  data: T[];
}

type DashboardFilters = Record<string, string | number>;

async function getFilteredRecords<T>(
  endpoint: string,
  filters: DashboardFilters = {},
): Promise<T[]> {
  const firstResponse = await API.get<JsonServerPage<T>>(endpoint, {
    params: { ...filters, _page: 1, _per_page: 100 },
  });
  const firstPage = firstResponse.data;
  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.pages - 1) }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: { ...filters, _page: index + 2, _per_page: 100 },
      }),
    ),
  );

  return [
    ...firstPage.data,
    ...remainingPages.flatMap((response) => response.data.data),
  ];
}

async function getFilteredCount<T>(
  endpoint: string,
  filters: DashboardFilters = {},
): Promise<number> {
  const response = await API.get<JsonServerPage<T>>(endpoint, {
    params: { ...filters, _page: 1, _per_page: 1 },
  });
  return response.data.items;
}

async function getFirstFilteredRecord<T>(
  endpoint: string,
  filters: DashboardFilters = {},
): Promise<T | null> {
  const response = await API.get<JsonServerPage<T>>(endpoint, {
    params: { ...filters, _page: 1, _per_page: 1 },
  });
  return response.data.data[0] ?? null;
}

function getCurrentMonthBounds(now: Date): { start: string; end: string } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export async function getEnterpriseDashboardData(
  now: Date = new Date(),
): Promise<EnterpriseDashboardData> {
  const month = getCurrentMonthBounds(now);
  const [
    zones,
    users,
    meters,
    pendingBills,
    overdueBills,
    totalMeters,
    inactiveMeters,
    maintenanceMeters,
    openAlerts,
    criticalAlerts,
    consumption,
    latestEnterpriseConsumption,
  ] = await Promise.all([
    getFilteredRecords<Zone>("/zones"),
    getFilteredRecords<User>("/users", { role: "customer" }),
    getFilteredRecords<Meter>("/meters", { status: "active" }),
    getFilteredRecords<Bill>("/bills", { status: "pending" }),
    getFilteredRecords<Bill>("/bills", { status: "overdue" }),
    getFilteredCount<Meter>("/meters"),
    getFilteredCount<Meter>("/meters", { status: "inactive" }),
    getFilteredCount<Meter>("/meters", { status: "underMaintenance" }),
    getFilteredCount<Alert>("/alerts", { status: "open" }),
    getFilteredCount<Alert>("/alerts", {
      status: "open",
      severity: "critical",
    }),
    getFilteredRecords<ConsumptionPointRecord>("/consumption", {
      scopeType: "zone",
      period: "month",
      "periodStart:gte": month.start,
      "periodStart:lte": month.end,
    }),
    getFirstFilteredRecord<ConsumptionPointRecord>("/consumption", {
      scopeType: "enterprise",
      _sort: "-periodStart",
    }),
  ]);

  const [meterCountsByZone, criticalAlertsByZoneEntries] = await Promise.all([
    Promise.all(
      zones.map(async (zone) => [
        zone.id,
        await getFilteredCount<Meter>("/meters", { zoneId: zone.id }),
      ] as const),
    ),
    Promise.all(
      zones.map(async (zone) => [
        zone.id,
        await getFilteredCount<Alert>("/alerts", {
          zoneId: zone.id,
          status: "open",
          severity: "critical",
        }),
      ] as const),
    ),
  ]);

  return {
    zones,
    users,
    meters,
    bills: [...pendingBills, ...overdueBills],
    openAlerts,
    criticalAlerts,
    criticalAlertsByZone: Object.fromEntries(criticalAlertsByZoneEntries),
    meterCountsByZone: Object.fromEntries(meterCountsByZone),
    totalMeters,
    inactiveMeters,
    maintenanceMeters,
    consumption,
    latestEnterpriseConsumption: latestEnterpriseConsumption?.unitsKwh ?? 0,
  };
}

export function calculateEnterpriseSummary(
  data: EnterpriseDashboardData,
): EnterpriseDashboardSummary {
  const pendingBills = data.bills.filter((bill) => bill.status === "pending");
  const overdueBills = data.bills.filter((bill) => bill.status === "overdue");
  const pendingBillAmount = pendingBills.reduce(
    (total, bill) => total + calculateBill(bill.unitsConsumedKwh, tariff).total,
    0,
  );
  const overdueBillAmount = overdueBills.reduce(
    (total, bill) =>
      total +
      calculateBill(bill.unitsConsumedKwh, tariff, { overdue: true }).total,
    0,
  );

  return {
    totalZones: data.zones.length,
    activeZones: data.zones.filter((zone) => zone.status === "active").length,
    totalCustomers: data.users.length,
    activeCustomers: data.users.filter((user) => user.status === "active")
      .length,
    totalMeters: data.totalMeters,
    activeMeters: data.meters.length,
    inactiveMeters: data.inactiveMeters,
    maintenanceMeters: data.maintenanceMeters,
    totalConsumption: data.latestEnterpriseConsumption,
    pendingBills: pendingBills.length,
    overdueBills: overdueBills.length,
    pendingBillAmount,
    overdueBillAmount,
    outstandingBillAmount: pendingBillAmount + overdueBillAmount,
    openAlerts: data.openAlerts,
    criticalAlerts: data.criticalAlerts,
  };
}

export function calculateZonePerformance(
  data: EnterpriseDashboardData,
): ZonePerformance[] {
  return data.zones.map((zone) => {
    const zoneCustomers = data.users.filter(
      (user) => user.role === "customer" && user.zoneId === zone.id,
    );
    const activeCustomers = zoneCustomers.filter(
      (user) => user.status === "active",
    );
    const activeMeters = data.meters.filter(
      (meter) => meter.zoneId === zone.id,
    );
    const zoneConsumption = data.consumption
      .filter(
        (point) =>
          point.scopeType === "zone" && point.zoneId === zone.id,
      )
      .reduce((total, point) => total + point.unitsKwh, 0);

    return {
      zoneId: zone.id,
      zoneName: zone.name,
      customers: zoneCustomers.length,
      activeCustomers: activeCustomers.length,
      meters: data.meterCountsByZone[zone.id] ?? 0,
      activeMeters: activeMeters.length,
      consumption: zoneConsumption,
    };
  });
}
