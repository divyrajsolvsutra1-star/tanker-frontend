import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";

export interface RowActionItem {
  label: string;
  onClick: () => void;
  /** Red styling for destructive items. */
  danger?: boolean;
  /** Accent styling for important workflow actions. */
  highlight?: boolean;
  disabled?: boolean;
  title?: string;
}

interface ErpRowActionsProps {
  onEdit?: () => void;
  /** Prints this one record. Sits beside Edit and Delete in every table. */
  onPrint?: () => void;
  onDelete?: () => void;
  editLabel?: string;
  printLabel?: string;
  deleteLabel?: string;
  triggerLabel?: string;
  triggerTitle?: string;
  /** Screen-specific entries, shown above Edit / Print / Delete. */
  items?: RowActionItem[];
  children?: ReactNode;
}

/**
 * The three-dot menu in a table's ACTIONS column. Every row action lives in
 * here - edit, print and delete included - so the column stays one control
 * wide no matter how many actions a screen has.
 */
export default function ErpRowActions({
  onEdit,
  onPrint,
  onDelete,
  editLabel = "Edit",
  printLabel = "Print",
  deleteLabel = "Delete",
  triggerLabel = "Row actions",
  triggerTitle = "Actions",
  items = [],
  children,
}: ErpRowActionsProps) {
  const entries: RowActionItem[] = [
    ...items,
    ...(onEdit ? [{ label: editLabel, onClick: onEdit }] : []),
    ...(onPrint ? [{ label: printLabel, onClick: onPrint }] : []),
    ...(onDelete ? [{ label: deleteLabel, onClick: onDelete, danger: true }] : []),
  ];
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    function updateMenuPosition() {
      const anchor = triggerRef.current?.getBoundingClientRect();
      const menu = menuRef.current?.getBoundingClientRect();
      if (!anchor || !menu) return;

      const margin = 8;
      const gap = 4;
      const above = anchor.top - menu.height - gap;
      const below = anchor.bottom + gap;
      const top =
        below + menu.height <= window.innerHeight - margin
          ? below
          : above >= margin
            ? above
            : Math.max(margin, window.innerHeight - menu.height - margin);
      const left = Math.max(
        margin,
        Math.min(anchor.right - menu.width, window.innerWidth - menu.width - margin),
      );
      setMenuPosition({ top, left });
    }

    function closeIfOutside(event: MouseEvent | FocusEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setIsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    updateMenuPosition();
    document.addEventListener("mousedown", closeIfOutside, true);
    document.addEventListener("focusin", closeIfOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updateMenuPosition);
    document.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      document.removeEventListener("mousedown", closeIfOutside, true);
      document.removeEventListener("focusin", closeIfOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updateMenuPosition);
      document.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen, entries.length]);

  if (entries.length === 0 && !children) return null;

  return (
    <div className="erp-table-actions">
      {children}
      <div className="erp-action-menu">
        <button
          ref={triggerRef}
          type="button"
          className="erp-action-menu__trigger"
          aria-label={triggerLabel}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          title={triggerTitle}
          onClick={() => {
            if (!isOpen) setMenuPosition(null);
            setIsOpen((open) => !open);
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
        {isOpen && typeof document !== "undefined" && createPortal(
          <div
            ref={menuRef}
            className="erp-action-menu__items"
            role="menu"
            style={{
              top: menuPosition?.top ?? 0,
              left: menuPosition?.left ?? 0,
              visibility: menuPosition ? "visible" : "hidden",
            }}
          >
            {entries.map((entry) => (
              <button
                key={entry.label}
                type="button"
                role="menuitem"
                className={`erp-action-menu__item ${entry.danger ? "erp-action-menu__item--danger" : ""} ${entry.highlight ? "erp-action-menu__item--highlight" : ""}`}
                disabled={entry.disabled}
                title={entry.title}
                onClick={() => {
                  setIsOpen(false);
                  entry.onClick();
                }}
              >
                {entry.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
      </div>
    </div>
  );
}
