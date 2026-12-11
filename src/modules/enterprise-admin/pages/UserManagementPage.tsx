import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { TablePagination } from "../../../shared/components/TablePagination";
import { useUrlTableState } from "../../../shared/hooks/useUrlTableState";
import type { User, UserRole, Zone, RecordStatus } from "../../../shared/types";
import { useAuth } from "../../../auth/context/useAuth";
import { createAuditLog } from "../services/enterpriseOperationsService";
import {
  createEnterpriseUser,
  getEnterpriseUsers,
  getEnterpriseUsersPage,
  getUserZones,
  updateEnterpriseUser,
  updateEnterpriseUserStatus,
} from "../services/userManagementService";
import type { ApiTableResult } from "../services/apiTableService";
import type {
  CreateEnterpriseUserInput,
  UpdateEnterpriseUserInput,
} from "../services/userManagementService";
import "./UserManagementPage.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

type RoleFilter = "all" | UserRole;
type StatusFilter = "all" | "active" | "inactive";

const roleLabels: Record<UserRole, string> = {
  enterprise: "Enterprise Admin",
  zoneAdmin: "Zone Admin",
  customer: "Customer",
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected error occurred.";
}

interface NewUserForm {
  name: string;
  email: string;
  password: string;
  role: "zoneAdmin" | "customer";
  zoneId: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
}

interface EditUserForm {
  name: string;
  email: string;
  role: "zoneAdmin" | "customer";
  zoneId: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
}

const createEditForm = (user: User): EditUserForm => ({
  name: user.name,
  email: user.email,
  role: user.role as EditUserForm["role"],
  zoneId: user.zoneId ?? "",
  street: user.address.street,
  city: user.address.city,
  state: user.address.state,
  postalCode: user.address.postalCode,
});

const initialUserForm: NewUserForm = {
  name: "",
  email: "",
  password: "",
  role: "customer",
  zoneId: "",
  street: "",
  city: "",
  state: "Karnataka",
  postalCode: "",
};

