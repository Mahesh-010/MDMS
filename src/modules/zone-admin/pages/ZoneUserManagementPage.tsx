import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  DataTable,
  type DataTableColumn,
  type DataTableSort,
} from "../../../shared/components/DataTable";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { Select } from "../../../shared/components/Select";
import { Loader } from "../../../shared/components/Loader";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { Toast, type ToastVariant } from "../../../shared/components/Toast";
import type { RecordStatus } from "../../../shared/types";
import { CsvImportModal } from "../components/CsvImportModal";
import { CustomerFormModal } from "../components/CustomerFormModal";
import { parseCsvText } from "../components/csv";
import {
  bulkDeactivateZoneCustomers,
  createZoneCustomer,
  getZoneCustomers,
  importZoneCustomers,
  updateZoneCustomer,
  updateZoneCustomerStatus,
  validateZoneCustomerImport,
  type ZoneCustomerInput,
  type ZoneCustomerRecord,
  type ZoneCustomerSortField,
} from "../services/zoneUserService";
import "./ZoneAdminPages.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

type StatusFilter = "all" | RecordStatus;
interface CustomerTableRow {
  customer: ZoneCustomerRecord;
  name: string;
  email: string;
  phone: string;
  status: RecordStatus;
}

interface ToastMessage {
  title: string;
  message: string;
  variant: ToastVariant;
}

const PAGE_SIZE = 10;

function toTableRow(customer: ZoneCustomerRecord): CustomerTableRow {
  return {
    customer,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    status: customer.status,
  };
}

