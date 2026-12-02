import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createBusinessResource, ApiError } from "@/lib/api";
import { CheckIcon, XIcon } from "@/components/common/Icons";
import ErpSelect from "@/components/common/ErpSelect";
import { toast } from "react-toastify";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (washType: Record<string, unknown>) => void;
  initialName?: string;
}

const statusOptions = [
  { value: "active", label: "Active — available at check-in" },
  { value: "inactive", label: "Inactive — hidden from new wash entries" },
];

export default function QuickWashTypeModal({
  isOpen,
  onClose,
  onSuccess,
  initialName = "",
}: Props) {
  const [name, setName] = useState(initialName);
  const [baseRate, setBaseRate] = useState<number | string>(350);
  const [durationMinutes, setDurationMinutes] = useState<number | string>(30);
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("active");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName);
    setBaseRate(350);
    setDurationMinutes(30);
    setDescription("");
    setStatus("active");
    setFieldErrors({});
  }, [isOpen, initialName]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!isOpen) return;
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function clearFieldError(field: string) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};

    if (!name.trim()) {
      errs.name = "Wash Service Name is required.";
    }

    if (baseRate === "" || Number(baseRate) < 0) {
      errs.baseRate = "Standard Base Rate is required (minimum ₹ 0).";
    }

    const duration = Number(durationMinutes);
    if (durationMinutes === "" || !Number.isFinite(duration) || duration < 1 || duration > 600) {
      errs.durationMinutes = "Enter a wash duration between 1 and 600 minutes.";
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        baseRate: Number(baseRate),
        durationMinutes: duration,
        description: description.trim() || undefined,
        active: status === "active",
      };

      const res = await createBusinessResource<Record<string, unknown>>("wash-types", payload);
      const createdRecord = (res as { item?: Record<string, unknown> })?.item || (res as Record<string, unknown>) || payload;
      onSuccess(createdRecord);
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to add wash service type.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 9999 }}>
      <div
        className="modal quick-master-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "520px", width: "95%" }}
      >
        <div className="modal-header quick-master-header">
          <h2 className="modal-title">New Wash Service Type</h2>
          <button
            type="button"
            className="quick-master-close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <XIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="modal-body quick-master-body">

            <div className="erp-form-grid" style={{ gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
              <div
                className={`erp-field-group ${fieldErrors.name ? "erp-field-group--error" : ""}`}
                style={{ gridColumn: "span 2" }}
              >
                <label>
                  Wash Service Name <span className="erp-required-star">*</span>
                </label>
                <input
                  type="text"
                  className={`erp-input ${fieldErrors.name ? "erp-input--error" : ""}`}
                  placeholder="e.g. Standard Internal Wash / Chemical Wash"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError("name");
                  }}
                  autoFocus
                />
                {fieldErrors.name && <span className="erp-field-error-msg">{fieldErrors.name}</span>}
              </div>

              <div className={`erp-field-group ${fieldErrors.baseRate ? "erp-field-group--error" : ""}`}>
                <label>
                  Standard Base Rate (₹) <span className="erp-required-star">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  className={`erp-input ${fieldErrors.baseRate ? "erp-input--error" : ""}`}
                  placeholder="350"
                  value={baseRate}
                  onChange={(e) => {
                    setBaseRate(e.target.value);
                    clearFieldError("baseRate");
                  }}
                />
                {fieldErrors.baseRate && <span className="erp-field-error-msg">{fieldErrors.baseRate}</span>}
              </div>

              <div className={`erp-field-group ${fieldErrors.durationMinutes ? "erp-field-group--error" : ""}`}>
                <label>
                  Wash Duration (minutes) <span className="erp-required-star">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  max="600"
                  className={`erp-input ${fieldErrors.durationMinutes ? "erp-input--error" : ""}`}
                  placeholder="30"
                  value={durationMinutes}
                  onChange={(e) => {
                    setDurationMinutes(e.target.value);
                    clearFieldError("durationMinutes");
                  }}
                />
                {fieldErrors.durationMinutes ? (
                  <span className="erp-field-error-msg">{fieldErrors.durationMinutes}</span>
                ) : (
                  <span style={{ color: "#475569", fontSize: "11.5px", lineHeight: 1.4 }}>
                    Used to estimate the washing bay queue.
                  </span>
                )}
              </div>

              <div className="erp-field-group" style={{ gridColumn: "span 2" }}>
                <label>Description / Notes</label>
                <input
                  type="text"
                  className="erp-input"
                  maxLength={300}
                  placeholder="e.g. Hot water steam wash with disinfectant"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="erp-field-group" style={{ gridColumn: "span 2" }}>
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
                onClick={onClose}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                <CheckIcon size={14} />
                <span>{submitting ? "Saving..." : "Save & Select Service"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
