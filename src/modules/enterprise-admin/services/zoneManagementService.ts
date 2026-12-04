import API from "../../../services/http";
import { getApiTablePage, type ApiTableQuery, type ApiTableResult } from "./apiTableService";
import type {
  Meter,
  MeterStatus,
  RecordStatus,
  User,
  Zone,
} from "../../../shared/types";

interface JsonServerPage<T> {
  first: number;
  prev: number | null;
  next: number | null;
  last: number;
  pages: number;
  items: number;
  data: T[];
}

export type CreateZoneInput = Pick<Zone, "id" | "name" | "code" | "status">;

export type UpdateZoneInput = Pick<Zone, "name" | "code" | "status">;

export interface ZoneStatusImpact {
  zoneAdmins: User[];
  customers: User[];
  meters: Meter[];
}

export interface ZoneUserStatusChange {
  user: User;
  previousStatus: RecordStatus;
}

export interface ZoneMeterStatusChange {
  meter: Meter;
  previousStatus: MeterStatus;
}

export interface ZoneStatusChangeResult {
  zone: Zone;
  alreadyInRequestedStatus: boolean;
  changedUsers: ZoneUserStatusChange[];
  changedMeters: ZoneMeterStatusChange[];
}

interface StatusRollback {
  endpoint: "users" | "meters";
  id: string;
  status: RecordStatus | MeterStatus;
  deactivatedAt?: string | null;
}

async function getAllRecords<T>(endpoint: string): Promise<T[]> {
  const firstResponse = await API.get<JsonServerPage<T>>(endpoint, {
    params: { _page: 1, _per_page: 100 },
  });
  const firstPage = firstResponse.data;

  if (firstPage.pages <= 1) return firstPage.data;

  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pages - 1 }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: { _page: index + 2, _per_page: 100 },
      }),
    ),
  );

  return [
    ...firstPage.data,
    ...remainingPages.flatMap((page) => page.data.data),
  ];
}

export async function getZones(): Promise<Zone[]> {
  const zones = await getAllRecords<Zone>("/zones");
  return zones.sort((left, right) => left.name.localeCompare(right.name));
}

export function getZonesPage(query: ApiTableQuery): Promise<ApiTableResult<Zone>> {
  return getApiTablePage<Zone>("/zones", {
    ...query,
    searchFields: ["name", "code", "id"],
    filters: { status: query.filters?.status ?? "" },
  });
}

export async function createZone(input: CreateZoneInput): Promise<Zone> {
  const response = await API.post<Zone>("/zones", input);
  return response.data;
}

export async function updateZone(
  zoneId: string,
  input: UpdateZoneInput,
): Promise<Zone> {
  const response = await API.patch<Zone>(
    `/zones/${encodeURIComponent(zoneId)}`,
    input,
  );

  return response.data;
}

export async function deleteZone(zoneId: string): Promise<void> {
  await API.delete(`/zones/${encodeURIComponent(zoneId)}`);
}

export async function getZoneStatusImpact(
  zoneId: string,
): Promise<ZoneStatusImpact> {
  const [users, meters] = await Promise.all([
    getAllRecords<User>("/users"),
    getAllRecords<Meter>("/meters"),
  ]);

  return {
    zoneAdmins: users.filter(
      (user) => user.zoneId === zoneId && user.role === "zoneAdmin",
    ),
    customers: users.filter(
      (user) => user.zoneId === zoneId && user.role === "customer",
    ),
    meters: meters.filter((meter) => meter.zoneId === zoneId),
  };
}

async function rollbackStatusChanges(changes: StatusRollback[]) {
  const failures: string[] = [];

  for (const change of changes.reverse()) {
    try {
      await API.patch(
        `/${change.endpoint}/${encodeURIComponent(change.id)}`,
        {
          status: change.status,
          ...(change.endpoint === "users"
            ? { deactivatedAt: change.deactivatedAt ?? null }
            : {}),
        },
      );
    } catch (error) {
      failures.push(
        `${change.endpoint} record ${change.id}: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      );
    }
  }

  return failures;
}

export async function changeZoneStatus(
  zoneId: string,
  status: Zone["status"],
): Promise<ZoneStatusChangeResult> {
  const zoneResponse = await API.get<Zone>(
    `/zones/${encodeURIComponent(zoneId)}`,
  );
  const zone = zoneResponse.data;

  if (zone.status === status) {
    return {
      zone,
      alreadyInRequestedStatus: true,
      changedUsers: [],
      changedMeters: [],
    };
  }

  if (status === "active") {
    const updatedResponse = await API.patch<Zone>(
      `/zones/${encodeURIComponent(zoneId)}`,
      { status },
    );
    return {
      zone: updatedResponse.data,
      alreadyInRequestedStatus: false,
      changedUsers: [],
      changedMeters: [],
    };
  }

  const rollback: StatusRollback[] = [];
  const changedUsers: ZoneUserStatusChange[] = [];
  const changedMeters: ZoneMeterStatusChange[] = [];

  try {
    const impact = await getZoneStatusImpact(zoneId);
    const linkedUsers = [...impact.zoneAdmins, ...impact.customers];

    for (const user of linkedUsers) {
      if (user.status === "inactive") continue;
      const response = await API.patch<User>(
        `/users/${encodeURIComponent(user.id)}`,
        {
          status: "inactive",
          deactivatedAt: new Date().toISOString(),
        },
      );
      rollback.push({
        endpoint: "users",
        id: user.id,
        status: user.status,
        deactivatedAt: user.deactivatedAt ?? null,
      });
      changedUsers.push({ user: response.data, previousStatus: user.status });
    }

    for (const meter of impact.meters) {
      if (meter.status === "inactive") continue;
      const response = await API.patch<Meter>(
        `/meters/${encodeURIComponent(meter.id)}`,
        { status: "inactive" },
      );
      rollback.push({
        endpoint: "meters",
        id: meter.id,
        status: meter.status,
      });
      changedMeters.push({ meter: response.data, previousStatus: meter.status });
    }

    const updatedResponse = await API.patch<Zone>(
      `/zones/${encodeURIComponent(zoneId)}`,
      { status },
    );

    return {
      zone: updatedResponse.data,
      alreadyInRequestedStatus: false,
      changedUsers,
      changedMeters,
    };
  } catch (error) {
    const rollbackFailures = await rollbackStatusChanges(rollback);
    if (rollbackFailures.length > 0) {
      throw new Error(
        `Zone status change failed: ${
          error instanceof Error ? error.message : "unknown error"
        }. Some related records could not be restored: ${rollbackFailures.join("; ")}`,
        { cause: error },
      );
    }
    throw error;
  }
}
