interface ErpLoaderProps {
  size?: "sm" | "md" | "lg";
  message?: string;
  variant?: "inline" | "block" | "card" | "fullscreen" | "table";
  className?: string;
}

const PIXEL_SIZES = { sm: 18, md: 28, lg: 38 };

/**
 * The standard spinner: a plain ring that spins. Use it for short waits and
 * for actions; a screen that is loading a table or a dashboard shows a
 * skeleton of that content instead, so the layout does not jump.
 */
export default function ErpLoader({
  size = "md",
  message = "Loading...",
  variant = "block",
  className = "",
}: ErpLoaderProps) {
  const px = PIXEL_SIZES[size];

  const spinner = (
    <span
      className="erp-spinner"
      style={{ width: `${px}px`, height: `${px}px` }}
      aria-hidden="true"
    />
  );

  if (variant === "inline") {
    return (
      <span className={`erp-loader erp-loader--inline ${className}`} role="status">
        {spinner}
        {message && <span>{message}</span>}
      </span>
    );
  }

  if (variant === "fullscreen") {
    return (
      <div className={`erp-loader erp-loader--fullscreen ${className}`} role="status">
        {spinner}
        {message && <span className="erp-loader__message">{message}</span>}
      </div>
    );
  }

  return (
    <div className={`erp-loader erp-loader--${size} ${className}`} role="status">
      {spinner}
      {message && <span className="erp-loader__message">{message}</span>}
    </div>
  );
}
