import API from "../../../services/http";
import type { User, RecordStatus } from "../../../shared/types";
import { getDemoZoneContext } from "./zoneMeterService";

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

async function getAllUsers(): Promise<User[]> {
  const response = await API.get<JsonServerPage<User>>("/users", {
    params: { _page: 1, _per_page: 100 },
  });

  return response.data.data;
}

export async function getZoneCustomers(): Promise<User[]> {
  const { zone } = await getDemoZoneContext();
  const users = await getAllUsers();

  return users.filter(
    (user) => user.role === "customer" && user.zoneId === zone.id,
  );
}

export async function updateZoneCustomerStatus(
  userId: string,
  status: RecordStatus,
): Promise<User> {
  const { zone } = await getDemoZoneContext();

  const response = await API.get<User>(`/users/${userId}`);
  const customer = response.data;

  if (customer.role !== "customer" || customer.zoneId !== zone.id) {
    throw new Error("This customer does not belong to your zone.");
  }

  const updated = await API.patch<User>(`/users/${userId}`, { status });
  return updated.data;
}
