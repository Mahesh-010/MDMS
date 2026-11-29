import { useEffect, useMemo, useState } from "react";
import type { Bill } from "../../../shared/types";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import { getZoneReportData } from "../services/zoneAdminService";
import type { ZoneReportData } from "../services/zoneAdminService";
import "./ZoneAdminPages.css";

const currency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

export default function ZoneReportsPage() {
  const [data, setData] = useState<ZoneReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getZoneReportData()
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setError("Unable to load zone reports.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(() => {
    const bills = data?.bills ?? [];
    const paid = bills.filter((bill) => bill.status === "paid");
    const pending = bills.filter((bill) => bill.status === "pending");
    const overdue = bills.filter((bill) => bill.status === "overdue");

    return {
      totalBilled: bills.reduce((sum, bill) => sum + bill.amount, 0),
      collected: paid.reduce((sum, bill) => sum + bill.amount, 0),
      pending: pending.reduce((sum, bill) => sum + bill.amount, 0),
      overdue: overdue.reduce((sum, bill) => sum + bill.amount, 0),
      units: bills.reduce((sum, bill) => sum + bill.unitsConsumedKwh, 0),
      paidCount: paid.length,
      pendingCount: pending.length,
      overdueCount: overdue.length,
    };
  }, [data]);

  if (loading) return <Loader size="large" />;

  const bills = data?.bills ?? [];

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Review consumption and billing performance for your zone."
      />

      {error && <div className="zone-error-message">{error}</div>}

      {data && (
        <div className="zone-report-context">
          <strong>{data.zone.name}</strong>
          <span>Zone code: {data.zone.code}</span>
          <span>{data.customers.length} customers</span>
        </div>
      )}

      <div className="zone-stats-grid">
        <StatCard
          label="Total Billed"
          value={currency(summary.totalBilled)}
          hint="Across all available bills"
        />
        <StatCard
          label="Amount Collected"
          value={currency(summary.collected)}
          hint={`${summary.paidCount} paid bills`}
        />
        <StatCard
          label="Pending Amount"
          value={currency(summary.pending)}
          hint={`${summary.pendingCount} pending bills`}
        />
        <StatCard
          label="Overdue Amount"
          value={currency(summary.overdue)}
          hint={`${summary.overdueCount} overdue bills`}
        />
      </div>

      <div className="zone-report-grid">
        <section className="zone-panel">
          <div className="zone-panel-header">
            <div>
              <h2>Billing Overview</h2>
              <p>Breakdown by bill status.</p>
            </div>
          </div>

          {[
            {
              label: "Paid",
              count: summary.paidCount,
              amount: summary.collected,
              className: "paid",
            },
            {
              label: "Pending",
              count: summary.pendingCount,
              amount: summary.pending,
              className: "pending",
            },
            {
              label: "Overdue",
              count: summary.overdueCount,
              amount: summary.overdue,
              className: "overdue",
            },
          ].map((item) => (
            <div className="zone-report-metric" key={item.label}>
              <div className="zone-report-metric-heading">
                <span>{item.label}</span>
                <strong>{currency(item.amount)}</strong>
              </div>
              <div className="zone-report-track">
                <div
                  className={`zone-report-fill ${item.className}`}
                  style={{
                    width: `${summary.totalBilled > 0 ? (item.amount / summary.totalBilled) * 100 : 0}%`,
                  }}
                />
              </div>
              <small>{item.count} bills</small>
            </div>
          ))}
        </section>

        <section className="zone-panel">
          <div className="zone-panel-header">
            <div>
              <h2>Consumption Summary</h2>
              <p>Based on consumption recorded in available bills.</p>
            </div>
          </div>

          <div className="zone-consumption-total">
            <strong>{summary.units.toLocaleString("en-IN")} kWh</strong>
            <span>Total billed consumption</span>
          </div>

          <div className="zone-report-detail">
            <span>Total bills</span>
            <strong>{bills.length}</strong>
          </div>
          <div className="zone-report-detail">
            <span>Total customers</span>
            <strong>{data?.customers.length ?? 0}</strong>
          </div>
          <div className="zone-report-detail">
            <span>Average bill amount</span>
            <strong>
              {currency(bills.length ? summary.totalBilled / bills.length : 0)}
            </strong>
          </div>
        </section>
      </div>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2>Recent Billing Records</h2>
            <p>Latest bills generated for customers in this zone.</p>
          </div>
        </div>

        <div className="zone-table-wrapper">
          <table className="zone-table">
            <thead>
              <tr>
                <th>Bill ID</th>
                <th>Customer ID</th>
                <th>Units (kWh)</th>
                <th>Amount</th>
                <th>Due Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {[...bills]
                .sort(
                  (a: Bill, b: Bill) =>
                    new Date(b.issuedAt).getTime() -
                    new Date(a.issuedAt).getTime(),
                )
                .slice(0, 15)
                .map((bill) => (
                  <tr key={bill.id}>
                    <td>{bill.id}</td>
                    <td>{bill.ownerId}</td>
                    <td>{bill.unitsConsumedKwh.toLocaleString("en-IN")}</td>
                    <td>{currency(bill.amount)}</td>
                    <td>{new Date(bill.dueAt).toLocaleDateString("en-IN")}</td>
                    <td>
                      <span className={`zone-status-badge ${bill.status}`}>
                        {bill.status}
                      </span>
                    </td>
                  </tr>
                ))}

              {bills.length === 0 && (
                <tr>
                  <td colSpan={6} className="zone-empty-state">
                    No billing records available.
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
