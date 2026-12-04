import API from "../../../services/http";
import { getApiTablePage, type ApiTableQuery, type ApiTableResult } from "./apiTableService";
import type { Meter, User, UserRole, Zone, RecordStatus } from "../../../shared/types";

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

async function getAllRecords<T>(endpoint: string): Promise<T[]> {
  const firstResponse = await API.get<JsonServerPage<T>>(endpoint, {
    params: { _page: 1, _per_page: 100 },
  });

  const firstPage = firstResponse.data;
  const records = [...firstPage.data];

  if (firstPage.pages <= 1) {
    return records;
  }

  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pages - 1 }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: {
          _page: index + 2,
          _per_page: 100,
        },
      }),
    ),
  );

  remainingPages.forEach((response) => {
    records.push(...response.data.data);
  });

  return records;
}

export async function getEnterpriseUsers(): Promise<User[]> {
  return getAllRecords<User>("/users");
}

export function getEnterpriseUsersPage(query: ApiTableQuery): Promise<ApiTableResult<User>> {
  return getApiTablePage<User>("/users", {
    ...query,
    searchFields: ["name", "email", "id", "zoneId"],
    filters: {
      role: query.filters?.role ?? "",
      status: query.filters?.status ?? "",
      zoneId: query.filters?.zoneId ?? "",
    },
  });
}

export async function getUserZones(): Promise<Zone[]> {
  return getAllRecords<Zone>("/zones");
}

export async function updateEnterpriseUserStatus(
  userId: string,
  status: RecordStatus,
  actorId: string,
  actorRole: UserRole,
): Promise<User> {
  if (actorRole !== "enterprise") {
    throw new Error("Only an Enterprise Admin can change account status.");
  }

  const [users, zones] = await Promise.all([
    getAllRecords<User>("/users"),
    status === "active" ? getAllRecords<Zone>("/zones") : Promise.resolve([]),
  ]);
  const actor = users.find((user) => user.id === actorId);
  if (actor?.role !== "enterprise" || actor.status !== "active") {
    throw new Error("Only an active Enterprise Admin can change account status.");
  }
  const target = users.find((user) => user.id === userId);
  if (!target) throw new Error("The selected user could not be found.");
  if (target.id === actorId) {
    throw new Error("You cannot change your own account status.");
  }
  if (
    status === "inactive" &&
    target.role === "enterprise" &&
    target.status === "active" &&
    users.filter((user) => user.role === "enterprise" && user.status === "active")
      .length <= 1
  ) {
    throw new Error("The last active Enterprise Admin cannot be deactivated.");
  }
  if (
    status === "active" &&
    target.role !== "enterprise" &&
    (!target.zoneId ||
      !zones.some((zone) => zone.id === target.zoneId && zone.status === "active"))
  ) {
    throw new Error("A user cannot be activated while assigned to an inactive zone.");
  }

  const response = await API.patch<User>(
    `/users/${encodeURIComponent(userId)}`,
    status === "inactive"
      ? { status, deactivatedAt: new Date().toISOString() }
      : { status },
  );

  return response.data;
}

export interface CreateEnterpriseUserInput {
  id: string;
  name: string;
  email: string;
  password: string;
  role: Exclude<User["role"], "enterprise">;
  zoneId: string | null;
  status: RecordStatus;
  address: User["address"];
}

export async function createEnterpriseUser(
  input: CreateEnterpriseUserInput,
): Promise<User> {
  const [users, zones] = await Promise.all([
    getAllRecords<User>("/users"),
    getAllRecords<Zone>("/zones"),
  ]);
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Enter a valid email address.");
  }
  if (users.some((user) => user.email.trim().toLowerCase() === normalizedEmail)) {
    throw new Error("An account already uses this email address.");
  }
  if (
    !input.zoneId ||
    !zones.some((zone) => zone.id === input.zoneId && zone.status === "active")
  ) {
    throw new Error("Select an active zone for this account.");
  }
  const response = await API.post<User>("/users", {
    ...input,
    email: normalizedEmail,
    createdAt: new Date().toISOString(),
    deactivatedAt: null,
  });
  return response.data;
}

export async function deleteEnterpriseUser(userId: string): Promise<void> {
  await API.delete(`/users/${encodeURIComponent(userId)}`);
}

export interface UpdateEnterpriseUserInput {
  name: string;
  email: string;
  role: Exclude<User["role"], "enterprise">;
  zoneId: string | null;
  address: User["address"];
}

