import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import type { User, UserRole, Zone, RecordStatus } from "../../../shared/types";
import { useAuth } from "../../../auth/context/useAuth";
import { createAuditLog } from "../services/enterpriseOperationsService";
import {
  createEnterpriseUser,
  getEnterpriseUsers,
  getUserZones,
  updateEnterpriseUser,
  updateEnterpriseUserStatus,
} from "../services/userManagementService";
import type {
  CreateEnterpriseUserInput,
  UpdateEnterpriseUserInput,
} from "../services/userManagementService";
import "./UserManagementPage.css";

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

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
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

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();

    return users.filter((user) => {
      const matchesSearch =
        !query ||
        user.name.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.id.toLowerCase().includes(query);

      const matchesRole = roleFilter === "all" || user.role === roleFilter;

      const matchesStatus =
        statusFilter === "all" || user.status === statusFilter;

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  const enterpriseCount = users.filter(
    (user) => user.role === "enterprise",
  ).length;

  const zoneAdminCount = users.filter(
    (user) => user.role === "zoneAdmin",
  ).length;

  const customerCount = users.filter((user) => user.role === "customer").length;

  const activeCount = users.filter((user) => user.status === "active").length;

  const handleStatusChange = async (targetUser: User) => {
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
      setSearch("");
      setRoleFilter("all");
      setStatusFilter("all");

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
    if (user.role === "enterprise") return;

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

    const duplicateEmail = users.some(
      (user) =>
        user.id !== editingUser.id && user.email.toLowerCase() === email,
    );

    if (duplicateEmail) {
      setEditError("Another user already uses this email address.");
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
      const updatedUser = await updateEnterpriseUser(editingUser.id, input);

      setUsers((previousUsers) =>
        previousUsers
          .map((user) => (user.id === updatedUser.id ? updatedUser : user))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );

      let auditSaved = false;

      if (currentUser) {
        try {
          await createAuditLog({
            userId: currentUser.id,
            zoneId: updatedUser.zoneId,
            action: "UPDATE_USER",
            entityType: "User",
            entityId: updatedUser.id,
            details: `Updated details and role for ${updatedUser.name}.`,
          });
          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record user update:", auditError);
        }
      }

      setActionMessage(
        auditSaved
          ? `${updatedUser.name} updated successfully. Audit log recorded.`
          : `${updatedUser.name} updated, but the audit log could not be saved.`,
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
            <h2>All users</h2>
            <p>
              {activeCount} active users out of {users.length} registered users.
            </p>
          </div>

          <div className="user-management-filters">
            <label className="user-search">
              <span className="user-visually-hidden">Search users</span>
              <input
                type="search"
                placeholder="Search name, email or ID..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>

            <label className="user-filter">
              <span className="user-visually-hidden">Filter by role</span>
              <select
                value={roleFilter}
                onChange={(event) =>
                  setRoleFilter(event.target.value as RoleFilter)
                }
              >
                <option value="all">All roles</option>
                <option value="enterprise">Enterprise Admin</option>
                <option value="zoneAdmin">Zone Admin</option>
                <option value="customer">Customer</option>
              </select>
            </label>

            <label className="user-filter">
              <span className="user-visually-hidden">Filter by status</span>
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as StatusFilter)
                }
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            className="ui-button ui-button--secondary"
            onClick={handleExportUsers}
            disabled={filteredUsers.length === 0}
          >
            Export CSV
          </button>

          <button
            type="button"
            className="ui-button ui-button--primary"
            onClick={() => {
              setFormError(null);
              setFormOpen(true);
            }}
          >
            + Add User
          </button>
        </div>

        {actionMessage && (
          <div className="user-table-state" role="status">
            {actionMessage}
          </div>
        )}

        {loading ? (
          <div className="user-table-state">Loading users...</div>
        ) : error ? (
          <div className="user-table-state user-table-state--error">
            <strong>Unable to load users</strong>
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
              Try again
            </button>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="user-table-state">
            <strong>No users found</strong>
            <span>Try changing your search or filters.</span>
          </div>
        ) : (
          <div className="user-table-scroll">
            <table className="user-management-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>User ID</th>
                  <th>Role</th>
                  <th>Zone</th>
                  <th>Status</th>
                  <th>Actions</th>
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
                        {user.status === "active" ? "Active" : "Inactive"}
                      </span>
                    </td>

                    <td>
                      {user.role !== "enterprise" && (
                        <button
                          type="button"
                          className="ui-button ui-button--secondary"
                          onClick={() => handleEditClick(user)}
                          disabled={updatingUserId === user.id || savingEdit}
                        >
                          Edit
                        </button>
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
                          ? "Updating..."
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

        {!loading && !error && users.length > 0 && (
          <div className="user-table-footer">
            Showing {filteredUsers.length} of {users.length} users
          </div>
        )}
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
                <h2 id="new-user-title">Create New User</h2>
                <p>Register a Zone Admin or Customer account.</p>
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
                  Full name
                  <input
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
                  Email address
                  <input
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
                  Temporary password
                  <input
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
                  Role
                  <select
                    value={newUserForm.role}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        role: event.target.value as NewUserForm["role"],
                      }))
                    }
                  >
                    <option value="customer">Customer</option>
                    <option value="zoneAdmin">Zone Admin</option>
                  </select>
                </label>

                <label>
                  Assigned zone
                  <select
                    required
                    value={newUserForm.zoneId}
                    onChange={(event) =>
                      setNewUserForm((current) => ({
                        ...current,
                        zoneId: event.target.value,
                      }))
                    }
                  >
                    <option value="">Select a zone</option>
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
                  Street address
                  <input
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
                  City
                  <input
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
                  State
                  <input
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
                  Postal code
                  <input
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
                  Cancel
                </button>

                <button
                  type="submit"
                  className="ui-button ui-button--primary"
                  disabled={creatingUser}
                >
                  {creatingUser ? "Creating..." : "Create User"}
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
                <h2 id="edit-user-title">Edit User</h2>
                <p>Update account details, role and zone assignment.</p>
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
                  Full name
                  <input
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
                  Email address
                  <input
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
                  Role
                  <select
                    value={editUserForm.role}
                    onChange={(event) =>
                      setEditUserForm((current) =>
                        current
                          ? { ...current, role: event.target.value as EditUserForm["role"] }
                          : current,
                      )
                    }
                  >
                    <option value="customer">Customer</option>
                    <option value="zoneAdmin">Zone Admin</option>
                  </select>
                </label>

                <label>
                  Assigned zone
                  <select
                    required
                    value={editUserForm.zoneId}
                    onChange={(event) =>
                      setEditUserForm((current) =>
                        current ? { ...current, zoneId: event.target.value } : current,
                      )
                    }
                  >
                    <option value="">Select a zone</option>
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
                  Postal code
                  <input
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
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ui-button ui-button--primary"
                  disabled={savingEdit}
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
