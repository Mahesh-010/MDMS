import API from "../../../services/http";
import type { User, RecordStatus } from "../../../shared/types";
import { getDemoZoneContext } from "./zoneMeterService";

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

async function getAllUsers(zoneId: string): Promise<User[]> {
  const response = await API.get<JsonServerPage<User>>("/users", {
    params: { zoneId, _page: 1, _per_page: 100 },
  });

  return response.data.data;
}

export async function getZoneCustomers(): Promise<User[]> {
  const { zone } = await getDemoZoneContext();
  const users = await getAllUsers(zone.id);

  return users.filter(
    (user) => user.role === "customer" && user.zoneId === zone.id,
  );
}

export async function createZoneCustomer(input: {
  id: string;
  name: string;
  email: string;
  password: string;
  zoneId: string;
  address: User["address"];
}): Promise<User> {
  const { zone } = await getDemoZoneContext();
  if (input.zoneId !== zone.id) {
    throw new Error("You can only create customers in your assigned zone.");
  }
  const duplicate = await API.get<User[]>("/users", { params: { email: input.email } });
  if (duplicate.data.some((user) => user.email.toLowerCase() === input.email.toLowerCase())) {
    throw new Error("An account already uses this email address.");
  }
  const response = await API.post<User>("/users", {
    ...input,
    role: "customer",
    status: "active",
    createdAt: new Date().toISOString(),
    deactivatedAt: null,
  });
  return response.data;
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

  const updated = await API.patch<User>(`/users/${userId}`, {
    status,
    deactivatedAt: status === "inactive" ? new Date().toISOString() : null,
  });
  return updated.data;
}
