import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { TablePagination } from "../../../shared/components/TablePagination";
import { useUrlTableState } from "../../../shared/hooks/useUrlTableState";
import { formatDateTime } from "../../../shared/utils/formatDate";
import type { Alert, AlertStatus, Zone } from "../../../shared/types";
import {
  getEnterpriseAlerts,
  getEnterpriseAlertsPage,
  getEnterpriseZones,
} from "../services/enterpriseOperationsService";
import type { ApiTableResult } from "../services/apiTableService";
import "./EnterpriseOperations.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

type StatusFilter = "all" | AlertStatus;
type SeverityFilter = "all" | Alert["severity"];

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const table = useUrlTableState("createdAt");
  const { page, pageSize, search: tableSearch, sort, order, update: updateTable } = table;
  const [tableResult, setTableResult] = useState<ApiTableResult<Alert> | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const zoneFilter = table.get("zoneId", "all");
  const statusFilter = table.get("status", "all") as StatusFilter;
  const severityFilter = table.get("severity", "all") as SeverityFilter;
  const tableQueryKey = `${page}|${pageSize}|${tableSearch}|${sort}|${order}|${zoneFilter}|${statusFilter}|${severityFilter}`;
  const tableLoading = loadedQuery !== tableQueryKey;

  const loadAlertsAndZones = useCallback(
    () => Promise.all([getEnterpriseAlerts(), getEnterpriseZones()]),
    [],
  );

  useEffect(() => {
    let active = true;

    void loadAlertsAndZones()
      .then(([alertList, zoneList]) => {
        if (!active) return;
        setAlerts(alertList);
        setZones(zoneList);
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
  }, [loadAlertsAndZones]);

  const filteredAlerts = tableResult?.records ?? [];
  const zoneNameMap = useMemo(
    () => new Map(zones.map((zone) => [zone.id, zone.name])),
    [zones],
  );

  useEffect(() => {
    let active = true;
    void getEnterpriseAlertsPage({
      page,
      pageSize,
      search: tableSearch,
      sort,
      order,
      filters: {
        zoneId: zoneFilter,
        status: statusFilter,
        severity: severityFilter,
      },
    })
      .then((result) => {
        if (!active) return;
        setTableResult(result);
        if (page > result.totalPages) updateTable({ page: result.totalPages }, false);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Unable to load alerts.");
        }
      })
      .finally(() => {
        if (active) setLoadedQuery(tableQueryKey);
      });
    return () => {
      active = false;
    };
  }, [
    tableQueryKey,
    page,
    pageSize,
    tableSearch,
    sort,
    order,
    zoneFilter,
    statusFilter,
    severityFilter,
    updateTable,
    alerts,
  ]);

  const openCount = alerts.filter((item) => item.status === "open").length;
  const acknowledgedCount = alerts.filter(
    (item) => item.status === "acknowledged",
  ).length;
  const openCriticalCount = alerts.filter(
    (item) => item.severity === "critical" && item.status === "open",
  ).length;

  return (
    <div className="enterprise-operations">
      <PageHeader
        title="Enterprise Alerts"
        subtitle="Monitor alerts generated across all distribution zones (read-only)."
        actions={[
          {
            label: "Refresh",
            variant: "secondary",
            onClick: () => {
              setLoading(true);
              setError(null);
              void loadAlertsAndZones()
                .then(([alertList, zoneList]) => {
                  setAlerts(alertList);
                  setZones(zoneList);
                })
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

      <section className="enterprise-stats">
        <StatCard label="Total alerts" value={alerts.length} />
        <StatCard label="Open alerts" value={openCount} />
        <StatCard label="Acknowledged" value={acknowledgedCount} />
        <StatCard label="Open critical" value={openCriticalCount} />
      </section>

      <section className="enterprise-panel">
        <div className="enterprise-panel-heading">
          <div>
            <h2><LocalizedText text={"All alerts"} /></h2>
            <p><LocalizedText text={"View-only alert log across all zones."} /></p>
          </div>
        </div>

        <div className="enterprise-toolbar">
          <input
            type="search"
            placeholder="Search rule, message, ID, meter or zone..."
            value={table.search}
            onChange={(event) => table.update({ q: event.target.value })}
            aria-label="Search alerts"
          />

          <select
            value={zoneFilter}
            onChange={(event) => table.update({ zoneId: event.target.value })}
            aria-label="Filter by zone"
          >
            <option value="all"><LocalizedText text={"All zones"} /></option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(event) => table.update({ severity: event.target.value })}
            aria-label="Filter by severity"
          >
            <option value="all"><LocalizedText text={"All severities"} /></option>
            <option value="critical"><LocalizedText text={"Critical"} /></option>
            <option value="warning"><LocalizedText text={"Warning"} /></option>
            <option value="info"><LocalizedText text={"Info"} /></option>
          </select>

          <select
            value={statusFilter}
            onChange={(event) => table.update({ status: event.target.value })}
            aria-label="Filter by status"
          >
            <option value="all"><LocalizedText text={"All statuses"} /></option>
            <option value="open"><LocalizedText text={"Open"} /></option>
            <option value="acknowledged"><LocalizedText text={"Acknowledged"} /></option>
            <option value="resolved"><LocalizedText text={"Resolved"} /></option>
          </select>
          <select
            aria-label="Sort alerts by"
            value={table.sort}
            onChange={(event) => table.update({ sort: event.target.value })}
          >
            <option value="createdAt"><LocalizedText text={"Time"} /></option>
            <option value="severity"><LocalizedText text={"Severity"} /></option>
            <option value="status"><LocalizedText text={"Status"} /></option>
          </select>
          <select
            aria-label="Sort direction"
            value={table.order}
            onChange={(event) => table.update({ order: event.target.value })}
          >
            <option value="desc"><LocalizedText text={"Descending"} /></option>
            <option value="asc"><LocalizedText text={"Ascending"} /></option>
          </select>
        </div>

        {loading || tableLoading ? (
          <div className="enterprise-state"><LocalizedText text={"Loading alerts..."} /></div>
        ) : filteredAlerts.length === 0 ? (
          <div className="enterprise-state">
            <strong><LocalizedText text={"No alerts found"} /></strong>
            <span><LocalizedText text={"Try changing your filters or search."} /></span>
          </div>
        ) : (
          <div className="enterprise-table-wrap">
            <table className="enterprise-table">
              <thead>
                <tr>
                  <th><LocalizedText text={"Time"} /></th>
                  <th><LocalizedText text={"Zone"} /></th>
                  <th><LocalizedText text={"Meter"} /></th>
                  <th><LocalizedText text={"Rule"} /></th>
                  <th><LocalizedText text={"Severity"} /></th>
                  <th><LocalizedText text={"Status"} /></th>
                </tr>
              </thead>
              <tbody>
                {filteredAlerts.map((alert) => (
                  <tr key={alert.id}>
                    <td>{formatDateTime(alert.createdAt)}</td>
                    <td>{zoneNameMap.get(alert.zoneId) ?? alert.zoneId}</td>
                    <td>{alert.meterId ?? "Not specified"}</td>
                    <td>
                      <strong>{alert.title}</strong>
                      <div className="enterprise-muted">{alert.message}</div>
                      {alert.note && (
                        <small className="enterprise-muted">
                          <LocalizedText text={"Note:"} />{' '}{alert.note}
                          {alert.updatedBy ? ` (${alert.updatedBy})` : ""}
                        </small>
                      )}
                    </td>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tableResult && (
          <TablePagination
            page={tableResult.page}
            pageSize={tableResult.pageSize}
            totalItems={tableResult.totalItems}
            totalPages={tableResult.totalPages}
            onPageChange={(nextPage) => table.update({ page: nextPage }, false)}
            onPageSizeChange={(nextSize) =>
              table.update({ page: 1, pageSize: nextSize }, false)
            }
          />
        )}
      </section>
    </div>
  );
}
