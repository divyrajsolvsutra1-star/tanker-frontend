import { useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon, SearchIcon, XIcon } from "@/components/common/Icons";

export interface MultiSelectOption {
  value: string;
  label: string;
  /** Cannot be ticked; `note` says why. */
  disabled?: boolean;
  note?: string;
}

interface ErpMultiSelectProps {
  id?: string;
  value: string[];
  onChange: (value: string[]) => void;
  options: MultiSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  hasError?: boolean;
  /** Chips shown on the closed control before it collapses to "+N more". */
  maxChips?: number;
}

/**
 * A searchable, tick-many dropdown. Replaces long checkbox walls: the closed
 * control stays one row tall no matter how many options are picked.
 */
export default function ErpMultiSelect({
  id,
  value,
  onChange,
  options,
  placeholder = "Select options...",
  disabled = false,
  hasError = false,
  maxChips = 3,
}: ErpMultiSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.filter((option) => value.includes(option.value)),
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((option) => option.label.toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.cancelAnimationFrame(frame);
    };
  }, [isOpen]);

  function toggle(optionValue: string) {
    const option = options.find((item) => item.value === optionValue);
    if (option?.disabled && !value.includes(optionValue)) return;
    onChange(
      value.includes(optionValue)
        ? value.filter((item) => item !== optionValue)
        : [...value, optionValue],
    );
  }

  const visibleChips = selected.slice(0, maxChips);
  const hiddenCount = selected.length - visibleChips.length;

  return (
    <div className="erp-multiselect" ref={containerRef}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        className={`erp-multiselect__trigger ${hasError ? "erp-multiselect__trigger--error" : ""} ${
          isOpen ? "erp-multiselect__trigger--open" : ""
        }`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className="erp-multiselect__value">
          {selected.length === 0 ? (
            <span className="erp-multiselect__placeholder">{placeholder}</span>
          ) : (
            <>
              {visibleChips.map((option) => (
                <span key={option.value} className="erp-multiselect__chip">
                  {option.label}
                  <span
                    role="button"
                    tabIndex={-1}
                    aria-label={`Remove ${option.label}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggle(option.value);
                    }}
                  >
                    <XIcon size={11} />
                  </span>
                </span>
              ))}
              {hiddenCount > 0 && (
                <span className="erp-multiselect__more">+{hiddenCount} more</span>
              )}
            </>
          )}
        </span>
        <ChevronDownIcon size={15} />
      </button>

      {isOpen && (
        <div className="erp-multiselect__panel">
          <div className="erp-multiselect__search">
            <SearchIcon size={14} />
            <input
              ref={searchRef}
              type="text"
              value={query}
              placeholder="Search..."
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="erp-multiselect__options">
            {filtered.length === 0 ? (
              <p className="erp-multiselect__empty">No match.</p>
            ) : (
              filtered.map((option) => {
                const checked = value.includes(option.value);
                const locked = Boolean(option.disabled) && !checked;
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={locked}
                    title={option.note}
                    className={`erp-multiselect__option ${checked ? "is-checked" : ""} ${
                      locked ? "is-locked" : ""
                    }`}
                    onClick={() => toggle(option.value)}
                  >
                    <span className="erp-multiselect__box" aria-hidden="true">
                      {checked && <CheckIcon size={12} />}
                    </span>
                    <span className="erp-multiselect__option-text">
                      <span>{option.label}</span>
                      {option.note && (
                        <small className="erp-multiselect__note">{option.note}</small>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {selected.length > 0 && (
            <div className="erp-multiselect__footer">
              <span>{selected.length} selected</span>
              <button type="button" onClick={() => onChange([])}>
                Clear all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
