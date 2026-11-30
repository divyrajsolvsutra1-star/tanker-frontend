import { ReactNode } from "react";
import { DownloadIcon, PdfIcon, PrintIcon, SearchIcon } from "@/components/common/Icons";

interface ErpToolbarProps {
  title?: string;
  count?: number;
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  extraFilters?: ReactNode;
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  onPrint?: () => void;
}

export default function ErpToolbar({
  title,
  count,
  search,
  onSearchChange,
  searchPlaceholder = "Search records...",
  extraFilters,
  onExportCsv,
  onExportPdf,
  onPrint,
}: ErpToolbarProps) {
  return (
    <div className="erp-table-toolbar">
      <div className="erp-toolbar-left">
        {title && (
          <span className="erp-toolbar-title">
            {title} {typeof count === "number" && <>- <strong>{count}</strong></>}
          </span>
        )}
      </div>

      <div className="erp-toolbar-right">
        {extraFilters}
        <div className="erp-search-box">
          <span className="erp-search-icon" aria-hidden="true">
            <SearchIcon size={16} />
          </span>
          <input
            type="text"
            className="erp-search-input"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {search ? (
            <button
              type="button"
              className="erp-search-clear"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
            >
              &times;
            </button>
          ) : null}
        </div>
        {(onExportCsv || onExportPdf || onPrint) && (
          <div className="erp-toolbar-actions">
            {onExportCsv && (
              <button
                type="button"
                className="erp-toolbar-btn erp-toolbar-btn--csv"
                onClick={onExportCsv}
                title="Download CSV / Excel"
                aria-label="Download CSV"
              >
                <DownloadIcon size={14} />
                <span>CSV</span>
              </button>
            )}
            {onExportPdf && (
              <button
                type="button"
                className="erp-toolbar-btn erp-toolbar-btn--pdf"
                onClick={onExportPdf}
                title="Download PDF"
                aria-label="Download PDF"
              >
                <PdfIcon size={14} />
                <span>PDF</span>
              </button>
            )}
            {onPrint && (
              <button
                type="button"
                className="erp-toolbar-btn erp-toolbar-btn--print"
                onClick={onPrint}
                title="Print Data (Clean Table)"
                aria-label="Print clean data"
              >
                <PrintIcon size={14} />
                <span>Print</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

