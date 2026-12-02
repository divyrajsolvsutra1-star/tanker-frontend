import { useId } from "react";
import type { ReactNode } from "react";

interface ErpDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string | number;
  className?: string;
  footer?: ReactNode;
  children: ReactNode;
}
export default function ErpDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidth,
  className,
  footer,
  children,
}: ErpDrawerProps) {
  const titleId = useId();
  if (!isOpen) return null;
  const panelStyle = maxWidth
    ? { maxWidth: typeof maxWidth === "number" ? `${maxWidth}px` : maxWidth }
    : undefined;
  return (
    <div className="erp-drawer-backdrop" onClick={onClose}>
      <div
        className={`erp-drawer-panel ${className || ""}`}
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="erp-drawer-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="erp-drawer-close"
            onClick={onClose}
            aria-label="Close drawer"
          >
            &times;
          </button>
        </div>
        {children}
        {footer && <div className="erp-drawer-footer">{footer}</div>}
      </div>
    </div>
  );
}
