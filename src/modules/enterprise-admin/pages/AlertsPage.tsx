import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { TablePagination } from "../../../shared/components/TablePagination";
import { useUrlTableState } from "../../../shared/hooks/useUrlTableState";
import type { Alert, AlertStatus } from "../../../shared/types";
import { useAuth } from "../../../auth/context/useAuth";
import { createAuditLog } from "../services/enterpriseOperationsService";
import {
  getEnterpriseAlerts,
  getEnterpriseAlertsPage,
  updateAlertStatus,
} from "../services/enterpriseOperationsService";
import type { ApiTableResult } from "../services/apiTableService";
import "./EnterpriseOperations.css";

type StatusFilter = "all" | AlertStatus;
type SeverityFilter = "all" | Alert["severity"];

function dateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Invalid date" : date.toLocaleString();
}

export default function AlertsPage() {
  const { user } = useAuth();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const table = useUrlTableState("createdAt");
  const { page, pageSize, search: tableSearch, sort, order, update: updateTable } = table;
  const [tableResult, setTableResult] = useState<ApiTableResult<Alert> | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const statusFilter = table.get("status", "all") as StatusFilter;
  const severityFilter = table.get("severity", "all") as SeverityFilter;
  const tableQueryKey = `${page}|${pageSize}|${tableSearch}|${sort}|${order}|${statusFilter}|${severityFilter}`;
  const tableLoading = loadedQuery !== tableQueryKey;

  const loadAlerts = useCallback(() => getEnterpriseAlerts(), []);

  useEffect(() => {
    let active = true;

    void loadAlerts()
      .then((result) => {
        if (active) setAlerts(result);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load alerts.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadAlerts]);

  const filteredAlerts = tableResult?.records ?? [];

  useEffect(() => {
    let active = true;
    void getEnterpriseAlertsPage({ page, pageSize, search: tableSearch, sort, order, filters: { status: statusFilter, severity: severityFilter } })
      .then((result) => {
        if (!active) return;
        setTableResult(result);
        if (page > result.totalPages) updateTable({ page: result.totalPages }, false);
      })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : "Unable to load alerts."); })
      .finally(() => { if (active) setLoadedQuery(tableQueryKey); });
    return () => { active = false; };
  }, [tableQueryKey, page, pageSize, tableSearch, sort, order, statusFilter, severityFilter, updateTable, alerts]);

  async function changeStatus(alert: Alert, status: AlertStatus) {
    setSavingId(alert.id);
    setError(null);
    setSuccess(null);

    try {
      const updated = await updateAlertStatus(alert.id, status);
      let auditSaved = false;

      if (user) {
        try {
          await createAuditLog({
            userId: user.id,
            zoneId: alert.zoneId || null,
            action:
              status === "acknowledged" ? "ACKNOWLEDGE_ALERT" : "RESOLVE_ALERT",
            entityType: "Alert",
            entityId: updated.id,
            details: `Changed alert "${updated.title}" status from ${alert.status} to ${updated.status}.`,
          });

          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record alert audit log:", auditError);
        }
      }
      setAlerts((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setSuccess(
        auditSaved
          ? `Alert ${alert.id} marked as ${status}.`
          : `Alert ${alert.id} updated, but its audit entry could not be saved.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update alert.");
    } finally {
      setSavingId(null);
    }
  }

  const openCount = alerts.filter((item) => item.status === "open").length;
  const acknowledgedCount = alerts.filter(
    (item) => item.status === "acknowledged",
  ).length;
  const criticalCount = alerts.filter(
    (item) => item.severity === "critical" && item.status !== "resolved",
  ).length;

  return (
    <div className="enterprise-operations">
      <PageHeader
        title="Enterprise Alerts"
        subtitle="Monitor and manage alerts generated across all distribution zones."
        actions={[
          {
            label: "Refresh",
            variant: "secondary",
            onClick: () => {
              setLoading(true);
              setError(null);
              void loadAlerts()
                .then(setAlerts)
                .catch((err: unknown) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Unable to load alerts.",
                  );
                })
                .finally(() => setLoading(false));
            },
          },
        ]}
      />

      {error && (
        <div className="enterprise-message enterprise-message--error">
          {error}
        </div>
      )}
      {success && (
        <div className="enterprise-message enterprise-message--success">
          {success}
        </div>
      )}

      <section className="enterprise-stats">
        <StatCard label="Total alerts" value={alerts.length} />
        <StatCard label="Open alerts" value={openCount} />
        <StatCard label="Acknowledged" value={acknowledgedCount} />
        <StatCard label="Unresolved critical" value={criticalCount} />
      </section>

      <section className="enterprise-panel">
        <div className="enterprise-panel-heading">
          <div>
            <h2>All alerts</h2>
            <p>Review alert details and update their status.</p>
          </div>
        </div>

        <div className="enterprise-toolbar">
          <input
            type="search"
            placeholder="Search title, message, ID or zone..."
            value={table.search}
            onChange={(event) => table.update({ q: event.target.value })}
            aria-label="Search alerts"
          />

          <select
            value={severityFilter}
            onChange={(event) => table.update({ severity: event.target.value })}
            aria-label="Filter by severity"
          >
            <option value="all">All severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>

          <select
            value={statusFilter}
            onChange={(event) => table.update({ status: event.target.value })}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
          </select>
          <select aria-label="Sort alerts by" value={table.sort} onChange={(event) => table.update({ sort: event.target.value })}>
            <option value="createdAt">Created</option><option value="severity">Severity</option><option value="status">Status</option>
          </select>
          <select aria-label="Sort direction" value={table.order} onChange={(event) => table.update({ order: event.target.value })}>
            <option value="desc">Descending</option><option value="asc">Ascending</option>
          </select>
        </div>

        {loading || tableLoading ? (
          <div className="enterprise-state">Loading alerts...</div>
        ) : filteredAlerts.length === 0 ? (
          <div className="enterprise-state">
            <strong>No alerts found</strong>
            <span>Try changing your filters or search.</span>
          </div>
        ) : (
          <div className="enterprise-table-wrap">
            <table className="enterprise-table">
              <thead>
                <tr>
                  <th>Alert</th>
                  <th>Zone</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAlerts.map((alert) => (
                  <tr key={alert.id}>
                    <td>
                      <strong>{alert.title}</strong>
                      <div className="enterprise-muted">{alert.message}</div>
                      <small className="enterprise-muted">{alert.id}</small>
                    </td>
                    <td>{alert.zoneId}</td>
                    <td>
                      <span
                        className={`enterprise-pill ${
                          alert.severity === "critical"
                            ? "enterprise-pill--danger"
                            : alert.severity === "warning"
                              ? "enterprise-pill--warning"
                              : "enterprise-pill--info"
                        }`}
                      >
                        {alert.severity}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`enterprise-pill ${
                          alert.status === "resolved"
                            ? "enterprise-pill--success"
                            : alert.status === "acknowledged"
                              ? "enterprise-pill--info"
                              : "enterprise-pill--warning"
                        }`}
                      >
                        {alert.status}
                      </span>
                    </td>
                    <td>{dateTime(alert.createdAt)}</td>
                    <td>
                      <div className="enterprise-actions">
                        {alert.status === "open" && (
                          <button
                            className="enterprise-small-button"
                            type="button"
                            disabled={savingId === alert.id}
                            onClick={() =>
                              void changeStatus(alert, "acknowledged")
                            }
                          >
                            Acknowledge
                          </button>
                        )}

                        {alert.status !== "resolved" && (
                          <button
                            className="enterprise-small-button"
                            type="button"
                            disabled={savingId === alert.id}
                            onClick={() => void changeStatus(alert, "resolved")}
                          >
                            Resolve
                          </button>
                        )}

                        {savingId === alert.id && (
                          <span className="enterprise-muted">Saving...</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tableResult && <TablePagination page={tableResult.page} pageSize={tableResult.pageSize} totalItems={tableResult.totalItems} totalPages={tableResult.totalPages} onPageChange={(page) => table.update({ page }, false)} onPageSizeChange={(pageSize) => table.update({ page: 1, pageSize }, false)} />}
      </section>
    </div>
  );
}
