import { useState } from "react";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { Modal } from "../../../shared/components/Modal";
import type { CsvImportOutcome, CsvPreviewRow } from "./csv";
import { LocalizedText } from '../../../i18n/LocalizedText'

export interface CsvImportColumn<T> {
  key: keyof T;
  label: string;
}

interface CsvImportModalProps<T> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  columns: CsvImportColumn<T>[];
  parseFile: (file: File) => Promise<CsvPreviewRow<T>[]>;
  onImport: (
    rows: Array<{ rowNumber: number; value: T }>,
  ) => Promise<CsvImportOutcome>;
  onImported: (count: number) => void;
  exampleHeaders: string;
}

export function CsvImportModal<T>(props: CsvImportModalProps<T>) {
  if (!props.open) return null;
  return <CsvImportModalContent {...props} />;
}

function CsvImportModalContent<T>({
  open,
  onOpenChange,
  title,
  description,
  columns,
  parseFile,
  onImport,
  onImported,
  exampleHeaders,
}: CsvImportModalProps<T>) {
  const [rows, setRows] = useState<CsvPreviewRow<T>[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [importing, setImporting] = useState(false);

  const validRows = rows.filter(
    (row) => row.errors.length === 0 && !row.imported,
  );

  async function handleFileChange(file: File | undefined) {
    setRows([]);
    setFileName(file?.name ?? "");
    setError("");
    if (!file) return;

    setReading(true);
    try {
      setRows(await parseFile(file));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to read this CSV file.",
      );
    } finally {
      setReading(false);
    }
  }

  async function confirmImport() {
    if (validRows.length === 0) return;
    setImporting(true);
    setError("");
    try {
      const outcome = await onImport(
        validRows.map(({ rowNumber, value }) => ({ rowNumber, value })),
      );
      setRows((current) =>
        current.map((row) => {
          const rowErrors = outcome.errors[row.rowNumber];
          return {
            ...row,
            imported:
              outcome.importedRows.includes(row.rowNumber) || row.imported,
            errors: rowErrors ? [...row.errors, ...rowErrors] : row.errors,
          };
        }),
      );
      setConfirming(false);
      if (outcome.importedRows.length > 0) {
        onImported(outcome.importedRows.length);
      }
      if (
        outcome.importedRows.length > 0 &&
        Object.keys(outcome.errors).length === 0
      ) {
        onOpenChange(false);
      } else if (
      outcome.importedRows.length === 0 &&
      Object.keys(outcome.errors).length === 0
      ) {
        setError("No rows were imported.");
      }
    } catch (cause) {
      setConfirming(false);
      setError(
        cause instanceof Error ? cause.message : "Unable to import these rows.",
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        description={description}
      >
        <div className="zone-csv-import">
          <p>
            <LocalizedText text={"Required CSV headers:"} />{' '}<code>{exampleHeaders}</code>
          </p>
          <label className="zone-csv-file">
            <span><LocalizedText text={"Choose CSV file"} /></span>
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={reading || importing || confirming}
              onChange={(event) =>
                void handleFileChange(event.currentTarget.files?.[0])
              }
            />
          </label>
          {fileName && <p className="zone-csv-filename">{fileName}</p>}
          {reading && <p role="status"><LocalizedText text={"Reading and validating rows…"} /></p>}
          {error && (
            <div className="zone-message zone-message--error" role="alert">
              {error}
            </div>
          )}
          {rows.length > 0 && (
            <>
              <p role="status">
                {validRows.length} <LocalizedText text={"valid,"} />{' '}{rows.length - validRows.length}{" "}
                <LocalizedText text={"invalid or already imported."} /></p>
              <div className="zone-csv-preview">
                <table>
                  <thead>
                    <tr>
                      <th scope="col"><LocalizedText text={"CSV row"} /></th>
                      {columns.map((column) => (
                        <th key={String(column.key)} scope="col">
                          {column.label}
                        </th>
                      ))}
                      <th scope="col"><LocalizedText text={"Validation"} /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td>{row.rowNumber}</td>
                        {columns.map((column) => (
                          <td key={String(column.key)}>
                            {String(row.value[column.key] ?? "")}
                          </td>
                        ))}
                        <td>
                          {row.imported ? (
                            <span><LocalizedText text={"Imported"} /></span>
                          ) : row.errors.length > 0 ? (
                            <ul>
                              {row.errors.map((message, index) => (
                                <li key={`${row.rowNumber}-${index}`}>
                                  {message}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span><LocalizedText text={"Valid"} /></span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="zone-csv-actions">
            <button
              type="button"
              className="ui-button ui-button--secondary"
              disabled={reading || importing || confirming}
              onClick={() => onOpenChange(false)}
            >
              <LocalizedText text={"Close"} /></button>
            <button
              type="button"
              className="ui-button ui-button--primary"
              disabled={
                reading || importing || confirming || validRows.length === 0
              }
              onClick={() => setConfirming(true)}
            >
              <LocalizedText text={"Import"} />{' '}{validRows.length} <LocalizedText text={"valid rows"} /></button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Confirm CSV import"
        description={`Import ${validRows.length} valid rows? Invalid rows will be skipped.`}
        confirmLabel="Import rows"
        isConfirming={importing}
        onConfirm={() => void confirmImport()}
      />
    </>
  );
}
