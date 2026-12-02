import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, ChevronDownIcon, SearchIcon, PlusIcon } from "@/components/common/Icons";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  note?: string;
}
interface ErpSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  dropUp?: boolean;
  searchable?: boolean;
  hasError?: boolean;
  onAddNew?: (searchQuery?: string) => void;
  addNewLabel?: string;
  showQuickAddButton?: boolean;
}
export default function ErpSelect({
  id,
  value,
  onChange,
  options,
  placeholder = "Select an option...",
  disabled = false,
  required = false,
  className = "",
  dropUp = false,
  searchable,
  hasError = false,
  onAddNew,
  addNewLabel,
  showQuickAddButton = true,
}: ErpSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const showSearch = searchable ?? (options.length > 3 || Boolean(onAddNew));
  const hasQuickButton = Boolean(onAddNew && showQuickAddButton);
  const selectedOption = options.find((opt) => opt.value === value);
  const cleanLabel = useMemo(() => {
    return (addNewLabel || "Add New").replace(/^[+\s]+/, "").trim();
  }, [addNewLabel]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !dropdownRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setDropdownPosition(null);
      return;
    }

    function updateDropdownPosition() {
      const anchor = containerRef.current?.getBoundingClientRect();
      const dropdown = dropdownRef.current?.getBoundingClientRect();
      if (!anchor || !dropdown) return;

      const margin = 8;
      const below = anchor.bottom + 4;
      const above = anchor.top - dropdown.height - 4;
      const maxTop = window.innerHeight - dropdown.height - margin;
      const top = dropUp && above >= margin
        ? above
        : below <= maxTop
          ? below
          : above >= margin
            ? above
            : Math.max(margin, maxTop);
      const width = Math.min(anchor.width, window.innerWidth - margin * 2);
      const left = Math.max(
        margin,
        Math.min(anchor.left, window.innerWidth - width - margin),
      );
      setDropdownPosition({ top, left, width });
    }

    updateDropdownPosition();
    window.addEventListener("resize", updateDropdownPosition);
    document.addEventListener("scroll", updateDropdownPosition, true);
    return () => {
      window.removeEventListener("resize", updateDropdownPosition);
      document.removeEventListener("scroll", updateDropdownPosition, true);
    };
  }, [isOpen, dropUp, filterQuery, options.length, showSearch, hasQuickButton]);
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !showSearch) return;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, showSearch]);

function handleSelect(optValue: string) {
  onChange(optValue);
  setIsOpen(false);
}
const filteredOptions = useMemo(() => {
  if (!filterQuery.trim()) return options;
  const q = filterQuery.toLowerCase().trim();
  return options.filter(
    (opt) =>
      opt.label.toLowerCase().includes(q) ||
      opt.value.toLowerCase().includes(q),
  );
}, [options, filterQuery]);

    return (
    <div
      ref={containerRef}
      className={`erp-select-container ${hasQuickButton ? "erp-select-container--with-quick-add" : ""} ${disabled ? "erp-select-disabled" : ""} ${hasError ? "erp-select-container--error" : ""} ${dropUp ? "erp-select-container--drop-up" : ""} ${className}`}
    >
      {required && (
        <input
          tabIndex={-1}
          autoComplete="off"
          style={{ opacity: 0, width: 0, height: 0, position: "absolute", pointerEvents: "none" }}
          value={value}
          required={required}
          onChange={() => { }}
        />
      )}

          < div className="erp-select-control-row">
        <button
          id={id}
          type="button"
          disabled={disabled}
          className={`erp-select-trigger ${isOpen ? "erp-select-trigger--open" : ""} ${hasError ? "erp-select-trigger--error" : ""}`}
          onClick={() => {
            if (!isOpen) setFilterQuery("");
            setIsOpen((prev) => !prev);
          }}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          title={selectedOption?.label}
        >
          <span className={`erp-select-value ${!selectedOption ? "erp-select-placeholder" : ""}`}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <span className={`erp-select-chevron ${isOpen ? "erp-select-chevron--open" : ""}`}>
            <ChevronDownIcon size={16} />
          </span>
        </button>

        {hasQuickButton && (
          <button
            type="button"
            className="erp-select-quick-btn"
            title={cleanLabel}
            aria-label={cleanLabel}
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
              onAddNew?.("");
            }}
          >
            <PlusIcon size={14} />
          </button>
        )}
      </div>
      {isOpen && typeof document !== "undefined" && createPortal(
        <div
          ref={dropdownRef}
          className={`erp-select-dropdown ${
            dropUp ? "erp-select-dropdown--drop-up" : ""
          } ${
            className.split(/\s+/).includes("dashboard-period-select")
              ? "dashboard-period-select"
              : ""
          }`}
          role="listbox"
          style={{
            top: dropdownPosition?.top ?? 0,
            left: dropdownPosition?.left ?? 0,
            width: dropdownPosition?.width ?? containerRef.current?.getBoundingClientRect().width ?? 240,
            visibility: dropdownPosition ? "visible" : "hidden",
          }}
        >
          {showSearch && (
            <div className="erp-select-search-box">
              <SearchIcon size={14} className="erp-select-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="erp-select-search-input"
                placeholder="Search..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                onClick={(e) => e.stopPropagation()}
              />
              {filterQuery && (
                <button
                  type="button"
                  className="erp-select-search-clear"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFilterQuery("");
                  }}
                >
                  &times;
                </button>
              )}
            </div>
          )}

          <div className="erp-select-options-list">
            {filteredOptions.length === 0 ? (
              <div className="erp-select-no-options">
                <div className="erp-select-no-options-text">
                  No matching options{filterQuery ? ` for "${filterQuery}"` : ""}.
                </div>
                {onAddNew && (
                  <button
                    type="button"
                    className="erp-select-inline-add-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsOpen(false);
                      onAddNew(filterQuery);
                    }}
                  >
                    <PlusIcon size={13} />
                    <span>
                      {filterQuery ? `Add "${filterQuery}" as New` : cleanLabel}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <div
                    key={opt.value}
                    className={`erp-select-option ${isSelected ? "selected" : ""} ${opt.disabled ? "erp-select-option--disabled" : ""}`}
                    onClick={() => {
                      if (!opt.disabled) handleSelect(opt.value);
                    }}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled || undefined}
                    title={opt.note || opt.label}
                  >
                    <span title={opt.label}>{opt.label}</span>
                    {opt.note && <small className="erp-select-option__note">{opt.note}</small>}
                    {isSelected && <CheckIcon size={14} className="erp-select-check" />}
                  </div>
                );
              })
            )}
          </div>
          {onAddNew && filteredOptions.length > 0 && (
            <div className="erp-select-add-footer">
              <button
                type="button"
                className="erp-select-footer-add-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                  onAddNew(filterQuery);
                }}
              >
                <PlusIcon size={13} />
                <span>
                  {filterQuery ? `Add "${filterQuery}" as New` : cleanLabel}
                </span>
              </button>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
      );
}
