import API from "../../../services/http";
import type {
  Alert,
  AuditLog,
  Bill,
  ConsumptionPointRecord,
  Meter,
  MeterStatus,
  User,
  Zone,
} from "../../../shared/types";
import { getDemoUser } from "../../../shared/services/userProfileService";
import { tariff } from "../../../shared/config/tariff";
import { calculateBill } from "../../../shared/utils/billing";
import type { CsvImportOutcome, CsvPreviewRow } from "../components/csv";

interface JsonServerPage<T> {
  pages: number;
  items: number;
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

export type ZoneMeterSortField =
  | "serialNumber"
  | "latestReading"
  | "installedDate"
  | "statusLabel";

export interface ZoneMetersQuery {
  search: string;
  status: MeterStatus | "all";
  sort: ZoneMeterSortField;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}

export interface ZoneMeterStats {
  total: number;
  active: number;
  inactive: number;
  underMaintenance: number;
}

export interface ZoneMeterInput {
  serialNumber: string;
  ownerId: string;
  tariffCategory: string;
  address: string;
  installedAt: string;
}

export interface ZoneMeterImportRow {
  rowNumber: number;
  value: ZoneMeterInput;
}

export interface ZoneMeterBulkActionResult {
  deactivatedCount: number;
  errors: string[];
}

export interface ZoneDashboardData {
  context: ZoneContext;
  customerCount: number;
  activeCustomerCount: number;
  totalMeters: number;
  activeMeters: number;
  inactiveMeters: number;
  maintenanceMeters: number;
  pendingBillCount: number;
  pendingBillTotal: number;
  openAlertCount: number;
  criticalAlertCount: number;
  recentAlerts: Alert[];
  monthlyConsumption: number;
}

export interface ZoneMeterDetails extends ZoneMeterRecord {
  zone: Zone;
  customers: User[];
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
      ...filters,
      _page: 1,
      _per_page: 100,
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
          ...filters,
          _page: index + 2,
          _per_page: 100,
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
  const admin = await getDemoUser("zoneAdmin");
  if (!admin.zoneId) {
    throw new Error("The signed-in Zone Admin is not assigned to a zone.");
  }

