import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { Loader } from "../../../shared/components/Loader";
import { PageHeader } from "../../../shared/components/PageHeader";
import { Toast, type ToastVariant } from "../../../shared/components/Toast";
import { formatCurrency } from "../../../shared/utils/formatCurrency";
import { formatDate, formatDateTime } from "../../../shared/utils/formatDate";
import type { MeterStatus } from "../../../shared/types";
import { MeterFormModal } from "../components/MeterFormModal";
import {
  getZoneMeterDetails,
  setZoneMeterStatus,
  updateZoneMeter,
  type ZoneMeterDetails,
  type ZoneMeterInput,
} from "../services/zoneMeterService";
import "./ZoneAdminPages.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

const statusLabels: Record<MeterStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  underMaintenance: "Under maintenance",
};

interface ToastMessage {
  title: string;
  message: string;
  variant: ToastVariant;
}

export default function ZoneMeterDetailsPage() {
  const { meterId = "" } = useParams();
  const [data, setData] = useState<ZoneMeterDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<MeterStatus | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDetails() {
      setLoading(true);
      setError(null);
      try {
        const result = await getZoneMeterDetails(meterId);
        if (active) setData(result);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load meter details.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDetails();
    return () => {
      active = false;
    };
  }, [meterId]);

  async function saveMeter(values: ZoneMeterInput) {
    if (!data) return;
    const updated = await updateZoneMeter(data.meter.id, values);
    const owner =
      data.customers.find((customer) => customer.id === updated.ownerId) ?? null;
    setData((current) =>
      current ? { ...current, meter: updated, owner } : current,
    );
    setToast({
      title: "Meter updated",
      message: `${updated.serialNumber} was updated.`,
      variant: "success",
    });
  }

  async function confirmStatusChange() {
    if (!data || !nextStatus) return;
    setIsConfirming(true);
    try {
      const updated = await setZoneMeterStatus(data.meter.id, nextStatus);
      setData((current) =>
        current ? { ...current, meter: updated } : current,
      );
      setToast({
        title:
          updated.status === "active"
            ? "Meter activated"
            : updated.status === "inactive"
              ? "Meter deactivated"
              : "Meter status updated",
        message: `${updated.serialNumber} status is now ${statusLabels[updated.status]}.`,
        variant: "success",
      });
      setIsConfirmOpen(false);
      setNextStatus(null);
    } catch (err) {
      setToast({
        title: "Status update failed",
        message:
          err instanceof Error ? err.message : "Unable to update meter status.",
        variant: "error",
      });
    } finally {
      setIsConfirming(false);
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
        <PageHeader title="Meter Details" subtitle="Meter information and activity." />
        <div className="zone-message zone-message--error" role="alert">
          {error ?? "Meter not found."}
        </div>
        <div className="zone-back-link">
          <Link to="/zone/meters"><LocalizedText text={"← Back to meter management"} /></Link>
        </div>
      </div>
    );
  }

  const statusTarget: MeterStatus =
    data.meter.status === "active" ? "inactive" : "active";

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Meter Details"
        subtitle={`${data.meter.serialNumber} · ${data.zone.name}`}
        actions={[
          {
            label: "Edit meter",
            onClick: () => setIsFormOpen(true),
          },
          {
            label:
              data.meter.status === "active" ? "Deactivate meter" : "Activate meter",
            onClick: () => {
              setNextStatus(statusTarget);
              setIsConfirmOpen(true);
            },
          },
        ]}
      />

      {toast && (
        <Toast
          title={toast.title}
          message={toast.message}
          variant={toast.variant}
          onDismiss={() => setToast(null)}
        />
      )}

      <div className="zone-back-link">
        <Link to="/zone/meters"><LocalizedText text={"← Back to meter management"} /></Link>
      </div>

      <section className="zone-panel">
        <div className="zone-detail-heading">
          <div>
            <span className="zone-eyebrow"><LocalizedText text={"METER RECORD"} /></span>
            <h2>{data.meter.serialNumber}</h2>
            <p><LocalizedText text={"Meter ID:"} />{' '}{data.meter.id}</p>
          </div>
          <span
            className={`zone-status-pill zone-status-pill--${data.meter.status}`}
          >
            {statusLabels[data.meter.status]}
          </span>
        </div>

        <div className="zone-detail-grid">
          <div>
            <span><LocalizedText text={"Customer"} /></span>
            <strong>{data.owner?.name ?? "Unknown customer"}</strong>
          </div>
          <div>
            <span><LocalizedText text={"Customer email"} /></span>
            <strong>{data.owner?.email ?? "—"}</strong>
          </div>
          <div>
            <span><LocalizedText text={"Zone"} /></span>
            <strong>{data.zone.name} ({data.zone.code})</strong>
          </div>
          <div>
            <span><LocalizedText text={"Installed on"} /></span>
            <strong>{formatDate(data.meter.installedAt)}</strong>
          </div>
          <div>
            <span><LocalizedText text={"Tariff category"} /></span>
            <strong>{data.meter.tariffCategory ?? "—"}</strong>
          </div>
          <div>
            <span><LocalizedText text={"Address"} /></span>
            <strong>{data.meter.address ?? "—"}</strong>
          </div>
          <div>
            <span><LocalizedText text={"Latest reading"} /></span>
            <strong>{data.meter.latestReadingKwh.toLocaleString("en-IN")} kWh</strong>
          </div>
          <div>
            <span><LocalizedText text={"Customer status"} /></span>
            <strong>{data.owner?.status ?? "—"}</strong>
          </div>
        </div>

        <div className="zone-detail-status-control">
          <label htmlFor="meter-status"><LocalizedText text={"Update meter status"} /></label>
          <select
            id="meter-status"
            value={data.meter.status}
            onChange={(event) => {
              setNextStatus(event.target.value as MeterStatus);
              setIsConfirmOpen(true);
            }}
          >
            <option value="active"><LocalizedText text={"Active"} /></option>
            <option value="inactive"><LocalizedText text={"Inactive"} /></option>
            <option value="underMaintenance"><LocalizedText text={"Under maintenance"} /></option>
          </select>
        </div>
      </section>

      <section className="zone-panel">
        <div className="zone-panel-heading">
          <div>
            <h2><LocalizedText text={"Billing history"} /></h2>
            <p><LocalizedText text={"Bills associated with this meter."} /></p>
          </div>
        </div>
        {data.bills.length === 0 ? (
          <p className="zone-empty"><LocalizedText text={"No bills found for this meter."} /></p>
        ) : (
          <div className="zone-table-wrap">
            <table className="zone-table">
              <thead>
                <tr>
                  <th><LocalizedText text={"Billing period"} /></th>
                  <th><LocalizedText text={"Issued"} /></th>
                  <th><LocalizedText text={"Due date"} /></th>
                  <th><LocalizedText text={"Units consumed"} /></th>
                  <th><LocalizedText text={"Amount"} /></th>
                  <th><LocalizedText text={"Status"} /></th>
                </tr>
              </thead>
              <tbody>
                {data.bills.slice(0, 12).map((bill) => (
                  <tr key={bill.id}>
                    <td>{formatDate(bill.periodStart)} – {formatDate(bill.periodEnd)}</td>
                    <td>{formatDate(bill.issuedAt)}</td>
                    <td>{formatDate(bill.dueAt)}</td>
                    <td>{bill.unitsConsumedKwh.toLocaleString("en-IN")} kWh</td>
                    <td>{formatCurrency(bill.amount, { currency: bill.currency })}</td>
                    <td>
                      <span className={`zone-status-pill zone-status-pill--${bill.status}`}>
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

      <section className="zone-panel">
        <div className="zone-panel-heading">
          <div>
            <h2><LocalizedText text={"Meter alerts"} /></h2>
            <p><LocalizedText text={"Alerts associated with this meter."} /></p>
          </div>
        </div>
        {data.alerts.length === 0 ? (
          <p className="zone-empty"><LocalizedText text={"No alerts found for this meter."} /></p>
        ) : (
          <div className="zone-alert-list">
            {data.alerts.map((alert) => (
              <article className="zone-alert-row" key={alert.id}>
                <span className={`zone-severity zone-severity--${alert.severity}`}>
                  {alert.severity}
                </span>
                <div>
                  <strong>{alert.title}</strong>
                  <p>{alert.message}</p>
                  <small>{formatDateTime(alert.createdAt)} · {alert.status}</small>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <MeterFormModal
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        customers={data.customers}
        meter={data.meter}
        onSave={saveMeter}
      />

      <ConfirmDialog
        open={isConfirmOpen}
        onOpenChange={(open) => {
          if (!open && !isConfirming) {
            setIsConfirmOpen(false);
            setNextStatus(null);
          }
        }}
        title="Confirm meter status change"
        description={`Change ${data.meter.serialNumber} to ${nextStatus ? statusLabels[nextStatus] : data.meter.status}?`}
        confirmLabel="Confirm"
        isConfirming={isConfirming}
        onConfirm={() => void confirmStatusChange()}
      />
    </div>
  );
}
