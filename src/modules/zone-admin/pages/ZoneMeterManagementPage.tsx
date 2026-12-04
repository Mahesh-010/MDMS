import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../../auth/context/useAuth";

import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { createAuditLog } from "../../enterprise-admin/services/enterpriseOperationsService";

import type { MeterStatus } from "../../../shared/types";

import {
  getZoneMeters,
  setZoneMeterStatus,
  type ZoneContext,
  type ZoneMeterRecord,
} from "../services/zoneMeterService";

import "./ZoneAdminPages.css";

type StatusFilter = "all" | MeterStatus;

const statusLabels: Record<MeterStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  underMaintenance: "Under maintenance",
};

function formatReading(value: number): string {
  return `${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(value)} kWh`;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function ZoneMeterManagementPage() {
  const [context, setContext] = useState<ZoneContext | null>(null);
  const [records, setRecords] = useState<ZoneMeterRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");

  const [updating, setUpdating] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const { user: actor } = useAuth();

  const loadMeters = useCallback(() => getZoneMeters(), []);

  useEffect(() => {
    let active = true;

    void loadMeters()
      .then((result) => {
        if (active) {
          setContext(result.context);
          setRecords(result.records);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load meter records.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadMeters]);

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();

    return records.filter(({ meter, owner }) => {
      const matchesSearch =
        !query ||
        meter.serialNumber.toLowerCase().includes(query) ||
        meter.id.toLowerCase().includes(query) ||
        (owner?.name.toLowerCase().includes(query) ?? false);

      const matchesStatus = status === "all" || meter.status === status;

      return matchesSearch && matchesStatus;
    });
  }, [records, search, status]);

  async function handleStatusChange(
    record: ZoneMeterRecord,
    nextStatus: MeterStatus,
  ) {
    const confirmed = window.confirm(
      `Change ${record.meter.serialNumber} to ${statusLabels[nextStatus]}?`,
    );

    if (!confirmed) return;

    setUpdating(record.meter.id);
    setError(null);
    setNotice("");

    try {
      const updatedMeter = await setZoneMeterStatus(
        record.meter.id,
        nextStatus,
      );

      setRecords((current) =>
        current.map((item) =>
          item.meter.id === updatedMeter.id
            ? { ...item, meter: updatedMeter }
            : item,
        ),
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
            details: `Changed ${updatedMeter.serialNumber} status from ${record.meter.status} to ${updatedMeter.status}.`,
          });
          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record zone meter status change:", auditError);
        }
      }

      setNotice(
        auditSaved
          ? `${updatedMeter.serialNumber} status changed and recorded in the audit log.`
          : `${updatedMeter.serialNumber} status changed, but its audit entry could not be saved.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update meter status.",
      );
    } finally {
      setUpdating(null);
    }
  }

  const activeCount = records.filter(
    (record) => record.meter.status === "active",
  ).length;

  const inactiveCount = records.filter(
    (record) => record.meter.status === "inactive",
  ).length;

  const maintenanceCount = records.filter(
    (record) => record.meter.status === "underMaintenance",
  ).length;

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Meter Management"
        subtitle={`View and manage meters assigned to ${context?.zone.name ?? "your zone"}.`}
      />

      {notice && (
        <div className="zone-message zone-message--success" role="status">
          {notice}

          <button
            type="button"
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="zone-message zone-message--error" role="alert">
          {error}

          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <section className="zone-stats-grid zone-stats-grid--compact">
        <StatCard
          label="Total meters"
          value={records.length}
          hint="Registered in this zone"
        />

        <StatCard
          label="Active"
          value={activeCount}
          hint="Operational meters"
        />

        <StatCard
          label="Inactive"
          value={inactiveCount}
          hint="Inactive meters"
        />

        <StatCard
          label="Under maintenance"
          value={maintenanceCount}
          hint="Requires attention"
        />
      </section>

      <section className="zone-panel">
        <div className="zone-toolbar">
          <div>
            <h2>{context?.zone.name ?? "Zone"} meters</h2>
            <p>Search meter records and update their operational status.</p>
          </div>

          <div className="zone-filters">
            <input
              type="search"
              aria-label="Search meters"
              placeholder="Search serial number or customer..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            <select
              aria-label="Filter by status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as StatusFilter)
              }
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="underMaintenance">Under maintenance</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className="zone-empty">Loading meter records...</p>
        ) : filteredRecords.length === 0 ? (
          <p className="zone-empty">No meters match your search or filter.</p>
        ) : (
          <div className="zone-table-wrap">
            <table className="zone-table">
              <thead>
                <tr>
                  <th>Serial number</th>
                  <th>Customer</th>
                  <th>Latest reading</th>
                  <th>Installed on</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.meter.id}>
                    <td>
                      <strong>{record.meter.serialNumber}</strong>
                      <small>{record.meter.id}</small>
                    </td>

                    <td>{record.owner?.name ?? "Unknown customer"}</td>

                    <td>{formatReading(record.meter.latestReadingKwh)}</td>

                    <td>{formatDate(record.meter.installedAt)}</td>

                    <td>
                      <span
                        className={`zone-status-pill zone-status-pill--${record.meter.status}`}
                      >
                        {statusLabels[record.meter.status]}
                      </span>
                    </td>

                    <td>
                      <div className="zone-row-actions">
                        <Link
                          to={`/zone/meters/${encodeURIComponent(record.meter.id)}`}
                        >
                          Details
                        </Link>

                        <select
                          aria-label={`Update ${record.meter.serialNumber} status`}
                          value={record.meter.status}
                          disabled={updating === record.meter.id}
                          onChange={(event) =>
                            void handleStatusChange(
                              record,
                              event.target.value as MeterStatus,
                            )
                          }
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                          <option value="underMaintenance">Maintenance</option>
                        </select>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="zone-table-footer">
          Showing {filteredRecords.length} of {records.length} meters
        </div>
      </section>
    </div>
  );
}
