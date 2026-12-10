import { memo, useCallback, useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip as LeafletTooltip, useMap } from "react-leaflet";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader } from "../../../shared/components/PageHeader";
import { Input } from "../../../shared/components/Input";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../../auth/context/useAuth";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import { usePolling } from "../../../shared/hooks/usePolling";
import { formatCurrency } from "../../../shared/utils/formatCurrency";
import { formatDateTime } from "../../../shared/utils/formatDate";
import {
  aggregateChartPoints,
  MAX_CHART_POINTS,
} from "../../../shared/services/consumptionAnalytics";
import {
  calculateEnterpriseSummary,
  calculateZonePerformance,
  getEnterpriseDashboardData,
} from "../services/enterpriseDashboardService";
import { createAuditLog } from "../services/enterpriseOperationsService";
import { generateMonthlyBills, previousBillingMonth } from "../services/monthlyBillingService";
import type {
  EnterpriseDashboardData,
  EnterpriseDashboardSummary,
  ZonePerformance,
} from "../types/enterpriseDashboard";
import "leaflet/dist/leaflet.css";
import "./EnterpriseDashboardPage.css";

interface ZoneMarkerDetails {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  users: number;
  consumption: number;
  criticalAlerts: number;
}

function ZoneMapViewport({ zones }: { zones: ZoneMarkerDetails[] }) {
  const map = useMap();

  useEffect(() => {
    if (zones.length === 1) {
      map.setView([zones[0].latitude, zones[0].longitude], 8);
      return;
    }

    if (zones.length > 1) {
      const bounds = L.latLngBounds(
        zones.map((zone) => L.latLng(zone.latitude, zone.longitude)),
      );
      map.fitBounds(bounds.pad(0.15), { maxZoom: 9 });
    }
  }, [map, zones]);

  return null;
}

