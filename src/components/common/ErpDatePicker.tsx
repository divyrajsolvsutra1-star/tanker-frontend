import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/common/Icons";

interface ErpDatePickerProps {
  id?: string;
  type?: "date" | "month";
  value: string; // "YYYY-MM" or "YYYY-MM-DD"
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  hasError?: boolean;
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

const FULL_MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const WEEK_DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export default function ErpDatePicker({
  id,
  type = "date",
  value,
  onChange,
  placeholder,
  disabled = false,
  required = false,
  className = "",
  hasError = false,
}: ErpDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number } | null>(null);
  // Masked text the user types for "date" mode, shown as dd/mm/yyyy.
  const [text, setText] = useState("");

  // Parse initial year and month from value or current date
  const parsed = useMemo(() => {
    if (!value) {
      const now = new Date();
      return {
        year: now.getFullYear(),
        month: now.getMonth(), // 0-indexed
        day: now.getDate(),
      };
    }
    const parts = value.split("-").map(Number);
    return {
      year: parts[0] || new Date().getFullYear(),
      month: (parts[1] || 1) - 1, // 0-indexed
      day: parts[2] || 1,
    };
  }, [value]);

  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);

  useEffect(() => {
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
  }, [parsed.year, parsed.month]);

  // Keep the typed dd/mm/yyyy text in sync with the stored YYYY-MM-DD value.
  useEffect(() => {
    if (type !== "date") return;
    if (!value) {
      setText("");
      return;
    }
    const [y, m, d] = value.split("-");
    if (y && m && d) setText(`${d}/${m}/${y}`);
  }, [value, type]);

  /** Inserts slashes as the user types: 11 → 11/, 1101 → 11/01/, … */
  function maskForward(digits: string): string {
    const d = digits.replace(/\D/g, "").slice(0, 8);
    let out = d.slice(0, 2);
    if (d.length >= 2) out += "/";
    out += d.slice(2, 4);
    if (d.length >= 4) out += "/";
    out += d.slice(4, 8);
    return out;
  }

  function handleTextInput(nextRaw: string) {
    const prevDigits = text.replace(/\D/g, "");
    let digits = nextRaw.replace(/\D/g, "");
    // Backspacing over an auto-inserted "/" should also drop the digit before it.
    if (nextRaw.length < text.length && digits.length === prevDigits.length && digits.length > 0) {
      digits = digits.slice(0, -1);
    }
    digits = digits.slice(0, 8);
    setText(maskForward(digits));

    if (digits.length === 8) {
      const dd = Number(digits.slice(0, 2));
      const mm = Number(digits.slice(2, 4));
      const yyyy = Number(digits.slice(4, 8));
      const iso = `${String(yyyy).padStart(4, "0")}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      const check = new Date(iso);
      const valid =
        mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 && yyyy >= 1900 &&
        !Number.isNaN(check.getTime()) &&
        check.getUTCDate() === dd && check.getUTCMonth() + 1 === mm;
      if (valid && iso !== value) onChange(iso);
    } else if (digits.length === 0 && value) {
      onChange("");
    }
  }

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !popoverRef.current?.contains(target)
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
      setPopoverPosition(null);
      return;
    }

    function updatePopoverPosition() {
      const anchor = containerRef.current?.getBoundingClientRect();
      const popover = popoverRef.current?.getBoundingClientRect();
      if (!anchor || !popover) return;

      const margin = 8;
      const below = anchor.bottom + 4;
      const above = anchor.top - popover.height - 4;
      const maxTop = window.innerHeight - popover.height - margin;
      const top = below <= maxTop ? below : above >= margin ? above : Math.max(margin, maxTop);
      const left = Math.max(
        margin,
        Math.min(anchor.left, window.innerWidth - popover.width - margin),
      );
      setPopoverPosition({ top, left });
    }

    updatePopoverPosition();
    window.addEventListener("resize", updatePopoverPosition);
    document.addEventListener("scroll", updatePopoverPosition, true);
    return () => {
      window.removeEventListener("resize", updatePopoverPosition);
      document.removeEventListener("scroll", updatePopoverPosition, true);
    };
  }, [isOpen, viewMonth, viewYear]);

  // Close on Escape key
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

  // Formatted trigger label
  const formattedLabel = useMemo(() => {
    if (!value) return placeholder || (type === "month" ? "Select month..." : "Select date...");
    if (type === "month") {
      const parts = value.split("-");
      const y = parts[0];
      const m = parseInt(parts[1], 10) - 1;
      return `${FULL_MONTH_NAMES[m] || ""} ${y}`;
    }
    // "YYYY-MM-DD"
    const d = new Date(value);
    if (isNaN(d.getTime())) return value;
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  }, [value, type, placeholder]);

  // Calendar days generation for "date" mode
  const calendarDays = useMemo(() => {
    if (type !== "date") return [];
    const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const days: (number | null)[] = [];
    for (let i = 0; i < firstDayIndex; i++) {
      days.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      days.push(d);
    }
    return days;
  }, [type, viewYear, viewMonth]);

  function handleSelectMonth(mIndex: number) {
    const mm = String(mIndex + 1).padStart(2, "0");
    const nextVal = `${viewYear}-${mm}`;
    onChange(nextVal);
    setIsOpen(false);
  }

  function handleSelectDay(day: number) {
    const mm = String(viewMonth + 1).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    const nextVal = `${viewYear}-${mm}-${dd}`;
    onChange(nextVal);
    setIsOpen(false);
  }

  function handleSelectToday() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    if (type === "month") {
      onChange(`${yyyy}-${mm}`);
    } else {
      const dd = String(now.getDate()).padStart(2, "0");
      onChange(`${yyyy}-${mm}-${dd}`);
    }
    setIsOpen(false);
  }

  function handleClear() {
    onChange("");
    setIsOpen(false);
  }

  return (
    <div
      ref={containerRef}
      className={`erp-datepicker-container ${disabled ? "erp-datepicker-disabled" : ""} ${hasError ? "erp-datepicker-container--error" : ""} ${className}`}
    >
      {required && (
        <input
          tabIndex={-1}
          autoComplete="off"
          style={{ opacity: 0, width: 0, height: 0, position: "absolute", pointerEvents: "none" }}
          value={value}
          required={required}
          onChange={() => {}}
        />
      )}

      {/* Trigger: a typeable dd/mm/yyyy field for dates, a button for months */}
      {type === "date" ? (
        <div
          className={`erp-datepicker-trigger erp-datepicker-trigger--input ${isOpen ? "erp-datepicker-trigger--open" : ""} ${hasError ? "erp-datepicker-trigger--error" : ""}`}
        >
          <button
            type="button"
            className="erp-datepicker-icon-btn"
            disabled={disabled}
            onClick={() => setIsOpen((prev) => !prev)}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            title="Open calendar"
          >
            <CalendarIcon size={16} />
          </button>
          <input
            id={id}
            type="text"
            inputMode="numeric"
            disabled={disabled}
            className="erp-datepicker-text-input"
            placeholder={placeholder || "dd/mm/yyyy"}
            value={text}
            maxLength={10}
            onChange={(e) => handleTextInput(e.target.value)}
            // Both ways in: clicking the field opens the calendar, and the
            // field stays typeable while it is open.
            onFocus={() => setIsOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                setIsOpen(false);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setIsOpen(true);
              }
            }}
            autoComplete="off"
          />
        </div>
      ) : (
        <button
          id={id}
          type="button"
          disabled={disabled}
          className={`erp-datepicker-trigger ${isOpen ? "erp-datepicker-trigger--open" : ""} ${hasError ? "erp-datepicker-trigger--error" : ""}`}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
        >
          <span className="erp-datepicker-icon">
            <CalendarIcon size={16} />
          </span>
          <span className={`erp-datepicker-value ${!value ? "erp-datepicker-placeholder" : ""}`}>
            {formattedLabel}
          </span>
        </button>
      )}

      {/* Calendar Popover */}
      {isOpen && typeof document !== "undefined" && createPortal(
        <div
          ref={popoverRef}
          className="erp-datepicker-popover"
          role="dialog"
          style={{
            top: popoverPosition?.top ?? 0,
            left: popoverPosition?.left ?? 0,
            visibility: popoverPosition ? "visible" : "hidden",
          }}
        >
          {/* Header with Navigation */}
          <div className="erp-datepicker-header">
            <button
              type="button"
              className="erp-datepicker-nav-btn"
              onClick={() => {
                if (type === "month") {
                  setViewYear((y) => y - 1);
                } else {
                  if (viewMonth === 0) {
                    setViewMonth(11);
                    setViewYear((y) => y - 1);
                  } else {
                    setViewMonth((m) => m - 1);
                  }
                }
              }}
              title="Previous"
            >
              <ChevronLeftIcon size={16} />
            </button>

            <div className="erp-datepicker-title">
              {type === "date" ? `${MONTH_NAMES[viewMonth]} ` : ""}
              <strong>{viewYear}</strong>
            </div>

            <button
              type="button"
              className="erp-datepicker-nav-btn"
              onClick={() => {
                if (type === "month") {
                  setViewYear((y) => y + 1);
                } else {
                  if (viewMonth === 11) {
                    setViewMonth(0);
                    setViewYear((y) => y + 1);
                  } else {
                    setViewMonth((m) => m + 1);
                  }
                }
              }}
              title="Next"
            >
              <ChevronRightIcon size={16} />
            </button>
          </div>

          {/* Month Picker View */}
          {type === "month" ? (
            <div className="erp-datepicker-months-grid">
              {MONTH_NAMES.map((name, idx) => {
                const mm = String(idx + 1).padStart(2, "0");
                const isSelected = value === `${viewYear}-${mm}`;
                const isCurrentMonth =
                  new Date().getFullYear() === viewYear && new Date().getMonth() === idx;

                return (
                  <button
                    key={name}
                    type="button"
                    className={`erp-datepicker-month-btn ${isSelected ? "selected" : ""} ${
                      isCurrentMonth && !isSelected ? "current" : ""
                    }`}
                    onClick={() => handleSelectMonth(idx)}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          ) : (
            /* Day Date Picker View */
            <div className="erp-datepicker-days-view">
              <div className="erp-datepicker-weekdays">
                {WEEK_DAYS.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>
              <div className="erp-datepicker-days-grid">
                {calendarDays.map((d, index) => {
                  if (d === null) {
                    return <span key={`empty-${index}`} className="erp-datepicker-empty" />;
                  }
                  const mm = String(viewMonth + 1).padStart(2, "0");
                  const dd = String(d).padStart(2, "0");
                  const isSelected = value === `${viewYear}-${mm}-${dd}`;
                  const isToday =
                    new Date().getFullYear() === viewYear &&
                    new Date().getMonth() === viewMonth &&
                    new Date().getDate() === d;

                  return (
                    <button
                      key={`day-${d}`}
                      type="button"
                      className={`erp-datepicker-day-btn ${isSelected ? "selected" : ""} ${
                        isToday && !isSelected ? "today" : ""
                      }`}
                      onClick={() => handleSelectDay(d)}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Popover Footer with Quick Actions */}
          <div className="erp-datepicker-footer">
            <button
              type="button"
              className="erp-datepicker-action-btn"
              onClick={handleClear}
            >
              Clear
            </button>
            <button
              type="button"
              className="erp-datepicker-action-btn erp-datepicker-action-btn--primary"
              onClick={handleSelectToday}
            >
              {type === "month" ? "This month" : "Today"}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
