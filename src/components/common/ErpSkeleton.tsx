/**
 * Loading placeholders that hold the shape of the real content, so a screen
 * does not jump when the data lands. A spinner is for short waits and
 * actions; anything that renders a table, a card grid or a chart uses one of
 * these instead.
 */

interface SkeletonProps {
  /** CSS width, e.g. "60%" or 120. */
  width?: string | number;
  height?: string | number;
  radius?: string | number;
  className?: string;
}

export function ErpSkeleton({ width, height = 12, radius, className = "" }: SkeletonProps) {
  return (
    <span
      className={`erp-skeleton ${className}`}
      style={{
        display: "block",
        width: typeof width === "number" ? `${width}px` : width,
        height: typeof height === "number" ? `${height}px` : height,
        borderRadius: typeof radius === "number" ? `${radius}px` : radius,
      }}
      aria-hidden="true"
    />
  );
}

interface TableSkeletonProps {
  /** Column widths as percentages; the count sets the column count. */
  columns?: number;
  rows?: number;
  /** Draw the header strip too - off when the real header is already shown. */
  showHeader?: boolean;
  caption?: string;
}

/** A table's shape: a header strip and a few rows of varying-width cells. */
export function ErpTableSkeleton({
  columns = 5,
  rows = 6,
  showHeader = true,
  caption = "Loading records",
}: TableSkeletonProps) {
  return (
    <div className="erp-table-skeleton" role="status" aria-label={caption}>
      {showHeader && (
        <div className="erp-table-skeleton__head">
          {Array.from({ length: columns }, (_, index) => (
            <ErpSkeleton key={index} height={11} width={`${48 + ((index * 17) % 34)}%`} />
          ))}
        </div>
      )}
      {Array.from({ length: rows }, (_, rowIndex) => (
        <div className="erp-table-skeleton__row" key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <ErpSkeleton
              key={columnIndex}
              height={13}
              // Varied widths so the block reads as data, not a grid of bars.
              width={`${52 + ((rowIndex * 13 + columnIndex * 23) % 40)}%`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

interface CardSkeletonProps {
  /** How many stat cards to draw. */
  count?: number;
  minWidth?: number;
}

/** A row of KPI / summary cards. */
export function ErpCardSkeleton({ count = 4, minWidth = 190 }: CardSkeletonProps) {
  return (
    <div
      className="erp-card-skeleton"
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${minWidth}px, 1fr))` }}
      role="status"
      aria-label="Loading summary cards"
    >
      {Array.from({ length: count }, (_, index) => (
        <div className="erp-card erp-card-skeleton__item" key={index}>
          <ErpSkeleton height={11} width="58%" />
          <ErpSkeleton height={24} width="42%" />
          <ErpSkeleton height={11} width="76%" />
        </div>
      ))}
    </div>
  );
}

interface ChartSkeletonProps {
  bars?: number;
  height?: number;
  title?: boolean;
}

/** A bar chart's shape: an optional title line and a row of bars. */
export function ErpChartSkeleton({ bars = 12, height = 200, title = true }: ChartSkeletonProps) {
  // Fixed pattern rather than random, so the placeholder is stable on re-render.
  const heights = [42, 68, 51, 82, 58, 74, 47, 91, 63, 76, 54, 86, 60, 73, 49, 88];
  return (
    <div className="erp-chart-skeleton" role="status" aria-label="Loading chart">
      {title && <ErpSkeleton height={15} width="34%" />}
      <div className="erp-chart-skeleton__bars" style={{ height: `${height}px` }}>
        {Array.from({ length: bars }, (_, index) => (
          <span
            className="erp-skeleton"
            key={index}
            style={{ height: `${heights[index % heights.length]}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export default ErpSkeleton;
