import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { TimeRangeToggle } from "../../../shared/components/TimeRangeToggle";
import type { BillDay, User } from "../../../shared/types";
import { formatCurrency } from "../../../shared/utils/formatCurrency";
import {
  calculateConsumptionAnalytics,
  type ConsumptionAnalyticsInput,
  type ConsumptionAnalyticsPeriod,
} from "../../../shared/utils/consumptionAnalytics";
import {
  getReportsData,
  type ReportsData,
} from "../services/enterpriseOperationsService";
import "./EnterpriseOperations.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

type ReportPeriod = ConsumptionAnalyticsPeriod;

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(value);
}

function isValidDate(value: string | null | undefined): value is string {
  return Boolean(value && !Number.isNaN(Date.parse(value)));
}

function toAnalyticsReadings(
  readings: BillDay[],
  bills: ReportsData["bills"],
  period: ReportPeriod,
): ConsumptionAnalyticsInput[] {
  const billsById = new Map(bills.map((bill) => [bill.id, bill]));
  return readings.flatMap((reading) => {
    const groupId = billsById.get(reading.billId)?.zoneId;
    if (period === "day") {
      return (reading.hourlyReadings ?? []).map((hourly) => ({
        date: reading.date,
        hour: hourly.hour,
        unitsKwh: hourly.unitsConsumedKwh,
        ...(groupId ? { groupId } : {}),
      }));
    }
    return [{
      date: reading.date,
      unitsKwh: reading.unitsConsumedKwh,
      ...(groupId ? { groupId } : {}),
    }];
  });
}

function getUserLifecycleCounts(users: User[]) {
  const activeUsers = users.filter((user) => user.status === "active");
  const deactivatedUsers = users.filter((user) => user.status === "inactive");
  const datedUsers = users.filter(
    (user) =>
      isValidDate(user.createdAt) &&
      (user.status === "active" || isValidDate(user.deactivatedAt)),
  ).length;

  return {
    activeUsers: activeUsers.length,
    deactivatedUsers: deactivatedUsers.length,
    datedUsers,
    totalUsers: users.length,
  };
}

