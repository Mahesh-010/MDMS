import { useEffect, useMemo, useState } from "react";
import type { Alert, AlertStatus } from "../../../shared/types";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import {
  getZoneAlerts,
  updateZoneAlertStatus,
} from "../services/zoneAdminService";
import "./ZoneAdminPages.css";

type AlertFilter = "all" | AlertStatus;

export default function ZoneAlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [filter, setFilter] = useState<AlertFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getZoneAlerts()
      .then((data) => {
        if (active) setAlerts(data);
      })
      .catch(() => {
        if (active) setError("Unable to load alerts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredAlerts = useMemo(
    () =>
      filter === "all"
        ? alerts
        : alerts.filter((alert) => alert.status === filter),
    [alerts, filter],
  );

  const openCount = alerts.filter((a) => a.status === "open").length;
  const acknowledgedCount = alerts.filter(
    (a) => a.status === "acknowledged",
  ).length;
  const resolvedCount = alerts.filter((a) => a.status === "resolved").length;

  async function changeStatus(alert: Alert, status: AlertStatus) {
    setUpdatingId(alert.id);
    setError("");

    try {
      const updated = await updateZoneAlertStatus(alert.id, status);

      setAlerts((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch {
      setError("Unable to update this alert. Please try again.");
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

      {error && <div className="zone-error-message">{error}</div>}

      <div className="zone-stats-grid">
        <StatCard label="Total Alerts" value={alerts.length} />
        <StatCard label="Open" value={openCount} />
        <StatCard label="Acknowledged" value={acknowledgedCount} />
        <StatCard label="Resolved" value={resolvedCount} />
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
            value={filter}
            onChange={(event) => setFilter(event.target.value as AlertFilter)}
          >
            <option value="all">All alerts</option>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
          </select>
          <span className="zone-result-count">
            {filteredAlerts.length} alerts
          </span>
        </div>

        <div className="zone-alert-list">
          {filteredAlerts.map((alert) => (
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

                <select
                  className="zone-filter-select"
                  value={alert.status}
                  disabled={updatingId === alert.id}
                  onChange={(event) =>
                    void changeStatus(alert, event.target.value as AlertStatus)
                  }
                  aria-label={`Update status for ${alert.title}`}
                >
                  <option value="open">Open</option>
                  <option value="acknowledged">Acknowledged</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
            </article>
          ))}

          {filteredAlerts.length === 0 && (
            <div className="zone-empty-state">
              No alerts found for this filter.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
