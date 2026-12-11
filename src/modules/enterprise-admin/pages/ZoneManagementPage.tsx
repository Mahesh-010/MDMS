import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useAuth } from "../../../auth/context/useAuth";
import { createAuditLog } from "../services/enterpriseOperationsService";
import {
  createEnterpriseUser,
  deleteEnterpriseUser,
} from "../services/userManagementService";
import { queueMailPreview } from "../../../auth/services/mailPreview";
import { Link } from "react-router-dom";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { TablePagination } from "../../../shared/components/TablePagination";
import { useUrlTableState } from "../../../shared/hooks/useUrlTableState";
import type { Zone } from "../../../shared/types";
import {
  changeZoneStatus,
  createZone,
  deleteZone,
  getZoneStatusImpact,
  getZones,
  getZonesPage,
  updateZone,
} from "../services/zoneManagementService";
import type { ApiTableResult } from "../services/apiTableService";
import type {
  CreateZoneInput,
  UpdateZoneInput,
} from "../services/zoneManagementService";
import "./ZoneManagementPage.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

type StatusFilter = "all" | "active" | "inactive";

interface ZoneFormValues {
  name: string;
  code: string;
  adminName: string;
  adminEmail: string;
}

const initialForm: ZoneFormValues = {
  name: "",
  code: "",
  adminName: "",
  adminEmail: "",
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected error occurred.";
}

function createZoneId(code: string): string {
  return `zone-${code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}`;
}

