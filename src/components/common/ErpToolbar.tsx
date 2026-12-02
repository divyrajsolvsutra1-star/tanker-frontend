import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  DownloadIcon,
  FileTextIcon,
  FilterIcon,
  PdfIcon,
  SearchIcon,
  ChevronDownIcon,
  XIcon,
} from "@/components/common/Icons";
import ErpDateRange, { type ErpDateRangeValue } from "@/components/common/ErpDateRange";

/** Quick ranges offered inside the filter dialog. */
function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function daysAgo(days: number) {
  const date = startOfToday();
  date.setDate(date.getDate() - days);
  return date;
}

const DATE_PRESETS: { label: string; range: () => ErpDateRangeValue }[] = [
  { label: "Today", range: () => ({ from: iso(startOfToday()), to: iso(startOfToday()) }) },
  { label: "Last 7 days", range: () => ({ from: iso(daysAgo(6)), to: iso(startOfToday()) }) },
  { label: "Last 30 days", range: () => ({ from: iso(daysAgo(29)), to: iso(startOfToday()) }) },
  {
    label: "This month",
    range: () => {
      const now = startOfToday();
      return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
    },
  },
];

interface ErpToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  extraFilters?: ReactNode;
  primaryAction?: ReactNode;
  activeFilterCount?: number;
  showDatePresets?: boolean;
  /** Fired when the filter panel opens - reset any draft filter state here. */
  onFilterOpen?: () => void;
  onApplyFilters?: () => void;
  /** Fired by "Clear all" so a screen can reset its own filter state too. */
  onClearFilters?: () => void;
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  onExportExcel?: () => void;
  dateRange?: ErpDateRangeValue;
  onDateRangeChange?: (range: ErpDateRangeValue) => void;
}

/**
 * The bar that sits ABOVE a table card: search on the left, then Filter,
 * Export and the screen's primary action on the right.
 *
 * Filter opens a centred dialog, so it can never be clipped by the card it
 * sits above and has room for per-module filters alongside the date range.
 */
export default function ErpToolbar({
  search,
  onSearchChange,
  searchPlaceholder = "Search records...",
  extraFilters,
  primaryAction,
  activeFilterCount = 0,
  showDatePresets = true,
  onFilterOpen,
  onApplyFilters,
  onClearFilters,
  onExportCsv,
  onExportPdf,
  onExportExcel,
  dateRange,
  onDateRangeChange,
}: ErpToolbarProps) {
  const showDateRange = Boolean(dateRange && onDateRangeChange);
  const hasDateFilter = Boolean(dateRange?.from || dateRange?.to);
  const appliedFilterCount = activeFilterCount + (hasDateFilter ? 1 : 0);
  const hasFilters = showDateRange || Boolean(extraFilters);
  const hasExports = Boolean(onExportCsv || onExportPdf || onExportExcel);

  const [filterOpen, setFilterOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [draftDateRange, setDraftDateRange] = useState<ErpDateRangeValue>(
    dateRange ?? { from: "", to: "" },
  );
  const exportRef = useRef<HTMLDivElement>(null);

  const invalidDateRange = Boolean(
    draftDateRange.from && draftDateRange.to && draftDateRange.from > draftDateRange.to,
  );

  useEffect(() => {
    if (!filterOpen) return;
    function handleFilterKey(event: KeyboardEvent) {
      if (event.key === "Escape") setFilterOpen(false);
    }
    document.addEventListener("keydown", handleFilterKey);
    return () => document.removeEventListener("keydown", handleFilterKey);
  }, [filterOpen]);

  useEffect(() => {
    if (!exportOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (exportRef.current && !exportRef.current.contains(event.target as Node)) {
        setExportOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setExportOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [exportOpen]);

  function openFilter() {
    setDraftDateRange(dateRange ?? { from: "", to: "" });
    onFilterOpen?.();
    setFilterOpen(true);
  }

  function runExport(action?: () => void) {
    setExportOpen(false);
    action?.();
  }

  return (
    <div className="erp-toolbar">
      <div className="erp-toolbar__bar">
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

        <div className="erp-toolbar__actions">
          {hasFilters && (
            <button
              type="button"
              className={`erp-toolbar__btn ${appliedFilterCount > 0 ? "is-active" : ""}`}
              aria-expanded={filterOpen}
              onClick={() => (filterOpen ? setFilterOpen(false) : openFilter())}
            >
              <FilterIcon size={15} />
              <span>Filter</span>
              {appliedFilterCount > 0 && (
                <span className="erp-toolbar__badge">{appliedFilterCount}</span>
              )}
            </button>
          )}

          {hasExports && (
            <div className="erp-toolbar__export" ref={exportRef}>
              <button
                type="button"
                className="erp-toolbar__btn"
                aria-expanded={exportOpen}
                aria-haspopup="menu"
                onClick={() => setExportOpen((open) => !open)}
              >
                <DownloadIcon size={15} />
                <span>Export</span>
                <ChevronDownIcon size={14} />
              </button>
              {exportOpen && (
                <div className="erp-toolbar__export-menu" role="menu">
                  {onExportPdf && (
                    <button type="button" role="menuitem" onClick={() => runExport(onExportPdf)}>
                      <PdfIcon size={15} />
                      <span>Download PDF</span>
                    </button>
                  )}
                  {onExportExcel && (
                    <button type="button" role="menuitem" onClick={() => runExport(onExportExcel)}>
                      <FileTextIcon size={15} />
                      <span>Download Excel</span>
                    </button>
                  )}
                  {onExportCsv && (
                    <button type="button" role="menuitem" onClick={() => runExport(onExportCsv)}>
                      <FileTextIcon size={15} />
                      <span>Download CSV</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {primaryAction}
        </div>
      </div>

      {hasFilters && filterOpen && (
        <div
          className="modal-overlay"
          onClick={() => setFilterOpen(false)}
          role="presentation"
        >
          <div
            className="modal erp-filter-modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Table filters"
          >
            <div className="modal-header">
              <h2 className="modal-title">Filters</h2>
              <button
                type="button"
                className="quick-master-close-btn"
                onClick={() => setFilterOpen(false)}
                aria-label="Close filters"
              >
                <XIcon size={18} />
              </button>
            </div>

            <div className="modal-body erp-filter-modal__body">
              {extraFilters && (
                <div className="erp-filter-modal__section">
                  <span className="erp-filter-modal__heading">Narrow down</span>
                  <div className="erp-toolbar-filters">{extraFilters}</div>
                </div>
              )}

              {showDateRange && (
                <div className="erp-filter-modal__section">
                  <span className="erp-filter-modal__heading">Date range</span>
                  <ErpDateRange
                    from={draftDateRange.from}
                    to={draftDateRange.to}
                    onChange={setDraftDateRange}
                  />
                  {showDatePresets && (
                    <div className="erp-filter-modal__presets">
                      {DATE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setDraftDateRange(preset.range())}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {invalidDateRange && (
                    <span className="erp-filter-modal__error" role="alert">
                      The start date must be on or before the end date.
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="modal-footer erp-filter-modal__footer">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={() => {
                  setDraftDateRange({ from: "", to: "" });
                  onClearFilters?.();
                }}
              >
                Clear all
              </button>
              <div className="erp-filter-modal__footer-right">
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  onClick={() => setFilterOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="erp-btn erp-btn--primary"
                  disabled={invalidDateRange}
                  onClick={() => {
                    if (showDateRange && onDateRangeChange) onDateRangeChange(draftDateRange);
                    onApplyFilters?.();
                    setFilterOpen(false);
                  }}
                >
                  Apply filters
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
