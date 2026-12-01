import { useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon, SearchIcon, PlusIcon } from "@/components/common/Icons";

export interface SelectOption {
  value: string;
  label: string;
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const showSearch = searchable ?? (options.length > 3 || Boolean(onAddNew));
  const selectedOption = options.find((opt) => opt.value === value);
  const cleanLabel = useMemo(() => {
    return (addNewLabel || "Add New").replace(/^[+\s]+/, "").trim();
  }, [addNewLabel]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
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

const hasQuickButton = Boolean(onAddNew && showQuickAddButton);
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
      {isOpen && (
        <div className="erp-select-dropdown" role="listbox">
          {showSearch && (
            <div className="erp-select-search-box">
              <SearchIcon size={14} className="erp-select-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="erp-select-search-input"
                placeholder="Search or filter options..."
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
                    className={`erp-select-option ${isSelected ? "selected" : ""}`}
                    onClick={() => handleSelect(opt.value)}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <span title={opt.label}>{opt.label}</span>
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
        </div>
      )}
    </div>
      );
}
