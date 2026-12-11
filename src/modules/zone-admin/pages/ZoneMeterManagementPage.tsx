import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  DataTable,
  type DataTableColumn,
  type DataTableSort,
} from "../../../shared/components/DataTable";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Toast, type ToastVariant } from "../../../shared/components/Toast";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { formatDate } from "../../../shared/utils/formatDate";
import type { Meter, MeterStatus, User } from "../../../shared/types";
import { CsvImportModal } from "../components/CsvImportModal";
import { MeterFormModal } from "../components/MeterFormModal";
import { downloadCsv, parseCsvText } from "../components/csv";
import {
  bulkDeactivateZoneMeters,
  createZoneMeter,
  getZoneMeters,
  getZoneMetersForExport,
  importZoneMeters,
  setZoneMeterStatus,
  updateZoneMeter,
  validateZoneMeterImport,
  type ZoneContext,
  type ZoneMeterInput,
  type ZoneMeterRecord,
  type ZoneMeterSortField,
} from "../services/zoneMeterService";
import "./ZoneAdminPages.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

type StatusFilter = "all" | MeterStatus;

interface ToastMessage {
  title: string;
  message: string;
  variant: ToastVariant;
}

const PAGE_SIZE = 10;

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

interface MeterTableRecord extends ZoneMeterRecord {
  serialNumber: string;
  customerName: string;
  latestReading: number;
  installedDate: string;
  statusLabel: string;
}

function toTableRecord(record: ZoneMeterRecord): MeterTableRecord {
  return {
    ...record,
    serialNumber: record.meter.serialNumber,
    customerName: record.owner?.name ?? "Unknown customer",
    latestReading: record.meter.latestReadingKwh,
    installedDate: record.meter.installedAt,
    statusLabel: statusLabels[record.meter.status],
  };
}

