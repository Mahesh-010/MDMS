import API from "../../../services/http";
import type {
  AuditLog,
  MailPreview,
  RecordStatus,
  User,
} from "../../../shared/types";
import { hashPassword } from "../../../shared/services/passwordService";
import { getDemoZoneContext } from "./zoneMeterService";
import type { CsvImportOutcome, CsvPreviewRow } from "../components/csv";

interface JsonServerPage<T> {
  pages: number;
  items: number;
  data: T[];
}

export interface ZoneCustomerInput {
  name: string;
  email: string;
  phone: string;
}

export interface ZoneCustomerImportRow {
  rowNumber: number;
  value: ZoneCustomerInput;
}

export interface ZoneCustomerBulkActionResult {
  deactivatedCount: number;
  errors: string[];
}

export interface ZoneCustomerRecord extends User {
  phone: string;
  deactivatedAt: string | null;
}

export type ZoneCustomerSortField = "name" | "email" | "phone";

export interface ZoneCustomersQuery {
  search: string;
  status: RecordStatus | "all";
  sort: ZoneCustomerSortField;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}

export interface ZoneCustomerStats {
  total: number;
  active: number;
  inactive: number;
}

type CustomerWhere = Record<string, unknown> & { or?: CustomerWhere[] };

async function getAllUsers(): Promise<User[]> {
  const firstResponse = await API.get<JsonServerPage<User>>("/users", {
    params: { _page: 1, _per_page: 100 },
  });
  const firstPage = firstResponse.data;
  if ((firstPage.pages ?? 1) <= 1) return firstPage.data;

  const remaining = await Promise.all(
    Array.from({ length: firstPage.pages - 1 }, (_, index) =>
      API.get<JsonServerPage<User>>("/users", {
        params: { _page: index + 2, _per_page: 100 },
      }),
    ),
  );
  return [
    ...firstPage.data,
    ...remaining.flatMap((response) => response.data.data),
  ];
}

