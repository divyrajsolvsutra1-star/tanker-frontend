import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import Button from "@/components/common/Button";
import {
  ApiError,
  apiRequest,
  getWhatsAppSettings,
  saveWhatsAppSettings,
  testWhatsAppConnection,
  type WhatsAppDevice,
} from "@/lib/api";
import { toast } from "react-toastify";

export default function SettingsPage() {
  const [businessName, setBusinessName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // WhatsApp gateway used to send wash slips. The API key lives on the server;
  // the form only ever shows a masked preview of the stored one.
  const [wa, setWa] = useState({
    enabled: true,
    apiUrl: "",
    deviceId: "",
    companyNumber: "",
  });
  const [waApiKey, setWaApiKey] = useState("");
  const [waKeyPreview, setWaKeyPreview] = useState("");
  const [waDeliveryMode, setWaDeliveryMode] = useState<"link" | "inline">("inline");
  const [waDevices, setWaDevices] = useState<WhatsAppDevice[]>([]);
  const [waCredits, setWaCredits] = useState<number | null>(null);
  const [waSaving, setWaSaving] = useState(false);
  const [waTesting, setWaTesting] = useState(false);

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

    getWhatsAppSettings()
      .then(({ settings }) => {
        setWa({
          enabled: settings.enabled,
          apiUrl: settings.apiUrl,
          deviceId: settings.deviceId,
          companyNumber: settings.companyNumber,
        });
        setWaKeyPreview(settings.apiKeyPreview);
        setWaDeliveryMode(settings.deliveryMode);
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

  async function submitWhatsApp(e: FormEvent) {
    e.preventDefault();
    setWaSaving(true);
    try {
      const { settings } = await saveWhatsAppSettings({
        enabled: wa.enabled,
        apiUrl: wa.apiUrl.trim(),
        // Blank leaves the stored key untouched, so saving the rest of the
        // form never requires retyping a secret the page cannot read back.
        apiKey: waApiKey.trim() || undefined,
        deviceId: wa.deviceId.trim(),
        companyNumber: wa.companyNumber.trim(),
      });
      setWaKeyPreview(settings.apiKeyPreview);
      setWaDeliveryMode(settings.deliveryMode);
      setWaApiKey("");
      toast.success("WhatsApp settings saved.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Error saving WhatsApp settings.");
    } finally {
      setWaSaving(false);
    }
  }

  /** Proves the saved key works and lists the devices that can send. */
  async function testWhatsApp() {
    setWaTesting(true);
    try {
      const result = await testWhatsAppConnection();
      setWaDevices(result.devices);
      setWaCredits(result.credits);
      const verified = result.devices.filter((d) => d.status === "verified").length;
      toast.success(
        `Connected. ${result.devices.length} device(s), ${verified} ready to send${
          result.credits === null ? "" : `, ${result.credits} credits left`
        }.`,
      );
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not reach the WhatsApp gateway.");
    } finally {
      setWaTesting(false);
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

      <div className="erp-card" style={{ maxWidth: "680px", padding: "28px", marginTop: "22px" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: "16px", color: "#0f172a" }}>
          WhatsApp Slip Delivery
        </h2>
        <p style={{ margin: "0 0 20px", fontSize: "12.5px", color: "#64748b" }}>
          Lets the wash-entry screen send a slip PDF straight to the company and the driver. The API
          key is stored on the server and never sent back to this page.
        </p>

        <form
          onSubmit={submitWhatsApp}
          noValidate
          style={{ display: "flex", flexDirection: "column", gap: "18px" }}
        >
          <label className="slip-share-option">
            <input
              type="checkbox"
              checked={wa.enabled}
              onChange={(e) => setWa({ ...wa, enabled: e.target.checked })}
            />
            <span>
              <strong>Enable WhatsApp sharing</strong>
              <small>Turn this off to hide sending without clearing the saved key.</small>
            </span>
          </label>

          <div className="erp-field-group">
            <label htmlFor="wa-key">Gateway API Key</label>
            <input
              id="wa-key"
              type="password"
              autoComplete="off"
              className="erp-input"
              value={waApiKey}
              placeholder={waKeyPreview || "Paste the sk_… key from the gateway dashboard"}
              onChange={(e) => setWaApiKey(e.target.value)}
            />
            <span style={{ fontSize: "11.5px", color: "#64748b" }}>
              {waKeyPreview
                ? `A key is saved (${waKeyPreview}). Leave blank to keep it.`
                : "No key saved yet."}
            </span>
          </div>

          <div className="erp-field-group">
            <label htmlFor="wa-url">Gateway Base URL</label>
            <input
              id="wa-url"
              className="erp-input"
              value={wa.apiUrl}
              placeholder="https://whatsappotp.solvsutra.space/api"
              onChange={(e) => setWa({ ...wa, apiUrl: e.target.value })}
            />
          </div>

          <div className="erp-field-group">
            <label htmlFor="wa-device">Sending Device ID (optional)</label>
            <input
              id="wa-device"
              className="erp-input"
              value={wa.deviceId}
              placeholder="Device id from the gateway, e.g. 6a1f…"
              onChange={(e) => setWa({ ...wa, deviceId: e.target.value })}
            />
            <span style={{ fontSize: "11.5px", color: "#64748b" }}>
              Leave blank while only one device is linked — it is picked automatically. Set it once
              more than one phone is verified.
            </span>
            {waDevices.length > 0 && (
              <span style={{ fontSize: "11.5px", color: "#64748b" }}>
                Available:{" "}
                {waDevices
                  .map((d) => `${d.name || d.phoneNumber || d.deviceId} (${d.status}) — ${d.deviceId}`)
                  .join(" | ")}
              </span>
            )}
          </div>

          <div className="erp-field-group">
            <label htmlFor="wa-company">Company WhatsApp Number</label>
            <input
              id="wa-company"
              type="tel"
              className="erp-input"
              value={wa.companyNumber}
              placeholder="+91 98765 43210"
              onChange={(e) => setWa({ ...wa, companyNumber: e.target.value })}
            />
            <span style={{ fontSize: "11.5px", color: "#64748b" }}>
              Where the office copy of every shared slip goes. Falls back to the reception phone
              above when left blank.
            </span>
          </div>

          {waDeliveryMode === "inline" && (
            <div className="erp-alert erp-alert--info" role="status">
              Slips will be sent as inline attachments. Set PUBLIC_API_URL on the API so the gateway
              can fetch them from a link instead, which it handles more reliably for large files.
            </div>
          )}
          {waCredits !== null && (
            <div className="erp-alert erp-alert--success" role="status">
              {waCredits} message credits remaining on the gateway account.
            </div>
          )}

          <div style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
            <Button type="submit" disabled={waSaving} className="erp-btn erp-btn--primary">
              {waSaving ? "Saving..." : "Save WhatsApp Settings"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={waTesting}
              onClick={() => void testWhatsApp()}
              className="erp-btn"
            >
              {waTesting ? "Testing..." : "Test connection"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
