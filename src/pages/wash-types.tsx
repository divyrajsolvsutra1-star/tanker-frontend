import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpDrawer from "@/components/common/ErpDrawer";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import ErpToolbar from "@/components/common/ErpToolbar";
import DataTable from "@/components/common/DataTable";
import Button from "@/components/common/Button";
import ErpRowActions from "@/components/common/ErpRowActions";
import ErpSelect from "@/components/common/ErpSelect";
import { PlusIcon } from "@/components/common/Icons";
import { apiRequest, getBusinessResource } from "@/lib/api";
import {
  exportToCsv,
  exportToExcel,
  printDataDocument,
  printRecordDocument,
  PrintColumn,
} from "@/lib/export-utils";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";
import { toast } from "react-toastify";
import { useAutoRefresh } from "@/lib/use-auto-refresh";

type WashType = {
  _id: string;
  name: string;
  description?: string;
  active: boolean;
  baseRate?: number;
  durationMinutes?: number;
  rates?: { customerId: string | { _id: string; name: string }; amount: number }[];
};

type Customer = {
  _id: string;
  name: string;
  customerType: string;
};

const emptyWashTypeForm = { name: "", description: "", baseRate: "0", durationMinutes: "30", active: "active" };
const DURATION_MINUTE_OPTIONS = Array.from({ length: 60 }, (_, minute) => ({
  value: String(minute),
  label: `${minute} min`,
}));
const BASE_DURATION_HOUR_OPTIONS = Array.from({ length: 25 }, (_, hour) => ({
  value: String(hour),
  label: `${hour} ${hour === 1 ? "hour" : "hours"}`,
}));

