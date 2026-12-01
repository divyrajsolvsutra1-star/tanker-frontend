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
          };
          setBusinessName(value.businessName || "");
          setAddress(value.address || "");
          setPhone(value.phone || "");
        }
      })
      .catch(() => {});
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!businessName.trim()) errors.businessName = "Business / Company Name is required.";
    if (!address.trim()) errors.address = "Terminal & Wash Hub Address is required.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      await apiRequest("settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "business",
          value: { businessName, address, phone },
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