  const zoneResponse = await API.get<Zone>(
    `/zones/${encodeURIComponent(admin.zoneId)}`,
  );
  if (zoneResponse.data.status !== "active") {
    throw new Error("The assigned zone is not active.");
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
  const zoneId = context.zone.id;
  const zoneFilter = { zoneId };

  const [
    customerCount,
    activeCustomerCount,
    totalMeters,
    activeMeters,
    inactiveMeters,
    maintenanceMeters,
    pendingBills,
    openAlertCount,
    criticalAlertCount,
    recentAlertsResponse,
    consumptionResponse,
  ] = await Promise.all([
    getCollectionCount<User>("/users", { ...zoneFilter, role: "customer" }),
    getCollectionCount<User>("/users", {
      ...zoneFilter,
      role: "customer",
      status: "active",
    }),
    getCollectionCount<Meter>("/meters", zoneFilter),
    getCollectionCount<Meter>("/meters", { ...zoneFilter, status: "active" }),
    getCollectionCount<Meter>("/meters", { ...zoneFilter, status: "inactive" }),
    getCollectionCount<Meter>("/meters", {
      ...zoneFilter,
      status: "underMaintenance",
    }),
    getAll<Bill>("/bills", { ...zoneFilter, status: "pending" }),
    getCollectionCount<Alert>("/alerts", { ...zoneFilter, status: "open" }),
    getCollectionCount<Alert>("/alerts", {
      ...zoneFilter,
      status: "open",
      severity: "critical",
    }),
    API.get<JsonServerPage<Alert>>("/alerts", {
      params: {
        ...zoneFilter,
        status: "open",
        _sort: "-createdAt",
        _page: 1,
        _per_page: 5,
      },
    }),
    API.get<JsonServerPage<ConsumptionPointRecord>>("/consumption", {
      params: {
        ...zoneFilter,
        scopeType: "zone",
        period: "month",
        _sort: "-periodStart",
        _page: 1,
        _per_page: 1,
      },
    }),
  ]);

  return {
    context,
    customerCount,
    activeCustomerCount,
    totalMeters,
    activeMeters,
    inactiveMeters,
    maintenanceMeters,
    pendingBillCount: pendingBills.length,
    pendingBillTotal: pendingBills.reduce(
      (total, bill) => total + calculateBill(bill.unitsConsumedKwh, tariff).total,
      0,
    ),
    openAlertCount,
    criticalAlertCount,
    recentAlerts: recentAlertsResponse.data.data.filter(
      (alert) => alert.zoneId === zoneId && alert.status === "open",
    ),
    monthlyConsumption: consumptionResponse.data.data[0]?.unitsKwh ?? 0,
  };
}

async function getCollectionCount<T>(
  endpoint: string,
  filters: Record<string, string>,
): Promise<number> {
  const response = await API.get<JsonServerPage<T>>(endpoint, {
    params: { ...filters, _page: 1, _per_page: 1 },
  });
  return response.data.items;
}

/**
 * Loads all meters belonging to the current demo zone.
 */
type MeterWhere = Record<string, unknown> & { or?: MeterWhere[] };

function getMeterSortField(sort: ZoneMeterSortField): string {
  switch (sort) {
    case "serialNumber":
      return "serialNumber";
    case "latestReading":
      return "latestReadingKwh";
    case "installedDate":
      return "installedAt";
    case "statusLabel":
      return "status";
  }
}

async function getMeterCount(
  zoneId: string,
  status?: MeterStatus,
): Promise<number> {
  const where: MeterWhere = { zoneId: { eq: zoneId } };
  if (status) where.status = { eq: status };

  const response = await API.get<JsonServerPage<Meter>>("/meters", {
    params: {
      _where: JSON.stringify(where),
      _page: 1,
      _per_page: 1,
    },
  });
  return response.data.items;
}

export async function getZoneMeters(query: ZoneMetersQuery): Promise<{
  context: ZoneContext;
  customers: User[];
  records: ZoneMeterRecord[];
  totalItems: number;
  stats: ZoneMeterStats;
}> {
  const context = await getDemoZoneContext();
  const search = query.search.trim();

  const [customers, matchingCustomers] = await Promise.all([
    getAll<User>("/users", {
      role: "customer",
      zoneId: context.zone.id,
    }),
    search
      ? getAll<User>("/users", {
          role: "customer",
          zoneId: context.zone.id,
          "name:contains": search,
        })
      : Promise.resolve([] as User[]),
  ]);

  const where: MeterWhere = { zoneId: { eq: context.zone.id } };
  if (query.status !== "all") where.status = { eq: query.status };
  if (search) {
    const searchConditions: MeterWhere[] = [
      { serialNumber: { contains: search } },
      { id: { contains: search } },
    ];
    if (matchingCustomers.length > 0) {
      searchConditions.push({
        ownerId: { in: matchingCustomers.map((customer) => customer.id) },
      });
    }

    where.or = searchConditions;
  }

  const [meterPage, total, active, inactive, underMaintenance] =
    await Promise.all([
      API.get<JsonServerPage<Meter>>("/meters", {
        params: {
          _where: JSON.stringify(where),
          _sort: `${query.order === "desc" ? "-" : ""}${getMeterSortField(query.sort)}`,
          _page: query.page,
          _per_page: query.pageSize,
        },
      }),
      getMeterCount(context.zone.id),
      getMeterCount(context.zone.id, "active"),
      getMeterCount(context.zone.id, "inactive"),
      getMeterCount(context.zone.id, "underMaintenance"),
    ]);

  const owners = new Map(customers.map((user) => [user.id, user]));
  const records = meterPage.data.data.map((meter) => ({
      meter,
      owner: owners.get(meter.ownerId) ?? null,
    }));

  return {
    context,
    customers,
    records,
    totalItems: meterPage.data.items,
    stats: { total, active, inactive, underMaintenance },
  };
}

export async function getZoneMetersForExport(
  searchValue: string,
  status: MeterStatus | "all",
): Promise<{ zoneCode: string; records: ZoneMeterRecord[] }> {
  const context = await getDemoZoneContext();
  const search = searchValue.trim();
  const matchingCustomers = search
    ? await getAll<User>("/users", {
        role: "customer",
        zoneId: context.zone.id,
        "name:contains": search,
      })
    : [];
  const where: MeterWhere = { zoneId: { eq: context.zone.id } };
  if (status !== "all") where.status = { eq: status };
  if (search) {
    const searchConditions: MeterWhere[] = [
      { serialNumber: { contains: search } },
      { id: { contains: search } },
    ];
    if (matchingCustomers.length > 0) {
      searchConditions.push({
        ownerId: { in: matchingCustomers.map((customer) => customer.id) },
      });
    }
    where.or = searchConditions;
  }

  const [meters, customers] = await Promise.all([
    getAll<Meter>("/meters", { _where: JSON.stringify(where) }),
    getAll<User>("/users", { role: "customer", zoneId: context.zone.id }),
  ]);
  const owners = new Map(customers.map((customer) => [customer.id, customer]));
  return {
    zoneCode: context.zone.code,
    records: meters
      .filter((meter) => meter.zoneId === context.zone.id)
      .map((meter) => ({
        meter,
        owner: owners.get(meter.ownerId) ?? null,
      })),
  };
}

async function getZoneCustomer(
  ownerId: string,
  zoneId: string,
): Promise<User> {
  const users = await getAll<User>("/users", {
    role: "customer",
    zoneId,
  });
  const owner = users.find(
    (user) =>
      user.id === ownerId &&
      user.role === "customer" &&
      user.zoneId === zoneId,
  );

  if (!owner) {
    throw new Error("Select a customer who belongs to your zone.");
  }

  return owner;
}

async function assertUniqueSerialNumber(
  serialNumber: string,
  excludeMeterId?: string,
): Promise<void> {
  const meters = await getAll<Meter>("/meters", { serialNumber });
  const duplicate = meters.find(
    (meter) =>
      meter.id !== excludeMeterId &&
      meter.serialNumber.trim().toLocaleLowerCase() ===
        serialNumber.trim().toLocaleLowerCase(),
  );

  if (duplicate) {
    throw new Error("A meter with this serial number already exists.");
  }

}

function validateMeterInput(input: ZoneMeterInput): ZoneMeterInput {
  const normalized = {
    serialNumber: input.serialNumber.trim(),
    ownerId: input.ownerId.trim(),
    tariffCategory: input.tariffCategory.trim(),
    address: input.address.trim(),
    installedAt: input.installedAt.trim(),
  };

  if (
    !normalized.serialNumber ||
    !normalized.ownerId ||
    !normalized.tariffCategory ||
    !normalized.address ||
    !normalized.installedAt
  ) {
    throw new Error("All meter fields are required.");
  }

  const installedDate = new Date(`${normalized.installedAt}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(normalized.installedAt) ||
    Number.isNaN(installedDate.getTime()) ||
    installedDate.toISOString().slice(0, 10) !== normalized.installedAt
  ) {
    throw new Error("Enter a valid installation date.");
  }

  return normalized;
}

async function writeMeterAuditLog(
  context: ZoneContext,
  meter: Meter,
  action:
    | "create"
    | "edit"
    | "activate"
    | "deactivate"
    | "status_change"
    | "import",
  details?: string,
): Promise<void> {
  const log: AuditLog = {
    id: `audit-${crypto.randomUUID()}`,
    userId: context.admin.id,
    zoneId: context.zone.id,
    action,
    entityType: "meter",
    entityId: meter.id,
    details:
      details ??
      `Meter ${meter.serialNumber} ${action === "create" ? "created" : action === "edit" ? "updated" : action === "import" ? "imported" : `status changed to ${meter.status}`}.`,
    createdAt: new Date().toISOString(),
  };

  await API.post<AuditLog>("/auditLogs", log);
}

async function createZoneMeterForContext(
  context: ZoneContext,
  input: ZoneMeterInput,
  action: "create" | "import",
): Promise<Meter> {
  const values = validateMeterInput(input);

  await Promise.all([
    getZoneCustomer(values.ownerId, context.zone.id),
    assertUniqueSerialNumber(values.serialNumber),
  ]);

  const meter: Meter = {
    id: `meter-${crypto.randomUUID()}`,
    ...values,
    zoneId: context.zone.id,
    status: "active",
    latestReadingKwh: 0,
  };
  const response = await API.post<Meter>("/meters", meter);
  await writeMeterAuditLog(context, response.data, action);

  return response.data;
}

export async function createZoneMeter(input: ZoneMeterInput): Promise<Meter> {
  return createZoneMeterForContext(await getDemoZoneContext(), input, "create");
}

export async function validateZoneMeterImport(
  inputRows: ZoneMeterImportRow[],
): Promise<CsvPreviewRow<ZoneMeterInput>[]> {
  const context = await getDemoZoneContext();
  const [customers, meters] = await Promise.all([
    getAll<User>("/users", {
      role: "customer",
      zoneId: context.zone.id,
    }),
    getAll<Meter>("/meters"),
  ]);
  const ownerIds = new Set(
    customers
      .filter(
        (customer) =>
          customer.role === "customer" && customer.zoneId === context.zone.id,
      )
      .map((customer) => customer.id),
  );
  const existingSerials = new Set(
    meters.map((meter) => meter.serialNumber.trim().toLowerCase()),
  );
  const normalizedRows = inputRows.map(({ rowNumber, value }) => ({
    rowNumber,
    value: {
      serialNumber: value.serialNumber.trim(),
      ownerId: value.ownerId.trim(),
      tariffCategory: value.tariffCategory.trim(),
      address: value.address.trim(),
      installedAt: value.installedAt.trim(),
    },
    errors: [] as string[],
  }));
  const serialCounts = new Map<string, number>();
  for (const row of normalizedRows) {
    if (!row.value.serialNumber) continue;
    const key = row.value.serialNumber.toLowerCase();
    serialCounts.set(key, (serialCounts.get(key) ?? 0) + 1);
  }

  return normalizedRows.map((row) => {
    const { value, errors } = row;
    if (!value.serialNumber) errors.push("Serial number is required.");
    if (!value.ownerId) errors.push("Owner ID is required.");
    else if (!ownerIds.has(value.ownerId)) {
      errors.push("Owner must be a customer in this zone.");
    }
    if (!value.tariffCategory) errors.push("Tariff category is required.");
    if (!value.address) errors.push("Address is required.");
    if (!value.installedAt) {
      errors.push("Installation date is required.");
    } else {
      const date = new Date(`${value.installedAt}T00:00:00Z`);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value.installedAt) ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value.installedAt
      ) {
        errors.push("Enter a valid installation date.");
      }
    }
    const serialKey = value.serialNumber.toLowerCase();
    if (serialKey && existingSerials.has(serialKey)) {
      errors.push("A meter with this serial number already exists.");
    }
    if (serialKey && (serialCounts.get(serialKey) ?? 0) > 1) {
      errors.push("Serial number is duplicated in this file.");
    }
    return { rowNumber: row.rowNumber, value, errors };
  });
}

export async function importZoneMeters(
  rows: ZoneMeterImportRow[],
): Promise<CsvImportOutcome> {
  const context = await getDemoZoneContext();
  const importedRows: number[] = [];
  const errors: Record<number, string[]> = {};
  for (const row of rows) {
    try {
      await createZoneMeterForContext(context, row.value, "import");
      importedRows.push(row.rowNumber);
    } catch (cause) {
      errors[row.rowNumber] = [
        cause instanceof Error ? cause.message : "Unable to import this meter.",
      ];
    }
  }
  return { importedRows, errors };
}

export async function bulkDeactivateZoneMeters(
  meterIds: string[],
): Promise<ZoneMeterBulkActionResult> {
  const context = await getDemoZoneContext();
  const uniqueIds = [...new Set(meterIds)];
  if (uniqueIds.length === 0) return { deactivatedCount: 0, errors: [] };

  const meters = await Promise.all(
    uniqueIds.map(async (id) => {
      const response = await API.get<Meter>(
        `/meters/${encodeURIComponent(id)}`,
      );
      return response.data;
    }),
  );
  if (meters.some((meter) => meter.zoneId !== context.zone.id)) {
    throw new Error("Some selected meters are not available in your zone.");
  }

  const activeMeters = meters.filter((meter) => meter.status === "active");
  let deactivatedCount = 0;
  const errors: string[] = [];
  for (const meter of activeMeters) {
    try {
      const response = await API.patch<Meter>(
        `/meters/${encodeURIComponent(meter.id)}`,
        { status: "inactive" },
      );
      deactivatedCount += 1;
      await writeMeterAuditLog(
        context,
        response.data,
        "deactivate",
        `Meter ${response.data.serialNumber} bulk deactivated.`,
      );
    } catch (cause) {
      errors.push(
        `${meter.serialNumber}: ${
          cause instanceof Error
            ? cause.message
            : "Unable to update or audit this meter."
        }`,
      );
    }
  }
  return { deactivatedCount, errors };
}

export async function updateZoneMeter(
  meterId: string,
  input: ZoneMeterInput,
): Promise<Meter> {
  const context = await getDemoZoneContext();
  const values = validateMeterInput(input);
  const response = await API.get<Meter>(
    `/meters/${encodeURIComponent(meterId)}`,
  );

  if (response.data.zoneId !== context.zone.id) {
    throw new Error("You cannot update a meter outside your zone.");
  }

  await Promise.all([
    getZoneCustomer(values.ownerId, context.zone.id),
    assertUniqueSerialNumber(values.serialNumber, meterId),
  ]);

  const updated = await API.patch<Meter>(
    `/meters/${encodeURIComponent(meterId)}`,
    values,
  );
  await writeMeterAuditLog(context, updated.data, "edit");

  return updated.data;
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
  const customers = users.filter(
    (user) => user.role === "customer" && user.zoneId === context.zone.id,
  );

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
    customers,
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

  const action =
    status === "active"
      ? "activate"
      : status === "inactive"
        ? "deactivate"
        : "status_change";
  await writeMeterAuditLog(context, updateResponse.data, action);

  return updateResponse.data;
}