export default function WashTypesPage() {
  const { can } = useAuth();
  const canCreate = can("washTypesRates", "create");
  const canUpdate = can("washTypesRates", "update");
  const canDelete = can("washTypesRates", "delete");

  const [washTypes, setWashTypes] = useState<WashType[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedType, setSelectedType] = useState<WashType | null>(null);
  const [rateInputs, setRateInputs] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [tableDateRange, setTableDateRange] = useState({ from: "", to: "" });

  // Create / edit the wash service itself (not its company rates).
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingService, setEditingService] = useState<WashType | null>(null);
  const [serviceForm, setServiceForm] = useState({ ...emptyWashTypeForm });
  const [serviceErrors, setServiceErrors] = useState<Record<string, string>>({});
  const [savingService, setSavingService] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<WashType | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const durationMinutesValue = Math.max(0, Math.floor(Number(serviceForm.durationMinutes) || 0));
  const durationHours = Math.floor(durationMinutesValue / 60);
  const durationMinutePart = durationMinutesValue % 60;
  const durationHourOptions =
    durationHours > 24
      ? [...BASE_DURATION_HOUR_OPTIONS, { value: String(durationHours), label: `${durationHours} hours` }]
      : BASE_DURATION_HOUR_OPTIONS;

  // Drawer Search & Filter States
  const [drawerCompanySearch, setDrawerCompanySearch] = useState("");
  const [drawerFilter, setDrawerFilter] = useState<"all" | "configured" | "unset">("all");
  const [quickFillRate, setQuickFillRate] = useState("");

  async function loadData() {
    setLoading(true);
    try {
      const [resWT, resCust] = await Promise.all([
        getBusinessResource<WashType>("wash-types", { limit: 100 }),
        getBusinessResource<Customer>("customers", { limit: 100 }),
      ]);
      setWashTypes("items" in resWT ? (resWT.items as WashType[]) : []);
      setCustomers("items" in resCust ? (resCust.items as Customer[]) : []);
    } catch {
      toast.error("Failed to load wash types and rates.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  // No manual Refresh button: this screen re-reads itself when another screen
  // writes data and when this tab regains focus.
  useAutoRefresh(loadData, { intervalMs: 0 });

  function openRateConfig(wt: WashType) {
    setSelectedType(wt);
    const existingRates: Record<string, number> = {};
    if (Array.isArray(wt.rates)) {
      wt.rates.forEach((r) => {
        const cid = typeof r.customerId === "object" && r.customerId ? r.customerId._id : String(r.customerId);
        if (cid) existingRates[cid] = r.amount;
      });
    }
    setRateInputs(existingRates);
    setDrawerCompanySearch("");
    setDrawerFilter("all");
    setQuickFillRate("");
  }

  const configuredCount = useMemo(() => {
    return customers.filter((c) => Number(rateInputs[c._id]) > 0).length;
  }, [customers, rateInputs]);

  const unsetCount = customers.length - configuredCount;

  const filteredDrawerCustomers = useMemo(() => {
    return customers.filter((c) => {
      const hasRate = Number(rateInputs[c._id]) > 0;
      if (drawerFilter === "configured" && !hasRate) return false;
      if (drawerFilter === "unset" && hasRate) return false;
      if (!drawerCompanySearch.trim()) return true;
      const q = drawerCompanySearch.toLowerCase().trim();
      return c.name.toLowerCase().includes(q) || c.customerType.toLowerCase().includes(q);
    });
  }, [customers, drawerFilter, drawerCompanySearch, rateInputs]);

  function handleApplyBulkRate() {
    const rate = Number(quickFillRate);
    if (!rate || rate <= 0) return;
    setRateInputs((prev) => {
      const updated = { ...prev };
      customers.forEach((c) => {
        if (!updated[c._id] || updated[c._id] === 0) {
          updated[c._id] = rate;
        }
      });
      return updated;
    });
    setQuickFillRate("");
  }

  function handleClearAllRates() {
    setRateInputs({});
  }

  function openCreateService() {
    setEditingService(null);
    setServiceForm({ ...emptyWashTypeForm });
    setServiceErrors({});
    setShowServiceModal(true);
  }

  function openEditService(wt: WashType) {
    setEditingService(wt);
    setServiceForm({
      name: wt.name,
      description: wt.description || "",
      baseRate: String(wt.baseRate ?? 0),
      durationMinutes: String(wt.durationMinutes ?? 30),
      active: wt.active ? "active" : "inactive",
    });
    setServiceErrors({});
    setShowServiceModal(true);
  }

  function closeServiceModal() {
    setShowServiceModal(false);
    setEditingService(null);
    setServiceForm({ ...emptyWashTypeForm });
    setServiceErrors({});
  }

  function updateDurationParts(hours: number, minutes: number) {
    setServiceForm((current) => ({ ...current, durationMinutes: String(hours * 60 + minutes) }));
    setServiceErrors((current) => ({ ...current, durationMinutes: "" }));
  }

  async function saveService(e: FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!serviceForm.name.trim()) {
      errors.name = "Wash service name is required.";
    }
    const baseRate = Number(serviceForm.baseRate);
    if (!Number.isFinite(baseRate) || baseRate < 0) {
      errors.baseRate = "Base rate must be zero or a positive amount.";
    }
    const durationMinutes = Number(serviceForm.durationMinutes);
    if (!Number.isFinite(durationMinutes) || durationMinutes < 1) {
      errors.durationMinutes = "Wash duration must be at least 1 minute.";
    }
    setServiceErrors(errors);
    if (Object.keys(errors).length > 0) {
      toast.error("Please correct the highlighted fields.");
      return;
    }

    setSavingService(true);
    try {
      const body = {
        name: serviceForm.name.trim(),
        description: serviceForm.description.trim() || undefined,
        baseRate,
        durationMinutes,
        active: serviceForm.active === "active",
      };
      if (editingService) {
        await apiRequest(`wash-types/${editingService._id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        toast.success(`"${body.name}" updated.`);
      } else {
        await apiRequest("wash-types", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        toast.success(`"${body.name}" added as a wash service.`);
      }
      closeServiceModal();
      await loadData();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save the wash service.");
    } finally {
      setSavingService(false);
    }
  }

  async function deleteService() {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await apiRequest(`wash-types/${pendingDelete._id}`, { method: "DELETE" });
      toast.success(`"${pendingDelete.name}" deleted.`);
      setPendingDelete(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete the wash service.");
    } finally {
      setIsDeleting(false);
    }
  }

  async function saveRates() {
    if (!selectedType) return;
    setSaving(true);
    try {
      const rates = Object.entries(rateInputs)
        .filter(([, amount]) => amount > 0)
        .map(([customerId, amount]) => ({ customerId, amount }));

      await apiRequest(`wash-types/${selectedType._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rates }),
      });

      toast.success(`Custom rates saved for ${selectedType.name}`);
      await loadData();
      setSelectedType(null);
    } catch {
      toast.error("Failed to save custom rates.");
    } finally {
      setSaving(false);
    }
  }

  const stats = [
    { label: "WASH SERVICES", value: washTypes.length, color: "teal" as const },
    {
      label: "ACTIVE SERVICES",
      value: washTypes.filter((w) => w.active).length,
      color: "active" as const,
    },
    { label: "COMPANIES CONFIGURED", value: customers.length, color: "default" as const },
  ];

  const columns = [
    {
      id: "name",
      header: "Wash Service Name",
      cell: (r: WashType) => <strong style={{ color: "#0f172a" }}>{r.name}</strong>,
    },
    {
      id: "description",
      header: "Description",
      cell: (r: WashType) => (
        <span style={{ color: "#475569" }}>{r.description || "—"}</span>
      ),
    },
    {
      id: "ratesCount",
      header: "Company-wise Rates",
      cell: (r: WashType) => {
        const count = Array.isArray(r.rates) ? r.rates.length : 0;
        return (
          <span className="erp-pill erp-pill--company">
            {count} Company Rate{count === 1 ? "" : "s"} Configured
          </span>
        );
      },
    },
    {
      id: "baseRate",
      header: "Base Rate",
      align: "right" as const,
      cell: (r: WashType) => {
        const base = Number(r.baseRate ?? 0);
        return base > 0 ? (
          <span className="erp-cell-number" style={{ fontWeight: 600, color: "#0f766e" }}>
            ₹ {base.toLocaleString("en-IN")}
          </span>
        ) : (
          <span
            title="Customers without their own rate will be charged ₹0 until a base rate is set."
            style={{ color: "#b45309", fontSize: "12px", fontWeight: 600 }}
          >
            not set
          </span>
        );
      },
    },
    {
      id: "status",
      header: "Status",
      cell: (r: WashType) => (
        <ErpStatusBadge status={r.active ? "active" : "inactive"} label={r.active ? "ACTIVE" : "INACTIVE"} />
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right" as const,
      cell: (r: WashType) => (
        <ErpRowActions
          items={
            canUpdate
              ? [{ label: "Company rates", onClick: () => openRateConfig(r) }]
              : []
          }
          onEdit={canUpdate ? () => openEditService(r) : undefined}
          onPrint={() => printService(r)}
          onDelete={canDelete ? () => setPendingDelete(r) : undefined}
        />
      ),
    },
  ];

  const filteredWashTypes = useMemo(() => {
    if (!search) return washTypes;
    const q = search.toLowerCase();
    return washTypes.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        (w.description && w.description.toLowerCase().includes(q))
    );
  }, [washTypes, search]);

  /** Row menu Print: this one service, its rate and company overrides. */
  function printService(service: WashType) {
    const companyRates = Array.isArray(service.rates) ? service.rates : [];
    printRecordDocument({
      title: service.name,
      subtitle: "Wash service details",
      fields: [
        { label: "Service Name", value: service.name },
        { label: "Description", value: service.description || "-" },
        { label: "Standard Base Rate", value: `₹ ${Number(service.baseRate || 0).toLocaleString("en-IN")}` },
        { label: "Wash Duration", value: `${Number(service.durationMinutes || 30)} min` },
        { label: "Company Rates Configured", value: companyRates.length },
        { label: "Status", value: service.active ? "ACTIVE" : "INACTIVE" },
      ],
    });
  }
  const handleExportCsv = (format: "csv" | "excel" = "csv") => {
    if (filteredWashTypes.length === 0) return;
    const headers = ["Service Name", "Description", "Company Rates Configured", "Status"];
    const rows = filteredWashTypes.map((w) => [
      w.name,
      w.description || "-",
      Array.isArray(w.rates) ? w.rates.length : 0,
      w.active ? "ACTIVE" : "INACTIVE",
    ]);
    (format === "excel" ? exportToExcel : exportToCsv)(`wash_services_directory_${new Date().toISOString().slice(0, 10)}`, headers, rows);
  };

  const handleExportPdf = () => {
    if (filteredWashTypes.length === 0) return;
    const printCols: PrintColumn[] = [
      { id: "name", header: "Service Name", align: "left" },
      { id: "desc", header: "Description / Specs", align: "left" },
      { id: "rates", header: "Company Rates Configured", align: "center" },
      { id: "status", header: "Status", align: "center" },
    ];
    const printRows = filteredWashTypes.map((w) => [
      w.name,
      w.description || "-",
      Array.isArray(w.rates) ? `${w.rates.length} Companies` : "0",
      w.active ? "ACTIVE" : "INACTIVE",
    ]);
    printDataDocument({
      title: "Wash Types & Service Directory",
      subtitle: "Service Master & Company-Specific Tariff Catalog",
      metadata: {
        "Total Services": filteredWashTypes.length,
        "Search Query": search || undefined,
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [{ label: "Total Configured Services", value: filteredWashTypes.length }],
      action: "pdf",
    });
  };

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Wash Types & Company-wise Rates"
        description="Add the wash services you offer, set a base rate for each, then override that rate per company where needed."
        backHref="/"
        backLabel="Dashboard"
      />

      <ErpStatsGrid stats={stats} />

      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search service name or description..."
        onExportCsv={filteredWashTypes.length > 0 ? handleExportCsv : undefined}
        onExportPdf={filteredWashTypes.length > 0 ? handleExportPdf : undefined}
        onExportExcel={filteredWashTypes.length > 0 ? () => handleExportCsv("excel") : undefined}
        primaryAction={
          canCreate ? (
            <button type="button" className="erp-btn erp-btn--primary" onClick={openCreateService}>
              <PlusIcon size={14} /> Add Wash Service
            </button>
          ) : undefined
        }
        dateRange={tableDateRange}
        onDateRangeChange={setTableDateRange}
      />

      <div className="erp-card">
        <div className="erp-table-container">
          <DataTable
            caption="Wash Types"
            columns={columns}
            loading={loading}
            dateRange={tableDateRange}
            emptyMessage={loading ? "Loading wash types..." : "No wash services configured."}
            getRowKey={(r) => r._id}
            rows={filteredWashTypes}
          />
        </div>
      </div>

      {/* Company Rates Configuration Drawer */}
      <ErpDrawer
        isOpen={Boolean(selectedType)}
        onClose={() => setSelectedType(null)}
        title={`Configure Rates: ${selectedType?.name || ""}`}
        subtitle="Set different washing charges for each customer company as required by the business."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>
            Enter the pre-agreed washing charge (₹) for each company. During check-in, the system will automatically fetch this rate.
          </p>

          {/* Company Search Input */}
          <div className="erp-field-group" style={{ margin: 0 }}>
            <input
              type="text"
              className="erp-input"
              placeholder="Search company name or customer type..."
              value={drawerCompanySearch}
              onChange={(e) => setDrawerCompanySearch(e.target.value)}
              style={{ width: "100%", height: "38px" }}
            />
          </div>

          {/* Filter Pills */}
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setDrawerFilter("all")}
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                border: "1px solid",
                backgroundColor: drawerFilter === "all" ? "#0f766e" : "#ffffff",
                borderColor: drawerFilter === "all" ? "#0f766e" : "#cbd5e1",
                color: drawerFilter === "all" ? "#ffffff" : "#475569",
              }}
            >
              All Companies ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setDrawerFilter("configured")}
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                border: "1px solid",
                backgroundColor: drawerFilter === "configured" ? "#0f766e" : "#ffffff",
                borderColor: drawerFilter === "configured" ? "#0f766e" : "#cbd5e1",
                color: drawerFilter === "configured" ? "#ffffff" : "#475569",
              }}
            >
              Configured ({configuredCount})
            </button>
            <button
              type="button"
              onClick={() => setDrawerFilter("unset")}
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                border: "1px solid",
                backgroundColor: drawerFilter === "unset" ? "#0f766e" : "#ffffff",
                borderColor: drawerFilter === "unset" ? "#0f766e" : "#cbd5e1",
                color: drawerFilter === "unset" ? "#ffffff" : "#475569",
              }}
            >
              Not Set ({unsetCount})
            </button>
          </div>

          {/* Bulk Quick Fill Toolbar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "#f1f5f9",
              padding: "8px 12px",
              borderRadius: "6px",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "#334155" }}>Quick Set:</span>
              <input
                type="number"
                min="0"
                className="erp-input"
                style={{ width: "90px", height: "32px", padding: "4px 8px", fontSize: "12px" }}
                placeholder="₹ Base Rate"
                value={quickFillRate}
                onChange={(e) => setQuickFillRate(e.target.value)}
              />
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                style={{ padding: "4px 8px", fontSize: "11px", height: "32px" }}
                onClick={handleApplyBulkRate}
                disabled={!quickFillRate}
              >
                Apply to Unset
              </button>
            </div>

            {configuredCount > 0 && (
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                style={{ padding: "4px 8px", fontSize: "11px", height: "32px", color: "#b91c1c" }}
                onClick={handleClearAllRates}
              >
                Clear All Rates
              </button>
            )}
          </div>

          {/* Customer Rate Rows List */}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "380px", overflowY: "auto" }}>
            {filteredDrawerCustomers.length === 0 ? (
              <div style={{ padding: "24px 16px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
                No companies match your search or filter criteria.
              </div>
            ) : (
              filteredDrawerCustomers.map((c) => {
                const currentVal = rateInputs[c._id];
                return (
                  <div
                    key={c._id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "10px 12px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "6px",
                    }}
                  >
                    <div>
                      <strong style={{ color: "#0f172a", fontSize: "13.5px" }}>{c.name}</strong>
                      <div style={{ color: "#64748b", fontSize: "11.5px" }}>
                        Type: {c.customerType ? c.customerType.toUpperCase() : "COMPANY"}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ color: "#64748b", fontSize: "13px", fontWeight: 600 }}>₹</span>
                      <input
                        type="number"
                        min="0"
                        className="erp-input"
                        style={{ width: "110px", height: "36px", padding: "4px 8px" }}
                        placeholder="Rate in ₹"
                        value={currentVal !== undefined ? currentVal : ""}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setRateInputs((prev) => ({ ...prev, [c._id]: val }));
                        }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="erp-drawer-footer" style={{ marginTop: "16px" }}>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => setSelectedType(null)}
              disabled={saving}
            >
              Cancel
            </button>
            <Button
              type="button"
              onClick={() => void saveRates()}
              disabled={saving}
              className="erp-btn erp-btn--primary"
            >
              {saving ? "Saving Rates..." : "Save Company Rates"}
            </Button>
          </div>
        </div>
      </ErpDrawer>

      {/* Add / edit the wash service itself */}
      {showServiceModal && (
        <div className="modal-overlay" onClick={() => !savingService && closeServiceModal()}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wash-service-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="wash-service-title">
                {editingService ? `Edit ${editingService.name}` : "Add Wash Service"}
              </h2>
            </div>
            <form onSubmit={saveService} noValidate>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div className={`erp-field-group ${serviceErrors.name ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="ws-name">
                    Service Name <span className="erp-required-star">*</span>
                  </label>
                  <input
                    id="ws-name"
                    className={`erp-input ${serviceErrors.name ? "erp-input--error" : ""}`}
                    required
                    placeholder="e.g. Normal Wash, Detergent Wash, Uria Wash"
                    value={serviceForm.name}
                    onChange={(e) => {
                      setServiceForm({ ...serviceForm, name: e.target.value });
                      setServiceErrors((current) => ({ ...current, name: "" }));
                    }}
                  />
                  {serviceErrors.name && <span className="erp-field-error-msg">{serviceErrors.name}</span>}
                </div>

                <div className={`erp-field-group ${serviceErrors.baseRate ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="ws-desc">Description</label>
                  <input
                    id="ws-desc"
                    className={`erp-input ${serviceErrors.baseRate ? "erp-input--error" : ""}`}
                    placeholder="What this service covers"
                    value={serviceForm.description}
                    onChange={(e) => setServiceForm({ ...serviceForm, description: e.target.value })}
                  />
                </div>

                <div className="erp-field-group">
                  <label htmlFor="ws-base">Base Rate (₹)</label>
                  <input
                    id="ws-base"
                    type="number"
                    min="0"
                    className="erp-input"
                    placeholder="0"
                    value={serviceForm.baseRate}
                    onChange={(e) => {
                      setServiceForm({ ...serviceForm, baseRate: e.target.value });
                      setServiceErrors((current) => ({ ...current, baseRate: "" }));
                    }}
                  />
                  {serviceErrors.baseRate && <span className="erp-field-error-msg">{serviceErrors.baseRate}</span>}
                  <span style={{ fontSize: "11.5px", color: "#64748b" }}>
                    Charged to any customer who has no company-specific rate. Leave at 0 only if
                    every customer will have their own rate.
                  </span>
                </div>

                <div className={`erp-field-group ${serviceErrors.durationMinutes ? "erp-field-group--error" : ""}`}>
                  <label>Wash Duration</label>
                  <div className="erp-duration-selects">
                    <div>
                      <label htmlFor="ws-duration-hours">Hours</label>
                      <ErpSelect
                        id="ws-duration-hours"
                        value={String(durationHours)}
                        options={durationHourOptions}
                        searchable={false}
                        hasError={Boolean(serviceErrors.durationMinutes)}
                        onChange={(value) => updateDurationParts(Number(value), durationMinutePart)}
                      />
                    </div>
                    <div>
                      <label htmlFor="ws-duration-minutes">Minutes</label>
                      <ErpSelect
                        id="ws-duration-minutes"
                        value={String(durationMinutePart)}
                        options={DURATION_MINUTE_OPTIONS}
                        searchable={false}
                        hasError={Boolean(serviceErrors.durationMinutes)}
                        onChange={(value) => updateDurationParts(durationHours, Number(value))}
                      />
                    </div>
                  </div>
                  {serviceErrors.durationMinutes && <span className="erp-field-error-msg">{serviceErrors.durationMinutes}</span>}
                  <span style={{ fontSize: "11.5px", color: "#64748b" }}>
                    Select hours and minutes. Used to estimate when the next tanker in the queue will start.
                  </span>
                </div>

                <div className="erp-field-group">
                  <label>Status</label>
                  <ErpSelect
                    value={serviceForm.active}
                    options={[
                      { value: "active", label: "Active — available at check-in" },
                      { value: "inactive", label: "Inactive — hidden from new wash entries" },
                    ]}
                    onChange={(val) => setServiceForm({ ...serviceForm, active: val })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={savingService}
                  onClick={closeServiceModal}
                >
                  Cancel
                </button>
                <Button type="submit" className="erp-btn erp-btn--primary" disabled={savingService}>
                  {savingService ? "Saving..." : editingService ? "Save Changes" : "Add Service"}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {pendingDelete && (
        <div className="modal-overlay" onClick={() => !isDeleting && setPendingDelete(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-wash-type-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="delete-wash-type-title">Delete {pendingDelete.name}?</h2>
            </div>
            <div className="modal-body">
              <p style={{ marginTop: 0 }}>
                This removes the service and every company rate configured under it. A service that
                is already used by wash entries cannot be deleted — mark it <strong>Inactive</strong>{" "}
                instead so past entries keep their history.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isDeleting}
                onClick={() => setPendingDelete(null)}
              >
                Keep service
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={isDeleting}
                onClick={() => void deleteService()}
              >
                {isDeleting ? "Deleting..." : "Delete service"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
