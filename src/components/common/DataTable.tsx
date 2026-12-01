import { useEffect, useMemo, useState } from "react";
import type { Key, ReactNode } from "react";
import ErpLoader from "@/components/common/ErpLoader";
import ErpSelect from "@/components/common/ErpSelect";

export interface DataTableColumn<Row> {
  id: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  align?: "left" | "center" | "right";
}

export interface DataTableProps<Row> {
  caption: string;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => Key;
  emptyMessage?: string;
  loading?: boolean;
  /** Set false for short fixed lists that should never paginate. */
  paginated?: boolean;
  /** Rows per page before the user changes it. */
  defaultPageSize?: number;
}

const PAGE_SIZE_OPTIONS = [12, 20, 30, 50, 100];

export default function DataTable<Row>({
  caption,
  columns,
  rows,
  getRowKey,
  emptyMessage = "No records found.",
  loading,
  paginated = true,
  defaultPageSize = 12,
}: DataTableProps<Row>) {
  if (columns.length === 0) {
    throw new Error("DataTable requires at least one column.");
  }

  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [page, setPage] = useState(1);

  const isLoading = loading || (rows.length === 0 && emptyMessage.toLowerCase().includes("loading"));
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));

  // Filtering or deleting can leave the user on a page that no longer exists.
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const visibleRows = useMemo(() => {
    if (!paginated) return rows;
    const start = (page - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, paginated, page, pageSize]);

  const firstRowNumber = rows.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRowNumber = Math.min(page * pageSize, rows.length);

  /** Page numbers around the current page, with gaps marked as null. */
  const pageNumbers = useMemo<(number | null)[]>(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages = new Set<number>([1, totalPages, page, page - 1, page + 1]);
    const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
    const withGaps: (number | null)[] = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - sorted[i - 1] > 1) withGaps.push(null);
      withGaps.push(p);
    });
    return withGaps;
  }, [page, totalPages]);

  return (
    <>
      <div className="table-scroll-region">
        <table className="data-table">
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  className={`data-table__cell data-table__cell--${column.align ?? "left"}`}
                  key={column.id}
                  scope="col"
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={columns.length} style={{ padding: "32px 24px" }}>
                  <ErpLoader variant="table" message="Loading records from database..." />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td className="data-table__empty" colSpan={columns.length}>
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={getRowKey(row)}>
                  {columns.map((column) => (
                    <td
                      className={`data-table__cell data-table__cell--${column.align ?? "left"}`}
                      key={column.id}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {paginated && !isLoading && rows.length > 0 && (
        <div className="data-table-pagination">
          <div className="data-table-pagination__size">
            <label>Rows</label>
            <div className="data-table-pagination__size-select">
              <ErpSelect
                value={String(pageSize)}
                searchable={false}
                dropUp
                options={PAGE_SIZE_OPTIONS.map((size) => ({ value: String(size), label: String(size) }))}
                onChange={(value) => {
                  setPageSize(Number(value));
                  setPage(1);
                }}
              />
            </div>
            <span className="data-table-pagination__range">
              {firstRowNumber}–{lastRowNumber} of {rows.length}
            </span>
          </div>

          {totalPages > 1 && (
            <div className="data-table-pagination__pages">
              <button
                type="button"
                className="data-table-pagination__btn"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              {pageNumbers.map((pageNumber, index) =>
                pageNumber === null ? (
                  <span key={`gap-${index}`} className="data-table-pagination__gap">
                    …
                  </span>
                ) : (
                  <button
                    key={pageNumber}
                    type="button"
                    className={`data-table-pagination__btn ${
                      pageNumber === page ? "data-table-pagination__btn--active" : ""
                    }`}
                    aria-current={pageNumber === page ? "page" : undefined}
                    onClick={() => setPage(pageNumber)}
                  >
                    {pageNumber}
                  </button>
                ),
              )}
              <button
                type="button"
                className="data-table-pagination__btn"
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
