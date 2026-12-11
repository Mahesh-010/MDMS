import "./TablePagination.css";
import { useTranslation } from "react-i18next";
import { translateCopy } from "../../i18n/translateCopy";

export function TablePagination({
  page,
  pageSize,
  totalItems,
  totalPages,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}) {
  useTranslation();
  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);

  return (
    <nav className="table-pagination" aria-label={translateCopy("Table pagination")}>
      <span className="table-pagination-range">
        {translateCopy("Showing {{first}}–{{last}} of {{total}}", {
          first: start,
          last: end,
          total: totalItems,
        })}
      </span>
      <label>
        <span>{translateCopy("Rows per page")}</span>
        <select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
          <option value={10}>10</option>
          <option value={25}>25</option>
          <option value={50}>50</option>
        </select>
      </label>
      <div className="table-pagination-actions">
        <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1}>{translateCopy("Previous")}</button>
        <span>{translateCopy("Page")} {page} {translateCopy("of")} {totalPages}</span>
        <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}>{translateCopy("Next")}</button>
      </div>
    </nav>
  );
}
