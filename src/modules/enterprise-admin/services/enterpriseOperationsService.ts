import API from "../../../services/http";
import { recordAuditEvent } from "../../../shared/services/auditLogService";
import { setConfiguredCurrencyCode } from "../../../shared/utils/formatCurrency";
import { getApiTablePage, type ApiTableQuery, type ApiTableResult } from "./apiTableService";
import type {
  Alert,
  AuditLog,
  Bill,
  BillDay,
  Meter,
  Setting,
  User,
  Zone,
} from "../../../shared/types";

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

async function getAll<T>(endpoint: string): Promise<T[]> {
  const first = await API.get<JsonServerPage<T>>(endpoint, {
    params: { _page: 1, _per_page: 100 },
  });

  const records = [...first.data.data];

  if (first.data.pages <= 1) return records;

  const remaining = await Promise.all(
    Array.from({ length: first.data.pages - 1 }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: { _page: index + 2, _per_page: 100 },
      }),
    ),
  );

  remaining.forEach((response) => records.push(...response.data.data));
  return records;
}

export interface ReportsData {
  readings: BillDay[];
  bills: Bill[];
  zones: Zone[];
  users: User[];
  meters: Meter[];
}

export async function getReportsData(): Promise<ReportsData> {
  const [readings, bills, zones, users, meters] = await Promise.all([
    getAll<BillDay>("/billDays"),
    getAll<Bill>("/bills"),
    getAll<Zone>("/zones"),
    getAll<User>("/users"),
    getAll<Meter>("/meters"),
  ]);

  return { readings, bills, zones, users, meters };
}

export async function getEnterpriseAlerts(): Promise<Alert[]> {
  return getAll<Alert>("/alerts");
}

export function getEnterpriseAlertsPage(query: ApiTableQuery): Promise<ApiTableResult<Alert>> {
  return getApiTablePage<Alert>("/alerts", {
    ...query,
    searchFields: ["title", "message", "id", "zoneId", "meterId"],
    filters: {
      zoneId: query.filters?.zoneId ?? "",
      status: query.filters?.status ?? "",
      severity: query.filters?.severity ?? "",
    },
  });
}

export async function getEnterpriseZones(): Promise<Zone[]> {
  return getAll<Zone>("/zones");
}

export async function updateAlertStatus(
  alertId: string,
  status: Alert["status"],
): Promise<Alert> {
  const response = await API.patch<Alert>(
    `/alerts/${encodeURIComponent(alertId)}`,
    { status },
  );

  return response.data;
}

export interface AuditLogRecord extends AuditLog {
  userName: string;
  userRole: string;
  zoneName: string;
}

export async function getEnterpriseAuditLogs(): Promise<AuditLogRecord[]> {
  const [logs, users, zones] = await Promise.all([
    getAll<AuditLog>("/auditLogs"),
    getAll<Pick<User, "id" | "name" | "role">>("/users"),
    getAll<Zone>("/zones"),
  ]);

  const userMap = new Map(users.map((user) => [user.id, user]));
  const zoneMap = new Map(zones.map((zone) => [zone.id, zone.name]));

  return logs
    .map((log) => {
      const user = userMap.get(log.userId);
      return {
        ...log,
        userName: user?.name ?? (log.userId === "system" ? "System" : "Unknown user"),
        userRole: user?.role ?? (log.userId === "system" ? "system" : "unknown"),
        zoneName: log.zoneId
          ? (zoneMap.get(log.zoneId) ?? "Unknown zone")
          : "Enterprise",
      };
    })
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
}

