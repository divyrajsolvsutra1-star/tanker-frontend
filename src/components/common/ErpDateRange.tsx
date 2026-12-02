import ErpDatePicker from "@/components/common/ErpDatePicker";

export interface ErpDateRangeValue {
  from: string;
  to: string;
}

interface ErpDateRangeProps {
  from: string;
  to: string;
  onChange: (next: ErpDateRangeValue) => void;
  /** Hidden when true - used for compact placements. */
  showLabels?: boolean;
  disabled?: boolean;
}

/**
 * A reusable date-to-date range control (two dd/mm/yyyy fields). Used anywhere
 * a from/to filter is needed so every screen looks and behaves the same.
 */
export default function ErpDateRange({
  from,
  to,
  onChange,
  showLabels = true,
  disabled = false,
}: ErpDateRangeProps) {
  return (
    <div className={`erp-date-range ${showLabels ? "erp-date-range--labelled" : ""}`}>
      <div className="erp-date-range__field">
        {showLabels && <label className="erp-date-range__label">From</label>}
        <ErpDatePicker
          type="date"
          value={from}
          disabled={disabled}
          placeholder="dd/mm/yyyy"
          onChange={(value) => onChange({ from: value, to })}
        />
      </div>
      <span className="erp-date-range__sep" aria-hidden="true">
        to
      </span>
      <div className="erp-date-range__field">
        {showLabels && <label className="erp-date-range__label">To</label>}
        <ErpDatePicker
          type="date"
          value={to}
          disabled={disabled}
          placeholder="dd/mm/yyyy"
          onChange={(value) => onChange({ from, to: value })}
        />
      </div>
    </div>
  );
}
