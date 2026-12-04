import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "../../../auth/context/useAuth";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { TablePagination } from "../../../shared/components/TablePagination";
import { useUrlTableState } from "../../../shared/hooks/useUrlTableState";
import { createAuditLog } from "../services/enterpriseOperationsService";
import type { MeterStatus, User, Zone } from "../../../shared/types";
import {
  getEnterpriseMeters,
  getEnterpriseMetersPage,
  getMeterAssignmentOptions,
  updateMeterDetails,
  updateMeterStatus,
  type EnterpriseMeterRecord,
} from "../services/meterManagementService";
import type { ApiTableResult } from "../services/apiTableService";
import "./MeterManagementPage.css";

type StatusFilter = "all" | MeterStatus;

interface MeterEditForm {
  serialNumber: string;
  ownerId: string;
  zoneId: string;
}

const statusLabels: Record<MeterStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  underMaintenance: "Under Maintenance",
};

function formatReading(value: number): string {
  return new Intl.NumberFormat("en-IN", {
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

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

export default function MeterManagementPage() {
  const [records, setRecords] = useState<EnterpriseMeterRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const table = useUrlTableState("serialNumber");
  const { page, pageSize, search: tableSearch, sort, order, update: updateTable } = table;
  const [tableResult, setTableResult] = useState<ApiTableResult<EnterpriseMeterRecord> | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const statusFilter = table.get("status", "all") as StatusFilter;
  const zoneFilter = table.get("zone", "all");
  const [selected, setSelected] = useState<EnterpriseMeterRecord | null>(null);
  const [customers, setCustomers] = useState<User[]>([]);
  const [assignmentZones, setAssignmentZones] = useState<Zone[]>([]);
  const [editingRecord, setEditingRecord] = useState<EnterpriseMeterRecord | null>(null);
  const [editForm, setEditForm] = useState<MeterEditForm | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { user } = useAuth();
  const queryKey = `${page}|${pageSize}|${tableSearch}|${sort}|${order}|${statusFilter}|${zoneFilter}`;
  const tableLoading = loadedQuery !== queryKey;
  useEffect(() => {
    let active = true;

    async function loadMeters() {
      try {
        const [result, assignmentOptions] = await Promise.all([
          getEnterpriseMeters(),
          getMeterAssignmentOptions(),
        ]);
        if (active) {
          setRecords(result);
          setCustomers(assignmentOptions.customers);
          setAssignmentZones(assignmentOptions.zones);
        }
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadMeters();

    return () => {
      active = false;
    };
  }, []);

  const zones = useMemo(
    () =>
      assignmentZones
        .map((zone) => [zone.id, zone.name] as const)
        .sort((a, b) => a[1].localeCompare(b[1])),
    [assignmentZones],
  );

  const filteredRecords = tableResult?.records ?? [];

  useEffect(() => {
    let active = true;
    void getEnterpriseMetersPage({ page, pageSize, search: tableSearch, sort, order, filters: { status: statusFilter, zoneId: zoneFilter } })
      .then((result) => {
        if (!active) return;
        setTableResult(result);
        if (page > result.totalPages) updateTable({ page: result.totalPages }, false);
      })
      .catch((err: unknown) => { if (active) setError(getErrorMessage(err)); })
      .finally(() => { if (active) setLoadedQuery(queryKey); });
    return () => { active = false; };
  }, [queryKey, page, pageSize, tableSearch, sort, order, statusFilter, zoneFilter, updateTable, records]);

  const activeCount = records.filter(
    ({ meter }) => meter.status === "active",
  ).length;
  const inactiveCount = records.filter(
    ({ meter }) => meter.status === "inactive",
  ).length;
  const maintenanceCount = records.filter(
    ({ meter }) => meter.status === "underMaintenance",
  ).length;

  function openEditMeter(record: EnterpriseMeterRecord) {
    setEditingRecord(record);
    setEditForm({
      serialNumber: record.meter.serialNumber,
      ownerId: record.meter.ownerId,
      zoneId: record.meter.zoneId,
    });
    setEditError(null);
    setError(null);
    setNotice(null);
  }

  async function handleUpdateMeter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingRecord || !editForm) return;

    setEditError(null);
    setSavingEdit(true);
    try {
      const updated = await updateMeterDetails(editingRecord.meter.id, editForm);
      const updatedRecord: EnterpriseMeterRecord = {
        meter: updated,
        owner: customers.find((customer) => customer.id === updated.ownerId) ?? null,
        zone: assignmentZones.find((zone) => zone.id === updated.zoneId) ?? null,
      };

      setRecords((current) =>
        current.map((record) =>
          record.meter.id === updated.id ? updatedRecord : record,
        ),
      );
      setSelected((current) =>
        current?.meter.id === updated.id ? updatedRecord : current,
      );

      const changes: string[] = [];
      if (editingRecord.meter.serialNumber !== updated.serialNumber) {
        changes.push(
          `serial number: "${editingRecord.meter.serialNumber}" -> "${updated.serialNumber}"`,
        );
      }
      if (editingRecord.meter.ownerId !== updated.ownerId) {
        changes.push(
          `customer: "${editingRecord.owner?.name ?? editingRecord.meter.ownerId}" -> "${updatedRecord.owner?.name ?? updated.ownerId}" (${editingRecord.meter.ownerId} -> ${updated.ownerId})`,
        );
      }
      if (editingRecord.meter.zoneId !== updated.zoneId) {
        changes.push(
          `zone: "${editingRecord.zone?.name ?? editingRecord.meter.zoneId}" -> "${updatedRecord.zone?.name ?? updated.zoneId}" (${editingRecord.meter.zoneId} -> ${updated.zoneId})`,
        );
      }

      let auditSaved = false;
      if (user) {
        try {
          await createAuditLog({
            userId: user.id,
            zoneId: updated.zoneId,
            action: "UPDATE_METER",
            entityType: "Meter",
            entityId: updated.id,
            details: changes.length
              ? `Updated meter ${updated.id}: ${changes.join("; ")}.`
              : `Saved meter ${updated.id} without changing assignment details.`,
          });
          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record meter update:", auditError);
        }
      }

      setNotice(
        auditSaved
          ? `${updated.serialNumber} updated successfully. Audit log recorded.`
          : `${updated.serialNumber} updated, but its audit entry could not be saved.`,
      );
      setEditingRecord(null);
      setEditForm(null);
    } catch (err) {
      setEditError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleStatusChange(
    record: EnterpriseMeterRecord,
    status: MeterStatus,
  ) {
    const confirmed = window.confirm(
      `Change ${record.meter.serialNumber} to ${statusLabels[status]}?`,
    );

    if (!confirmed) return;

    setUpdatingId(record.meter.id);
    setError(null);
    setNotice(null);

    try {
      const updated = await updateMeterStatus(record.meter.id, status);

      setRecords((current) =>
        current.map((item) =>
          item.meter.id === updated.id ? { ...item, meter: updated } : item,
        ),
      );

      setSelected((current) =>
        current?.meter.id === updated.id
          ? { ...current, meter: updated }
          : current,
      );

      let auditSaved = false;
      if (user) {
        try {
          await createAuditLog({
            userId: user.id,
            zoneId: updated.zoneId,
            action: "CHANGE_METER_STATUS",
            entityType: "Meter",
            entityId: updated.id,
            details: `Changed ${updated.serialNumber} status from ${record.meter.status} to ${updated.status}.`,
          });
          auditSaved = true;
        } catch (auditError) {
          console.error("Failed to record meter status change:", auditError);
        }
      }

      setNotice(
        auditSaved
          ? `${updated.serialNumber} status updated to ${statusLabels[status]} and recorded in the audit log.`
          : `${updated.serialNumber} status updated, but its audit entry could not be saved.`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="enterprise-meter-page">
      <PageHeader
        title="Meter Management"
        subtitle="Monitor and manage meters registered across all distribution zones."
      />

      {notice && (
        <div className="meter-notice" role="status">
          {notice}
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="meter-error" role="alert">
          {error}
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      <section className="enterprise-meter-stats">
        <StatCard
          value={records.length}
          label="Total meters"
          hint="All registered meters"
        />
        <StatCard
          value={activeCount}
          label="Active meters"
          hint="Currently operational"
        />
        <StatCard
          value={inactiveCount}
          label="Inactive meters"
          hint="Not currently active"
        />
        <StatCard
          value={maintenanceCount}
          label="Under maintenance"
          hint="Requires attention"
        />
      </section>

      <section className="enterprise-meter-panel">
        <div className="enterprise-meter-toolbar">
          <div>
            <h2>All registered meters</h2>
            <p>Search, filter and update meter status.</p>
          </div>

          <div className="enterprise-meter-filters">
            <input
              type="search"
              placeholder="Search meter ID, serial or owner/zone ID..."
              aria-label="Search meters"
              value={table.search}
              onChange={(event) => table.update({ q: event.target.value })}
            />

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => table.update({ status: event.target.value })}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="underMaintenance">Under maintenance</option>
            </select>

            <select
              aria-label="Filter by zone"
              value={zoneFilter}
              onChange={(event) => table.update({ zone: event.target.value })}
            >
              <option value="all">All zones</option>
              {zones.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select aria-label="Sort meters by" value={table.sort} onChange={(event) => table.update({ sort: event.target.value })}>
              <option value="serialNumber">Serial number</option><option value="installedAt">Install date</option><option value="status">Status</option><option value="latestReadingKwh">Latest reading</option>
            </select>
            <select aria-label="Sort direction" value={table.order} onChange={(event) => table.update({ order: event.target.value })}>
              <option value="asc">Ascending</option><option value="desc">Descending</option>
            </select>
          </div>
        </div>

        {loading || tableLoading ? (
          <div className="enterprise-meter-state">Loading meters...</div>
        ) : error && records.length === 0 ? (
          <div className="enterprise-meter-state">
            Unable to load meter records. Check that JSON Server is running.
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="enterprise-meter-state">
            No meters match your filters.
          </div>
        ) : (
          <div className="enterprise-meter-table-scroll">
            <table className="enterprise-meter-table">
              <thead>
                <tr>
                  <th>Serial number</th>
                  <th>Customer</th>
                  <th>Zone</th>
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
                    <td>{record.zone?.name ?? "Unknown zone"}</td>
                    <td>{formatReading(record.meter.latestReadingKwh)} kWh</td>
                    <td>{formatDate(record.meter.installedAt)}</td>
                    <td>
                      <span
                        className={`meter-status meter-status--${record.meter.status}`}
                      >
                        {statusLabels[record.meter.status]}
                      </span>
                    </td>
                    <td>
                      <div className="meter-actions">
                        <button
                          type="button"
                          onClick={() => setSelected(record)}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditMeter(record)}
                          disabled={savingEdit || updatingId === record.meter.id}
                        >
                          Edit
                        </button>
                        <select
                          aria-label={`Change status for ${record.meter.serialNumber}`}
                          value={record.meter.status}
                          disabled={updatingId === record.meter.id}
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

        {tableResult && <TablePagination page={tableResult.page} pageSize={tableResult.pageSize} totalItems={tableResult.totalItems} totalPages={tableResult.totalPages} onPageChange={(page) => table.update({ page }, false)} onPageSizeChange={(pageSize) => table.update({ page: 1, pageSize }, false)} />}
      </section>

      {selected && (
        <div className="meter-detail-backdrop" role="presentation">
          <section
            className="meter-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="meter-detail-title"
          >
            <header>
              <div>
                <h2 id="meter-detail-title">Meter details</h2>
                <p>{selected.meter.serialNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close details"
              >
                ×
              </button>
            </header>

            <dl className="meter-detail-list">
              <div>
                <dt>Meter ID</dt>
                <dd>{selected.meter.id}</dd>
              </div>
              <div>
                <dt>Customer</dt>
                <dd>{selected.owner?.name ?? "Unknown"}</dd>
              </div>
              <div>
                <dt>Customer email</dt>
                <dd>{selected.owner?.email ?? "—"}</dd>
              </div>
              <div>
                <dt>Zone</dt>
                <dd>{selected.zone?.name ?? "Unknown"}</dd>
              </div>
              <div>
                <dt>Zone code</dt>
                <dd>{selected.zone?.code ?? "—"}</dd>
              </div>
              <div>
                <dt>Installed on</dt>
                <dd>{formatDate(selected.meter.installedAt)}</dd>
              </div>
              <div>
                <dt>Latest reading</dt>
                <dd>{formatReading(selected.meter.latestReadingKwh)} kWh</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{statusLabels[selected.meter.status]}</dd>
              </div>
            </dl>

            <footer>
              <button
                type="button"
                className="ui-button ui-button--secondary"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </footer>
          </section>
        </div>
      )}

      {editingRecord && editForm && (
        <div className="meter-detail-backdrop" role="presentation">
          <section
            className="meter-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="meter-edit-title"
          >
            <header>
              <div>
                <h2 id="meter-edit-title">Edit meter</h2>
                <p>Update meter details and its active customer/zone assignment.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setEditForm(null);
                }}
                disabled={savingEdit}
                aria-label="Close edit form"
              >
                ×
              </button>
            </header>

            <form className="meter-edit-form" onSubmit={handleUpdateMeter}>
              {editError && (
                <div className="meter-error" role="alert">
                  {editError}
                </div>
              )}
              <label>
                Meter name / serial number
                <input
                  required
                  maxLength={80}
                  value={editForm.serialNumber}
                  onChange={(event) =>
                    setEditForm((current) =>
                      current ? { ...current, serialNumber: event.target.value } : current,
                    )
                  }
                />
              </label>

              <label>
                Assigned zone
                <select
                  required
                  value={editForm.zoneId}
                  onChange={(event) =>
                    setEditForm((current) =>
                      current
                        ? { ...current, zoneId: event.target.value, ownerId: "" }
                        : current,
                    )
                  }
                >
                  {editingRecord.zone?.status !== "active" &&
                    editForm.zoneId === editingRecord.meter.zoneId && (
                    <option value={editForm.zoneId} disabled>
                      {editingRecord.zone?.name ?? "Current zone"} (inactive)
                    </option>
                  )}
                  {assignmentZones
                    .filter((zone) => zone.status === "active")
                    .map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.name}
                      </option>
                    ))}
                </select>
              </label>

              <label>
                Assigned customer
                <select
                  required
                  value={editForm.ownerId}
                  onChange={(event) =>
                    setEditForm((current) =>
                      current ? { ...current, ownerId: event.target.value } : current,
                    )
                  }
                >
                  <option value="">Select an active customer</option>
                  {(() => {
                    const selectedCustomer = customers.find(
                      (customer) => customer.id === editForm.ownerId,
                    );
                    const availableCustomers = customers.filter(
                      (customer) =>
                        customer.status === "active" &&
                        customer.zoneId === editForm.zoneId,
                    );
                    const selectedIsAvailable = availableCustomers.some(
                      (customer) => customer.id === editForm.ownerId,
                    );
                    return (
                      <>
                        {selectedCustomer && !selectedIsAvailable && (
                          <option value={selectedCustomer.id} disabled>
                            {selectedCustomer.name} (inactive or assigned to another zone)
                          </option>
                        )}
                        {availableCustomers.map((customer) => (
                          <option key={customer.id} value={customer.id}>
                            {customer.name} ({customer.email})
                          </option>
                        ))}
                      </>
                    );
                  })()}
                </select>
              </label>

              <p className="meter-edit-note">
                Existing bills and readings remain linked to their original customer, zone, and meter history.
              </p>

              <footer>
                <button
                  type="button"
                  className="ui-button ui-button--secondary"
                  disabled={savingEdit}
                  onClick={() => {
                    setEditingRecord(null);
                    setEditForm(null);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ui-button ui-button--primary"
                  disabled={savingEdit}
                >
                  {savingEdit ? "Saving..." : "Save changes"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