function validateInput(input: ZoneCustomerInput): ZoneCustomerInput {
  const normalized = {
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
  };

  if (!normalized.name || !normalized.email || !normalized.phone) {
    throw new Error("Name, email, and phone are required.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) {
    throw new Error("Enter a valid email address.");
  }
  if (!/^\+?[0-9()\-\s]{7,20}$/.test(normalized.phone)) {
    throw new Error("Enter a valid phone number.");
  }
  return normalized;
}

async function assertUniqueEmail(
  email: string,
  excludeUserId?: string,
): Promise<void> {
  const users = await getAllUsers();
  const duplicate = users.find(
    (user) =>
      user.id !== excludeUserId &&
      user.email.trim().toLowerCase() === email.toLowerCase(),
  );
  if (duplicate) {
    throw new Error("An account with this email address already exists.");
  }
}

function generateTemporaryPassword(): string {
  const randomBytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function writeAuditLog(
  adminId: string,
  zoneId: string,
  customer: User,
  action: "create" | "edit" | "activate" | "deactivate" | "import",
  details?: string,
): Promise<void> {
  const log: AuditLog = {
    id: `audit-${crypto.randomUUID()}`,
    userId: adminId,
    zoneId,
    action,
    entityType: "user",
    entityId: customer.id,
    details:
      details ??
      `Customer ${customer.email} ${action === "create" ? "created" : action === "edit" ? "updated" : action === "activate" ? "activated" : action === "import" ? "imported" : "deactivated"}.`,
    createdAt: new Date().toISOString(),
  };
  await API.post<AuditLog>("/auditLogs", log);
}

async function queueCredentialsMail(
  customer: User,
  temporaryPassword: string,
): Promise<void> {
  const mail: MailPreview = {
    id: `mail-${crypto.randomUUID()}`,
    userId: customer.id,
    to: customer.email,
    subject: "Your MDMS account credentials",
    body: `Hello ${customer.name},\n\nYour MDMS account has been created. Use ${customer.email} and the temporary password below to sign in:\n\n${temporaryPassword}\n\nPlease change your password after signing in.`,
    status: "queued",
    createdAt: new Date().toISOString(),
  };
  await API.post<MailPreview>("/mails", mail);
}

function toCustomerRecord(user: User): ZoneCustomerRecord {
  const safeUser = { ...user };
  delete safeUser.passwordHash;

  return {
    ...safeUser,
    phone: user.phone ?? "",
    deactivatedAt: user.deactivatedAt ?? null,
  };
}

async function getCustomerCount(
  zoneId: string,
  status?: RecordStatus,
): Promise<number> {
  const where: CustomerWhere = {
    role: { eq: "customer" },
    zoneId: { eq: zoneId },
  };
  if (status) where.status = { eq: status };

  const response = await API.get<JsonServerPage<User>>("/users", {
    params: {
      _where: JSON.stringify(where),
      _page: 1,
      _per_page: 1,
    },
  });
  return response.data.items;
}

export async function getZoneCustomers(
  query: ZoneCustomersQuery,
): Promise<{
  customers: ZoneCustomerRecord[];
  totalItems: number;
  stats: ZoneCustomerStats;
}> {
  const { zone } = await getDemoZoneContext();
  const where: CustomerWhere = {
    role: { eq: "customer" },
    zoneId: { eq: zone.id },
  };
  if (query.status !== "all") where.status = { eq: query.status };

  const search = query.search.trim();
  if (search) {
    where.or = ["name", "email", "phone", "id"].map((field) => ({
      [field]: { contains: search },
    }));
  }

  const [pageResponse, total, active, inactive] = await Promise.all([
    API.get<JsonServerPage<User>>("/users", {
      params: {
        _where: JSON.stringify(where),
        _sort: `${query.order === "desc" ? "-" : ""}${query.sort}`,
        _page: query.page,
        _per_page: query.pageSize,
      },
    }),
    getCustomerCount(zone.id),
    getCustomerCount(zone.id, "active"),
    getCustomerCount(zone.id, "inactive"),
  ]);

  return {
    customers: pageResponse.data.data.map(toCustomerRecord),
    totalItems: pageResponse.data.items,
    stats: { total, active, inactive },
  };
}

async function createZoneCustomerForContext(
  context: Awaited<ReturnType<typeof getDemoZoneContext>>,
  input: ZoneCustomerInput,
  action: "create" | "import",
): Promise<ZoneCustomerRecord> {
  const { admin, zone } = context;
  const values = validateInput(input);
  await assertUniqueEmail(values.email);

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const customer: User = {
    id: `customer-${crypto.randomUUID()}`,
    ...values,
    passwordHash,
    role: "customer",
    zoneId: zone.id,
    status: "active",
    address: {
      street: "",
      city: zone.name,
      state: "Karnataka",
      postalCode: "",
      country: "India",
    },
    deactivatedAt: null,
  };
  const response = await API.post<User>("/users", customer);

  await Promise.all([
    writeAuditLog(admin.id, zone.id, response.data, action),
    queueCredentialsMail(response.data, temporaryPassword),
  ]);
  return toCustomerRecord(response.data);
}

export async function createZoneCustomer(
  input: ZoneCustomerInput,
): Promise<ZoneCustomerRecord> {
  return createZoneCustomerForContext(
    await getDemoZoneContext(),
    input,
    "create",
  );
}

export async function validateZoneCustomerImport(
  inputRows: ZoneCustomerImportRow[],
): Promise<CsvPreviewRow<ZoneCustomerInput>[]> {
  const { zone } = await getDemoZoneContext();
  const users = await getAllUsers();
  const existingEmails = new Set(
    users.map((user) => user.email.trim().toLowerCase()),
  );
  const normalizedRows = inputRows.map(({ rowNumber, value }) => ({
    rowNumber,
    value: {
      name: value.name.trim(),
      email: value.email.trim().toLowerCase(),
      phone: value.phone.trim(),
    },
    errors: [] as string[],
  }));
  const emailCounts = new Map<string, number>();
  for (const row of normalizedRows) {
    if (!row.value.email) continue;
    emailCounts.set(
      row.value.email,
      (emailCounts.get(row.value.email) ?? 0) + 1,
    );
  }

  return normalizedRows.map((row) => {
    const { value, errors } = row;
    if (!value.name) errors.push("Name is required.");
    if (!value.email) {
      errors.push("Email is required.");
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) {
      errors.push("Enter a valid email address.");
    } else if (existingEmails.has(value.email)) {
      errors.push("An account with this email already exists.");
    }
    if (!value.phone) {
      errors.push("Phone number is required.");
    } else if (!/^\+?[0-9()\-\s]{7,20}$/.test(value.phone)) {
      errors.push("Enter a valid phone number.");
    }
    if (value.email && (emailCounts.get(value.email) ?? 0) > 1) {
      errors.push("Email is duplicated in this file.");
    }
    if (!zone.id) {
      errors.push("Unable to determine the assigned zone.");
    }
    return { rowNumber: row.rowNumber, value, errors };
  });
}

export async function importZoneCustomers(
  rows: ZoneCustomerImportRow[],
): Promise<CsvImportOutcome> {
  const context = await getDemoZoneContext();
  const importedRows: number[] = [];
  const errors: Record<number, string[]> = {};
  for (const row of rows) {
    try {
      await createZoneCustomerForContext(context, row.value, "import");
      importedRows.push(row.rowNumber);
    } catch (cause) {
      errors[row.rowNumber] = [
        cause instanceof Error
          ? cause.message
          : "Unable to import this customer.",
      ];
    }
  }
  return { importedRows, errors };
}

export async function bulkDeactivateZoneCustomers(
  customerIds: string[],
): Promise<ZoneCustomerBulkActionResult> {
  const { admin, zone } = await getDemoZoneContext();
  const uniqueIds = [...new Set(customerIds)];
  if (uniqueIds.length === 0) return { deactivatedCount: 0, errors: [] };

  const customers = await Promise.all(
    uniqueIds.map(async (id) => {
      const response = await API.get<User>(
        `/users/${encodeURIComponent(id)}`,
      );
      return response.data;
    }),
  );
  if (
    customers.some(
      (customer) =>
        customer.role !== "customer" || customer.zoneId !== zone.id,
    )
  ) {
    throw new Error("Some selected customers are not available in your zone.");
  }

  const activeCustomers = customers.filter(
    (customer) => customer.status === "active",
  );
  let deactivatedCount = 0;
  const errors: string[] = [];
  for (const customer of activeCustomers) {
    try {
      const response = await API.patch<User>(
        `/users/${encodeURIComponent(customer.id)}`,
        { status: "inactive", deactivatedAt: new Date().toISOString() },
      );
      deactivatedCount += 1;
      await writeAuditLog(
        admin.id,
        zone.id,
        response.data,
        "deactivate",
        `Customer ${response.data.email} bulk deactivated.`,
      );
    } catch (cause) {
      errors.push(
        `${customer.email}: ${
          cause instanceof Error
            ? cause.message
            : "Unable to update or audit this customer."
        }`,
      );
    }
  }
  return { deactivatedCount, errors };
}

export async function updateZoneCustomer(
  userId: string,
  input: ZoneCustomerInput,
): Promise<ZoneCustomerRecord> {
  const { admin, zone } = await getDemoZoneContext();
  const values = validateInput(input);
  const response = await API.get<User>(`/users/${encodeURIComponent(userId)}`);
  const customer = response.data;

  if (customer.role !== "customer" || customer.zoneId !== zone.id) {
    throw new Error("This customer does not belong to your zone.");
  }
  await assertUniqueEmail(values.email, customer.id);

  const updated = await API.patch<User>(
    `/users/${encodeURIComponent(userId)}`,
    values,
  );
  await writeAuditLog(admin.id, zone.id, updated.data, "edit");
  return toCustomerRecord(updated.data);
}

export async function updateZoneCustomerStatus(
  userId: string,
  status: RecordStatus,
): Promise<ZoneCustomerRecord> {
  const { admin, zone } = await getDemoZoneContext();
  const response = await API.get<User>(`/users/${encodeURIComponent(userId)}`);
  const customer = response.data;

  if (customer.role !== "customer" || customer.zoneId !== zone.id) {
    throw new Error("This customer does not belong to your zone.");
  }

  const updated = await API.patch<User>(
    `/users/${encodeURIComponent(userId)}`,
    {
      status,
      deactivatedAt: status === "inactive" ? new Date().toISOString() : null,
    },
  );
  await writeAuditLog(
    admin.id,
    zone.id,
    updated.data,
    status === "active" ? "activate" : "deactivate",
  );
  return toCustomerRecord(updated.data);
}
