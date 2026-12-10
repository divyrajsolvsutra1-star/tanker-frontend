import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  createBusinessResource,
  createEmployeeAccount,
  getUsers,
  ApiError,
  type UserRecord,
} from "@/lib/api";
import { CheckIcon, EyeIcon, EyeOffIcon, XIcon } from "@/components/common/Icons";
import ErpSelect from "@/components/common/ErpSelect";
import { useAuth } from "@/lib/auth-context";
import { makeEmployeeEmail } from "@/lib/employee-login";
import { toast } from "react-toastify";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (employee: Record<string, unknown>) => void;
  initialName?: string;
}

const statusOptions = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export default function QuickEmployeeModal({
  isOpen,
  onClose,
  onSuccess,
  initialName = "",
}: Props) {
  const { user } = useAuth();
  const canCreateEmployeeLogin =
    user?.role === "owner_admin" || user?.role === "admin";

  const [name, setName] = useState(initialName);
  const [mobileNumber, setMobileNumber] = useState("");
  const [address, setAddress] = useState("");
  const [details, setDetails] = useState("");
  const [monthlySalary, setMonthlySalary] = useState<number | string>("");
  const [status, setStatus] = useState("active");
  const [loginEmailOverride, setLoginEmailOverride] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accounts, setAccounts] = useState<UserRecord[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName);
    setMobileNumber("");
    setAddress("");
    setDetails("");
    setMonthlySalary("");
    setStatus("active");
    setTemporaryPassword("");
    setShowPassword(false);
    setLoginEmailOverride(null);
    setFieldErrors({});
  }, [isOpen, initialName]);

  // Admins can hand out a login straight from this popup, so the existing
  // accounts are needed to keep the suggested email unique.
  useEffect(() => {
    if (!isOpen || !canCreateEmployeeLogin) return;
    let active = true;
    void getUsers()
      .then(({ users }) => {
        if (active) setAccounts(users);
      })
      .catch((error: unknown) => {
        if (active) {
          toast.error(
            error instanceof ApiError
              ? error.message
              : "Could not load existing login accounts.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen, canCreateEmployeeLogin]);

  // Mirror the Employees master page: suggest an email built from the name
  // until the user types one of their own.
  const loginEmail =
    loginEmailOverride ?? (name.trim() ? makeEmployeeEmail(name, accounts) : "");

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
      errs.name = "Employee / Washer Name is required.";
    }

    const mob = mobileNumber.trim();
    if (!mob) {
      errs.mobileNumber = "Mobile number is required.";
    } else if (!/^[6-9]\d{9}$/.test(mob)) {
      errs.mobileNumber = "Enter a valid 10-digit mobile number (starting 6-9).";
    }

    const email = loginEmail.trim().toLowerCase();
    const password = temporaryPassword;
    if (String(monthlySalary).trim() === "") {
      errs.monthlySalary = "Monthly salary is required.";
    } else if (!Number.isFinite(Number(monthlySalary)) || Number(monthlySalary) < 0) {
      errs.monthlySalary = "Enter a valid monthly salary.";
    }

    if (!status) {
      errs.status = "Status is required.";
    }

    if (canCreateEmployeeLogin) {
      if (!email) {
        errs.loginEmail = "Login ID is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errs.loginEmail = "Enter a valid login email address.";
      } else if (accounts.some((account) => account.email.toLowerCase() === email)) {
        errs.loginEmail = "This email is already used by another account.";
      }

      if (!password) {
        errs.temporaryPassword = "Login password is required.";
      } else if (password.length < 5 || password.length > 128) {
        errs.temporaryPassword = "Login password must be between 5 and 128 characters.";
      } else if (status === "inactive") {
        errs.temporaryPassword = "An employee must be active before creating a login.";
      }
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
        mobileNumber: mob || undefined,
        address: address.trim() || undefined,
        details: details.trim() || undefined,
        monthlySalary: Number(monthlySalary),
        status,
      };

      const res = await createBusinessResource<Record<string, unknown>>("employees", payload);
      const createdRecord =
        (res as { item?: Record<string, unknown> })?.item ||
        (res as Record<string, unknown>) ||
        payload;

      if (canCreateEmployeeLogin && password && email) {
        const employeeId = String(createdRecord._id ?? "");
        if (!employeeId) {
          toast.warn("Employee saved, but its ID was not returned, so no login was created.");
        } else {
          try {
            const result = await createEmployeeAccount({
              employeeId,
              email,
              temporaryPassword: password,
            });
            setAccounts((current) => [...current, result.user]);
            toast.success(
              `Login created for ${result.user.displayName}. Share the password securely.`,
            );
          } catch (loginErr) {
            // The employee record is already saved, so keep the selection and
            // tell the user that only the login step needs retrying.
            toast.error(
              loginErr instanceof ApiError
                ? `Employee saved, but the login was not created: ${loginErr.message}`
                : "Employee saved, but the login could not be created.",
            );
          }
        }
      }

      onSuccess(createdRecord);
      handleClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to add employee.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={handleClose} style={{ zIndex: 9999 }}>
      <div
        className="modal quick-master-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "560px", width: "95%" }}
      >
        <div className="modal-header quick-master-header">
          <h2 className="modal-title">New Employee Registration</h2>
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
              <div
                className={`erp-field-group ${fieldErrors.name ? "erp-field-group--error" : ""}`}
                style={{ gridColumn: "span 2" }}
              >
                <label>
                  Employee Name <span className="erp-required-star">*</span>
                </label>
                <input
                  type="text"
                  className={`erp-input ${fieldErrors.name ? "erp-input--error" : ""}`}
                  placeholder="e.g. Suresh Kumar"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError("name");
                    clearFieldError("loginEmail");
                  }}
                  autoFocus
                />
                {fieldErrors.name && <span className="erp-field-error-msg">{fieldErrors.name}</span>}
              </div>

              <div className={`erp-field-group ${fieldErrors.mobileNumber ? "erp-field-group--error" : ""}`}>
                <label>Mobile Number (10 Digits) <span className="erp-required-star">*</span></label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  className={`erp-input ${fieldErrors.mobileNumber ? "erp-input--error" : ""}`}
                  placeholder="e.g. 9825123456"
                  value={mobileNumber}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D/g, "");
                    setMobileNumber(clean);
                    clearFieldError("mobileNumber");
                  }}
                />
                {fieldErrors.mobileNumber && (
                  <span className="erp-field-error-msg">{fieldErrors.mobileNumber}</span>
                )}
              </div>

              <div className="erp-field-group">
                <label>Monthly Salary (₹) <span className="erp-required-star">*</span></label>
                <input
                  type="number"
                  min="0"
                  required
                  className={`erp-input ${fieldErrors.monthlySalary ? "erp-input--error" : ""}`}
                  placeholder="0"
                  value={monthlySalary}
                  onChange={(e) => {
                    setMonthlySalary(e.target.value);
                    clearFieldError("monthlySalary");
                  }}
                />
                {fieldErrors.monthlySalary && (
                  <span className="erp-field-error-msg">{fieldErrors.monthlySalary}</span>
                )}
              </div>

              <div className="erp-field-group" style={{ gridColumn: "span 2" }}>
                <label>Address</label>
                <input
                  type="text"
                  className="erp-input"
                  maxLength={500}
                  placeholder="Home / residential address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <div className="erp-field-group" style={{ gridColumn: "span 2" }}>
                <label>Role / Employee Details</label>
                <input
                  type="text"
                  className="erp-input"
                  maxLength={1000}
                  placeholder="e.g. Senior Washer / Driver / Supervisor"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </div>

              <div className="erp-field-group">
                <label>Status <span className="erp-required-star">*</span></label>
                <ErpSelect
                  value={status}
                  options={statusOptions}
                  onChange={(val) => {
                    setStatus(val);
                    clearFieldError("temporaryPassword");
                    clearFieldError("status");
                  }}
                  required
                  showQuickAddButton={false}
                />
                {fieldErrors.status && (
                  <span className="erp-field-error-msg">{fieldErrors.status}</span>
                )}
              </div>

              {canCreateEmployeeLogin && (
                <>
                  <div className="erp-field-group" style={{ gridColumn: "span 2" }}>
                    <span style={{ color: "#475569", fontSize: "11.5px", lineHeight: 1.4 }}>
                      A login ID and password are required to register this employee.
                    </span>
                  </div>

                  <div className={`erp-field-group ${fieldErrors.loginEmail ? "erp-field-group--error" : ""}`}>
                    <label>Login ID (Email) <span className="erp-required-star">*</span></label>
                    <input
                      type="email"
                      maxLength={254}
                      required
                      className={`erp-input ${fieldErrors.loginEmail ? "erp-input--error" : ""}`}
                      placeholder="e.g. suresh.kumar@tanker.local"
                      value={loginEmail}
                      onChange={(e) => {
                        // An empty box falls back to the auto-suggested address.
                        setLoginEmailOverride(e.target.value.trim() === "" ? null : e.target.value);
                        clearFieldError("loginEmail");
                      }}
                    />
                    {fieldErrors.loginEmail && (
                      <span className="erp-field-error-msg">{fieldErrors.loginEmail}</span>
                    )}
                  </div>

                  <div className={`erp-field-group ${fieldErrors.temporaryPassword ? "erp-field-group--error" : ""}`}>
                    <label>Login Password <span className="erp-required-star">*</span></label>
                    <div style={{ position: "relative" }}>
                      <input
                        type={showPassword ? "text" : "password"}
                        minLength={5}
                        maxLength={128}
                        required
                        className={`erp-input ${fieldErrors.temporaryPassword ? "erp-input--error" : ""}`}
                        placeholder="5-128 characters"
                        value={temporaryPassword}
                        onChange={(e) => {
                          setTemporaryPassword(e.target.value);
                          clearFieldError("temporaryPassword");
                          clearFieldError("loginEmail");
                        }}
                        style={{ paddingRight: "42px" }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((current) => !current)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        title={showPassword ? "Hide password" : "Show password"}
                        style={{
                          position: "absolute",
                          top: "50%",
                          right: "8px",
                          transform: "translateY(-50%)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: "4px",
                          border: "none",
                          background: "transparent",
                          color: "#475569",
                          cursor: "pointer",
                        }}
                      >
                        {showPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                      </button>
                    </div>
                    {fieldErrors.temporaryPassword && (
                      <span className="erp-field-error-msg">{fieldErrors.temporaryPassword}</span>
                    )}
                  </div>
                </>
              )}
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
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                <CheckIcon size={14} />
                <span>{submitting ? "Saving..." : "Save & Select Employee"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
