import { useCallback, useEffect, useState } from "react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { useAuth } from "../../../auth/context/useAuth";
import { PageHeader } from "../../../shared/components/PageHeader";
import { StatCard } from "../../../shared/components/StatCard";
import { TablePagination } from "../../../shared/components/TablePagination";
import { useUrlTableState } from "../../../shared/hooks/useUrlTableState";
import { formatDateTime } from "../../../shared/utils/formatDate";
import {
  createAuditLog,
  getEnterpriseAuditLogs,
  getEnterpriseAuditLogsPage,
  type AuditLogRecord,
} from "../services/enterpriseOperationsService";
import type { ApiTableResult } from "../services/apiTableService";
import "./EnterpriseOperations.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const table = useUrlTableState("createdAt");
  const { page, pageSize, search: tableSearch, sort, order, update: updateTable } = table;
  const [tableResult, setTableResult] = useState<ApiTableResult<AuditLogRecord> | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const actionFilter = table.get("action", "all");
  const entityFilter = table.get("entity", "all");
  const roleFilter = table.get("role", "all");
  const queryKey = `${page}|${pageSize}|${tableSearch}|${sort}|${order}|${actionFilter}|${entityFilter}|${roleFilter}`;
  const tableLoading = loadedQuery !== queryKey;
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const { user } = useAuth();

  const loadLogs = useCallback(() => getEnterpriseAuditLogs(), []);

  useEffect(() => {
    let active = true;

    void loadLogs()
      .then((result) => {
        if (active) setLogs(result);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load audit logs.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadLogs]);

  const filteredLogs = tableResult?.records ?? [];

  useEffect(() => {
    let active = true;
    void getEnterpriseAuditLogsPage({ page, pageSize, search: tableSearch, sort, order, filters: { action: actionFilter, entityType: entityFilter, role: roleFilter } })
      .then((result) => {
        if (!active) return;
        setTableResult(result);
        if (page > result.totalPages) updateTable({ page: result.totalPages }, false);
      })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : "Unable to load audit logs."); })
      .finally(() => { if (active) setLoadedQuery(queryKey); });
    return () => { active = false; };
  }, [queryKey, page, pageSize, tableSearch, sort, order, actionFilter, entityFilter, roleFilter, updateTable, logs]);

  const actionCount = new Set(logs.map((log) => log.action)).size;
  const entityCount = new Set(logs.map((log) => log.entityType)).size;

  function csvCell(value: string) {
    const safeValue = /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safeValue.replaceAll('"', '""')}"`;
  }

  async function recordExport(format: "CSV" | "PDF") {
    if (!user) {
      setExportNotice(
        `${format} exported, but no signed-in actor was available to audit it.`,
      );
      return;
    }

    try {
      await createAuditLog({
        userId: user.id,
        zoneId: user.zoneId,
        action: "EXPORT_AUDIT_LOGS",
        entityType: "AuditLog",
        entityId: "filtered",
        details: `Exported ${filteredLogs.length} filtered audit entries as ${format}.`,
      });
      setExportNotice(`${format} export created and recorded in the audit log.`);
    } catch (err) {
      console.error("Failed to record audit-log export:", err);
      setExportNotice(
        `${format} export created, but its audit entry could not be saved.`,
      );
    }
  }

  async function exportCsv() {
    const headers = [
      "Timestamp",
      "User",
      "User ID",
      "Role",
      "Zone",
      "Action",
      "Entity",
      "Entity ID",
      "Details",
    ];
    const rows = filteredLogs.map((log) => [
      formatDateTime(log.createdAt),
      log.userName,
      log.userId,
      log.userRole,
      log.zoneName,
      log.action,
      log.entityType,
      log.entityId,
      log.details,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mdms-audit-logs.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    await recordExport("CSV");
  }

  async function exportPdf() {
    const document = new jsPDF({ orientation: "landscape" });
    document.setFontSize(16);
    document.text("MDMS Audit Logs", 14, 16);
    document.setFontSize(9);
    document.text(
      `Filtered entries: ${filteredLogs.length} | Generated: ${formatDateTime(new Date())}`,
      14,
      23,
    );
    autoTable(document, {
      startY: 28,
      head: [[
        "Timestamp",
        "User",
        "Role",
        "Zone",
        "Action",
        "Entity",
        "Details",
      ]],
      body: filteredLogs.map((log) => [
        formatDateTime(log.createdAt),
        `${log.userName} (${log.userId})`,
        log.userRole,
        log.zoneName,
        log.action,
        `${log.entityType}: ${log.entityId}`,
        log.details,
      ]),
      styles: { fontSize: 7, cellPadding: 2, overflow: "linebreak" },
      columnStyles: { 6: { cellWidth: 75 } },
      didDrawPage: (data) => {
        const pageCount = document.getNumberOfPages();
        document.setFontSize(8);
        document.text(
          `Page ${data.pageNumber} of ${pageCount}`,
          document.internal.pageSize.getWidth() - 20,
          document.internal.pageSize.getHeight() - 8,
          { align: "right" },
        );
      },
    });
    document.save("mdms-audit-logs.pdf");
    await recordExport("PDF");
  }

  return (
    <div className="enterprise-operations">
      <PageHeader
        title="Audit Logs"
        subtitle="Review recorded activities across the MDMS enterprise system."
        actions={[
          {
            label: "Refresh logs",
            variant: "secondary",
            onClick: () => {
              setLoading(true);
              setError(null);
              void loadLogs()
                .then(setLogs)
                .catch((err: unknown) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Unable to load audit logs.",
                  );
                })
                .finally(() => setLoading(false));
            },
          },
        ]}
      />

      {error && (
        <div className="enterprise-message enterprise-message--error">
          {error}
        </div>
      )}
      {exportNotice && (
        <div className="enterprise-message" role="status">
          {exportNotice}
        </div>
      )}

      <section className="enterprise-stats">
        <StatCard
          label="Total log entries"
          value={logs.length}
          hint="Recorded activity entries"
        />
        <StatCard
          label="Action types"
          value={actionCount}
          hint="Distinct recorded actions"
        />
        <StatCard
          label="Entity types"
          value={entityCount}
          hint="Types of affected records"
        />
        <StatCard
          label="Filtered entries"
          value={filteredLogs.length}
          hint="Matching current filters"
        />
      </section>

      <section className="enterprise-panel">
        <div className="enterprise-panel-heading">
          <div>
            <h2><LocalizedText text={"Activity history"} /></h2>
            <p><LocalizedText text={"Search and filter recorded system activities."} /></p>
          </div>
        </div>

        <div className="enterprise-toolbar">
          <input
            type="search"
            placeholder="Search actor ID, zone, action, entity or details..."
            value={table.search}
            onChange={(event) => table.update({ q: event.target.value })}
            aria-label="Search audit logs"
          />

          <select
            value={actionFilter}
            onChange={(event) => table.update({ action: event.target.value })}
            aria-label="Filter by action"
          >
            <option value="all"><LocalizedText text={"All actions"} /></option>
            {Array.from(new Set(logs.map((log) => log.action))).map(
              (action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ),
            )}
          </select>

          <select
            value={entityFilter}
            onChange={(event) => table.update({ entity: event.target.value })}
            aria-label="Filter by entity"
          >
            <option value="all"><LocalizedText text={"All entities"} /></option>
            {Array.from(new Set(logs.map((log) => log.entityType))).map(
              (entity) => (
                <option key={entity} value={entity}>
                  {entity}
                </option>
              ),
            )}
          </select>

          <select
            value={roleFilter}
            onChange={(event) => table.update({ role: event.target.value })}
            aria-label="Filter by actor role"
          >
            <option value="all"><LocalizedText text={"All roles"} /></option>
            <option value="enterprise"><LocalizedText text={"Enterprise Admin"} /></option>
            <option value="zoneAdmin"><LocalizedText text={"Zone Admin"} /></option>
            <option value="customer"><LocalizedText text={"Customer"} /></option>
            <option value="unknown"><LocalizedText text={"Unknown role"} /></option>
          </select>

          <select aria-label="Sort audit logs by" value={table.sort} onChange={(event) => table.update({ sort: event.target.value })}>
            <option value="createdAt"><LocalizedText text={"Timestamp"} /></option><option value="action"><LocalizedText text={"Action"} /></option><option value="entityType"><LocalizedText text={"Entity"} /></option>
          </select>
          <select aria-label="Sort direction" value={table.order} onChange={(event) => table.update({ order: event.target.value })}>
            <option value="desc"><LocalizedText text={"Descending"} /></option><option value="asc"><LocalizedText text={"Ascending"} /></option>
          </select>

          <button
            type="button"
            className="enterprise-small-button"
            onClick={() => void exportCsv()}
            disabled={filteredLogs.length === 0}
          >
            <LocalizedText text={"Export filtered CSV"} /></button>
          <button
            type="button"
            className="enterprise-small-button"
            onClick={() => void exportPdf()}
            disabled={filteredLogs.length === 0}
          >
            <LocalizedText text={"Export filtered PDF"} /></button>
        </div>

        {loading || tableLoading ? (
          <div className="enterprise-state"><LocalizedText text={"Loading audit logs..."} /></div>
        ) : filteredLogs.length === 0 ? (
          <div className="enterprise-state">
            <strong><LocalizedText text={"No audit entries found"} /></strong>
            <span><LocalizedText text={"Try changing your search or filters."} /></span>
          </div>
        ) : (
          <div className="enterprise-table-wrap">
            <table className="enterprise-table">
              <thead>
                <tr>
                  <th><LocalizedText text={"Timestamp"} /></th>
                  <th><LocalizedText text={"User"} /></th>
                  <th><LocalizedText text={"Role"} /></th>
                  <th><LocalizedText text={"Zone"} /></th>
                  <th><LocalizedText text={"Action"} /></th>
                  <th><LocalizedText text={"Entity"} /></th>
                  <th><LocalizedText text={"Details"} /></th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => {
                  return (
                    <tr key={log.id}>
                      <td>
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td>
                        <strong>{log.userName}</strong>
                        <div className="enterprise-muted">{log.userId}</div>
                      </td>
                      <td>{log.userRole}</td>
                      <td>{log.zoneName}</td>
                      <td>
                        <span className="enterprise-pill enterprise-pill--info">
                          {log.action}
                        </span>
                      </td>
                      <td>
                        <strong>{log.entityType}</strong>
                        <div className="enterprise-muted">{log.entityId}</div>
                      </td>
                      <td>{log.details}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tableResult && <TablePagination page={tableResult.page} pageSize={tableResult.pageSize} totalItems={tableResult.totalItems} totalPages={tableResult.totalPages} onPageChange={(page) => table.update({ page }, false)} onPageSizeChange={(pageSize) => table.update({ page: 1, pageSize }, false)} />}
      </section>

      <p className="enterprise-muted">
        <LocalizedText text={"This page displays recorded enterprise activities, including zone, meter, alert and settings changes. Audit records are stored in JSON Server and are not tamper-proof."} /></p>
    </div>
  );
}
