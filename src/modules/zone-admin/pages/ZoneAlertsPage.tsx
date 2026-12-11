import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../auth/context/useAuth";
import type {
  Alert,
  AlertSeverity,
  AlertStatus,
} from "../../../shared/types";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import { formatDateTime } from "../../../shared/utils/formatDate";
import { createAuditLog } from "../../enterprise-admin/services/enterpriseOperationsService";
import { Modal } from "../components/Modal";
import { Select } from "../../../shared/components/Select";
import {
  getZoneAlerts,
  updateZoneAlertStatus,
} from "../services/zoneAdminService";
import type { ZoneAlertStats } from "../services/zoneAdminService";
import "./ZoneAdminPages.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

type AlertFilter<T> = "all" | T;

interface PendingAction {
  alert: Alert;
  nextStatus: Extract<AlertStatus, "acknowledged" | "resolved">;
}

const EMPTY_STATS: ZoneAlertStats = {
  total: 0,
  open: 0,
  acknowledged: 0,
  resolved: 0,
};

export default function ZoneAlertsPage() {
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [severity, setSeverity] = useState<AlertFilter<AlertSeverity>>("all");
  const [status, setStatus] = useState<AlertFilter<AlertStatus>>("all");
  const [stats, setStats] = useState(EMPTY_STATS);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [saving, setSaving] = useState(false);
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

  function openActionModal(
    alert: Alert,
    nextStatus: Extract<AlertStatus, "acknowledged" | "resolved">,
  ) {
    setPendingAction({ alert, nextStatus });
    setNote("");
    setNoteError("");
    setError("");
    setNotice("");
  }

  function closeActionModal() {
    if (saving) return;
    setPendingAction(null);
    setNote("");
    setNoteError("");
  }

  async function handleConfirmAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingAction || saving) return;

    const trimmedNote = note.trim();
    if (trimmedNote.length < 3) {
      setNoteError("Enter a note (at least 3 characters).");
      return;
    }

    const { alert, nextStatus } = pendingAction;
    setSaving(true);
    setNoteError("");
    setError("");
    setNotice("");

    try {
      const updated = await updateZoneAlertStatus(alert.id, {
        status: nextStatus,
        note: trimmedNote,
      });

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
            details: `Changed alert "${updated.title}" status from ${alert.status} to ${updated.status}. Note: ${trimmedNote}`,
          });
          setNotice("Alert updated and recorded in the audit log.");
        } catch (auditError) {
          console.error("Failed to record zone alert update:", auditError);
          setNotice("Alert updated, but its audit entry could not be saved.");
        }
      } else {
        setNotice("Alert updated.");
      }

      setPendingAction(null);
      setNote("");
      setLoading(true);
      setReloadToken((current) => current + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update this alert. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading && alerts.length === 0) return <Loader size="large" />;

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Alerts"
        subtitle="Monitor and manage alerts generated in your zone."
      />

      {error && <div className="zone-error-message" role="alert">{error}</div>}
      {notice && <div className="zone-success-message" role="status">{notice}</div>}

      <div className="zone-stats-grid zone-stats-grid--compact">
        <StatCard label="Total Alerts" value={stats.total} />
        <StatCard label="Open" value={stats.open} />
        <StatCard label="Acknowledged" value={stats.acknowledged} />
        <StatCard label="Resolved" value={stats.resolved} />
      </div>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2><LocalizedText text={"Zone Alerts"} /></h2>
            <p><LocalizedText text={"Click a row to inspect the meter, or acknowledge/resolve an alert."} /></p>
          </div>
        </div>

        <div className="zone-filter-row">
          <Select
            id="zone-alert-severity-filter"
            label="Severity"
            options={[
              { value: "all", label: "All severities" },
              { value: "info", label: "Info" },
              { value: "warning", label: "Warning" },
              { value: "critical", label: "Critical" },
            ]}
            value={severity}
            onChange={(event) => {
              setLoading(true);
              setError("");
              setSeverity(event.target.value as AlertFilter<AlertSeverity>);
            }}
            aria-label="Filter by severity"
          />
          <Select
            id="zone-alert-status-filter"
            label="Status"
            options={[
              { value: "all", label: "All statuses" },
              { value: "open", label: "Open" },
              { value: "acknowledged", label: "Acknowledged" },
              { value: "resolved", label: "Resolved" },
            ]}
            value={status}
            onChange={(event) => {
              setLoading(true);
              setError("");
              setStatus(event.target.value as AlertFilter<AlertStatus>);
            }}
            aria-label="Filter by status"
          />
          <span className="zone-result-count">{totalItems} <LocalizedText text={"alerts"} /></span>
        </div>

        <div className="zone-table-wrap" aria-busy={loading}>
          <table className="zone-table">
            <thead>
              <tr>
                <th><LocalizedText text={"Time"} /></th>
                <th><LocalizedText text={"Meter"} /></th>
                <th><LocalizedText text={"Rule"} /></th>
                <th><LocalizedText text={"Severity"} /></th>
                <th><LocalizedText text={"Status"} /></th>
                <th><LocalizedText text={"Actions"} /></th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((alert) => {
                const meterId = alert.meterId;
                return (
                  <tr
                    key={alert.id}
                    className={meterId ? "zone-table-row--clickable" : undefined}
                    onClick={() => {
                      if (meterId) {
                        navigate(`/zone/meters/${encodeURIComponent(meterId)}`);
                      }
                    }}
                  >
                    <td>{formatDateTime(alert.createdAt)}</td>
                    <td>{meterId ?? "Not specified"}</td>
                    <td>
                      <strong>{alert.title}</strong>
                      <small>{alert.message}</small>
                      {alert.note && (
                        <small>
                          <LocalizedText text={"Note:"} />{' '}{alert.note}
                          {alert.updatedBy ? ` (${alert.updatedBy})` : ""}
                        </small>
                      )}
                    </td>
                    <td>
                      <span className={`zone-severity-badge ${alert.severity}`}>
                        {alert.severity}
                      </span>
                    </td>
                    <td>
                      <span className={`zone-status-badge ${alert.status}`}>
                        {alert.status}
                      </span>
                    </td>
                    <td>
                      <div className="zone-row-actions">
                        {alert.status === "open" && (
                          <button
                            className="ui-button ui-button--secondary"
                            type="button"
                            disabled={saving}
                            onClick={(event) => {
                              event.stopPropagation();
                              openActionModal(alert, "acknowledged");
                            }}
                          >
                            <LocalizedText text={"Acknowledge"} /></button>
                        )}
                        {alert.status !== "resolved" && (
                          <button
                            className="ui-button ui-button--primary"
                            type="button"
                            disabled={saving}
                            onClick={(event) => {
                              event.stopPropagation();
                              openActionModal(alert, "resolved");
                            }}
                          >
                            <LocalizedText text={"Resolve"} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {alerts.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <div className="zone-empty-state">
                      <LocalizedText text={"No alerts found for these filters."} /></div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={pendingAction !== null}
        title={
          pendingAction?.nextStatus === "acknowledged"
            ? "Acknowledge alert"
            : "Resolve alert"
        }
        onClose={closeActionModal}
      >
        {pendingAction && (
          <form
            className="zone-alert-modal-form"
            onSubmit={(event) => void handleConfirmAction(event)}
            noValidate
          >
            <p className="zone-alert-modal-summary">
              <strong>{pendingAction.alert.title}</strong>
              <span>
                <LocalizedText text={"Meter:"} />{' '}{pendingAction.alert.meterId ?? "Not specified"} ·{" "}
                <LocalizedText text={"Severity:"} />{' '}{pendingAction.alert.severity}
              </span>
            </p>

            <label className="zone-alert-note-field">
              <span><LocalizedText text={"Note"} /></span>
              <textarea
                rows={4}
                disabled={saving}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  if (noteError) setNoteError("");
                }}
                placeholder="Enter action note for audit log..."
                aria-invalid={Boolean(noteError)}
              />
              {noteError && (
                <small className="zone-field-error" role="alert">
                  {noteError}
                </small>
              )}
            </label>

            <div className="zone-meter-form-actions">
              <button
                type="button"
                className="ui-button ui-button--secondary"
                disabled={saving}
                onClick={closeActionModal}
              >
                <LocalizedText text={"Cancel"} /></button>
              <button
                type="submit"
                className="ui-button ui-button--primary"
                disabled={saving}
              >
                {saving
                  ? <LocalizedText text={"Saving..."} />
                  : pendingAction.nextStatus === "acknowledged"
                    ? <LocalizedText text={"Confirm acknowledge"} />
                    : <LocalizedText text={"Confirm resolve"} />}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