const ZoneMap = memo(function ZoneMap({ zones }: { zones: ZoneMarkerDetails[] }) {
  const validZones = zones.filter(
    (zone) => Number.isFinite(zone.latitude) && Number.isFinite(zone.longitude),
  );

  return (
    <div className="enterprise-map-wrap">
      <MapContainer
        center={[20.5937, 78.9629]}
        zoom={5}
        scrollWheelZoom={false}
        className="enterprise-map"
        aria-label="Map of zones"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ZoneMapViewport zones={validZones} />
        {validZones.map((zone) => (
          <CircleMarker
            key={zone.id}
            center={[zone.latitude, zone.longitude]}
            radius={8}
            pathOptions={{ color: "#fff", weight: 2, fillColor: "#dc2626", fillOpacity: 0.9 }}
          >
            <LeafletTooltip direction="top" offset={[0, -6]}>
              <div className="enterprise-map-info">
                <strong>{zone.name}</strong>
                <span>Users: {formatNumber(zone.users)}</span>
                <span>This month&apos;s consumption: {formatNumber(zone.consumption)} kWh</span>
                <span>Open critical alerts: {formatNumber(zone.criticalAlerts)}</span>
              </div>
            </LeafletTooltip>
            <Popup>
              <div className="enterprise-map-info">
                <strong>{zone.name}</strong>
                <span>Users: {formatNumber(zone.users)}</span>
                <span>This month&apos;s consumption: {formatNumber(zone.consumption)} kWh</span>
                <span>Open critical alerts: {formatNumber(zone.criticalAlerts)}</span>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      {validZones.length === 0 && (
        <div className="enterprise-map-message" role="status">
          Zone coordinates are not available yet.
        </div>
      )}
    </div>
  );
});

const ZonePerformanceChart = memo(function ZonePerformanceChart({
  data,
}: {
  data: readonly { label: string; unitsKwh: number }[];
}) {
  return (
    <div className="enterprise-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[...data]}
          margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
        >
          <CartesianGrid
            stroke="var(--color-border)"
            strokeDasharray="4 4"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "var(--color-surface)",
              borderColor: "var(--color-border)",
              borderRadius: 8,
              color: "var(--color-text)",
            }}
            formatter={(value) => [
              `${formatNumber(Number(value))} kWh`,
              "Consumption",
            ]}
          />
          <Bar
            dataKey="unitsKwh"
            name="Consumption"
            fill="var(--color-primary)"
            radius={[5, 5, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});

const MeterStatusChart = memo(function MeterStatusChart({
  data,
  totalMeters,
}: {
  data: readonly { name: string; value: number }[];
  totalMeters: number;
}) {
  return (
    <>
      <div className="enterprise-pie-chart">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={[...data]}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={88}
              paddingAngle={3}
            >
              {data.map((entry) => (
                <Cell
                  key={entry.name}
                  fill={
                    entry.name === "Active"
                      ? "#16a34a"
                      : entry.name === "Inactive"
                        ? "#d97706"
                        : "#64748b"
                  }
                />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
        <div className="enterprise-pie-total">
          <strong>{formatNumber(totalMeters)}</strong>
          <span>Total meters</span>
        </div>
      </div>

      <div className="enterprise-legend">
        {data.map((item) => (
          <div key={item.name} className="enterprise-legend-item">
            <span
              className={`enterprise-legend-dot enterprise-legend-dot--${item.name.toLowerCase()}`}
            />
            <span>{item.name}</span>
            <strong>{formatNumber(item.value)}</strong>
          </div>
        ))}
      </div>
    </>
  );
});

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected error occurred.";
}

function areZonePerformanceEqual(
  left: readonly ZonePerformance[],
  right: readonly ZonePerformance[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (zone, index) =>
        zone.zoneId === right[index].zoneId &&
        zone.zoneName === right[index].zoneName &&
        zone.customers === right[index].customers &&
        zone.activeCustomers === right[index].activeCustomers &&
        zone.meters === right[index].meters &&
        zone.activeMeters === right[index].activeMeters &&
        zone.consumption === right[index].consumption,
    )
  );
}

export default function EnterpriseDashboardPage() {
  const { t } = useTranslation()
  const { user } = useAuth();
  const [data, setData] = useState<EnterpriseDashboardData | null>(null);
  const [summary, setSummary] = useState<EnterpriseDashboardSummary | null>(
    null,
  );
  const [zonePerformance, setZonePerformance] = useState<ZonePerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [billingMonth, setBillingMonth] = useState(previousBillingMonth);
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingMessage, setBillingMessage] = useState<string | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);

  async function handleGenerateBills() {
    setBillingBusy(true);
    setBillingMessage(null);
    setBillingError(null);
    try {
      const result = await generateMonthlyBills(billingMonth);
      setBillingMessage(`${result.created} bill(s) generated; ${result.skipped} already existed; ${result.overdueUpdated} marked overdue.`);
      if (user) {
        try {
          await createAuditLog({
            userId: user.id, action: "GENERATE_MONTHLY_BILLS", entityType: "BillingPeriod", entityId: billingMonth,
            details: `Generated ${result.created} bill(s) for ${billingMonth}; skipped ${result.skipped} duplicate(s).`,
          });
        } catch {
          setBillingMessage(`${result.created} bill(s) generated, but the audit record could not be saved.`);
        }
      }
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : "Unable to generate monthly bills.");
    } finally {
      setBillingBusy(false);
    }
  }

  const today = new Date();
  const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const zoneMarkers = useMemo(() => (data?.zones ?? []).map((zone) => ({
    id: zone.id,
    name: zone.name,
    latitude: zone.latitude,
    longitude: zone.longitude,
    users: (data?.users ?? []).filter((user) => user.role === "customer" && user.zoneId === zone.id && user.status === "active").length,
    consumption: (data?.consumption ?? [])
      .filter((point) => point.scopeType === "zone" && point.zoneId === zone.id && point.period === "month" && point.periodStart.startsWith(currentMonth))
      .reduce((total, point) => total + point.unitsKwh, 0),
    criticalAlerts: data?.criticalAlertsByZone[zone.id] ?? 0,
  })), [data, currentMonth]);

  const chartZonePerformance = useMemo(
    () =>
      aggregateChartPoints(
        zonePerformance.map((zone) => ({
          label: zone.zoneName,
          unitsKwh: zone.consumption,
        })),
        MAX_CHART_POINTS,
      ),
    [zonePerformance],
  );

  const meterStatusData = useMemo(
    () =>
      summary
        ? [
            { name: "Active", value: summary.activeMeters },
            { name: "Inactive", value: summary.inactiveMeters },
            { name: "Maintenance", value: summary.maintenanceMeters },
          ]
        : [],
    [summary],
  );

  const billingData = useMemo(
    () =>
      summary
        ? [
            {
              name: "Pending",
              count: summary.pendingBills,
              amount: summary.pendingBillAmount,
            },
            {
              name: "Overdue",
              count: summary.overdueBills,
              amount: summary.overdueBillAmount,
            },
          ]
        : [],
    [summary],
  );

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const result = await getEnterpriseDashboardData();

        if (!active) return;

        setData(result);
        setSummary(calculateEnterpriseSummary(result));
        setZonePerformance(calculateZonePerformance(result));
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  const pollEnterpriseDashboard = useCallback(async () => {
    const result = await getEnterpriseDashboardData();
    const nextSummary = calculateEnterpriseSummary(result);
    const nextZonePerformance = calculateZonePerformance(result);

    setData(result);
    setSummary(nextSummary);
    setZonePerformance((current) =>
      areZonePerformanceEqual(current, nextZonePerformance)
        ? current
        : nextZonePerformance,
    );
    setLastSyncedAt(new Date().toISOString());
  }, []);

  usePolling(pollEnterpriseDashboard, 10_000, {
    enabled: Boolean(data) && !loading,
  });

  if (loading) {
    return (
      <div className="enterprise-dashboard-loading">
        <Loader label="Loading enterprise dashboard..." size="large" />
      </div>
    );
  }

  if (error || !data || !summary) {
    return (
      <div className="enterprise-dashboard">
        <PageHeader
          title="Enterprise Dashboard"
          subtitle="System-wide overview and performance."
        />
        <div className="enterprise-dashboard-error" role="alert">
          <h2>Unable to load dashboard</h2>
          <p>{error ?? "Dashboard data is unavailable."}</p>
          <button
            type="button"
            className="ui-button ui-button--primary"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="enterprise-dashboard">
      <PageHeader
        title="Enterprise Dashboard"
        subtitle="Monitor system-wide operations, zones, meters and customer activity."
      />

      <section className="enterprise-panel" aria-labelledby="monthly-billing-title">
        <div className="enterprise-panel-heading">
          <div>
            <h2 id="monthly-billing-title">Monthly billing</h2>
            <p>Generate customer bills from collected meter readings.</p>
          </div>
        </div>
        <div className="enterprise-panel-heading">
          <label htmlFor="billing-month">Billing month</label>
          <Input id="billing-month" label="Billing month" type="month" value={billingMonth} max={previousBillingMonth()} onChange={(event) => setBillingMonth(event.target.value)} />
          <button type="button" className="ui-button ui-button--primary" disabled={billingBusy || !billingMonth} onClick={() => void handleGenerateBills()}>
            {billingBusy ? "Generating..." : "Generate bills"}
          </button>
        </div>
        {billingMessage && <p role="status">{billingMessage}</p>}
        {billingError && <p role="alert">{billingError}</p>}
      </section>

      <section className="enterprise-dashboard-welcome">
        <div>
          <span className="enterprise-dashboard-eyebrow">
            ENTERPRISE OVERVIEW
          </span>
          <h2>System performance at a glance</h2>
          <p>A consolidated view of your MDMS operations across all zones.</p>
        </div>
        <div className="enterprise-dashboard-date">
          <span>Last synced</span>
          <strong>
            {formatDateTime(lastSyncedAt ?? new Date())}
          </strong>
        </div>
      </section>

      <section className="enterprise-dashboard-stats">
        <StatCard
          label="Total zones"
          value={formatNumber(summary.totalZones)}
          hint={`${summary.activeZones} active zones`}
        />
        <StatCard
          label="Registered customers"
          value={formatNumber(summary.totalCustomers)}
          hint={`${formatNumber(summary.activeCustomers)} active`}
        />
        <StatCard
          label="Active meters"
          value={formatNumber(summary.activeMeters)}
          hint={`${formatNumber(summary.totalMeters)} total registered meters`}
        />
        <StatCard
          label="Latest total consumption"
          value={`${formatNumber(summary.totalConsumption)} kWh`}
          hint="Latest enterprise-level reading"
        />
      </section>

      <section className="enterprise-panel enterprise-zone-map-panel">
        <div className="enterprise-panel-heading">
          <div>
            <h2>Zone locations</h2>
            <p>Hover over or select a marker to view zone activity</p>
          </div>
        </div>
        <ZoneMap zones={zoneMarkers} />
      </section>

      <section className="enterprise-dashboard-grid">
        <article className="enterprise-panel">
          <div className="enterprise-panel-heading">
            <div>
              <h2>Zone-wise performance</h2>
              <p>Monthly consumption by zone</p>
            </div>
          </div>

          {chartZonePerformance.length === 0 ? (
            <div className="enterprise-empty">No zone records available.</div>
          ) : (
            <ZonePerformanceChart data={chartZonePerformance} />
          )}
        </article>

        <article className="enterprise-panel">
          <div className="enterprise-panel-heading">
            <div>
              <h2>Meter status</h2>
              <p>Distribution of registered meters</p>
            </div>
          </div>

          {summary.totalMeters === 0 ? (
            <div className="enterprise-empty">No meter records available.</div>
          ) : (
            <MeterStatusChart
              data={meterStatusData}
              totalMeters={summary.totalMeters}
            />
          )}
        </article>
      </section>

      <section className="enterprise-dashboard-bottom">
        <article className="enterprise-panel">
          <div className="enterprise-panel-heading">
            <div>
              <h2>Billing overview</h2>
              <p>Bill counts and calculated totals</p>
            </div>
          </div>

          <div className="enterprise-overview-list">
            {billingData.map((item) => (
              <div className="enterprise-overview-row" key={item.name}>
                <span>{item.name} ({formatNumber(item.count)} bills)</span>
                <strong>{formatCurrency(item.amount)}</strong>
              </div>
            ))}
            <div className="enterprise-overview-row enterprise-overview-total">
              <span>
                Outstanding total ({formatNumber(summary.pendingBills + summary.overdueBills)} bills)
              </span>
              <strong>{formatCurrency(summary.outstandingBillAmount)}</strong>
            </div>
          </div>
        </article>

        <article className="enterprise-panel">
          <div className="enterprise-panel-heading">
            <div>
              <h2>Alert overview</h2>
              <p>Current system alerts</p>
            </div>
          </div>

          <div className="enterprise-alert-summary">
            <div>
              <span className="enterprise-alert-number">
                {formatNumber(summary.openAlerts)}
              </span>
              <span>Open alerts</span>
            </div>
            <div className="enterprise-alert-critical">
              <span className="enterprise-alert-number">
                {formatNumber(summary.criticalAlerts)}
              </span>
              <span>Open critical alerts</span>
            </div>
          </div>
        </article>
      </section>

      <section className="enterprise-panel enterprise-zone-table">
        <div className="enterprise-panel-heading">
          <div>
            <h2>Zone summary</h2>
            <p>Active customers and meters shown with registered totals</p>
          </div>
          <a className="enterprise-text-link" href="/enterprise/zones">
            Manage zones →
          </a>
        </div>

        <div className="enterprise-table-wrapper">
          <table className="enterprise-table">
            <thead>
              <tr>
                <th>Zone</th>
                <th>Customers (active / total)</th>
                <th>Meters (active / total)</th>
                <th>Monthly consumption</th>
              </tr>
            </thead>
            <tbody>
              {zonePerformance.map((zone) => (
                <tr key={zone.zoneId}>
                  <td>{zone.zoneName}</td>
                  <td>{formatNumber(zone.activeCustomers)} / {formatNumber(zone.customers)}</td>
                  <td>{formatNumber(zone.activeMeters)} / {formatNumber(zone.meters)}</td>
                  <td>{formatNumber(zone.consumption)} kWh</td>
                </tr>
              ))}
              {zonePerformance.length === 0 && (
                <tr>
                  <td colSpan={4}>No zones found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