export default function UserManagementPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const table = useUrlTableState("name");
  const { page, pageSize, search: tableSearch, sort, order, update: updateTable } = table;
  const [tableResult, setTableResult] = useState<ApiTableResult<User> | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const roleFilter = table.get("role", "all") as RoleFilter;
  const statusFilter = table.get("status", "all") as StatusFilter;
  const zoneFilter = table.get("zone", "all");
  const { user: currentUser } = useAuth();
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [newUserForm, setNewUserForm] =
    useState<NewUserForm>(initialUserForm);
  const [creatingUser, setCreatingUser] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editUserForm, setEditUserForm] = useState<EditUserForm | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadData = useCallback(
    () => Promise.all([getEnterpriseUsers(), getUserZones()]),
    [],
  );

  useEffect(() => {
    let active = true;

    void loadData()
      .then(([userRecords, zoneRecords]) => {
        if (active) {
          setUsers(userRecords);
          setZones(zoneRecords);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadData]);

  const zoneMap = useMemo(
    () => new Map(zones.map((zone) => [zone.id, zone.name])),
    [zones],
  );

  const filteredUsers = tableResult?.records ?? [];
  const queryKey = `${page}|${pageSize}|${tableSearch}|${sort}|${order}|${roleFilter}|${statusFilter}|${zoneFilter}`;
  const tableLoading = loadedQuery !== queryKey;

  useEffect(() => {
    let active = true;
    void getEnterpriseUsersPage({ page, pageSize, search: tableSearch, sort, order, filters: { role: roleFilter, status: statusFilter, zoneId: zoneFilter } })
      .then((result) => {
        if (!active) return;
        setTableResult(result);
        if (page > result.totalPages) updateTable({ page: result.totalPages }, false);
      })
      .catch((err: unknown) => { if (active) setError(getErrorMessage(err)); })
      .finally(() => { if (active) setLoadedQuery(queryKey); });
    return () => { active = false; };
  }, [queryKey, page, pageSize, tableSearch, sort, order, roleFilter, statusFilter, zoneFilter, updateTable, users]);

  const enterpriseCount = users.filter(
    (user) => user.role === "enterprise",
  ).length;

  const zoneAdminCount = users.filter(
    (user) => user.role === "zoneAdmin",
  ).length;

  const customerCount = users.filter((user) => user.role === "customer").length;

  const activeCount = users.filter((user) => user.status === "active").length;

  const handleStatusChange = async (targetUser: User) => {
    if (!currentUser || currentUser.role !== "enterprise") {
      setActionMessage("Only an Enterprise Admin can change account status.");
      return;
    }

    const nextStatus: RecordStatus =
      targetUser.status === "active" ? "inactive" : "active";

    const actionLabel = nextStatus === "inactive" ? "deactivate" : "activate";

    if (targetUser.id === currentUser?.id) {
      setActionMessage("You cannot change your own account status.");
      return;
    }

    const activeEnterpriseAdmins = users.filter(
      (user) => user.role === "enterprise" && user.status === "active",
    ).length;

    if (
      targetUser.role === "enterprise" &&
      targetUser.status === "active" &&
      activeEnterpriseAdmins <= 1
    ) {
      setActionMessage(
        "The last active Enterprise Admin cannot be deactivated.",
      );
      return;
    }

    if (
      !window.confirm(
        `Are you sure you want to ${actionLabel} ${targetUser.name}'s account?`,
      )
    ) {
      return;
    }

    setUpdatingUserId(targetUser.id);
    setActionMessage(null);

    try {
      const updatedUser = await updateEnterpriseUserStatus(
        targetUser.id,
        nextStatus,
        currentUser.id,
        currentUser.role,
      );

      setUsers((previousUsers) =>
        previousUsers.map((user) =>
          user.id === updatedUser.id ? updatedUser : user,
        ),
      );

      try {
        await createAuditLog({
          userId: currentUser!.id,
          zoneId: targetUser.zoneId,
          action: "CHANGE_USER_STATUS",
          entityType: "User",
          entityId: targetUser.id,
          details: `Changed ${targetUser.name}'s account status from ${targetUser.status} to ${nextStatus}.`,
        });

        setActionMessage(
          `${targetUser.name}'s account is now ${nextStatus}. Audit log recorded.`,
        );
      } catch {
        setActionMessage(
          `Account status updated, but the audit log could not be saved.`,
        );
      }
    } catch (err) {
      setActionMessage(
        `Unable to update account status: ${getErrorMessage(err)}`,
      );
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const name = newUserForm.name.trim();
    const email = newUserForm.email.trim().toLowerCase();

    if (users.some((user) => user.email.toLowerCase() === email)) {
      setFormError("A user with this email already exists.");
      return;
    }

    if (newUserForm.password.length < 8) {
      setFormError("Password must contain at least 8 characters.");
      return;
    }

    if (!newUserForm.zoneId) {
      setFormError("Please select a zone.");
      return;
    }

    setCreatingUser(true);

    const input: CreateEnterpriseUserInput = {
      id: `user-${Date.now()}`,
      name,
      email,
      password: newUserForm.password,
      role: newUserForm.role,
      zoneId: newUserForm.zoneId,
      status: "active",
      address: {
        street: newUserForm.street.trim(),
        city: newUserForm.city.trim(),
        state: newUserForm.state.trim(),
        postalCode: newUserForm.postalCode.trim(),
        country: "India",
      },
    };

    try {
      const createdUser = await createEnterpriseUser(input);

      setUsers((current) =>
        [...current, createdUser].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      let auditSaved = false;

      if (currentUser) {
        try {
          await createAuditLog({
            userId: currentUser.id,
            zoneId: createdUser.zoneId,
            action: "CREATE_USER",
            entityType: "User",
            entityId: createdUser.id,
            details: `Created ${createdUser.role} account for ${createdUser.name}.`,
          });
          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record user creation:", auditError);
        }
      }

      setActionMessage(
        auditSaved
          ? `${createdUser.name} was created successfully. Audit log recorded.`
          : `${createdUser.name} was created, but the audit log could not be saved.`,
      );
      setNewUserForm(initialUserForm);
      setFormOpen(false);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setCreatingUser(false);
    }
  };

  const handleEditClick = (user: User) => {
    if (
      !currentUser ||
      currentUser.role !== "enterprise" ||
      user.role === "enterprise" ||
      user.id === currentUser.id
    ) {
      return;
    }

    setEditingUser(user);
    setEditUserForm(createEditForm(user));
    setEditError(null);
    setActionMessage(null);
  };

  const handleUpdateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!editingUser || !editUserForm) return;

    setEditError(null);

    const name = editUserForm.name.trim();
    const email = editUserForm.email.trim().toLowerCase();

    if (!name || !email || !editUserForm.zoneId) {
      setEditError("Please complete all required fields.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEditError("Enter a valid email address.");
      return;
    }

    const duplicateEmail = users.some(
      (user) =>
        user.id !== editingUser.id && user.email.toLowerCase() === email,
    );

    if (duplicateEmail) {
      setEditError("Another user already uses this email address.");
      return;
    }

    const assignedZone = zones.find((zone) => zone.id === editUserForm.zoneId);
    if (!assignedZone || assignedZone.status !== "active") {
      setEditError("Select an active zone for this account.");
      return;
    }

    if (!currentUser || currentUser.role !== "enterprise") {
      setEditError("Only an Enterprise Admin can edit user accounts.");
      return;
    }

    setSavingEdit(true);

    const input: UpdateEnterpriseUserInput = {
      name,
      email,
      role: editUserForm.role,
      zoneId: editUserForm.zoneId,
      address: {
        street: editUserForm.street.trim(),
        city: editUserForm.city.trim(),
        state: editUserForm.state.trim(),
        postalCode: editUserForm.postalCode.trim(),
        country: "India",
      },
    };

    try {
      const { user: updatedUser, meterZoneChanges } = await updateEnterpriseUser(
        editingUser.id,
        input,
        currentUser.id,
        currentUser.role,
      );

      setUsers((previousUsers) =>
        previousUsers
          .map((user) => (user.id === updatedUser.id ? updatedUser : user))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );

      const changes: string[] = [];
      if (editingUser.name !== updatedUser.name) {
        changes.push(`name: "${editingUser.name}" -> "${updatedUser.name}"`);
      }
      if (editingUser.email !== updatedUser.email) {
        changes.push(`email: "${editingUser.email}" -> "${updatedUser.email}"`);
      }
      if (editingUser.role !== updatedUser.role) {
        changes.push(
          `role: ${roleLabels[editingUser.role]} -> ${roleLabels[updatedUser.role]}`,
        );
      }
      if (editingUser.zoneId !== updatedUser.zoneId) {
        changes.push(
          `zone: ${zoneMap.get(editingUser.zoneId ?? "") ?? "None"} -> ${zoneMap.get(updatedUser.zoneId ?? "") ?? "None"}`,
        );
      }
      for (const [label, field] of [
        ["street", "street"],
        ["city", "city"],
        ["state", "state"],
        ["postal code", "postalCode"],
      ] as const) {
        const previousValue = editingUser.address[field];
        const nextValue = updatedUser.address[field];
        if (previousValue !== nextValue) {
          changes.push(`${label}: "${previousValue}" -> "${nextValue}"`);
        }
      }

      let auditFailures = 0;
      try {
        await createAuditLog({
          userId: currentUser.id,
          zoneId: updatedUser.zoneId,
          action: "UPDATE_USER",
          entityType: "User",
          entityId: updatedUser.id,
          details: changes.length
            ? `Updated ${updatedUser.name}: ${changes.join("; ")}.`
            : `Saved ${updatedUser.name} without changing profile values.`,
        });
      } catch (auditError) {
        auditFailures += 1;
        console.error("Failed to record user update:", auditError);
      }

      for (const meterChange of meterZoneChanges) {
        try {
          await createAuditLog({
            userId: currentUser.id,
            zoneId: meterChange.zoneId,
            action: "REASSIGN_METER_ZONE",
            entityType: "Meter",
            entityId: meterChange.meterId,
            details: `Changed ${meterChange.serialNumber} zone from ${zoneMap.get(meterChange.previousZoneId) ?? meterChange.previousZoneId} (${meterChange.previousZoneId}) to ${zoneMap.get(meterChange.zoneId) ?? meterChange.zoneId} (${meterChange.zoneId}) while updating customer ${updatedUser.name}.`,
          });
        } catch (auditError) {
          auditFailures += 1;
          console.error("Failed to record meter zone reassignment:", auditError);
        }
      }

      setActionMessage(
        auditFailures === 0
          ? `${updatedUser.name} updated successfully. Audit log recorded.`
          : `${updatedUser.name} updated, but ${auditFailures} audit entr${auditFailures === 1 ? "y could" : "ies could"} not be saved.`,
      );

      setEditingUser(null);
      setEditUserForm(null);
    } catch (err) {
      setEditError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportUsers = () => {
    const headers = [
      "User ID",
      "Name",
      "Email",
      "Role",
      "Zone",
      "Status",
      "City",
      "State",
      "Postal Code",
    ];

    const rows = filteredUsers.map((user) => [
      user.id,
      user.name,
      user.email,
      roleLabels[user.role],
      user.zoneId ? (zoneMap.get(user.zoneId) ?? "Unknown zone") : "Enterprise",
      user.status,
      user.address.city,
      user.address.state,
      user.address.postalCode,
    ]);

    const escapeCsv = (value: string | number) =>
      `"${String(value).replace(/"/g, '""')}"`;

    const csvContent = [
      headers.map(escapeCsv).join(","),
      ...rows.map((row) => row.map(escapeCsv).join(",")),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `mdms-users-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  };

  return (
    <div className="user-management-page">
      <PageHeader
        title="User & Role Management"
        subtitle="View registered users, their roles, zone assignments and account status."
      />

      <section className="user-management-stats">
        <StatCard
          label="Total users"
          value={users.length}
          hint="All registered users"
        />
        <StatCard
          label="Enterprise admins"
          value={enterpriseCount}
          hint="Enterprise-level accounts"
        />
        <StatCard
          label="Zone admins"
          value={zoneAdminCount}
          hint="Zone-level administrators"
        />
        <StatCard
          label="Customers"
          value={customerCount}
          hint="Registered customers"
        />
      </section>

      <section className="user-management-panel">
        <div className="user-management-toolbar">
          <div>
            <h2><LocalizedText text={"All users"} /></h2>
            <p>
              {activeCount} <LocalizedText text={"active users out of"} />{' '}{users.length} <LocalizedText text={"registered users."} /></p>
          </div>

          <div className="user-management-filters">
            <label className="user-search">
              <span className="user-visually-hidden"><LocalizedText text={"Search users"} /></span>
              <input
                type="search"
                placeholder="Search name, email or ID..."
                value={table.search}
                onChange={(event) => table.update({ q: event.target.value })}
              />
            </label>

            <label className="user-filter">
              <span className="user-visually-hidden"><LocalizedText text={"Filter by role"} /></span>
              <select
                value={roleFilter}
                onChange={(event) => table.update({ role: event.target.value })}
              >
                <option value="all"><LocalizedText text={"All roles"} /></option>
                <option value="enterprise"><LocalizedText text={"Enterprise Admin"} /></option>
                <option value="zoneAdmin"><LocalizedText text={"Zone Admin"} /></option>
                <option value="customer"><LocalizedText text={"Customer"} /></option>
              </select>
            </label>

            <label className="user-filter">
              <span className="user-visually-hidden"><LocalizedText text={"Filter by status"} /></span>
              <select
                value={statusFilter}
                onChange={(event) => table.update({ status: event.target.value })}
              >
                <option value="all"><LocalizedText text={"All statuses"} /></option>
                <option value="active"><LocalizedText text={"Active"} /></option>
                <option value="inactive"><LocalizedText text={"Inactive"} /></option>
              </select>
            </label>
            <label className="user-filter">
              <span className="user-visually-hidden"><LocalizedText text={"Filter by zone"} /></span>
              <select value={zoneFilter} onChange={(event) => table.update({ zone: event.target.value })}>
                <option value="all"><LocalizedText text={"All zones"} /></option>
                {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
              </select>
            </label>
            <label className="user-filter">
              <span className="user-visually-hidden"><LocalizedText text={"Sort users"} /></span>
              <select value={table.sort} onChange={(event) => table.update({ sort: event.target.value })}>
                <option value="name"><LocalizedText text={"Name"} /></option><option value="email"><LocalizedText text={"Email"} /></option><option value="role"><LocalizedText text={"Role"} /></option><option value="status"><LocalizedText text={"Status"} /></option>
              </select>
            </label>
            <label className="user-filter">
              <span className="user-visually-hidden"><LocalizedText text={"Sort direction"} /></span>
              <select value={table.order} onChange={(event) => table.update({ order: event.target.value })}>
                <option value="asc"><LocalizedText text={"Ascending"} /></option><option value="desc"><LocalizedText text={"Descending"} /></option>
              </select>
            </label>
          </div>

          <button
            type="button"
            className="ui-button ui-button--secondary"
            onClick={handleExportUsers}
            disabled={filteredUsers.length === 0}
          >
            <LocalizedText text={"Export CSV"} /></button>

          <button
            type="button"
            className="ui-button ui-button--primary"
            onClick={() => {
              setFormError(null);
              setFormOpen(true);
            }}
          >
            <LocalizedText text={"+ Add User"} /></button>
        </div>

        {actionMessage && (
          <div className="user-table-state" role="status">
            {actionMessage}
          </div>
        )}

        {loading || tableLoading ? (
          <div className="user-table-state"><LocalizedText text={"Loading users..."} /></div>
        ) : error ? (
          <div className="user-table-state user-table-state--error">
            <strong><LocalizedText text={"Unable to load users"} /></strong>
            <span>{error}</span>
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => {
                setLoading(true);
                setError(null);
                void loadData()
                  .then(([userRecords, zoneRecords]) => {
                    setUsers(userRecords);
                    setZones(zoneRecords);
                  })
                  .catch((err: unknown) => setError(getErrorMessage(err)))
                  .finally(() => setLoading(false));
              }}
            >
              <LocalizedText text={"Try again"} /></button>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="user-table-state">
            <strong><LocalizedText text={"No users found"} /></strong>
            <span><LocalizedText text={"Try changing your search or filters."} /></span>
          </div>
        ) : (
          <div className="user-table-scroll">
            <table className="user-management-table">
              <thead>
                <tr>
                  <th><LocalizedText text={"User"} /></th>
                  <th><LocalizedText text={"User ID"} /></th>
                  <th><LocalizedText text={"Role"} /></th>
                  <th><LocalizedText text={"Zone"} /></th>
                  <th><LocalizedText text={"Status"} /></th>
                  <th><LocalizedText text={"Actions"} /></th>
                </tr>
              </thead>

              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="user-identity">
                        <span className="user-avatar">
                          {user.name.charAt(0).toUpperCase()}
                        </span>
                        <span className="user-identity-details">
                          <strong>{user.name}</strong>
                          <span>{user.email}</span>
                        </span>
                      </div>
                    </td>

                    <td className="user-id-cell">{user.id}</td>

                    <td>
                      <span className={`user-role user-role--${user.role}`}>
                        {roleLabels[user.role]}
                      </span>
                    </td>

                    <td>
                      {user.zoneId
                        ? (zoneMap.get(user.zoneId) ?? "Unknown zone")
                        : "—"}
                    </td>

                    <td>
                      <span
                        className={`user-status user-status--${user.status}`}
                      >
                        <span className="user-status-dot" />
                        {user.status === "active" ? <LocalizedText text={"Active"} /> : <LocalizedText text={"Inactive"} />}
                      </span>
                    </td>

                    <td>
                      {user.role !== "enterprise" &&
                        user.id !== currentUser?.id &&
                        currentUser?.role === "enterprise" && (
                        <button
                          type="button"
                          className="ui-button ui-button--secondary"
                          onClick={() => handleEditClick(user)}
                          disabled={updatingUserId === user.id || savingEdit}
                        >
                          <LocalizedText text={"Edit"} /></button>
                      )}
                      <button
                        type="button"
                        className="ui-button ui-button--secondary"
                        disabled={
                          updatingUserId === user.id ||
                          user.id === currentUser?.id ||
                          (user.role === "enterprise" &&
                            user.status === "active" &&
                            users.filter(
                              (item) =>
                                item.role === "enterprise" &&
                                item.status === "active",
                            ).length <= 1)
                        }
                        title={
                          user.id === currentUser?.id
                            ? "You cannot change your own account status."
                            : undefined
                        }
                        onClick={() => void handleStatusChange(user)}
                      >
                        {updatingUserId === user.id
                          ? <LocalizedText text={"Updating..."} />
                          : user.status === "active"
                            ? "Deactivate"
                            : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tableResult && <TablePagination page={tableResult.page} pageSize={tableResult.pageSize} totalItems={tableResult.totalItems} totalPages={tableResult.totalPages} onPageChange={(page) => table.update({ page }, false)} onPageSizeChange={(pageSize) => table.update({ page: 1, pageSize }, false)} />}
      </section>

      {formOpen && (
        <div className="user-modal-backdrop">
          <section
            className="user-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-user-title"
          >
            <div className="user-modal-header">
              <div>
                <h2 id="new-user-title"><LocalizedText text={"Create New User"} /></h2>
                <p><LocalizedText text={"Register a Zone Admin or Customer account."} /></p>
              </div>

              <button
                type="button"
                onClick={() => setFormOpen(false)}
                disabled={creatingUser}
                aria-label="Close form"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreateUser}>
              <div className="user-modal-body">
                {formError && (
                  <div className="user-form-error" role="alert">
                    {formError}
                  </div>
                )}

                <label>
                  <LocalizedText text={"Full name"} /><input
                    required
                    value={newUserForm.name}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"Email address"} /><input
                    type="email"
                    required
                    value={newUserForm.email}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"Temporary password"} /><input
                    type="password"
                    minLength={8}
                    required
                    value={newUserForm.password}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        password: event.target.value,
                      }))
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"Role"} /><select
                    value={newUserForm.role}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        role: event.target.value as NewUserForm["role"],
                      }))
                    }
                  >
                    <option value="customer"><LocalizedText text={"Customer"} /></option>
                    <option value="zoneAdmin"><LocalizedText text={"Zone Admin"} /></option>
                  </select>
                </label>

                <label>
                  <LocalizedText text={"Assigned zone"} /><select
                    required
                    value={newUserForm.zoneId}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        zoneId: event.target.value,
                      }))
                    }
                  >
                    <option value=""><LocalizedText text={"Select a zone"} /></option>
                    {zones
                      .filter((zone) => zone.status === "active")
                      .map((zone) => (
                        <option key={zone.id} value={zone.id}>
                          {zone.name}
                        </option>
                      ))}
                  </select>
                </label>

                <label>
                  <LocalizedText text={"Street address"} /><input
                    required
                    value={newUserForm.street}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        street: event.target.value,
                      }))
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"City"} /><input
                    required
                    value={newUserForm.city}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        city: event.target.value,
                      }))
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"State"} /><input
                    required
                    value={newUserForm.state}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        state: event.target.value,
                      }))
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"Postal code"} /><input
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={newUserForm.postalCode}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        postalCode: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <div className="user-modal-footer">
                <button
                  type="button"
                  className="ui-button ui-button--secondary"
                  disabled={creatingUser}
                  onClick={() => setFormOpen(false)}
                >
                  <LocalizedText text={"Cancel"} /></button>

                <button
                  type="submit"
                  className="ui-button ui-button--primary"
                  disabled={creatingUser}
                >
                  {creatingUser ? <LocalizedText text={"Creating..."} /> : <LocalizedText text={"Create User"} />}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editingUser && editUserForm && (
        <div className="user-modal-backdrop">
          <section
            className="user-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-user-title"
          >
            <div className="user-modal-header">
              <div>
                <h2 id="edit-user-title"><LocalizedText text={"Edit User"} /></h2>
                <p><LocalizedText text={"Update account details, role and zone assignment."} /></p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingUser(null);
                  setEditUserForm(null);
                }}
                disabled={savingEdit}
                aria-label="Close form"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleUpdateUser}>
              <div className="user-modal-body">
                {editError && (
                  <div className="user-form-error" role="alert">
                    {editError}
                  </div>
                )}

                <label>
                  <LocalizedText text={"Full name"} /><input
                    required
                    value={editUserForm.name}
                    onChange={(event) =>
                      setEditUserForm((current) =>
                        current ? { ...current, name: event.target.value } : current,
                      )
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"Email address"} /><input
                    type="email"
                    required
                    value={editUserForm.email}
                    onChange={(event) =>
                      setEditUserForm((current) =>
                        current ? { ...current, email: event.target.value } : current,
                      )
                    }
                  />
                </label>

                <label>
                  <LocalizedText text={"Role"} /><select
                    value={editUserForm.role}
                    onChange={(event) =>
                      setEditUserForm((current) =>
                        current
                          ? { ...current, role: event.target.value as EditUserForm["role"] }
                          : current,
                      )
                    }
                  >
                    <option value="customer"><LocalizedText text={"Customer"} /></option>
                    <option value="zoneAdmin"><LocalizedText text={"Zone Admin"} /></option>
                  </select>
                </label>

                <label>
                  <LocalizedText text={"Assigned zone"} /><select
                    required
                    value={editUserForm.zoneId}
                    onChange={(event) =>
                      setEditUserForm((current) =>
                        current ? { ...current, zoneId: event.target.value } : current,
                      )
                    }
                  >
                    <option value=""><LocalizedText text={"Select a zone"} /></option>
                    {zones
                      .filter(
                        (zone) =>
                          zone.status === "active" || zone.id === editUserForm.zoneId,
                      )
                      .map((zone) => (
                        <option key={zone.id} value={zone.id}>
                          {zone.name}
                        </option>
                      ))}
                  </select>
                </label>

                {editingUser.role === "customer" &&
                  editUserForm.role === "customer" &&
                  editUserForm.zoneId !== editingUser.zoneId && (
                    <p className="user-form-note">
                      <LocalizedText text={"This customer's current meters will move to the selected zone. Historical bills and readings will remain unchanged."} /></p>
                  )}

                {([
                  ["Street address", "street"],
                  ["City", "city"],
                  ["State", "state"],
                ] as const).map(([label, field]) => (
                  <label key={field}>
                    {label}
                    <input
                      required
                      value={editUserForm[field]}
                      onChange={(event) =>
                        setEditUserForm((current) =>
                          current ? { ...current, [field]: event.target.value } : current,
                        )
                      }
                    />
                  </label>
                ))}

                <label>
                  <LocalizedText text={"Postal code"} /><input
                    required
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={editUserForm.postalCode}
                    onChange={(event) =>
                      setEditUserForm((current) =>
                        current
                          ? { ...current, postalCode: event.target.value }
                          : current,
                      )
                    }
                  />
                </label>
              </div>

              <div className="user-modal-footer">
                <button
                  type="button"
                  className="ui-button ui-button--secondary"
                  disabled={savingEdit}
                  onClick={() => {
                    setEditingUser(null);
                    setEditUserForm(null);
                  }}
                >
                  <LocalizedText text={"Cancel"} /></button>
                <button
                  type="submit"
                  className="ui-button ui-button--primary"
                  disabled={savingEdit}
                >
                  {savingEdit ? <LocalizedText text={"Saving..."} /> : <LocalizedText text={"Save Changes"} />}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
