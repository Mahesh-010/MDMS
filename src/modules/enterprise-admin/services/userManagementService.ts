import API from "../../../services/http";
import type { User, Zone, RecordStatus } from "../../../shared/types";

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

export async function getUserZones(): Promise<Zone[]> {
  return getAllRecords<Zone>("/zones");
}

export async function updateEnterpriseUserStatus(
  userId: string,
  status: RecordStatus,
): Promise<User> {
  const response = await API.patch<User>(`/users/${userId}`, {
    status,
  });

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
  const existing = await API.get<User[]>("/users", {
    params: { email: input.email.trim().toLowerCase() },
  });
  if (
    existing.data.some(
      (user) => user.email.toLowerCase() === input.email.trim().toLowerCase(),
    )
  ) {
    throw new Error("An account already uses this email address.");
  }
  const response = await API.post<User>("/users", input);
  return response.data;
}

export interface UpdateEnterpriseUserInput {
  name: string;
  email: string;
  role: Exclude<User["role"], "enterprise">;
  zoneId: string | null;
  address: User["address"];
}

export async function updateEnterpriseUser(
  userId: string,
  input: UpdateEnterpriseUserInput,
): Promise<User> {
  const response = await API.patch<User>(`/users/${userId}`, input);
  return response.data;
}