export default function ReportsAnalyticsPage() {
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<ReportPeriod>("month");

  const loadData = useCallback(() => getReportsData(), []);

  useEffect(() => {
    let active = true;

    void loadData()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load reports.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadData]);

  const report = useMemo(() => {
    if (!data) return null;

    const readings = toAnalyticsReadings(data.readings, data.bills, period);
    const anchorCandidates = period === "day"
      ? readings.filter((reading) => reading.hour !== undefined)
      : readings;
    const anchorDate = anchorCandidates.reduce<string | null>(
      (latest, reading) => !latest || reading.date > latest ? reading.date : latest,
      null,
    ) ?? new Date().toISOString().slice(0, 10);
    const buckets = calculateConsumptionAnalytics(readings, { period, anchorDate });
    const zoneTotals = data.zones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      units: buckets.reduce(
        (total, bucket) => total + (bucket.groupUnitsKwh[zone.id] ?? 0),
        0,
      ),
    }));
    const maxZoneUnits = Math.max(1, ...zoneTotals.map((zone) => zone.units));

    const paidBills = data.bills.filter((bill) => bill.status === "paid");
    const pendingBills = data.bills.filter((bill) => bill.status === "pending");
    const overdueBills = data.bills.filter((bill) => bill.status === "overdue");
    const userLifecycle = getUserLifecycleCounts(data.users);
    const activeMeters = data.meters.filter(
      (meter) => meter.status === "active",
    ).length;
    const inactiveMeters = data.meters.filter(
      (meter) => meter.status === "inactive",
    ).length;
    const maintenanceMeters = data.meters.filter(
      (meter) => meter.status === "underMaintenance",
    ).length;

    return {
      buckets,
      zoneTotals,
      maxZoneUnits,
      totalUnits: buckets.reduce((sum, bucket) => sum + bucket.unitsKwh, 0),
      totalBilled: data.bills.reduce((sum, bill) => sum + bill.amount, 0),
      paidAmount: paidBills.reduce((sum, bill) => sum + bill.amount, 0),
      pendingAmount: pendingBills.reduce((sum, bill) => sum + bill.amount, 0),
      overdueAmount: overdueBills.reduce((sum, bill) => sum + bill.amount, 0),
      paidCount: paidBills.length,
      pendingCount: pendingBills.length,
      overdueCount: overdueBills.length,
      activeMeters,
      inactiveMeters,
      maintenanceMeters,
      totalMeters: data.meters.length,
      ...userLifecycle,
    };
  }, [data, period]);

  const chartMaximum = Math.max(
    1,
    ...(report?.buckets.map((bucket) => bucket.unitsKwh) ?? []),
  );
  const userTotal =
    (report?.activeUsers ?? 0) + (report?.deactivatedUsers ?? 0);
  const activeShare = userTotal
    ? ((report?.activeUsers ?? 0) / userTotal) * 100
    : 0;

  return (
    <div className="enterprise-operations">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Monitor enterprise consumption, billing performance and user account status."
      />

      {error && (
        <div className="enterprise-message enterprise-message--error">
          {error}
          <button
            type="button"
            className="enterprise-small-button"
            onClick={() => {
              setLoading(true);
              setError(null);
              void loadData()
                .then(setData)
                .catch((err: unknown) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Unable to load reports.",
                  );
                })
                .finally(() => setLoading(false));
            }}
          >
            <LocalizedText text={"Retry"} /></button>
        </div>
      )}

      {loading ? (
        <div className="enterprise-state"><LocalizedText text={"Loading enterprise reports..."} /></div>
      ) : !report ? (
        <div className="enterprise-state"><LocalizedText text={"Report data is unavailable."} /></div>
      ) : (
        <>
          <section className="enterprise-stats">
            <StatCard
              label="Consumption in chart"
              value={`${formatNumber(report.totalUnits)} kWh`}
              hint={`Sum of displayed ${period} analytics buckets`}
            />
            <StatCard
              label="Total billed"
              value={formatCurrency(report.totalBilled)}
              hint={`${data?.bills.length ?? 0} billing records`}
            />
            <StatCard
              label="Paid amount"
              value={formatCurrency(report.paidAmount)}
              hint={`${report.paidCount} paid bills`}
            />
            <StatCard
              label="Outstanding amount"
              value={formatCurrency(
                report.pendingAmount + report.overdueAmount,
              )}
              hint={`${report.pendingCount + report.overdueCount} unpaid bills`}
            />
          </section>

          <section className="enterprise-stats" aria-label="Current meter status">
            <StatCard
              label="Active meters"
              value={report.activeMeters}
              hint="Currently active"
            />
            <StatCard
              label="Inactive meters"
              value={report.inactiveMeters}
              hint="Includes meters deactivated with their zone"
            />
            <StatCard
              label="Under maintenance"
              value={report.maintenanceMeters}
              hint="Current status"
            />
            <StatCard
              label="Registered meters"
              value={report.totalMeters}
              hint="All meter statuses"
            />
          </section>

          <section className="enterprise-panel">
            <div className="enterprise-panel-heading">
              <div>
                <h2><LocalizedText text={"Meter-reading consumption"} /></h2>
                <p>
                  <LocalizedText text={"Readings use consistent"} />{' '}{period} <LocalizedText text={"buckets; the summary equals the values shown in the chart."} /></p>
              </div>

              <TimeRangeToggle
                value={period}
                onChange={(value) => setPeriod(value)}
                ariaLabel="Consumption period"
              />
            </div>

            {report.buckets.length === 0 ? (
              <div className="enterprise-state">
                {period === "day"
                  ? <LocalizedText text={"No hourly meter readings are available."} />
                  : <LocalizedText text={"No meter readings are available."} />}
              </div>
            ) : (
              <div className="enterprise-chart">
                {report.buckets.map((bucket) => (
                  <div
                    className="enterprise-chart-column"
                    key={bucket.key}
                    title={`${bucket.label}: ${formatNumber(bucket.unitsKwh)} kWh`}
                  >
                    <span className="enterprise-chart-value">
                      {formatNumber(bucket.unitsKwh)}
                    </span>
                    <div className="enterprise-chart-track">
                      <div
                        className="enterprise-chart-bar"
                        style={{
                          height: `${(bucket.unitsKwh / chartMaximum) * 100}%`,
                        }}
                      />
                    </div>
                    <span className="enterprise-chart-label">
                      {bucket.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="enterprise-panel">
            <div className="enterprise-panel-heading">
              <div>
                <h2><LocalizedText text={"Zone-wise meter readings"} /></h2>
                <p>
                  <LocalizedText text={"Sum of the same displayed"} />{' '}{period} <LocalizedText text={"reading groups, by bill zone."} /></p>
              </div>
            </div>

            {report.zoneTotals.length === 0 ? (
              <div className="enterprise-state"><LocalizedText text={"No zone data available."} /></div>
            ) : (
              <div className="enterprise-zone-bars">
                {report.zoneTotals.map((zone) => (
                  <div className="enterprise-zone-bar-row" key={zone.id}>
                    <strong>{zone.name}</strong>
                    <div className="enterprise-zone-bar-track">
                      <div
                        className="enterprise-zone-bar-fill"
                        style={{
                          width: `${(zone.units / report.maxZoneUnits) * 100}%`,
                        }}
                      />
                    </div>
                    <span>{formatNumber(zone.units)} kWh</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="enterprise-panel">
            <div className="enterprise-panel-heading">
              <div>
                <h2><LocalizedText text={"User account status"} /></h2>
                <p>
                  <LocalizedText text={"Current active and deactivated user records, with lifecycle dates tracked for new accounts and status changes."} /></p>
              </div>
            </div>

            <div className="enterprise-user-lifecycle">
              <div
                className="enterprise-user-donut"
                role="img"
                aria-label={`${report.activeUsers} active and ${report.deactivatedUsers} deactivated users`}
                style={{
                  background: `conic-gradient(var(--color-primary) 0% ${activeShare}%, #d0d5dd ${activeShare}% 100%)`,
                }}
              >
                <span>
                  <strong>{userTotal}</strong>
                  <small><LocalizedText text={"users"} /></small>
                </span>
              </div>
              <div className="enterprise-user-legend">
                <p>
                  <span className="enterprise-user-legend-dot enterprise-user-legend-dot--active" />
                  <strong>{report.activeUsers}</strong> <LocalizedText text={"Active"} /></p>
                <p>
                  <span className="enterprise-user-legend-dot enterprise-user-legend-dot--inactive" />
                  <strong>{report.deactivatedUsers}</strong> <LocalizedText text={"Deactivated"} /></p>
                <p className="enterprise-muted">
                  <LocalizedText text={"Lifecycle timestamps recorded for"} />{' '}{report.datedUsers} <LocalizedText text={"of"} />{" "}
                  {report.totalUsers} <LocalizedText text={"user accounts. Existing accounts without recorded dates are included in status totals, not assigned invented dates."} /></p>
              </div>
            </div>
          </section>

          <section className="enterprise-panel">
            <div className="enterprise-panel-heading">
              <div>
                <h2><LocalizedText text={"Billing overview"} /></h2>
                <p><LocalizedText text={"Distribution of generated bills by payment status"} /></p>
              </div>
            </div>

            <div className="enterprise-stats">
              <StatCard
                label="Paid bills"
                value={report.paidCount}
                hint={formatCurrency(report.paidAmount)}
              />
              <StatCard
                label="Pending bills"
                value={report.pendingCount}
                hint={formatCurrency(report.pendingAmount)}
              />
              <StatCard
                label="Overdue bills"
                value={report.overdueCount}
                hint={formatCurrency(report.overdueAmount)}
              />
              <StatCard
                label="Total bills"
                value={data?.bills.length ?? 0}
                hint={formatCurrency(report.totalBilled)}
              />
            </div>
          </section>

          <p className="enterprise-muted">
            <LocalizedText text={"Reports are calculated from daily meter readings, billing records and user records currently stored in JSON Server."} /></p>
        </>
      )}
    </div>
  );
}
