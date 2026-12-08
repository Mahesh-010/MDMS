import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import { usePolling } from "../../../shared/hooks/usePolling";

import {
  getZoneDashboard,
  type ZoneDashboardData,
} from "../services/zoneMeterService";

import "./ZoneAdminPages.css";

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value);
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to load zone dashboard.";
}

export default function ZoneDashboardPage() {
  const [data, setData] = useState<ZoneDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const result = await getZoneDashboard();

        if (active) {
          setData(result);
          setLastSyncedAt(new Date().toISOString());
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  const pollZoneDashboard = useCallback(async () => {
    const result = await getZoneDashboard();
    setData(result);
    setLastSyncedAt(new Date().toISOString());
  }, []);

  usePolling(pollZoneDashboard, 10_000, {
    enabled: Boolean(data) && !loading,
  });

  if (loading) {
    return (
      <div className="zone-page-loading">
        <Loader label="Loading zone dashboard..." size="large" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="zone-admin-page">
        <PageHeader
          title="Zone Dashboard"
          subtitle="Zone operations overview."
        />

        <div className="zone-message zone-message--error" role="alert">
          {error ?? "Dashboard data is unavailable."}
        </div>
      </div>
    );
  }

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Zone Dashboard"
        subtitle="Monitor customers, meters, billing and alerts in your zone."
      />

      <section className="zone-welcome">
        <div>
          <span className="zone-eyebrow">ZONE ADMINISTRATION</span>

          <h2>{data.context.zone.name} Zone</h2>

          <p>
            Zone code: {data.context.zone.code}
            {" · "}
            Administrator: {data.context.admin.name}
          </p>
        </div>

        <span className="zone-demo-note">
          {lastSyncedAt
            ? `Last synced ${formatTime(lastSyncedAt)}`
            : "Demo zone view"}
        </span>
      </section>

      <section className="zone-stats-grid">
        <StatCard
          label="Customers"
          value={data.customerCount}
          hint={`${data.activeCustomerCount} active · ${data.customerCount - data.activeCustomerCount} inactive`}
        />

        <StatCard
          label="Active meters"
          value={data.activeMeters}
          hint={`${data.totalMeters} total meters in this zone`}
        />

        <StatCard
          label="Monthly consumption"
          value={`${formatNumber(data.monthlyConsumption)} kWh`}
          hint="Latest available monthly zone total"
        />

        <StatCard
          label="Open alerts"
          value={data.openAlertCount}
          hint={`${data.criticalAlertCount} open critical alerts`}
        />

        <StatCard
          label="Meters under maintenance"
          value={data.maintenanceMeters}
          hint="Requires attention"
        />

        <StatCard
          label="Pending bills total"
          value={formatCurrency(data.pendingBillTotal)}
          hint={`${data.pendingBillCount} pending bill${data.pendingBillCount === 1 ? "" : "s"}`}
        />
      </section>

      <section className="zone-panels-grid">
        <article className="zone-panel">
          <div className="zone-panel-heading">
            <div>
              <h2>Meter status</h2>
              <p>Current meter distribution</p>
            </div>
          </div>

          <div className="zone-status-list">
            <div>
              <span className="zone-dot zone-dot--active" />
              Active meters
              <strong>{data.activeMeters}</strong>
            </div>

            <div>
              <span className="zone-dot zone-dot--inactive" />
              Inactive meters
              <strong>{data.inactiveMeters}</strong>
            </div>

            <div>
              <span className="zone-dot zone-dot--maintenance" />
              Under maintenance
              <strong>{data.maintenanceMeters}</strong>
            </div>
          </div>

          <Link className="zone-inline-link" to="/zone/meters">
            Manage meters →
          </Link>
        </article>

        <article className="zone-panel">
          <div className="zone-panel-heading">
            <div>
              <h2>Recent alerts</h2>
              <p>Latest open alerts raised in this zone</p>
            </div>

            <Link className="zone-inline-link" to="/zone/alerts">
              View all →
            </Link>
          </div>

          {data.recentAlerts.length === 0 ? (
            <p className="zone-empty">No alerts found for this zone.</p>
          ) : (
            <div className="zone-alert-list">
              {data.recentAlerts.map((alert) => (
                <div className="zone-alert-row" key={alert.id}>
                  <span
                    className={`zone-severity zone-severity--${alert.severity}`}
                  >
                    {alert.severity}
                  </span>

                  <div>
                    <strong>{alert.title}</strong>

                    <small>
                      {formatDate(alert.createdAt)}
                      {" · "}
                      {alert.status}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="zone-panel zone-quick-panel">
        <div className="zone-panel-heading">
          <div>
            <h2>Quick access</h2>
            <p>Go directly to common zone tasks.</p>
          </div>
        </div>

        <div className="zone-quick-links">
          <Link to="/zone/meters">
            Meter management <span>→</span>
          </Link>

          <Link to="/zone/users">
            User management <span>→</span>
          </Link>

          <Link to="/zone/reports">
            Reports & analytics <span>→</span>
          </Link>

          <Link to="/zone/alerts">
            Zone alerts <span>→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
