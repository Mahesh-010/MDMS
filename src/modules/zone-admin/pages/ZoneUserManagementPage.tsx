import { useEffect, useMemo, useState } from "react";
import type { User, RecordStatus } from "../../../shared/types";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import {
  getZoneCustomers,
  updateZoneCustomerStatus,
} from "../services/zoneUserService";
import "./ZoneAdminPages.css";

type StatusFilter = "all" | RecordStatus;

export default function ZoneUserManagementPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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
    } catch {
      setError("Could not update customer status. Please try again.");
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) return <Loader size="large" />;

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="User Management"
        subtitle="View and manage customers registered in your zone."
      />

      {error && <div className="zone-error-message">{error}</div>}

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
    </div>
  );
}