export default function ZoneManagementPage() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingZoneId, setUpdatingZoneId] = useState<string | null>(null);
  const updatingZoneIdRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const table = useUrlTableState("name");
  const { page, pageSize, search: tableSearch, sort, order, update: updateTable } = table;
  const [tableResult, setTableResult] = useState<ApiTableResult<Zone> | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const statusFilter = table.get("status", "all") as StatusFilter;
  const queryKey = `${page}|${pageSize}|${tableSearch}|${sort}|${order}|${statusFilter}`;
  const tableLoading = loadedQuery !== queryKey;

  const [formOpen, setFormOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<Zone | null>(null);
  const [form, setForm] = useState<ZoneFormValues>(initialForm);
  const [formError, setFormError] = useState<string | null>(null);

  const loadZones = useCallback(() => getZones(), []);

  const { user } = useAuth();

  useEffect(() => {
    let active = true;

    void loadZones()
      .then((result) => {
        if (active) setZones(result);
      })
      .catch((err: unknown) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadZones]);

  const filteredZones = tableResult?.records ?? [];

  useEffect(() => {
    let active = true;
    void getZonesPage({ page, pageSize, search: tableSearch, sort, order, filters: { status: statusFilter } })
      .then((result) => {
        if (!active) return;
        setTableResult(result);
        if (page > result.totalPages) updateTable({ page: result.totalPages }, false);
      })
      .catch((err: unknown) => { if (active) setError(getErrorMessage(err)); })
      .finally(() => { if (active) setLoadedQuery(queryKey); });
    return () => { active = false; };
  }, [queryKey, page, pageSize, tableSearch, sort, order, statusFilter, updateTable, zones]);

  const activeCount = zones.filter((zone) => zone.status === "active").length;
  const inactiveCount = zones.filter(
    (zone) => zone.status === "inactive",
  ).length;

  function openAddForm() {
    setEditingZone(null);
    setForm(initialForm);
    setFormError(null);
    setMessage(null);
    setFormOpen(true);
  }

  function openEditForm(zone: Zone) {
    setEditingZone(zone);
    setForm({
      name: zone.name,
      code: zone.code,
      adminName: "",
      adminEmail: "",
    });
    setFormError(null);
    setMessage(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setEditingZone(null);
    setForm(initialForm);
    setFormError(null);
  }

  function validateForm(): string | null {
    const name = form.name.trim();
    const code = form.code.trim().toUpperCase();

    if (!name || !code) {
      return "Zone name and zone code are required.";
    }

    if (!editingZone && (!form.adminName.trim() || !form.adminEmail.trim())) {
      return "Zone Admin name and email are required.";
    }

    if (!/^[A-Z0-9-]{2,10}$/.test(code)) {
      return "Zone code must be 2–10 characters and contain only letters, numbers or hyphens.";
    }

    const duplicateName = zones.some(
      (zone) =>
        zone.name.toLowerCase() === name.toLowerCase() &&
        zone.id !== editingZone?.id,
    );

    if (duplicateName) return "A zone with this name already exists.";

    const duplicateCode = zones.some(
      (zone) => zone.code.toUpperCase() === code && zone.id !== editingZone?.id,
    );

    if (duplicateCode) return "This zone code is already in use.";

    return null;
  }

  async function recordZoneAudit(action: string, zone: Zone, details: string) {
    if (!user) return false;

    try {
      await createAuditLog({
        userId: user.id,
        zoneId: zone.id,
        action,
        entityType: "Zone",
        entityId: zone.id,
        details,
      });

      return true;
    } catch (err) {
      console.error("Failed to record zone audit log:", err);
      return false;
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    setFormError(null);

    const normalizedName = form.name.trim();
    const normalizedCode = form.code.trim().toUpperCase();
    let pendingZone: Zone | null = null;
    let pendingZoneAdminId: string | null = null;
    let creationCommitted = false;

    try {
      if (editingZone) {
        const input: UpdateZoneInput = {
          name: normalizedName,
          code: normalizedCode,
          status: editingZone.status,
        };

        const updated = await updateZone(editingZone.id, input);

        const auditSaved = await recordZoneAudit(
          "UPDATE_ZONE",
          updated,
          `Updated zone details for ${updated.name}.`,
        );

        setZones((current) =>
          current.map((zone) => (zone.id === updated.id ? updated : zone)),
        );
        setMessage(
          auditSaved
            ? `${updated.name} has been updated successfully.`
            : `${updated.name} was updated, but its audit entry could not be saved.`,
        );
      } else {
        const id = createZoneId(normalizedCode);

        if (zones.some((zone) => zone.id === id)) {
          setFormError(
            "A zone with this generated ID already exists. Use another code.",
          );
          setSaving(false);
          return;
        }

        const input: CreateZoneInput = {
          id,
          name: normalizedName,
          code: normalizedCode,
          status: "active",
        };

        const created = await createZone(input);
        pendingZone = created;

        const temporaryPassword = `${crypto.randomUUID().slice(0, 8)}A9!`;
        const zoneAdminId = `user-${crypto.randomUUID()}`;
        const zoneAdmin = await createEnterpriseUser({
          id: zoneAdminId,
          name: form.adminName.trim(),
          email: form.adminEmail.trim().toLowerCase(),
          password: temporaryPassword,
          role: "zoneAdmin",
          zoneId: created.id,
          status: "active",
          address: {
            street: "",
            city: created.name,
            state: "Karnataka",
            postalCode: "000000",
            country: "India",
          },
        });
        pendingZoneAdminId = zoneAdmin.id;
        await queueMailPreview({
          to: zoneAdmin.email,
          subject: `Your MDMS ${created.name} Zone Admin account`,
          body: `Hello ${zoneAdmin.name}, your Zone Admin account for ${created.name} has been created. Temporary password: ${temporaryPassword}. Please sign in and change it.`,
        });

        const auditSaved = await recordZoneAudit(
          "CREATE_ZONE",
          created,
          `Created a new zone: ${created.name} (${created.code}).`,
        );

        setZones((current) =>
          [...current, created].sort((a, b) => a.name.localeCompare(b.name)),
        );
        creationCommitted = true;
        setMessage(
          auditSaved
          ? `${created.name} and its Zone Admin account have been created successfully.`
            : `${created.name} and its Zone Admin account were created, but its audit entry could not be saved.`,
        );
      }

      setFormOpen(false);
      setEditingZone(null);
      setForm(initialForm);
    } catch (err) {
      if (pendingZone && !creationCommitted) {
        const cleanupFailures: string[] = [];
        let adminRemoved = true;

        if (pendingZoneAdminId) {
          try {
            await deleteEnterpriseUser(pendingZoneAdminId);
          } catch (cleanupError) {
            adminRemoved = false;
            cleanupFailures.push(
              `Zone Admin cleanup failed: ${getErrorMessage(cleanupError)}`,
            );
          }
        }

        let zoneRemoved = false;
        if (adminRemoved) {
          try {
            await deleteZone(pendingZone.id);
            zoneRemoved = true;
          } catch (cleanupError) {
            cleanupFailures.push(
              `Zone cleanup failed: ${getErrorMessage(cleanupError)}`,
            );
          }
        } else {
          cleanupFailures.push(
            "The zone was retained because its Zone Admin could not be removed.",
          );
        }

        if (!zoneRemoved) {
          const incompletelyCreatedZone = pendingZone;
          setZones((current) => {
            if (
              current.some((zone) => zone.id === incompletelyCreatedZone.id)
            ) {
              return current;
            }
            return [...current, incompletelyCreatedZone].sort((a, b) =>
              a.name.localeCompare(b.name),
            );
          });
        }

        setFormError(
          `${getErrorMessage(err)}${
            cleanupFailures.length
              ? ` ${cleanupFailures.join(" ")}`
              : " The incomplete zone creation was rolled back."
          }`,
        );
      } else {
        setFormError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusToggle(zone: Zone) {
    if (updatingZoneIdRef.current) return;
    const nextStatus = zone.status === "active" ? "inactive" : "active";
    setError(null);
    setMessage(null);

    updatingZoneIdRef.current = zone.id;
    setUpdatingZoneId(zone.id);
    try {
      const impact = await getZoneStatusImpact(zone.id);
      const inactiveZoneAdmins = impact.zoneAdmins.filter(
        (item) => item.status === "inactive",
      ).length;
      const inactiveCustomers = impact.customers.filter(
        (item) => item.status === "inactive",
      ).length;
      const inactiveMeters = impact.meters.filter(
        (item) => item.status === "inactive",
      ).length;
      const confirmation =
        nextStatus === "inactive"
          ? `Deactivate ${zone.name}?\n\n` +
            `Zone Admins: ${impact.zoneAdmins.length} (${inactiveZoneAdmins} already inactive)\n` +
            `Customers: ${impact.customers.length} (${inactiveCustomers} already inactive)\n` +
            `Meters: ${impact.meters.length} (${inactiveMeters} already inactive)\n\n` +
            "All assigned Zone Admins, customers and meters will be set to inactive. Historical bills, readings, alerts and audit logs will be preserved."
          : `Reactivate ${zone.name} only?\n\n` +
            `Zone Admins remaining inactive: ${inactiveZoneAdmins}\n` +
            `Customers remaining inactive: ${inactiveCustomers}\n` +
            `Meters remaining inactive: ${inactiveMeters}\n\n` +
            "Associated user and meter statuses will not be changed.";

      if (!window.confirm(confirmation)) return;

      const result = await changeZoneStatus(zone.id, nextStatus);
      const updated = result.zone;
      setZones((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );

      if (result.alreadyInRequestedStatus) {
        setMessage(`${updated.name} is already ${updated.status}. No changes were made.`);
        return;
      }

      const auditEntries: Promise<unknown>[] = [
        recordZoneAudit(
          nextStatus === "inactive" ? "DEACTIVATE_ZONE" : "REACTIVATE_ZONE",
          updated,
          nextStatus === "inactive"
            ? `Deactivated zone ${updated.name}; disabled ${impact.zoneAdmins.length} Zone Admins, ${impact.customers.length} customers and ${impact.meters.length} meters.`
            : `Reactivated zone ${updated.name} only. Associated users and meters were left unchanged.`,
        ),
      ];

      if (user && nextStatus === "inactive") {
        auditEntries.push(
          ...result.changedUsers.map(({ user: changedUser, previousStatus }) =>
            createAuditLog({
              userId: user.id,
              zoneId: updated.id,
              action: "DEACTIVATE_ZONE_USER",
              entityType: "User",
              entityId: changedUser.id,
              details: `Zone deactivation changed ${changedUser.role} ${changedUser.name} status from ${previousStatus} to inactive.`,
            }),
          ),
          ...result.changedMeters.map(({ meter, previousStatus }) =>
            createAuditLog({
              userId: user.id,
              zoneId: updated.id,
              action: "DEACTIVATE_ZONE_METER",
              entityType: "Meter",
              entityId: meter.id,
              details: `Zone deactivation changed meter ${meter.serialNumber} status from ${previousStatus} to inactive.`,
            }),
          ),
        );
      }

      const auditResults = await Promise.allSettled(auditEntries);
      const failedAudits =
        auditResults.filter(
          (audit) =>
            audit.status === "rejected" ||
            (audit.status === "fulfilled" && audit.value === false),
        ).length +
        (!user && nextStatus === "inactive"
            ? result.changedUsers.length + result.changedMeters.length
            : 0);
      if (failedAudits > 0) {
        console.error(`${failedAudits} zone status audit record(s) failed.`);
      }

      const statusMessage =
        nextStatus === "inactive"
          ? `${updated.name} is inactive. ${impact.zoneAdmins.length} Zone Admins, ${impact.customers.length} customers and ${impact.meters.length} meters are now inactive.`
          : `${updated.name} is active. Its ${inactiveZoneAdmins} inactive Zone Admins, ${inactiveCustomers} inactive customers and ${inactiveMeters} inactive meters remain unchanged.`;
      setMessage(
        failedAudits === 0
          ? statusMessage
          : `${statusMessage} ${failedAudits} audit record(s) could not be saved.`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      updatingZoneIdRef.current = null;
      setUpdatingZoneId(null);
    }
  }

  return (
    <div className="zone-management-page">
      <PageHeader
        title="Zone Management"
        subtitle="Create, update and manage electricity distribution zones."
        actions={[
          {
            label: "Add new zone",
            variant: "primary",
            onClick: openAddForm,
          },
        ]}
      />

      {message && (
        <div className="zone-message zone-message--success" role="status">
          {message}
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Dismiss message"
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

      <section className="zone-management-stats" aria-label="Zone statistics">
        <StatCard
          label="Total zones"
          value={zones.length}
          hint="Registered distribution zones"
        />
        <StatCard
          label="Active zones"
          value={activeCount}
          hint="Currently active"
        />
        <StatCard
          label="Inactive zones"
          value={inactiveCount}
          hint="Currently inactive"
        />
      </section>

      <section className="zone-management-panel">
        <div className="zone-management-toolbar">
          <div>
            <h2><LocalizedText text={"All zones"} /></h2>
            <p><LocalizedText text={"Search and manage your distribution zones."} /></p>
          </div>

          <div className="zone-management-filters">
            <label className="zone-search">
              <span className="zone-visually-hidden"><LocalizedText text={"Search zones"} /></span>
              <input
                type="search"
                placeholder="Search name, code or ID..."
                value={table.search}
                onChange={(event) => table.update({ q: event.target.value })}
              />
            </label>

            <label className="zone-filter">
              <span className="zone-visually-hidden"><LocalizedText text={"Filter by status"} /></span>
              <select
                value={statusFilter}
                onChange={(event) => table.update({ status: event.target.value })}
              >
                <option value="all"><LocalizedText text={"All statuses"} /></option>
                <option value="active"><LocalizedText text={"Active"} /></option>
                <option value="inactive"><LocalizedText text={"Inactive"} /></option>
              </select>
            </label>
            <label className="zone-filter">
              <span className="zone-visually-hidden"><LocalizedText text={"Sort zones"} /></span>
              <select value={table.sort} onChange={(event) => table.update({ sort: event.target.value })}>
                <option value="name"><LocalizedText text={"Name"} /></option><option value="code"><LocalizedText text={"Code"} /></option><option value="status"><LocalizedText text={"Status"} /></option>
              </select>
            </label>
            <label className="zone-filter">
              <span className="zone-visually-hidden"><LocalizedText text={"Sort direction"} /></span>
              <select value={table.order} onChange={(event) => table.update({ order: event.target.value })}>
                <option value="asc"><LocalizedText text={"Ascending"} /></option><option value="desc"><LocalizedText text={"Descending"} /></option>
              </select>
            </label>
          </div>
        </div>

        {loading || tableLoading ? (
          <div className="zone-table-state"><LocalizedText text={"Loading zones..."} /></div>
        ) : error && zones.length === 0 ? (
          <div className="zone-table-state">
            <LocalizedText text={"Unable to load zones. Check that JSON Server is running."} /><button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => {
                setLoading(true);
                setError(null);
                void loadZones()
                  .then(setZones)
                  .catch((err: unknown) => setError(getErrorMessage(err)))
                  .finally(() => setLoading(false));
              }}
            >
              <LocalizedText text={"Try again"} /></button>
          </div>
        ) : filteredZones.length === 0 ? (
          <div className="zone-table-state">
            <strong><LocalizedText text={"No zones found"} /></strong>
            <span><LocalizedText text={"Try changing your search or status filter."} /></span>
          </div>
        ) : (
          <div className="zone-table-scroll">
            <table className="zone-management-table">
              <thead>
                <tr>
                  <th><LocalizedText text={"Zone name"} /></th>
                  <th><LocalizedText text={"Zone code"} /></th>
                  <th><LocalizedText text={"Zone ID"} /></th>
                  <th><LocalizedText text={"Status"} /></th>
                  <th><LocalizedText text={"Actions"} /></th>
                </tr>
              </thead>
              <tbody>
                {filteredZones.map((zone) => (
                  <tr key={zone.id}>
                    <td>
                      <strong>{zone.name}</strong>
                    </td>
                    <td>{zone.code}</td>
                    <td className="zone-id-cell">{zone.id}</td>
                    <td>
                      <span
                        className={`zone-status zone-status--${zone.status}`}
                      >
                        {zone.status === "active" ? <LocalizedText text={"Active"} /> : <LocalizedText text={"Inactive"} />}
                      </span>
                    </td>
                    <td>
                      <div className="zone-row-actions">
                        <button
                          type="button"
                          onClick={() => openEditForm(zone)}
                        >
                          <LocalizedText text={"Edit"} /></button>
                        <button
                          type="button"
                          className={
                            zone.status === "active"
                              ? "zone-deactivate"
                              : "zone-activate"
                          }
                          onClick={() => void handleStatusToggle(zone)}
                          disabled={updatingZoneId !== null}
                        >
                          {updatingZoneId === zone.id
                            ? <LocalizedText text={"Updating..."} />
                            : zone.status === "active"
                              ? "Deactivate"
                              : "Activate"}
                        </button>
                        <Link
                          to={`/enterprise/zones/${encodeURIComponent(zone.id)}`}
                        >
                          <LocalizedText text={"Details"} /></Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tableResult && <TablePagination page={tableResult.page} pageSize={tableResult.pageSize} totalItems={tableResult.totalItems} totalPages={tableResult.totalPages} onPageChange={(page) => table.update({ page }, false)} onPageSizeChange={(pageSize) => table.update({ page: 1, pageSize }, false)} />}
        <div className="zone-management-footer"><LocalizedText text={"Showing"} />{' '}{filteredZones.length} <LocalizedText text={"on this page"} /></div>
      </section>

      {formOpen && (
        <div className="zone-modal-backdrop" role="presentation">
          <section
            className="zone-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="zone-form-title"
          >
            <div className="zone-modal-header">
              <div>
                <h2 id="zone-form-title">
                  {editingZone ? <LocalizedText text={"Edit zone"} /> : <LocalizedText text={"Add new zone"} />}
                </h2>
                <p>
                  {editingZone
                    ? <LocalizedText text={"Update the zone information below."} />
                    : <LocalizedText text={"Enter the details for the new distribution zone."} />}
                </p>
              </div>
              <button
                type="button"
                className="zone-modal-close"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close form"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="zone-modal-body">
                {formError && (
                  <div
                    className="zone-message zone-message--error"
                    role="alert"
                  >
                    {formError}
                  </div>
                )}

                <label className="zone-form-field">
                  <span><LocalizedText text={"Zone name *"} /></span>
                  <input
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    placeholder="e.g. Mangalore"
                    maxLength={60}
                    required
                  />
                </label>

                <label className="zone-form-field">
                  <span><LocalizedText text={"Zone code *"} /></span>
                  <input
                    value={form.code}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        code: event.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="e.g. MNG"
                    maxLength={10}
                    required
                  />
                  <small><LocalizedText text={"Use 2–10 letters, numbers or hyphens."} /></small>
                </label>

                {!editingZone && (
                  <>
                    <label className="zone-form-field">
                      <span><LocalizedText text={"Zone Admin name *"} /></span>
                      <input
                        required
                        value={form.adminName}
                        onChange={(event) => setForm((current) => ({ ...current, adminName: event.target.value }))}
                        autoComplete="name"
                      />
                    </label>
                    <label className="zone-form-field">
                      <span><LocalizedText text={"Zone Admin email *"} /></span>
                      <input
                        required
                        type="email"
                        value={form.adminEmail}
                        onChange={(event) => setForm((current) => ({ ...current, adminEmail: event.target.value }))}
                        autoComplete="email"
                      />
                    </label>
                  </>
                )}

                {editingZone && (
                  <p className="zone-form-note">
                    <LocalizedText text={"Zone ID:"} />{' '}<strong>{editingZone.id}</strong>
                  </p>
                )}
              </div>

              <div className="zone-modal-footer">
                <button
                  type="button"
                  className="ui-button ui-button--secondary"
                  onClick={closeForm}
                  disabled={saving}
                >
                  <LocalizedText text={"Cancel"} /></button>
                <button
                  type="submit"
                  className="ui-button ui-button--primary"
                  disabled={saving}
                >
                  {saving
                    ? <LocalizedText text={"Saving..."} />
                    : editingZone
                      ? <LocalizedText text={"Save changes"} />
                      : <LocalizedText text={"Create zone"} />}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