export async function getEnterpriseAuditLogsPage(
  query: ApiTableQuery,
): Promise<ApiTableResult<AuditLogRecord>> {
  const role = query.filters?.role ?? "all";
  if (role !== "all") {
    const [users, zones] = await Promise.all([
      getAll<User>("/users"),
      getAll<Zone>("/zones"),
    ]);
    const matchingUsers = users.filter((user) => user.role === role);
    const auditPages = role === "unknown"
      ? [await getAll<AuditLog>("/auditLogs")]
      : await Promise.all(matchingUsers.map(async (user) => {
      const first = await API.get<JsonServerPage<AuditLog>>("/auditLogs", {
        params: { userId: user.id, ...(query.filters?.action && query.filters.action !== "all" ? { action: query.filters.action } : {}), ...(query.filters?.entityType && query.filters.entityType !== "all" ? { entityType: query.filters.entityType } : {}), _sort: query.order === "desc" ? `-${query.sort}` : query.sort, _page: 1, _per_page: 100 },
      });
      const records = [...first.data.data];
      if (first.data.pages > 1) {
        const rest = await Promise.all(Array.from({ length: first.data.pages - 1 }, (_, index) =>
          API.get<JsonServerPage<AuditLog>>("/auditLogs", {
            params: { userId: user.id, ...(query.filters?.action && query.filters.action !== "all" ? { action: query.filters.action } : {}), ...(query.filters?.entityType && query.filters.entityType !== "all" ? { entityType: query.filters.entityType } : {}), _sort: query.order === "desc" ? `-${query.sort}` : query.sort, _page: index + 2, _per_page: 100 },
          }),
        ));
        rest.forEach((page) => records.push(...page.data.data));
      }
      return records;
    }));
    const userMap = new Map(users.map((user) => [user.id, user]));
    const zoneMap = new Map(zones.map((zone) => [zone.id, zone.name]));
    const q = query.search.trim().toLowerCase();
    const matched = auditPages.flat().map((log) => ({
      ...log,
      userName: userMap.get(log.userId)?.name ?? "Unknown user",
      userRole: userMap.get(log.userId)?.role ?? "unknown",
      zoneName: log.zoneId ? zoneMap.get(log.zoneId) ?? "Unknown zone" : "Enterprise",
    })).filter((log) => {
      if (role === "unknown" && log.userRole !== "unknown") return false;
      if (query.filters?.action && query.filters.action !== "all" && log.action !== query.filters.action) return false;
      if (query.filters?.entityType && query.filters.entityType !== "all" && log.entityType !== query.filters.entityType) return false;
      const searchable = [log.id, log.userName, log.userId, log.userRole, log.zoneName, log.action, log.entityType, log.entityId, log.details].join(" ").toLowerCase();
      return !q || searchable.includes(q);
    }).sort((left, right) => {
      const a = String(left[query.sort as keyof typeof left] ?? "");
      const b = String(right[query.sort as keyof typeof right] ?? "");
      const compare = query.sort === "createdAt" ? Date.parse(a) - Date.parse(b) : a.localeCompare(b);
      return query.order === "asc" ? compare : -compare;
    });
    const totalPages = Math.max(1, Math.ceil(matched.length / query.pageSize));
    return {
      records: matched.slice((query.page - 1) * query.pageSize, query.page * query.pageSize),
      page: query.page,
      pageSize: query.pageSize,
      totalItems: matched.length,
      totalPages,
    };
  }

  const [page, users, zones] = await Promise.all([
    getApiTablePage<AuditLog>("/auditLogs", {
      ...query,
      searchFields: ["id", "userId", "zoneId", "action", "entityType", "entityId", "details"],
      filters: {
        action: query.filters?.action ?? "",
        entityType: query.filters?.entityType ?? "",
      },
    }),
    getAll<Pick<User, "id" | "name" | "role">>("/users"),
    getAll<Zone>("/zones"),
  ]);
  const userMap = new Map(users.map((user) => [user.id, user]));
  const zoneMap = new Map(zones.map((zone) => [zone.id, zone.name]));
  return {
    ...page,
    records: page.records.map((log) => ({
      ...log,
      userName: userMap.get(log.userId)?.name ?? (log.userId === "system" ? "System" : "Unknown user"),
      userRole: userMap.get(log.userId)?.role ?? (log.userId === "system" ? "system" : "unknown"),
      zoneName: log.zoneId ? zoneMap.get(log.zoneId) ?? "Unknown zone" : "Enterprise",
    })),
  };
}

export async function getEnterpriseSettings(): Promise<Setting[]> {
  const settings = await getAll<Setting>("/settings");
  const enterpriseSettings = settings.filter((setting) => setting.scope === "enterprise");
  const currencySetting = enterpriseSettings.find((setting) => setting.key === "billing.currency");
  if (currencySetting && typeof currencySetting.value === "string") {
    setConfiguredCurrencyCode(currencySetting.value);
  }
  return enterpriseSettings;
}

export async function saveEnterpriseSetting(
  setting: Setting,
): Promise<Setting> {
  if (setting.scope !== "enterprise") {
    throw new Error("Only enterprise-level settings can be changed here.");
  }

  const response = await API.patch<Setting>(
    `/settings/${encodeURIComponent(setting.id)}`,
    { value: setting.value },
  );

  if (setting.key === "billing.currency" && typeof setting.value === "string") {
    setConfiguredCurrencyCode(setting.value);
  }

  return response.data;
}

export interface CreateAuditLogInput {
  userId: string;
  zoneId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}

export async function createAuditLog(
  input: CreateAuditLogInput,
): Promise<AuditLog> {
  return recordAuditEvent(input);
}