function parsePage(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function parseStatus(value: string | null): StatusFilter {
  return value === "active" || value === "inactive" ? value : "all";
}

function parseSort(value: string | null): ZoneCustomerSortField {
  return value === "email" || value === "phone" ? value : "name";
}

export default function ZoneUserManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSearch = searchParams.get("search") ?? "";
  const page = parsePage(searchParams.get("page"));
  const statusFilter = parseStatus(searchParams.get("status"));
  const sortField = parseSort(searchParams.get("sort"));
  const sort: DataTableSort<CustomerTableRow> = {
    key: sortField,
    direction: searchParams.get("order") === "desc" ? "desc" : "asc",
  };
  const [users, setUsers] = useState<ZoneCustomerRecord[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [editingCustomer, setEditingCustomer] =
    useState<ZoneCustomerRecord | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<ZoneCustomerRecord | null>(
    null,
  );
  const [isConfirming, setIsConfirming] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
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
      setError("");
    },
    [setSearchParams],
  );

  useEffect(() => {
    let active = true;

    void Promise.resolve()
      .then(() => {
        if (!active) return undefined;
        setLoading(true);
        setError("");
        return getZoneCustomers({
          search: urlSearch,
          status: statusFilter,
          sort: sortField,
          order: sort.direction,
          page,
          pageSize: PAGE_SIZE,
        });
      })
      .then((result) => {
        if (!active || !result) return;
        setUsers(result.customers);
        setTotalItems(result.totalItems);
        setStats(result.stats);
        setHasLoaded(true);
        const pageCount = Math.ceil(result.totalItems / PAGE_SIZE);
        if ((pageCount === 0 && page !== 1) || (pageCount > 0 && page > pageCount)) {
          updateQuery({ page: pageCount > 0 ? String(pageCount) : "1" });
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load customers. Please try again.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [urlSearch, statusFilter, sortField, sort.direction, page, reloadToken, updateQuery]);

  const rows = users.map(toTableRow);
  const selectedActiveCount = rows.filter(
    (row) => selectedIds.includes(row.customer.id) && row.status === "active",
  ).length;

  function handleSortChange(nextSort: DataTableSort<CustomerTableRow>) {
    updateQuery({
      sort: String(nextSort.key),
      order: nextSort.direction,
      page: "1",
    });
  }

  const columns: DataTableColumn<CustomerTableRow>[] = [
    { key: "name", header: "Customer" },
    {
      key: "customer",
      header: "Customer ID",
      sortable: false,
      render: ({ customer }) => customer.id,
    },
    { key: "email", header: "Email" },
    { key: "phone", header: "Phone" },
    {
      key: "status",
      header: "Status",
      sortable: false,
      render: ({ customer }) => (
        <span className={`zone-status-badge ${customer.status}`}>
          {customer.status}
        </span>
      ),
    },
  ];

  function openCreateForm() {
    setEditingCustomer(null);
    setIsFormOpen(true);
  }

  function openEditForm(customer: ZoneCustomerRecord) {
    setEditingCustomer(customer);
    setIsFormOpen(true);
  }

  async function saveCustomer(values: ZoneCustomerInput) {
    if (editingCustomer) {
      const updated = await updateZoneCustomer(editingCustomer.id, values);
      setReloadToken((token) => token + 1);
      setToast({
        title: "Customer updated",
        message: `${updated.name}'s details were saved.`,
        variant: "success",
      });
      return;
    }

    const created = await createZoneCustomer(values);
    updateQuery({ page: "1" });
    setReloadToken((token) => token + 1);
    setToast({
      title: "Customer created",
      message: `Credentials email queued for ${created.email}.`,
      variant: "success",
    });
  }

  async function confirmStatusChange() {
    if (!pendingStatus) return;
    const customer = pendingStatus;
    const nextStatus: RecordStatus =
      customer.status === "active" ? "inactive" : "active";
    setIsConfirming(true);
    setUpdatingId(customer.id);

    try {
      const updated = await updateZoneCustomerStatus(customer.id, nextStatus);
      setReloadToken((token) => token + 1);
      setToast({
        title: nextStatus === "active" ? "Customer activated" : "Customer deactivated",
        message: `${updated.name} is now ${nextStatus}.`,
        variant: "success",
      });
      setPendingStatus(null);
    } catch (err) {
      setToast({
        title: "Status update failed",
        message:
          err instanceof Error
            ? err.message
            : "Could not update customer status. Please try again.",
        variant: "error",
      });
    } finally {
      setIsConfirming(false);
      setUpdatingId(null);
    }
  }

  async function parseCustomerImportFile(file: File) {
    const csvRows = parseCsvText(await file.text());
    const headers = csvRows[0]?.map((header) =>
      header.replace(/^\uFEFF/, "").trim().toLowerCase(),
    );
    if (!headers) throw new Error("The CSV file is empty.");
    const requiredHeaders = ["name", "email", "phone"];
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
          name: read("name"),
          email: read("email"),
          phone: read("phone"),
        },
      };
    });
    if (values.length === 0) throw new Error("The CSV file has no data rows.");
    return validateZoneCustomerImport(values);
  }

  async function confirmBulkDeactivate() {
    setIsBulkDeactivating(true);
    try {
      const result = await bulkDeactivateZoneCustomers(selectedIds);
      setSelectedIds([]);
      setReloadToken((token) => token + 1);
      setIsBulkConfirming(false);
      setToast({
        title: result.errors.length
          ? "Bulk deactivation partially completed"
          : "Customers deactivated",
        message: `${result.deactivatedCount} active customer${result.deactivatedCount === 1 ? "" : "s"} deactivated.${result.errors.length ? ` ${result.errors.slice(0, 3).join(" ")}` : ""}`,
        variant: result.errors.length ? "error" : "success",
      });
    } catch (cause) {
      setToast({
        title: "Bulk deactivation failed",
        message:
          cause instanceof Error
            ? cause.message
            : "Unable to deactivate the selected customers.",
        variant: "error",
      });
    } finally {
      setIsBulkDeactivating(false);
    }
  }

  if (loading && !hasLoaded) return <Loader size="large" />;

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="User Management"
        subtitle="View and manage customers registered in your zone."
        actions={[
          {
            label: "Create customer",
            variant: "primary",
            disabled: loading,
            onClick: openCreateForm,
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
      {error && (
        <div className="zone-error-message" role="alert">
          {error}
        </div>
      )}

      <div className="zone-stats-grid">
        <StatCard label="Total Customers" value={stats.total} />
        <StatCard label="Active Customers" value={stats.active} />
        <StatCard label="Inactive Customers" value={stats.inactive} />
      </div>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2><LocalizedText text={"Customers"} /></h2>
            <p><LocalizedText text={"Search and manage customer accounts."} /></p>
          </div>
          <div className="zone-user-toolbar-actions">
            <Select
              id="customer-status-filter"
              label="Status"
              options={[
                { value: "all", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "inactive", label: "Inactive" },
              ]}
              value={statusFilter}
              onChange={(event) => {
                const nextStatus = event.target.value as StatusFilter;
                updateQuery({
                  status: nextStatus === "all" ? null : nextStatus,
                  page: "1",
                });
              }}
            />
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
          </div>
        </div>

        <DataTable
          data={rows}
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
          searchPlaceholder="Search by name, email, phone or customer ID..."
          isLoading={loading}
          emptyMessage="No customers found."
          getRowId={(row) => row.customer.id}
          selectedRowIds={selectedIds}
          onSelectionChange={setSelectedIds}
          rowActions={(row) => [
            {
              label: "Edit",
              onSelect: () => openEditForm(row.customer),
            },
            {
              label:
                row.customer.status === "active" ? "Deactivate" : "Activate",
              disabled: updatingId === row.customer.id,
              onSelect: () => setPendingStatus(row.customer),
            },
          ]}
          caption="Customers registered in your zone"
        />
      </section>

      <CustomerFormModal
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        customer={editingCustomer}
        onSave={saveCustomer}
      />

      <CsvImportModal<ZoneCustomerInput>
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        title="Import customers from CSV"
        description="Review validation results before importing the valid customer rows."
        exampleHeaders="name,email,phone"
        columns={[
          { key: "name", label: "Name" },
          { key: "email", label: "Email" },
          { key: "phone", label: "Phone" },
        ]}
        parseFile={parseCustomerImportFile}
        onImport={importZoneCustomers}
        onImported={(count) => {
          setReloadToken((token) => token + 1);
          setToast({
            title: "Customers imported",
            message: `${count} customer${count === 1 ? "" : "s"} imported. Credentials emails were queued.`,
            variant: "success",
          });
        }}
      />

      <ConfirmDialog
        open={pendingStatus !== null}
        onOpenChange={(open) => {
          if (!open && !isConfirming) setPendingStatus(null);
        }}
        title={
          pendingStatus?.status === "active"
            ? "Deactivate customer"
            : "Activate customer"
        }
        description={
          pendingStatus
            ? `Are you sure you want to ${pendingStatus.status === "active" ? "deactivate" : "activate"} ${pendingStatus.name}?`
            : undefined
        }
        confirmLabel={
          pendingStatus?.status === "active" ? "Deactivate" : "Activate"
        }
        isConfirming={isConfirming}
        onConfirm={() => void confirmStatusChange()}
      />
      <ConfirmDialog
        open={isBulkConfirming}
        onOpenChange={(open) => {
          if (!isBulkDeactivating) setIsBulkConfirming(open);
        }}
        title="Deactivate selected customers"
        description={`Deactivate ${selectedActiveCount} active selected customer${selectedActiveCount === 1 ? "" : "s"} in your zone?`}
        confirmLabel="Deactivate customers"
        isConfirming={isBulkDeactivating}
        onConfirm={() => void confirmBulkDeactivate()}
      />
    </div>
  );
}
