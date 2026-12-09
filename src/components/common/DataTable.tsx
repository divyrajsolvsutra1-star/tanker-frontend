import { useMemo, useState } from "react";
import type { Key, ReactNode } from "react";
import { FileTextIcon, PlusIcon } from "@/components/common/Icons";
import type { ErpDateRangeValue } from "@/components/common/ErpDateRange";
import ErpSelect from "@/components/common/ErpSelect";

export interface DataTableColumn<Row extends object> {
  id: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  align?: "left" | "center" | "right";
}

export interface DataTableProps<Row extends object> {
  caption: string;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => Key;
  emptyMessage?: string;
  loading?: boolean;
  emptyAction?: {
    label: string;
    onClick: () => void;
  };
  onRowClick?: (row: Row) => void;
  dateRange?: ErpDateRangeValue;
  /** Set false for short fixed lists that should never paginate. */
  paginated?: boolean;
  /** Rows per page before the user changes it. */
  defaultPageSize?: number;
}

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100];
const EMPTY_DATE_RANGE: ErpDateRangeValue = { from: "", to: "" };
const DATE_FIELDS = [
  "entryDate",
  "expenseDate",
  "paymentDate",
  "transactionDate",
  "date",
  "salaryDate",
  "salaryMonth",
  "month",
  "createdAt",
  "updatedAt",
];

function getDateValue(row: object): string | null {
  const values = new Map(Object.entries(row));
  for (const field of DATE_FIELDS) {
    const value = values.get(field);
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.toISOString().slice(0, 10);
    }
    if (typeof value === "string" && value) {
      if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
      if (/^\d{4}-\d{2}$/.test(value)) return `${value}-01`;
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
    }
  }
  return null;
}

