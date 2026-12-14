import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import Button from "@/components/common/Button";
import { apiRequest } from "@/lib/api";
import { toast } from "react-toastify";

export default function SettingsPage() {
  const [businessName, setBusinessName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [panNumber, setPanNumber] = useState("");
  const [email, setEmail] = useState("");
  const [invoiceNumberPrefix, setInvoiceNumberPrefix] = useState("TW");
  const [invoiceNumberStart, setInvoiceNumberStart] = useState("1");
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    apiRequest<{ items: Record<string, unknown>[] }>("settings")
      .then((r) => {
        const setting = r.items.find((v) => v.key === "business");
        if (setting) {
          const value = setting.value as {
            businessName?: string;
            address?: string;
            phone?: string;
            gstNumber?: string;
            panNumber?: string;
            email?: string;
            invoiceNumberPrefix?: string;
            invoiceNumberStart?: number;
          };
          setBusinessName(value.businessName || "");
          setAddress(value.address || "");
          setPhone(value.phone || "");
          setGstNumber(value.gstNumber || "");
          setPanNumber(value.panNumber || "");
          setEmail(value.email || "");
          setInvoiceNumberPrefix(value.invoiceNumberPrefix || "TW");
          setInvoiceNumberStart(String(value.invoiceNumberStart || 1));
        }
      })
      .catch(() => {});
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!businessName.trim()) errors.businessName = "Business / Company Name is required.";
    if (!address.trim()) errors.address = "Terminal & Wash Hub Address is required.";
    if (gstNumber.trim() && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstNumber.trim().toUpperCase())) {
      errors.gstNumber = "Enter a valid 15-character GSTIN.";
    }
    if (panNumber.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber.trim().toUpperCase())) {
      errors.panNumber = "Enter a valid 10-character PAN.";
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (!/^[A-Z0-9]{1,10}$/i.test(invoiceNumberPrefix.trim())) {
      errors.invoiceNumberPrefix = "Use 1 to 10 letters or numbers for the prefix.";
    }
    if (!/^\d+$/.test(invoiceNumberStart) || Number(invoiceNumberStart) < 1 || Number(invoiceNumberStart) > 99999) {
      errors.invoiceNumberStart = "Starting number must be between 1 and 99,999.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      await apiRequest("settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "business",
          value: {
            businessName,
            address,
            phone,
            gstNumber: gstNumber.trim().toUpperCase(),
            panNumber: panNumber.trim().toUpperCase(),
            email: email.trim().toLowerCase(),
            invoiceNumberPrefix: invoiceNumberPrefix.trim().toUpperCase(),
            invoiceNumberStart: Number(invoiceNumberStart),
          },
        }),
      });
      toast.success("Business profile and operational settings saved.");
    } catch {
      toast.error("Error saving settings.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Business Profile & Settings"
        description="Configure enterprise company name, operational terminal address, invoice headers and contact details."
      />

      <div className="erp-card" style={{ maxWidth: "680px", padding: "28px" }}>
        <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div className={`erp-field-group ${fieldErrors.businessName ? "erp-field-group--error" : ""}`}>
            <label htmlFor="setting-bname">Business / Company Name*</label>
            <input
              id="setting-bname"
              required
              className={`erp-input ${fieldErrors.businessName ? "erp-input--error" : ""}`}
              value={businessName}
              placeholder="e.g. Tanker Wash Management Pvt Ltd"
              onChange={(e) => {
                setBusinessName(e.target.value);
                setFieldErrors((current) => ({ ...current, businessName: "" }));
              }}
            />
            {fieldErrors.businessName && <span className="erp-field-error-msg">{fieldErrors.businessName}</span>}
          </div>

          <div className={`erp-field-group ${fieldErrors.address ? "erp-field-group--error" : ""}`}>
            <label htmlFor="setting-addr">Terminal & Wash Hub Address*</label>
            <textarea
              id="setting-addr"
              rows={3}
              required
              className={`erp-input ${fieldErrors.address ? "erp-input--error" : ""}`}
              value={address}
              placeholder="Enter complete facility address..."
              onChange={(e) => {
                setAddress(e.target.value);
                setFieldErrors((current) => ({ ...current, address: "" }));
              }}
              style={{ resize: "vertical" }}
            />
            {fieldErrors.address && <span className="erp-field-error-msg">{fieldErrors.address}</span>}
          </div>

          <div className="erp-field-group">
            <label htmlFor="setting-phone">Support / Reception Phone Number</label>
            <input
              id="setting-phone"
              type="tel"
              className="erp-input"
              value={phone}
              placeholder="+91 98765 43210"
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className={`erp-field-group ${fieldErrors.gstNumber ? "erp-field-group--error" : ""}`}>
            <label htmlFor="setting-gst">Business GST Number</label>
            <input
              id="setting-gst"
              maxLength={15}
              className={`erp-input ${fieldErrors.gstNumber ? "erp-input--error" : ""}`}
              value={gstNumber}
              placeholder="15-character GSTIN (optional)"
              onChange={(e) => {
                setGstNumber(e.target.value.toUpperCase());
                setFieldErrors((current) => ({ ...current, gstNumber: "" }));
              }}
            />
            {fieldErrors.gstNumber && <span className="erp-field-error-msg">{fieldErrors.gstNumber}</span>}
          </div>

          <div className={`erp-field-group ${fieldErrors.panNumber ? "erp-field-group--error" : ""}`}>
            <label htmlFor="setting-pan">Business PAN Number</label>
            <input
              id="setting-pan"
              maxLength={10}
              className={`erp-input ${fieldErrors.panNumber ? "erp-input--error" : ""}`}
              value={panNumber}
              placeholder="10-character PAN (optional)"
              onChange={(e) => {
                setPanNumber(e.target.value.toUpperCase());
                setFieldErrors((current) => ({ ...current, panNumber: "" }));
              }}
            />
            {fieldErrors.panNumber && <span className="erp-field-error-msg">{fieldErrors.panNumber}</span>}
          </div>

          <div className={`erp-field-group ${fieldErrors.email ? "erp-field-group--error" : ""}`}>
            <label htmlFor="setting-email">Business Email</label>
            <input
              id="setting-email"
              type="email"
              className={`erp-input ${fieldErrors.email ? "erp-input--error" : ""}`}
              value={email}
              placeholder="Email printed on certificate (optional)"
              onChange={(e) => {
                setEmail(e.target.value);
                setFieldErrors((current) => ({ ...current, email: "" }));
              }}
            />
            {fieldErrors.email && <span className="erp-field-error-msg">{fieldErrors.email}</span>}
          </div>

          <section style={{ borderTop: "1px solid #e2e8f0", paddingTop: "18px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
            <div style={{ gridColumn: "1 / -1", fontWeight: 700, color: "#0f172a" }}>Invoice Number Series</div>
            <div className={`erp-field-group ${fieldErrors.invoiceNumberPrefix ? "erp-field-group--error" : ""}`}>
              <label htmlFor="setting-invoice-prefix">Invoice Prefix</label>
              <input id="setting-invoice-prefix" className={`erp-input ${fieldErrors.invoiceNumberPrefix ? "erp-input--error" : ""}`} value={invoiceNumberPrefix} maxLength={10} placeholder="TW" onChange={(e) => { setInvoiceNumberPrefix(e.target.value.toUpperCase()); setFieldErrors((current) => ({ ...current, invoiceNumberPrefix: "" })); }} />
              {fieldErrors.invoiceNumberPrefix && <span className="erp-field-error-msg">{fieldErrors.invoiceNumberPrefix}</span>}
            </div>
            <div className={`erp-field-group ${fieldErrors.invoiceNumberStart ? "erp-field-group--error" : ""}`}>
              <label htmlFor="setting-invoice-start">Starting Number</label>
              <input id="setting-invoice-start" type="number" min="1" max="99999" step="1" className={`erp-input ${fieldErrors.invoiceNumberStart ? "erp-input--error" : ""}`} value={invoiceNumberStart} onChange={(e) => { setInvoiceNumberStart(e.target.value); setFieldErrors((current) => ({ ...current, invoiceNumberStart: "" })); }} />
              {fieldErrors.invoiceNumberStart && <span className="erp-field-error-msg">{fieldErrors.invoiceNumberStart}</span>}
            </div>
            <span className="erp-field-hint" style={{ gridColumn: "1 / -1" }}>Next automatic invoice follows this format: {invoiceNumberPrefix.trim().toUpperCase() || "TW"}-YYYYMMDD-{String(Number(invoiceNumberStart) || 1).padStart(5, "0")}. Existing numbers are not changed.</span>
          </section>

          <div style={{ marginTop: "12px" }}>
            <Button type="submit" disabled={loading} className="erp-btn erp-btn--primary">
              {loading ? "Saving..." : "Save Business Settings"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