function parsePage(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function parseStatus(value: string | null): StatusFilter {
  return value === "active" ||
    value === "inactive" ||
    value === "underMaintenance"
    ? value
    : "all";
}

function parseSort(value: string | null): ZoneMeterSortField {
  return value === "serialNumber" ? value : "serialNumber";
}

export default function ZoneMeterManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSearch = searchParams.get("search") ?? "";
  const page = parsePage(searchParams.get("page"));
  const status = parseStatus(searchParams.get("status"));
  const sortField = parseSort(searchParams.get("sort"));
  const sort: DataTableSort<MeterTableRecord> = {
    key: sortField,
    direction: searchParams.get("order") === "desc" ? "desc" : "asc",
  };
  const [context, setContext] = useState<ZoneContext | null>(null);
  const [customers, setCustomers] = useState<User[]>([]);
  const [records, setRecords] = useState<ZoneMeterRecord[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    inactive: 0,
    underMaintenance: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [editingMeter, setEditingMeter] = useState<Meter | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<{
    record: ZoneMeterRecord;
    status: MeterStatus;
  } | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isBulkConfirming, setIsBulkConfirming] = useState(false);
  const [isBulkDeactivating, setIsBulkDeactivating] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const updateQuery = useCallback(
    (updates: Record<string, string | null>, replace = false) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(updates)) {
            if (value === null) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace },
      );
      setSelectedIds([]);
      setLoading(true);
      setError(null);
    },
    [setSearchParams],
  );

  useEffect(() => {
    let active = true;

    void Promise.resolve()
      .then(() => {
        if (!active) return undefined;
        setLoading(true);
        setError(null);
        return getZoneMeters({
          search: urlSearch,
          status,
          sort: sortField,
          order: sort.direction,
          page,
          pageSize: PAGE_SIZE,
        });
      })
      .then((result) => {
        if (!active || !result) return;
        setContext(result.context);
        setCustomers(result.customers);
        setRecords(result.records);
        setTotalItems(result.totalItems);
        setStats(result.stats);
        const pageCount = Math.ceil(result.totalItems / PAGE_SIZE);
        if ((pageCount === 0 && page !== 1) || (pageCount > 0 && page > pageCount)) {
          updateQuery({ page: pageCount > 0 ? String(pageCount) : "1" });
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
  }, [urlSearch, status, sortField, sort.direction, page, reloadToken, updateQuery]);

  const pageRecords = records.map(toTableRecord);
  const selectedActiveCount = pageRecords.filter(
    (record) =>
      selectedIds.includes(record.meter.id) && record.meter.status === "active",
  ).length;

  function handleSortChange(nextSort: DataTableSort<MeterTableRecord>) {
    updateQuery({
      sort: String(nextSort.key),
      order: nextSort.direction,
      page: "1",
    });
  }

  const columns: DataTableColumn<MeterTableRecord>[] = [
    {
      key: "serialNumber",
      header: "Serial number",
      render: ({ meter, serialNumber }) => (
        <Link to={`/zone/meters/${encodeURIComponent(meter.id)}`}>
          <strong>{serialNumber}</strong>
          <small>{meter.id}</small>
        </Link>
      ),
    },
    {
      key: "customerName",
      header: "Customer",
      sortable: false,
    },
    {
      key: "latestReading",
      header: "Latest reading",
      sortable: false,
      render: ({ latestReading }) => formatReading(latestReading),
    },
    {
      key: "installedDate",
      header: "Installed on",
      sortable: false,
      render: ({ installedDate }) => formatDate(installedDate),
    },
    {
      key: "statusLabel",
      header: "Status",
      sortable: false,
      render: ({ meter }) => (
        <span
          className={`zone-status-pill zone-status-pill--${meter.status}`}
        >
          {statusLabels[meter.status]}
        </span>
      ),
    },
  ];

  function openCreateForm() {
    setEditingMeter(null);
    setIsFormOpen(true);
  }

  function openEditForm(meter: Meter) {
    setEditingMeter(meter);
    setIsFormOpen(true);
  }

  async function saveMeter(values: ZoneMeterInput) {
    if (editingMeter) {
      const updated = await updateZoneMeter(editingMeter.id, values);
      setReloadToken((token) => token + 1);
      setToast({
        title: "Meter updated",
        message: `${updated.serialNumber} was updated.`,
        variant: "success",
      });
    } else {
      const created = await createZoneMeter(values);
      updateQuery({ page: "1" });
      setReloadToken((token) => token + 1);
      setToast({
        title: "Meter added",
        message: `${created.serialNumber} was added to your zone.`,
        variant: "success",
      });
    }
  }

  async function confirmStatusChange() {
    if (!pendingStatus) return;
    setIsConfirming(true);
    try {
      const updated = await setZoneMeterStatus(
        pendingStatus.record.meter.id,
        pendingStatus.status,
      );
      setReloadToken((token) => token + 1);
      setToast({
        title: `Meter ${updated.status === "active" ? "activated" : updated.status === "inactive" ? "deactivated" : "updated"}`,
        message: `${updated.serialNumber} status is now ${statusLabels[updated.status]}.`,
        variant: "success",
      });
      setPendingStatus(null);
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

  async function parseMeterImportFile(file: File) {
    const csvRows = parseCsvText(await file.text());
    const headers = csvRows[0]?.map((header) =>
      header.replace(/^\uFEFF/, "").trim().toLowerCase(),
    );
    if (!headers) throw new Error("The CSV file is empty.");
    const requiredHeaders = [
      "serialnumber",
      "ownerid",
      "tariffcategory",
      "address",
      "installedat",
    ];
    const missingHeaders = requiredHeaders.filter(
      (header) => !headers.includes(header),
    );
    if (missingHeaders.length > 0) {
      throw new Error(`Missing required CSV headers: ${missingHeaders.join(", ")}.`);
    }

    const values = csvRows.slice(1).map((cells, index) => {
      const read = (header: string) => cells[headers.indexOf(header)] ?? "";
      return {
        rowNumber: index + 2,
        value: {
          serialNumber: read("serialnumber"),
          ownerId: read("ownerid"),
          tariffCategory: read("tariffcategory"),
          address: read("address"),
          installedAt: read("installedat"),
        },
      };
    });
    if (values.length === 0) throw new Error("The CSV file has no data rows.");
    return validateZoneMeterImport(values);
  }

  async function exportMeters() {
    try {
      const result = await getZoneMetersForExport(urlSearch, status);
      downloadCsv(
        `zone-${result.zoneCode}-meters-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          [
            "Meter ID",
            "Serial number",
            "Customer",
            "Owner ID",
            "Tariff category",
            "Address",
            "Installed date",
            "Status",
          ],
          ...result.records.map(({ meter, owner }) => [
            meter.id,
            meter.serialNumber,
            owner?.name ?? "",
            meter.ownerId,
            meter.tariffCategory ?? "",
            meter.address ?? "",
            formatDate(meter.installedAt),
            statusLabels[meter.status],
          ]),
        ],
      );
      setToast({
        title: "CSV exported",
        message: "Exported meters matching the current search and status filter.",
        variant: "success",
      });
    } catch (cause) {
      setToast({
        title: "CSV export failed",
        message:
          cause instanceof Error ? cause.message : "Unable to export meters.",
        variant: "error",
      });
    }
  }

  async function confirmBulkDeactivate() {
    setIsBulkDeactivating(true);
    try {
      const result = await bulkDeactivateZoneMeters(selectedIds);
      setSelectedIds([]);
      setReloadToken((token) => token + 1);
      setIsBulkConfirming(false);
      setToast({
        title: result.errors.length
          ? "Bulk deactivation partially completed"
          : "Meters deactivated",
        message: `${result.deactivatedCount} active meter${result.deactivatedCount === 1 ? "" : "s"} deactivated.${result.errors.length ? ` ${result.errors.slice(0, 3).join(" ")}` : ""}`,
        variant: result.errors.length ? "error" : "success",
      });
    } catch (cause) {
      setToast({
        title: "Bulk deactivation failed",
        message:
          cause instanceof Error
            ? cause.message
            : "Unable to deactivate the selected meters.",
        variant: "error",
      });
    } finally {
      setIsBulkDeactivating(false);
    }
  }

  const rowActions = (record: MeterTableRecord) => {
    const meter = record.meter;
    const actions = [
      {
        label: "Edit",
        onSelect: () => openEditForm(meter),
      },
      {
        label: meter.status === "active" ? "Deactivate" : "Activate",
        onSelect: () =>
          setPendingStatus({
            record,
            status: meter.status === "active" ? "inactive" : "active",
          }),
      },
    ];

    if (meter.status !== "underMaintenance") {
      actions.push({
        label: "Mark under maintenance",
        onSelect: () => setPendingStatus({ record, status: "underMaintenance" }),
      });
    }

    return actions;
  };

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Meter Management"
        subtitle={`View and manage meters assigned to ${context?.zone.name ?? "your zone"}.`}
      />

      {toast && (
        <Toast
          title={toast.title}
          message={toast.message}
          variant={toast.variant}
          onDismiss={() => setToast(null)}
        />
      )}
      {error && <div className="zone-message zone-message--error" role="alert">{error}</div>}

      <section className="zone-stats-grid zone-stats-grid--compact">
        <StatCard label="Total meters" value={stats.total} hint="Registered in this zone" />
        <StatCard label="Active" value={stats.active} hint="Operational meters" />
        <StatCard label="Inactive" value={stats.inactive} hint="Inactive meters" />
        <StatCard label="Under maintenance" value={stats.underMaintenance} hint="Requires attention" />
      </section>

      <section className="zone-panel">
        <div className="zone-toolbar">
          <div>
            <h2>{context?.zone.name ?? "Zone"} <LocalizedText text={"meters"} /></h2>
            <p><LocalizedText text={"Search meter records and update their operational status."} /></p>
          </div>
          <div className="zone-filters">
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(event) => {
                const nextStatus = event.target.value as StatusFilter;
                updateQuery({
                  status: nextStatus === "all" ? null : nextStatus,
                  page: "1",
                });
              }}
            >
              <option value="all"><LocalizedText text={"All statuses"} /></option>
              <option value="active"><LocalizedText text={"Active"} /></option>
              <option value="inactive"><LocalizedText text={"Inactive"} /></option>
              <option value="underMaintenance"><LocalizedText text={"Under maintenance"} /></option>
            </select>
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => void exportMeters()}
              disabled={loading}
            >
              <LocalizedText text={"Export CSV"} /></button>
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => setIsImportOpen(true)}
              disabled={loading}
            >
              <LocalizedText text={"Import CSV"} /></button>
            <button
              type="button"
              className="ui-button ui-button--danger"
              onClick={() => setIsBulkConfirming(true)}
              disabled={loading || selectedActiveCount === 0}
            >
              <LocalizedText text={"Deactivate selected ("} />{selectedActiveCount})
            </button>
            <button
              type="button"
              className="ui-button ui-button--primary"
              onClick={openCreateForm}
              disabled={loading || customers.length === 0}
              title={customers.length === 0 ? "No customers are available in this zone" : undefined}
            >
              <LocalizedText text={"Add meter"} /></button>
          </div>
        </div>

        <DataTable
          data={pageRecords}
          columns={columns}
          page={page}
          pageSize={PAGE_SIZE}
          total={totalItems}
          onPageChange={(nextPage) => updateQuery({ page: String(nextPage) })}
          onSortChange={handleSortChange}
          sort={sort}
          searchValue={urlSearch}
          onSearchChange={(value) =>
            updateQuery({ search: value || null, page: "1" }, true)
          }
          searchPlaceholder="Search serial number or customer..."
          isLoading={loading}
          emptyMessage="No meters match your search or filter."
          rowActions={rowActions}
          getRowId={(record) => record.meter.id}
          selectedRowIds={selectedIds}
          onSelectionChange={setSelectedIds}
          caption="Meters assigned to your zone"
        />
      </section>

      <MeterFormModal
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        customers={customers}
        meter={editingMeter}
        onSave={saveMeter}
      />

      <CsvImportModal<ZoneMeterInput>
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        title="Import meters from CSV"
        description="Review validation results before importing the valid meter rows."
        exampleHeaders="serialNumber,ownerId,tariffCategory,address,installedAt"
        columns={[
          { key: "serialNumber", label: "Serial number" },
          { key: "ownerId", label: "Owner ID" },
          { key: "tariffCategory", label: "Tariff category" },
          { key: "address", label: "Address" },
          { key: "installedAt", label: "Installed date" },
        ]}
        parseFile={parseMeterImportFile}
        onImport={importZoneMeters}
        onImported={(count) => {
          setReloadToken((token) => token + 1);
          setToast({
            title: "Meters imported",
            message: `${count} meter${count === 1 ? "" : "s"} imported into your zone.`,
            variant: "success",
          });
        }}
      />

      <ConfirmDialog
        open={pendingStatus !== null}
        onOpenChange={(open) => {
          if (!open && !isConfirming) setPendingStatus(null);
        }}
        title="Confirm meter status change"
        description={
          pendingStatus
            ? `Change ${pendingStatus.record.meter.serialNumber} to ${statusLabels[pendingStatus.status]}?`
            : undefined
        }
        confirmLabel="Confirm"
        isConfirming={isConfirming}
        onConfirm={() => void confirmStatusChange()}
      />
      <ConfirmDialog
        open={isBulkConfirming}
        onOpenChange={(open) => {
          if (!isBulkDeactivating) setIsBulkConfirming(open);
        }}
        title="Deactivate selected meters"
        description={`Deactivate ${selectedActiveCount} active selected meter${selectedActiveCount === 1 ? "" : "s"} in your zone?`}
        confirmLabel="Deactivate meters"
        isConfirming={isBulkDeactivating}
        onConfirm={() => void confirmBulkDeactivate()}
      />
    </div>
  );
}