export default function DataTable<Row extends object>({
  caption,
  columns,
  rows,
  getRowKey,
  emptyMessage = "No records found.",
  loading = false,
  emptyAction,
  onRowClick,
  dateRange = EMPTY_DATE_RANGE,
  paginated = true,
  defaultPageSize = 10,
}: DataTableProps<Row>) {
  if (columns.length === 0) {
    throw new Error("DataTable requires at least one column.");
  }

  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [pageState, setPageState] = useState({ filterKey: "", page: 1 });

  const isLoading = loading;
  const filterKey = `${dateRange.from}|${dateRange.to}`;
  const hasDateFilter = Boolean(dateRange.from || dateRange.to);
  const isInvalidDateRange = Boolean(dateRange.from && dateRange.to && dateRange.from > dateRange.to);
  const filteredRows = useMemo(() => {
    if (!hasDateFilter || isInvalidDateRange) return isInvalidDateRange ? [] : rows;
    return rows.filter((row) => {
      const rowDate = getDateValue(row);
      return Boolean(
        rowDate &&
        (!dateRange.from || rowDate >= dateRange.from) &&
        (!dateRange.to || rowDate <= dateRange.to),
      );
    });
  }, [rows, dateRange.from, dateRange.to, hasDateFilter, isInvalidDateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage =
    pageState.filterKey === filterKey ? Math.min(pageState.page, totalPages) : 1;

  function setPage(nextPage: number) {
    setPageState({ filterKey, page: nextPage });
  }

  const visibleRows = useMemo(() => {
    if (!paginated) return filteredRows;
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, paginated, currentPage, pageSize]);

  const firstRowNumber = filteredRows.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastRowNumber = Math.min(currentPage * pageSize, filteredRows.length);

  /** Page numbers around the current page, with gaps marked as null. */
  const pageNumbers = useMemo<(number | null)[]>(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages = new Set<number>([1, totalPages, currentPage, currentPage - 1, currentPage + 1]);
    const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
    const withGaps: (number | null)[] = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - sorted[i - 1] > 1) withGaps.push(null);
      withGaps.push(p);
    });
    return withGaps;
  }, [currentPage, totalPages]);

  const noRowsMessage = isInvalidDateRange
    ? "The start date must be on or before the end date."
    : hasDateFilter && rows.length > 0
      ? "No records found in the selected date range."
      : emptyMessage;

  return (
    <>
      <div className="table-scroll-region" aria-busy={isLoading}>
        {isLoading && (
          <span className="visually-hidden" role="status">
            Loading records...
          </span>
        )}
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
              Array.from({ length: 5 }, (_, rowIndex) => (
                <tr className="data-table__skeleton-row" key={`skeleton-${rowIndex}`} aria-hidden="true">
                  {columns.map((column, columnIndex) => (
                    <td
                      className={`data-table__cell data-table__cell--${column.align ?? "left"}`}
                      key={column.id}
                    >
                      <span
                        className="erp-skeleton data-table__skeleton-line"
                        style={{ width: `${54 + ((rowIndex * 13 + columnIndex * 17) % 38)}%` }}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : filteredRows.length === 0 ? (
              <tr>
                <td className="data-table__state-cell" colSpan={columns.length}>
                  <div className="data-table__state data-table__state--empty">
                    <div className="data-table__empty-icon" aria-hidden="true">
                      <FileTextIcon size={26} />
                    </div>
                    <p className="data-table__empty-message">{noRowsMessage}</p>
                    {emptyAction && (
                      <button
                        type="button"
                        className="erp-btn erp-btn--primary"
                        onClick={emptyAction.onClick}
                      >
                        <PlusIcon size={16} />
                        {emptyAction.label}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                  <tr
                    key={getRowKey(row)}
                    onClick={
                      onRowClick
                        ? (event) => {
                          const target = event.target as HTMLElement | null;
                          if (target?.closest("button, a, input, select, textarea, label, .erp-action-menu")) {
                            return;
                          }
                          onRowClick(row);
                        }
                        : undefined
                    }
                    style={onRowClick ? { cursor: "pointer" } : undefined}
                  >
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

      {paginated && !isLoading && filteredRows.length > 0 && (
        <div className="data-table-pagination">
          <div className="data-table-pagination__pages">
            {totalPages > 1 && (
              <>
                <button
                  type="button"
                  className="data-table-pagination__btn"
                  disabled={currentPage === 1}
                  onClick={() => setPage(1)}
                >
                  <span aria-hidden="true">&laquo;</span> First
                </button>
                <button
                  type="button"
                  className="data-table-pagination__btn"
                  disabled={currentPage === 1}
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                >
                  <span aria-hidden="true">&lsaquo;</span> Back
                </button>
                {pageNumbers.map((pageNumber, index) =>
                  pageNumber === null ? (
                    <span key={`gap-${index}`} className="data-table-pagination__gap">
                      &hellip;
                    </span>
                  ) : (
                    <button
                      key={pageNumber}
                      type="button"
                      className={`data-table-pagination__btn ${pageNumber === currentPage ? "data-table-pagination__btn--active" : ""
                        }`}
                      aria-current={pageNumber === currentPage ? "page" : undefined}
                      onClick={() => setPage(pageNumber)}
                    >
                      {pageNumber}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  className="data-table-pagination__btn"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                >
                  Next <span aria-hidden="true">&rsaquo;</span>
                </button>
                <button
                  type="button"
                  className="data-table-pagination__btn"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(totalPages)}
                >
                  Last <span aria-hidden="true">&raquo;</span>
                </button>
              </>
            )}
          </div>

          <div className="data-table-pagination__summary">
            <span className="data-table-pagination__range">
              Showing <strong>{firstRowNumber} &ndash; {lastRowNumber}</strong> of{" "}
              <strong>{filteredRows.length}</strong>
            </span>
            <label htmlFor="data-table-page-size">Rows:</label>
            <div className="data-table-pagination__size-select">
              <ErpSelect
                id="data-table-page-size"
                value={String(pageSize)}
                searchable={false}
                dropUp
                options={PAGE_SIZE_OPTIONS.map((size) => ({
                  value: String(size),
                  label: String(size),
                }))}
                onChange={(value) => {
                  setPageSize(Number(value));
                  setPage(1);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
