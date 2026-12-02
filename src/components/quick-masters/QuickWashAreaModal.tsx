import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createBusinessResource, getBusinessResource, ApiError } from "@/lib/api";
import { CheckIcon, XIcon } from "@/components/common/Icons";
import ErpMultiSelect from "@/components/common/ErpMultiSelect";
import ErpSelect from "@/components/common/ErpSelect";
import { toast } from "react-toastify";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (washArea: Record<string, unknown>) => void;
  initialName?: string;
  /** Pre-ticked so a bay added from a wash entry already runs that service. */
  initialWashTypeIds?: string[];
}

const statusOptions = [
  { value: "active", label: "Active — accepts new washes" },
  { value: "inactive", label: "Inactive — hidden from new bookings" },
];

export default function QuickWashAreaModal({
  isOpen,
  onClose,
  onSuccess,
  initialName = "",
  initialWashTypeIds = [],
}: Props) {
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState("active");
  const [washTypeIds, setWashTypeIds] = useState<string[]>(initialWashTypeIds);
  const [washTypes, setWashTypes] = useState<{ _id: string; name: string; durationMinutes?: number }[]>([]);
  /** Service id -> the bay that already runs it; those cannot be ticked. */
  const [claimedElsewhere, setClaimedElsewhere] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName);
    setCode("");
    setStatus("active");
    setWashTypeIds(initialWashTypeIds);
    setFieldErrors({});

    getBusinessResource<{ _id: string; name: string; durationMinutes?: number }>("wash-types", {
      limit: 100,
    })
      .then((res) => setWashTypes("items" in res ? res.items : []))
      .catch(() => {});

    getBusinessResource<{ name: string; washTypeIds?: { _id: string }[] }>("wash-areas", {
      limit: 100,
    })
      .then((res) => {
        const list = "items" in res ? res.items : [];
        const map: Record<string, string> = {};
        list.forEach((area) => {
          (area.washTypeIds || []).forEach((type) => {
            map[String(type._id)] = area.name;
          });
        });
        setClaimedElsewhere(map);
      })
      .catch(() => {});
    // initialWashTypeIds is a fresh array each render, so it is compared by content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialName, initialWashTypeIds.join(",")]);

  const handleClose = useCallback(() => {
    setFieldErrors({});
    onClose();
  }, [onClose]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!isOpen) return;
      if (e.key === "Escape") handleClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFieldErrors({ name: "Wash area name is required." });
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await createBusinessResource<Record<string, unknown>>("wash-areas", {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        washTypeIds,
        status,
      });
      const created =
        (res as { item?: Record<string, unknown> })?.item || (res as Record<string, unknown>);
      onSuccess(created);
      handleClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.field) setFieldErrors({ [err.field]: err.message });
        toast.error(err.message);
      } else {
        toast.error("Failed to add wash area.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={handleClose} style={{ zIndex: 9999 }}>
      <div
        className="modal quick-master-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "520px", width: "95%" }}
      >
        <div className="modal-header quick-master-header">
          <h2 className="modal-title">New Wash Area</h2>
          <button
            type="button"
            className="quick-master-close-btn"
            onClick={handleClose}
            aria-label="Close"
          >
            <XIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="modal-body quick-master-body">
            <div className="erp-form-grid" style={{ gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
              <div className={`erp-field-group ${fieldErrors.name ? "erp-field-group--error" : ""}`}>
                <label>
                  Wash Area Name <span className="erp-required-star">*</span>
                </label>
                <input
                  type="text"
                  maxLength={100}
                  className={`erp-input ${fieldErrors.name ? "erp-input--error" : ""}`}
                  placeholder="e.g. Urea Bay / Normal Wash Bay"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFieldErrors({});
                  }}
                  autoFocus
                />
                {fieldErrors.name && <span className="erp-field-error-msg">{fieldErrors.name}</span>}
              </div>

              <div className="erp-field-group">
                <label>Bay Code (printed on the slip)</label>
                <input
                  type="text"
                  maxLength={10}
                  className="erp-input"
                  placeholder="e.g. A1"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  style={{ textTransform: "uppercase" }}
                />
              </div>

              <div
                className={`erp-field-group ${fieldErrors.washTypeIds ? "erp-field-group--error" : ""}`}
                style={{ gridColumn: "span 2" }}
              >
                <label>Wash Services Run In This Area</label>
                <ErpMultiSelect
                  value={washTypeIds}
                  onChange={setWashTypeIds}
                  placeholder="Select the services this bay runs..."
                  options={washTypes.map((type) => {
                    const takenBy = claimedElsewhere[String(type._id)];
                    return {
                      value: String(type._id),
                      label: type.durationMinutes
                        ? `${type.name} · ${type.durationMinutes} min`
                        : type.name,
                      disabled: Boolean(takenBy),
                      note: takenBy ? `Already in ${takenBy}` : undefined,
                    };
                  })}
                />
                {fieldErrors.washTypeIds && (
                  <span className="erp-field-error-msg">{fieldErrors.washTypeIds}</span>
                )}
              </div>

              <div className="erp-field-group">
                <label>Status</label>
                <ErpSelect
                  value={status}
                  options={statusOptions}
                  onChange={setStatus}
                  showQuickAddButton={false}
                />
              </div>
            </div>
          </div>

          <div className="modal-footer quick-master-footer">
            <span className="quick-modal-esc">
              <kbd>ESC</kbd> to cancel
            </span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleClose}
                disabled={submitting}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <CheckIcon size={14} />
                <span>{submitting ? "Saving..." : "Save & Select Area"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
