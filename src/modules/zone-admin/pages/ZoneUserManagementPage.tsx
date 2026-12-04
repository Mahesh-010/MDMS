import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "../../../auth/context/useAuth";
import type { User, RecordStatus } from "../../../shared/types";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import { queueMailPreview } from "../../../auth/services/mailPreview";
import { createAuditLog } from "../../enterprise-admin/services/enterpriseOperationsService";
import {
  createZoneCustomer,
  getZoneCustomers,
  updateZoneCustomerStatus,
} from "../services/zoneUserService";
import { getDemoZoneContext } from "../services/zoneMeterService";
import "./ZoneAdminPages.css";
import "../../enterprise-admin/pages/ZoneManagementPage.css";

type StatusFilter = "all" | RecordStatus;

export default function ZoneUserManagementPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [customerForm, setCustomerForm] = useState({ name: "", email: "", street: "", city: "", state: "", postalCode: "" });
  const { user: actor } = useAuth();

  useEffect(() => {
    let active = true;

    getZoneCustomers()
      .then((data) => {
        if (active) setUsers(data);
      })
      .catch(() => {
        if (active) setError("Unable to load customers. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();

    return users.filter((user) => {
      const matchesSearch =
        !query ||
        user.name.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.id.toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "all" || user.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [users, search, statusFilter]);

  const activeCount = users.filter((user) => user.status === "active").length;
  const inactiveCount = users.length - activeCount;

  async function handleStatusChange(user: User) {
    const nextStatus: RecordStatus =
      user.status === "active" ? "inactive" : "active";

    const confirmed = window.confirm(
      `Are you sure you want to ${nextStatus === "active" ? "activate" : "deactivate"} ${user.name}?`,
    );

    if (!confirmed) return;

    setUpdatingId(user.id);
    setError("");

    try {
      const updatedUser = await updateZoneCustomerStatus(user.id, nextStatus);

      setUsers((current) =>
        current.map((item) =>
          item.id === updatedUser.id ? updatedUser : item,
        ),
      );
      if (!actor) {
        setNotice("Customer status updated, but no signed-in actor was available to record the audit entry.");
      } else {
        try {
          await createAuditLog({
            userId: actor.id,
            zoneId: actor.zoneId,
            action: "CHANGE_USER_STATUS",
            entityType: "User",
            entityId: updatedUser.id,
            details: `Changed ${updatedUser.name}'s account status from ${user.status} to ${nextStatus}.`,
          });
          setNotice(`${updatedUser.name}'s status changed and recorded in the audit log.`);
        } catch (auditError) {
          console.error("Failed to record customer status change:", auditError);
          setNotice("Customer status updated, but its audit entry could not be saved.");
        }
      }
    } catch {
      setError("Could not update customer status. Please try again.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleCreateCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError("");
    setCreating(true);
    try {
      const { zone } = await getDemoZoneContext();
      const temporaryPassword = `${crypto.randomUUID().slice(0, 8)}A9!`;
      const created = await createZoneCustomer({
        id: `user-${crypto.randomUUID()}`,
        name: customerForm.name.trim(),
        email: customerForm.email.trim().toLowerCase(),
        password: temporaryPassword,
        zoneId: zone.id,
        address: {
          street: customerForm.street.trim(),
          city: customerForm.city.trim(),
          state: customerForm.state.trim(),
          postalCode: customerForm.postalCode.trim(),
          country: "India",
        },
      });
      setUsers((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
      let auditSaved = false;
      if (actor) {
        try {
          await createAuditLog({
            userId: actor.id,
            zoneId: zone.id,
            action: "CREATE_USER",
            entityType: "User",
            entityId: created.id,
            details: `Created customer account for ${created.name}.`,
          });
          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record customer creation:", auditError);
        }
      }
      setNotice(
        auditSaved
          ? `${created.name}'s account was created and recorded in the audit log.`
          : `${created.name}'s account was created, but its audit entry could not be saved.`,
      );
      await queueMailPreview({
        to: created.email,
        subject: "Your MDMS account is ready",
        body: `Hello ${created.name}, your customer account has been created. Temporary password: ${temporaryPassword}. Please sign in and change it.`,
      });
      setCreateOpen(false);
      setCustomerForm({ name: "", email: "", street: "", city: "", state: "", postalCode: "" });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Unable to create customer.");
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <Loader size="large" />;

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="User Management"
        subtitle="View and manage customers registered in your zone."
        actions={[{ label: "Add Customer", variant: "primary", onClick: () => { setCreateError(""); setCreateOpen(true); } }]}
      />

      {error && <div className="zone-error-message">{error}</div>}
      {notice && <div className="zone-success-message" role="status">{notice}</div>}

      <div className="zone-stats-grid">
        <StatCard label="Total Customers" value={users.length} />
        <StatCard label="Active Customers" value={activeCount} />
        <StatCard label="Inactive Customers" value={inactiveCount} />
      </div>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2>Customers</h2>
            <p>Search and manage customer accounts.</p>
          </div>
          <span className="zone-result-count">
            {filteredUsers.length} results
          </span>
        </div>

        <div className="zone-filter-row">
          <input
            className="zone-search-input"
            type="search"
            placeholder="Search by name, email or customer ID..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <select
            className="zone-filter-select"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as StatusFilter)
            }
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div className="zone-table-wrapper">
          <table className="zone-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Customer ID</th>
                <th>Email</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.name}</strong>
                  </td>
                  <td>{user.id}</td>
                  <td>{user.email}</td>
                  <td>
                    <span className={`zone-status-badge ${user.status}`}>
                      {user.status}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="zone-action-button"
                      disabled={updatingId === user.id}
                      onClick={() => void handleStatusChange(user)}
                    >
                      {updatingId === user.id
                        ? "Updating..."
                        : user.status === "active"
                          ? "Deactivate"
                          : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}

              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="zone-empty-state">
                    No customers found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {createOpen && (
        <div className="zone-modal-backdrop" role="presentation">
          <section className="zone-modal" role="dialog" aria-modal="true" aria-labelledby="create-customer-title">
            <h2 id="create-customer-title">Create customer account</h2>
            <p>Credentials are added to the JSON Server mail preview.</p>
            <form onSubmit={handleCreateCustomer}>
              {createError && <div className="zone-error-message" role="alert">{createError}</div>}
              {([
                ["Full name", "name"], ["Email", "email"], ["Street address", "street"],
                ["City", "city"], ["State", "state"], ["Postal code", "postalCode"],
              ] as const).map(([label, field]) => (
                <label className="zone-form-field" key={field}>
                  <span>{label}</span>
                  <input
                    required
                    type={field === "email" ? "email" : "text"}
                    value={customerForm[field]}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, [field]: event.target.value }))}
                  />
                </label>
              ))}
              <div className="zone-modal-footer">
                <button type="button" className="ui-button ui-button--secondary" disabled={creating} onClick={() => setCreateOpen(false)}>Cancel</button>
                <button type="submit" className="ui-button ui-button--primary" disabled={creating}>{creating ? "Creating..." : "Create customer"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
