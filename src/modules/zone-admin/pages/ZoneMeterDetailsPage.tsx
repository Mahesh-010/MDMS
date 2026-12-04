import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../../auth/context/useAuth";

import { PageHeader } from "../../../shared/components/PageHeader";
import { Loader } from "../../../shared/components/Loader";
import { createAuditLog } from "../../enterprise-admin/services/enterpriseOperationsService";

import type { MeterStatus } from "../../../shared/types";

import {
  getZoneMeterDetails,
  setZoneMeterStatus,
  type ZoneMeterDetails,
} from "../services/zoneMeterService";

import "./ZoneAdminPages.css";

const statusLabels: Record<MeterStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  underMaintenance: "Under maintenance",
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatCurrency(value: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

export default function ZoneMeterDetailsPage() {
  const { meterId = "" } = useParams();

  const [data, setData] = useState<ZoneMeterDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState("");
  const { user: actor } = useAuth();

  useEffect(() => {
    let active = true;

    async function loadDetails() {
      setLoading(true);
      setError(null);

      try {
        const result = await getZoneMeterDetails(meterId);

        if (active) {
          setData(result);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load meter details.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadDetails();

    return () => {
      active = false;
    };
  }, [meterId]);

  async function handleStatusChange(nextStatus: MeterStatus) {
    if (!data) return;

    const confirmed = window.confirm(
      `Change meter status to ${statusLabels[nextStatus]}?`,
    );

    if (!confirmed) return;

    setUpdating(true);
    setError(null);
    setNotice("");

    try {
      const updatedMeter = await setZoneMeterStatus(data.meter.id, nextStatus);

      setData((current) =>
        current ? { ...current, meter: updatedMeter } : current,
      );

      let auditSaved = false;
      if (actor) {
        try {
          await createAuditLog({
            userId: actor.id,
            zoneId: updatedMeter.zoneId,
            action: "CHANGE_METER_STATUS",
            entityType: "Meter",
            entityId: updatedMeter.id,
            details: `Changed ${updatedMeter.serialNumber} status from ${data.meter.status} to ${updatedMeter.status}.`,
          });
          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record zone meter status change:", auditError);
        }
      }

      setNotice(
        auditSaved
          ? `Meter status updated to ${statusLabels[nextStatus]} and recorded in the audit log.`
          : "Meter status updated, but its audit entry could not be saved.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update meter status.",
      );
    } finally {
      setUpdating(false);
    }
  }

  if (loading) {
    return (
      <div className="zone-page-loading">
        <Loader label="Loading meter details..." size="large" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="zone-admin-page">
        <PageHeader
          title="Meter Details"
          subtitle="Meter information and activity."
        />

        <div className="zone-message zone-message--error" role="alert">
          {error ?? "Meter not found."}
        </div>

        <div className="zone-back-link">
          <Link to="/zone/meters">← Back to meter management</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Meter Details"
        subtitle={`${data.meter.serialNumber} · ${data.zone.name}`}
      />

      <div className="zone-back-link">
        <Link to="/zone/meters">← Back to meter management</Link>
      </div>

      {notice && (
        <div className="zone-message zone-message--success" role="status">
          {notice}
        </div>
      )}

      {error && (
        <div className="zone-message zone-message--error" role="alert">
          {error}
        </div>
      )}

      {/* Meter information */}
      <section className="zone-panel">
        <div className="zone-detail-heading">
          <div>
            <span className="zone-eyebrow">METER RECORD</span>

            <h2>{data.meter.serialNumber}</h2>

            <p>Meter ID: {data.meter.id}</p>
          </div>

          <span
            className={`zone-status-pill zone-status-pill--${data.meter.status}`}
          >
            {statusLabels[data.meter.status]}
          </span>
        </div>

        <div className="zone-detail-grid">
          <div>
            <span>Customer</span>
            <strong>{data.owner?.name ?? "Unknown customer"}</strong>
          </div>

          <div>
            <span>Customer email</span>
            <strong>{data.owner?.email ?? "—"}</strong>
          </div>

          <div>
            <span>Zone</span>
            <strong>
              {data.zone.name} ({data.zone.code})
            </strong>
          </div>

          <div>
            <span>Installed on</span>
            <strong>{formatDate(data.meter.installedAt)}</strong>
          </div>

          <div>
            <span>Latest reading</span>
            <strong>
              {data.meter.latestReadingKwh.toLocaleString("en-IN")} kWh
            </strong>
          </div>

          <div>
            <span>Customer status</span>
            <strong>{data.owner?.status ?? "—"}</strong>
          </div>
        </div>

        <div className="zone-detail-status-control">
          <label htmlFor="meter-status">Update meter status</label>

          <select
            id="meter-status"
            value={data.meter.status}
            disabled={updating}
            onChange={(event) =>
              void handleStatusChange(event.target.value as MeterStatus)
            }
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="underMaintenance">Under maintenance</option>
          </select>
        </div>
      </section>

      {/* Billing history */}
      <section className="zone-panel">
        <div className="zone-panel-heading">
          <div>
            <h2>Billing history</h2>
            <p>Bills associated with this meter.</p>
          </div>
        </div>

        {data.bills.length === 0 ? (
          <p className="zone-empty">No bills found for this meter.</p>
        ) : (
          <div className="zone-table-wrap">
            <table className="zone-table">
              <thead>
                <tr>
                  <th>Billing period</th>
                  <th>Issued</th>
                  <th>Due date</th>
                  <th>Units consumed</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {data.bills.slice(0, 12).map((bill) => (
                  <tr key={bill.id}>
                    <td>
                      {formatDate(bill.periodStart)}
                      {" – "}
                      {formatDate(bill.periodEnd)}
                    </td>

                    <td>{formatDate(bill.issuedAt)}</td>

                    <td>{formatDate(bill.dueAt)}</td>

                    <td>{bill.unitsConsumedKwh.toLocaleString("en-IN")} kWh</td>

                    <td>{formatCurrency(bill.amount, bill.currency)}</td>

                    <td>
                      <span
                        className={`zone-status-pill zone-status-pill--${bill.status}`}
                      >
                        {bill.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Meter alerts */}
      <section className="zone-panel">
        <div className="zone-panel-heading">
          <div>
            <h2>Meter alerts</h2>
            <p>Alerts associated with this meter.</p>
          </div>
        </div>

        {data.alerts.length === 0 ? (
          <p className="zone-empty">No alerts found for this meter.</p>
        ) : (
          <div className="zone-alert-list">
            {data.alerts.map((alert) => (
              <article className="zone-alert-row" key={alert.id}>
                <span
                  className={`zone-severity zone-severity--${alert.severity}`}
                >
                  {alert.severity}
                </span>

                <div>
                  <strong>{alert.title}</strong>

                  <p>{alert.message}</p>

                  <small>
                    {formatDate(alert.createdAt)}
                    {" · "}
                    {alert.status}
                  </small>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
