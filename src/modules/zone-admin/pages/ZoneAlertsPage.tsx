import { useEffect, useState } from "react";
import { useAuth } from "../../../auth/context/useAuth";
import type {
  Alert,
  AlertSeverity,
  AlertStatus,
} from "../../../shared/types";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import { createAuditLog } from "../../enterprise-admin/services/enterpriseOperationsService";
import {
  getZoneAlerts,
  updateZoneAlertStatus,
} from "../services/zoneAdminService";
import type { ZoneAlertStats } from "../services/zoneAdminService";
import "./ZoneAdminPages.css";

type AlertFilter<T> = "all" | T;

const EMPTY_STATS: ZoneAlertStats = {
  total: 0,
  open: 0,
  acknowledged: 0,
  resolved: 0,
};

export default function ZoneAlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [severity, setSeverity] = useState<AlertFilter<AlertSeverity>>("all");
  const [status, setStatus] = useState<AlertFilter<AlertStatus>>("all");
  const [stats, setStats] = useState(EMPTY_STATS);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const { user: actor } = useAuth();

  useEffect(() => {
    let active = true;

    void getZoneAlerts({ severity, status })
      .then((result) => {
        if (!active) return;
        setAlerts(result.alerts);
        setStats(result.stats);
        setTotalItems(result.totalItems);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load zone alerts.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [severity, status, reloadToken]);

  async function changeStatus(alert: Alert, nextStatus: AlertStatus) {
    setUpdatingId(alert.id);
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const updated = await updateZoneAlertStatus(alert.id, nextStatus);
      if (actor) {
        try {
          await createAuditLog({
            userId: actor.id,
            zoneId: alert.zoneId,
            action:
              nextStatus === "acknowledged"
                ? "ACKNOWLEDGE_ALERT"
                : "RESOLVE_ALERT",
            entityType: "Alert",
            entityId: updated.id,
            details: `Changed alert "${updated.title}" status from ${alert.status} to ${updated.status}.`,
          });
          setNotice("Alert updated and recorded in the audit log.");
        } catch (auditError) {
          console.error("Failed to record zone alert update:", auditError);
          setNotice("Alert updated, but its audit entry could not be saved.");
        }
      }
      setReloadToken((current) => current + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update this alert. Please try again.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) return <Loader size="large" />;

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Alerts"
        subtitle="Monitor and manage alerts generated in your zone."
      />

      {error && <div className="zone-error-message" role="alert">{error}</div>}
      {notice && <div className="zone-success-message" role="status">{notice}</div>}

      <div className="zone-stats-grid">
        <StatCard label="Total Alerts" value={stats.total} />
        <StatCard label="Open" value={stats.open} />
        <StatCard label="Acknowledged" value={stats.acknowledged} />
        <StatCard label="Resolved" value={stats.resolved} />
      </div>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2>Zone Alerts</h2>
            <p>Review alert details and update their progress.</p>
          </div>
        </div>

        <div className="zone-filter-row">
          <select
            className="zone-filter-select"
            value={severity}
            onChange={(event) => {
              setLoading(true);
              setError("");
              setSeverity(event.target.value as AlertFilter<AlertSeverity>);
            }}
            aria-label="Filter by severity"
          >
            <option value="all">All severities</option>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
          </select>
          <select
            className="zone-filter-select"
            value={status}
            onChange={(event) => {
              setLoading(true);
              setError("");
              setStatus(event.target.value as AlertFilter<AlertStatus>);
            }}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
          </select>
          <span className="zone-result-count">{totalItems} alerts</span>
        </div>

        <div className="zone-alert-list" aria-busy={loading}>
          {alerts.map((alert) => (
            <article className="zone-alert-item" key={alert.id}>
              <div className="zone-alert-main">
                <div className="zone-alert-heading">
                  <h3>{alert.title}</h3>
                  <span className={`zone-severity-badge ${alert.severity}`}>
                    {alert.severity}
                  </span>
                </div>

                <p>{alert.message}</p>

                <div className="zone-alert-meta">
                  <span>Alert ID: {alert.id}</span>
                  <span>Meter: {alert.meterId ?? "Not specified"}</span>
                  <span>
                    {new Date(alert.createdAt).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              <div className="zone-alert-actions">
                <span className={`zone-status-badge ${alert.status}`}>
                  {alert.status}
                </span>
                {alert.status === "open" && (
                  <button
                    className="ui-button ui-button--secondary"
                    type="button"
                    disabled={updatingId === alert.id}
                    onClick={() =>
                      void changeStatus(alert, "acknowledged")
                    }
                  >
                    {updatingId === alert.id ? "Updating..." : "Acknowledge"}
                  </button>
                )}
                {alert.status !== "resolved" && (
                  <button
                    className="ui-button ui-button--primary"
                    type="button"
                    disabled={updatingId === alert.id}
                    onClick={() => void changeStatus(alert, "resolved")}
                  >
                    {updatingId === alert.id ? "Updating..." : "Resolve"}
                  </button>
                )}
              </div>
            </article>
          ))}

          {alerts.length === 0 && (
            <div className="zone-empty-state">
              No alerts found for these filters.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