export interface CustomerMeterZoneChange {
  meterId: string;
  serialNumber: string;
  previousZoneId: string;
  zoneId: string;
}

export interface UpdateEnterpriseUserResult {
  user: User;
  meterZoneChanges: CustomerMeterZoneChange[];
}

const isValidEmail = (email: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export async function updateEnterpriseUser(
  userId: string,
  input: UpdateEnterpriseUserInput,
  actorId: string,
  actorRole: UserRole,
): Promise<UpdateEnterpriseUserResult> {
  if (actorRole !== "enterprise") {
    throw new Error("Only an Enterprise Admin can edit user accounts.");
  }
  if (userId === actorId) {
    throw new Error("You cannot change your own account details or role.");
  }

  const [users, zones] = await Promise.all([
    getAllRecords<User>("/users"),
    getAllRecords<Zone>("/zones"),
  ]);
  const actor = users.find((user) => user.id === actorId);
  if (
    actorRole !== "enterprise" ||
    actor?.role !== "enterprise" ||
    actor.status !== "active"
  ) {
    throw new Error("Only an active Enterprise Admin can edit user accounts.");
  }
  const currentUser = users.find((user) => user.id === userId);
  if (!currentUser) throw new Error("The selected user could not be found.");
  if (currentUser.role === "enterprise") {
    throw new Error("Enterprise Admin accounts cannot be edited here.");
  }

  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (input.role !== "zoneAdmin" && input.role !== "customer") {
    throw new Error("Select a valid user role.");
  }
  if (!name || !email || !input.zoneId) {
    throw new Error("Name, email, role, and zone are required.");
  }
  if (!isValidEmail(email)) throw new Error("Enter a valid email address.");
  if (
    users.some(
      (user) =>
        user.id !== userId && user.email.trim().toLowerCase() === email,
    )
  ) {
    throw new Error("Another user already uses this email address.");
  }
  const zoneId = input.zoneId.trim();
  if (!zones.some((zone) => zone.id === zoneId && zone.status === "active")) {
    throw new Error("Select an active zone for this account.");
  }
  if (
    !input.address.street.trim() ||
    !input.address.city.trim() ||
    !input.address.state.trim() ||
    !/^\d{6}$/.test(input.address.postalCode.trim())
  ) {
    throw new Error("Complete the address fields and enter a valid 6-digit postal code.");
  }

  const needsMeterCheck =
    currentUser.role === "customer" &&
    (input.role === "zoneAdmin" || currentUser.zoneId !== zoneId);
  const ownedMeters = needsMeterCheck
    ? await getAllRecords<Meter>("/meters").then((meters) =>
        meters.filter((meter) => meter.ownerId === userId),
      )
    : [];
  if (input.role === "zoneAdmin" && ownedMeters.length > 0) {
    throw new Error(
      "Reassign this customer's meters before changing their role to Zone Admin.",
    );
  }

  const meterZoneChanges =
    currentUser.role === "customer" &&
    input.role === "customer" &&
    currentUser.zoneId !== zoneId
      ? ownedMeters
          .filter((meter) => meter.zoneId !== zoneId)
          .map((meter) => ({
            meterId: meter.id,
            serialNumber: meter.serialNumber,
            previousZoneId: meter.zoneId,
            zoneId,
          }))
      : [];
  const patchedMeters: CustomerMeterZoneChange[] = [];

  try {
    for (const change of meterZoneChanges) {
      patchedMeters.push(change);
      await API.patch<Meter>(
        `/meters/${encodeURIComponent(change.meterId)}`,
        { zoneId: change.zoneId },
      );
    }

    const response = await API.patch<User>(
      `/users/${encodeURIComponent(userId)}`,
      { ...input, name, email, zoneId },
    );
    return { user: response.data, meterZoneChanges };
  } catch (error) {
    const rollbackResults = await Promise.allSettled(
      patchedMeters.map((change) =>
        API.patch<Meter>(
          `/meters/${encodeURIComponent(change.meterId)}`,
          { zoneId: change.previousZoneId },
        ),
      ),
    );
    if (rollbackResults.some((result) => result.status === "rejected")) {
      throw new Error(
        "User update failed and one or more meter assignments could not be rolled back. Check the records before retrying.",
        { cause: error },
      );
    }
    throw new Error(
      error instanceof Error ? error.message : "The user update failed.",
      { cause: error },
    );
  }
}
