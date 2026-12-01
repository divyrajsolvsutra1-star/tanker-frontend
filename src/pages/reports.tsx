import { useEffect, useMemo, useState, useCallback } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpLoader from "@/components/common/ErpLoader";
import ErpDatePicker from "@/components/common/ErpDatePicker";
import ErpSelect from "@/components/common/ErpSelect";
import { DownloadIcon, PdfIcon, PrintIcon, RefreshIcon } from "@/components/common/Icons";
import { apiRequest } from "@/lib/api";
import { exportToCsv, printDataDocument, PrintColumn } from "@/lib/export-utils";

type ReportCategory = "operations" | "customers" | "books" | "accounting";

interface ReportDef {
  value: string;
  label: string;
  category: ReportCategory;
  description: string;
}

const REPORT_DEFINITIONS: ReportDef[] = [
  // Operations
  {
    value: "reports/wash",
    label: "Wash Operations Log (All Washes)",
    category: "operations",
    description: "Chronological tanker wash slip log with vehicle numbers, customer accounts, service types and charges.",
  },
  {
    value: "reports/wash-type-wise",
    label: "Wash Type Volume & Revenue",
    category: "operations",
    description: "Volume breakdown and revenue analysis across Normal, Detergent, and Uria wash types.",
  },
  {
    value: "reports/vehicle-history",
    label: "Vehicle Wash Frequency & History",
    category: "operations",
    description: "Individual tanker registration wash history, frequency intervals, and service records.",
  },
  {
    value: "reports/employee-work",
    label: "Washer Staff Performance & Workload",
    category: "operations",
    description: "Vehicles washed and productivity breakdown for each washing employee.",
  },

  // Customers & Sales
  {
    value: "reports/customer-wise",
    label: "Customer Turnover & Outstanding Due",
    category: "customers",
    description: "Company-wise wash volume, billed revenue, collections received, and current ledger dues.",
  },
  {
    value: "reports/overdue",
    label: "Overdue Credit Aging Report",
    category: "customers",
    description: "Credit wash balances exceeding customer payment terms and credit periods.",
  },
  {
    value: "reports/collections",
    label: "Counter Collections & Receipts",
    category: "customers",
    description: "Cash, UPI, and bank counter receipts collected for tanker wash services.",
  },

  // Books & Registers
  {
    value: "reports/cash-book",
    label: "Cash Book Register",
    category: "books",
    description: "Comprehensive physical cash drawer opening, inflows, payments, and day-end cash on hand.",
  },
  {
    value: "reports/bank-book",
    label: "Bank Book Register",
    category: "books",
    description: "Combined bank account movements, NEFT receipts, supplier payments, and clearing balances.",
  },
  {
    value: "reports/expenses",
    label: "Operating Expense Register",
    category: "books",
    description: "Itemized breakdown of electricity, diesel, machinery repair, water, and site maintenance expenses.",
  },
  {
    value: "reports/salary",
    label: "Salary & Employee Advance Register",
    category: "books",
    description: "Monthly staff salary payouts, wage advances, and clearing records.",
  },
  {
    value: "reports/voucher-register",
    label: "Voucher Audit Register",
    category: "books",
    description: "Chronological listing of all balanced double-entry vouchers (RCV, PAY, CON, JV, EXP).",
  },
  {
    value: "reports/day-book",
    label: "Day Book Register",
    category: "books",
    description: "Complete daily transaction journal across wash entries, cash, bank, and expense postings.",
  },

  // Financial Statements
  {
    value: "reports/trial-balance",
    label: "Trial Balance",
    category: "accounting",
    description: "General ledger classification summary verifying mathematical debit/credit equilibrium.",
  },
  {
    value: "reports/profit-loss",
    label: "Profit & Loss Statement",
    category: "accounting",
    description: "Operational wash revenue vs direct operating expenses yielding net operating profitability.",
  },
  {
    value: "reports/balance-sheet",
    label: "Balance Sheet Statement",
    category: "accounting",
    description: "Enterprise assets (cash, bank, receivables), liabilities (advance, payables), and owner equity.",
  },
  {
    value: "reports/cash-flow",
    label: "Cash Flow Statement",
    category: "accounting",
    description: "Statement of cash inflows and outflows across operating, investing, and financing activities.",
  },
];

export default function ReportsPage() {
  const [activeCategory, setActiveCategory] = useState<ReportCategory>("operations");
  const [selectedReport, setSelectedReport] = useState("reports/wash");
  const [activePreset, setActivePreset] = useState<string>("all"); // Default: ALL records
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reportSearch, setReportSearch] = useState("");
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);

  // Quick Preset Handlers (Defaults to "All Time")
  const applyPreset = useCallback((preset: string) => {
    setActivePreset(preset);
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    if (preset === "all") {
      setFrom("");
      setTo("");
    } else if (preset === "today") {
      setFrom(todayStr);
      setTo(todayStr);
    } else if (preset === "yesterday") {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const yStr = y.toISOString().slice(0, 10);
      setFrom(yStr);
      setTo(yStr);
    } else if (preset === "week") {
      const w = new Date();
      w.setDate(w.getDate() - 7);
      setFrom(w.toISOString().slice(0, 10));
      setTo(todayStr);
    } else if (preset === "month") {
      const m = new Date(now.getFullYear(), now.getMonth(), 1);
      setFrom(m.toISOString().slice(0, 10));
      setTo(todayStr);
    } else if (preset === "last30") {
      const l30 = new Date();
      l30.setDate(l30.getDate() - 30);
      setFrom(l30.toISOString().slice(0, 10));
      setTo(todayStr);
    }
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setReportSearch("");
    try {
      const q = new URLSearchParams();
      if (from) q.set("from", from);
      if (to) q.set("to", to);
      const res = await apiRequest<Record<string, unknown>>(
        `${selectedReport}${q.size ? "?" + q.toString() : ""}`
      );
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedReport, from, to]);

  useEffect(() => {
    void Promise.resolve().then(loadReport);
  }, [loadReport]);

  const currentDef = useMemo(() => {
    return REPORT_DEFINITIONS.find((r) => r.value === selectedReport) || REPORT_DEFINITIONS[0];
  }, [selectedReport]);

  // Options for current category
  const filteredReportOptions = useMemo(() => {
    return REPORT_DEFINITIONS.filter((r) => r.category === activeCategory).map((r) => ({
      value: r.value,
      label: r.label,
    }));
  }, [activeCategory]);

  function handleCategoryChange(cat: ReportCategory) {
    setActiveCategory(cat);
    const firstInCat = REPORT_DEFINITIONS.find((r) => r.category === cat);
    if (firstInCat) {
      setSelectedReport(firstInCat.value);
    }
  }

  // Prepares standardized exportable columns and rows
  function prepareReportExport() {
    if (!data) return null;
    const title = String(data.report || currentDef.label);
    const periodLabel = !from && !to ? "All Time (All Records)" : `${from || "Start"} to ${to || "Today"}`;
    const subtitle = `${title} · Period: ${periodLabel}`;
    let columns: PrintColumn[] = [];
    let rows: (string | number)[][] = [];
    let summaryRows: { label: string; value: string | number }[] = [];

    if (Array.isArray(data.items)) {
      columns = [
        { id: "slip", header: "Slip / No", align: "left" },
        { id: "date", header: "Date", align: "left" },
        { id: "customer", header: "Customer / Company", align: "left" },
        { id: "vehicle", header: "Vehicle", align: "left" },
        { id: "service", header: "Service Type", align: "left" },
        { id: "payment", header: "Payment Mode", align: "center" },
        { id: "amount", header: "Amount (₹)", align: "right" },
      ];
      rows = (data.items as Record<string, unknown>[]).map((item) => {
        const c = item.customerId as { name?: string } | undefined;
        const v = item.vehicleId as { vehicleNumber?: string } | undefined;
        const w = item.washTypeId as { name?: string } | undefined;
        const dateStr = item.date || item.createdAt || item.entryDate;
        return [
          `#${String(item.entryNumber || item.voucherNumber || item.code || "")}`,
          dateStr ? new Date(String(dateStr)).toLocaleDateString("en-IN") : "-",
          c?.name || String(item.customerName || item.particulars || item.description || "-"),
          v?.vehicleNumber || String(item.vehicleNumber || "-"),
          w?.name || String(item.washType || item.category || "-"),
          String(item.paymentType || item.paymentMethod || item.type || "CASH").toUpperCase(),
          `₹ ${Number(item.savedRate || item.amount || 0).toLocaleString("en-IN")}`,
        ];
      });
      const totals = data.totals as { amount?: number; count?: number } | undefined;
      if (totals) {
        summaryRows = [
          { label: "Total Entries", value: totals.count ?? rows.length },
          { label: "Total Revenue / Amount", value: `₹ ${Number(totals.amount || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if (Array.isArray(data.lines)) {
      columns = [
        { id: "code", header: "Code", align: "left" },
        { id: "name", header: "Account / Particulars", align: "left" },
        { id: "type", header: "Type", align: "center" },
        { id: "debit", header: "Debit (₹)", align: "right" },
        { id: "credit", header: "Credit (₹)", align: "right" },
      ];
      rows = (data.lines as Record<string, unknown>[]).map((l) => [
        String(l.code || l.voucherNumber || "-"),
        String(l.name || l.narration || l.accountName || "-"),
        String(l.type || "-").toUpperCase(),
        Number(l.debit) > 0 ? `₹ ${Number(l.debit).toLocaleString("en-IN")}` : "-",
        Number(l.credit) > 0 ? `₹ ${Number(l.credit).toLocaleString("en-IN")}` : "-",
      ]);
      if (typeof data.totalDebit === "number" || typeof data.totalCredit === "number") {
        summaryRows = [
          { label: "Total Debit", value: `₹ ${Number(data.totalDebit || 0).toLocaleString("en-IN")}` },
          { label: "Total Credit", value: `₹ ${Number(data.totalCredit || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if (Array.isArray(data.byWashType)) {
      columns = [
        { id: "washType", header: "Wash Service", align: "left" },
        { id: "count", header: "Vehicles Washed", align: "right" },
        { id: "immediate", header: "Immediate Payment", align: "right" },
        { id: "credit", header: "Credit Washes", align: "right" },
        { id: "totalAmount", header: "Total Revenue (₹)", align: "right" },
      ];
      rows = (data.byWashType as Record<string, unknown>[]).map((row) => [
        String(row.washType),
        Number(row.count),
        Number(row.immediate),
        Number(row.credit),
        `₹ ${Number(row.totalAmount).toLocaleString("en-IN")}`,
      ]);
      const totalRev = (data.byWashType as Record<string, unknown>[]).reduce(
        (sum, r) => sum + Number(r.totalAmount || 0),
        0
      );
      summaryRows = [
        { label: "Total Services", value: rows.length },
        { label: "Net Revenue", value: `₹ ${totalRev.toLocaleString("en-IN")}` },
      ];
    } else if (Array.isArray(data.byCustomer)) {
      columns = [
        { id: "customer", header: "Customer / Company", align: "left" },
        { id: "count", header: "Total Washes", align: "right" },
        { id: "turnover", header: "Total Turnover (₹)", align: "right" },
        { id: "paid", header: "Paid / Received (₹)", align: "right" },
        { id: "outstanding", header: "Outstanding Due (₹)", align: "right" },
      ];
      rows = (data.byCustomer as Record<string, unknown>[]).map((row) => [
        String(row.customerName || row.name || "-"),
        Number(row.count || 0),
        `₹ ${Number(row.turnover || row.amount || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(row.paid || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(row.outstanding || 0).toLocaleString("en-IN")}`,
      ]);
    }

    return { title, subtitle, columns, rows, summaryRows };
  }

  function exportCSV() {
    const prepared = prepareReportExport();
    if (!prepared || prepared.columns.length === 0) return;
    const filename = `${selectedReport.replace(/\//g, "_")}_${new Date().toISOString().slice(0, 10)}`;
    exportToCsv(filename, prepared.columns.map((c) => c.header), prepared.rows);
  }

  function exportPDF() {
    const prepared = prepareReportExport();
    if (!prepared) return;
    printDataDocument({
      title: prepared.title,
      subtitle: prepared.subtitle,
      metadata: {
        "Report Name": currentDef.label,
        "Period": !from && !to ? "All Time (All Records)" : `${from || "Start"} to ${to || "Today"}`,
      },
      columns: prepared.columns,
      rows: prepared.rows,
      summaryRows: prepared.summaryRows,
      action: "pdf",
    });
  }

  function printReport() {
    const prepared = prepareReportExport();
    if (!prepared) return;
    printDataDocument({
      title: prepared.title,
      subtitle: prepared.subtitle,
      metadata: {
        "Report Name": currentDef.label,
        "Period": !from && !to ? "All Time (All Records)" : `${from || "Start"} to ${to || "Today"}`,
      },
      columns: prepared.columns,
      rows: prepared.rows,
      summaryRows: prepared.summaryRows,
      action: "print",
    });
  }

  // Filtered in-table items based on reportSearch
  const displayItems = useMemo(() => {
    if (!data) return [];
    const rawList = Array.isArray(data.items)
      ? (data.items as Record<string, unknown>[])
      : Array.isArray(data.lines)
      ? (data.lines as Record<string, unknown>[])
      : Array.isArray(data.byWashType)
      ? (data.byWashType as Record<string, unknown>[])
      : Array.isArray(data.byCustomer)
      ? (data.byCustomer as Record<string, unknown>[])
      : [];

    if (!reportSearch.trim()) return rawList;
    const q = reportSearch.toLowerCase().trim();

    return rawList.filter((item) => {
      return Object.values(item).some((val) => {
        if (val === null || val === undefined) return false;
        if (typeof val === "object") {
          return Object.values(val as Record<string, unknown>).some((nested) =>
            String(nested).toLowerCase().includes(q)
          );
        }
        return String(val).toLowerCase().includes(q);
      });
    });
  }, [data, reportSearch]);

  const stats = [
    { label: "REPORT CATEGORY", value: activeCategory.toUpperCase(), color: "teal" as const },
    {
      label: "DATE RANGE FILTER",
      value: !from && !to ? "ALL TIME (DEFAULT)" : activePreset !== "custom" ? activePreset.toUpperCase() : "CUSTOM DATES",
      color: "active" as const,
    },
    {
      label: "REPORT RECORDS",
      value: displayItems.length,
      color: displayItems.length > 0 ? ("teal" as const) : ("default" as const),
    },
    { label: "AVAILABLE REPORTS", value: REPORT_DEFINITIONS.length, color: "default" as const },
  ];

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Enterprise Reports & Business Intelligence"
        description="Daily operational logs, vehicle histories, financial day books, and standard accounting statements."
        actions={
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => void loadReport()}
              disabled={loading}
              title="Refresh Current Report"
            >
              <RefreshIcon size={14} /> Refresh
            </button>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={exportCSV}
              disabled={!data || loading || displayItems.length === 0}
              title="Download Excel / CSV"
            >
              <DownloadIcon size={14} /> CSV
            </button>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={exportPDF}
              disabled={!data || loading || displayItems.length === 0}
              title="Download PDF"
            >
              <PdfIcon size={14} /> PDF
            </button>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={printReport}
              disabled={!data || loading || displayItems.length === 0}
              title="Print Clean Statement"
            >
              <PrintIcon size={14} /> Print
            </button>
          </div>
        }
      />

      <ErpStatsGrid stats={stats} />

      {/* Category Navigation Pills */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px", borderBottom: "2px solid #e2e8f0", paddingBottom: "10px" }}>
        {[
          { key: "operations", label: "Operations & Wash Logs" },
          { key: "customers", label: "Customers & Collections" },
          { key: "books", label: "Books & Registers" },
          { key: "accounting", label: "Financial Statements" },
        ].map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => handleCategoryChange(cat.key as ReportCategory)}
            style={{
              padding: "7px 16px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
              border: "1.5px solid",
              backgroundColor: activeCategory === cat.key ? "#0f766e" : "#ffffff",
              borderColor: activeCategory === cat.key ? "#0f766e" : "#cbd5e1",
              color: activeCategory === cat.key ? "#ffffff" : "#475569",
              transition: "all 0.15s ease",
            }}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Filter & Selection Card */}
      <div className="erp-card" style={{ padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0, color: "#0f172a" }}>
              {currentDef.label}
            </h3>
            <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "#64748b" }}>
              {currentDef.description}
            </p>
          </div>

          {/* Quick Date Presets */}
          <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#64748b", marginRight: "4px" }}>Period:</span>
            {[
              { id: "all", label: "All Time (Default)" },
              { id: "today", label: "Today" },
              { id: "yesterday", label: "Yesterday" },
              { id: "week", label: "This Week" },
              { id: "month", label: "This Month" },
              { id: "last30", label: "Last 30 Days" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                style={{
                  padding: "4px 10px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  border: "1px solid",
                  backgroundColor: activePreset === p.id ? "#0f766e" : "#ffffff",
                  borderColor: activePreset === p.id ? "#0f766e" : "#cbd5e1",
                  color: activePreset === p.id ? "#ffffff" : "#475569",
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px", alignItems: "flex-end", marginTop: "12px" }}>
          <div className="erp-field-group">
            <label>Specific Report*</label>
            <ErpSelect
              value={selectedReport}
              options={filteredReportOptions}
              onChange={(val) => setSelectedReport(val)}
            />
          </div>

          <div className="erp-field-group">
            <label>From Date</label>
            <ErpDatePicker
              type="date"
              value={from}
              onChange={(val) => {
                setFrom(val);
                setActivePreset("custom");
              }}
            />
          </div>

          <div className="erp-field-group">
            <label>To Date</label>
            <ErpDatePicker
              type="date"
              value={to}
              onChange={(val) => {
                setTo(val);
                setActivePreset("custom");
              }}
            />
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="erp-btn erp-btn--primary"
              style={{ flex: 1, height: "38px" }}
              onClick={() => void loadReport()}
              disabled={loading}
            >
              {loading ? "Generating..." : "Generate Report"}
            </button>
          </div>
        </div>
      </div>

      {/* Report Data Display Card */}
      <div className="erp-card" style={{ marginTop: "20px" }}>
        {loading ? (
          <ErpLoader message="Compiling and generating enterprise report statement..." />
        ) : !data ? (
          <div style={{ padding: "40px 20px", textAlign: "center", color: "#64748b" }}>
            No records found for the selected period. Try selecting &quot;All Time&quot; to see all historical entries.
          </div>
        ) : (
          <div>
            <ErpToolbar
              title={currentDef.label}
              count={displayItems.length}
              search={reportSearch}
              onSearchChange={setReportSearch}
              searchPlaceholder="Search in report (vehicle #, slip, customer, description)..."
              onExportCsv={displayItems.length > 0 ? exportCSV : undefined}
              onExportPdf={displayItems.length > 0 ? exportPDF : undefined}
              onPrint={displayItems.length > 0 ? printReport : undefined}
            />

            {/* Wash Items / Log Display */}
            {Array.isArray(data.items) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">SLIP NO</th>
                      <th className="data-table__cell">DATE</th>
                      <th className="data-table__cell">CUSTOMER / COMPANY</th>
                      <th className="data-table__cell">VEHICLE</th>
                      <th className="data-table__cell">SERVICE</th>
                      <th className="data-table__cell data-table__cell--center">PAYMENT</th>
                      <th className="data-table__cell data-table__cell--right">AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: "32px", textAlign: "center", color: "#64748b" }}>
                          No records match your search filter.
                        </td>
                      </tr>
                    ) : (
                      (displayItems as Record<string, unknown>[]).map((item, i) => {
                        const c = item.customerId as { name?: string } | undefined;
                        const v = item.vehicleId as { vehicleNumber?: string } | undefined;
                        const w = item.washTypeId as { name?: string } | undefined;
                        const dateVal = item.date || item.createdAt || item.entryDate;

                        return (
                          <tr key={i}>
                            <td className="data-table__cell">
                              <strong style={{ color: "#0f766e" }}>
                                #{String(item.entryNumber || item.voucherNumber || i + 1)}
                              </strong>
                            </td>
                            <td className="data-table__cell">
                              {dateVal ? new Date(String(dateVal)).toLocaleDateString("en-IN") : "-"}
                            </td>
                            <td className="data-table__cell">
                              <strong style={{ color: "#0f172a" }}>
                                {c?.name || String(item.customerName || item.particulars || item.description || "-")}
                              </strong>
                            </td>
                            <td className="data-table__cell">
                              <span className="erp-pill erp-pill--vehicle">
                                {v?.vehicleNumber || String(item.vehicleNumber || "-")}
                              </span>
                            </td>
                            <td className="data-table__cell">
                              {w?.name || String(item.washType || item.category || "-")}
                            </td>
                            <td className="data-table__cell data-table__cell--center">
                              <span className="erp-pill erp-pill--company">
                                {String(item.paymentType || item.paymentMethod || item.type || "CASH").toUpperCase()}
                              </span>
                            </td>
                            <td className="data-table__cell data-table__cell--right">
                              <span className="erp-cell-number" style={{ fontWeight: 700, color: "#0f766e" }}>
                                ₹ {Number(item.savedRate || item.amount || 0).toLocaleString("en-IN")}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {Boolean(data.totals && typeof (data.totals as { amount?: number }).amount === "number") && (
                    <tfoot>
                      <tr style={{ background: "#f1f5f9", fontWeight: "bold" }}>
                        <td colSpan={6} style={{ padding: "12px 14px" }}>
                          TOTAL ({(data.totals as { count?: number }).count ?? displayItems.length} records)
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: "#0f766e", fontSize: "14px" }}>
                          ₹ {Number((data.totals as { amount?: number }).amount).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* Trial Balance / Lines Display */}
            {Array.isArray(data.lines) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">ACCOUNT CODE</th>
                      <th className="data-table__cell">ACCOUNT NAME / DESCRIPTION</th>
                      <th className="data-table__cell data-table__cell--center">TYPE</th>
                      <th className="data-table__cell data-table__cell--right">DEBIT (₹)</th>
                      <th className="data-table__cell data-table__cell--right">CREDIT (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayItems.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: "32px", textAlign: "center", color: "#64748b" }}>
                          No accounts match your search filter.
                        </td>
                      </tr>
                    ) : (
                      (displayItems as Record<string, unknown>[]).map((l, i) => (
                        <tr key={i}>
                          <td className="data-table__cell">
                            <span className="erp-pill erp-pill--company" style={{ fontFamily: "monospace", fontWeight: 700 }}>
                              {String(l.code || l.voucherNumber || "-")}
                            </span>
                          </td>
                          <td className="data-table__cell" style={{ fontWeight: 600, color: "#0f172a" }}>
                            {String(l.name || l.narration || l.accountName || "-")}
                          </td>
                          <td className="data-table__cell data-table__cell--center">
                            <span className="erp-pill erp-pill--vehicle" style={{ textTransform: "uppercase" }}>
                              {String(l.type || "-")}
                            </span>
                          </td>
                          <td className="data-table__cell data-table__cell--right">
                            {Number(l.debit) > 0 ? (
                              <span style={{ color: "#b91c1c", fontWeight: 600 }}>
                                ₹ {Number(l.debit).toLocaleString("en-IN")}
                              </span>
                            ) : (
                              <span style={{ color: "#64748b" }}>—</span>
                            )}
                          </td>
                          <td className="data-table__cell data-table__cell--right">
                            {Number(l.credit) > 0 ? (
                              <span style={{ color: "#0f766e", fontWeight: 600 }}>
                                ₹ {Number(l.credit).toLocaleString("en-IN")}
                              </span>
                            ) : (
                              <span style={{ color: "#64748b" }}>—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {typeof data.totalDebit === "number" && (
                    <tfoot>
                      <tr style={{ background: "#f1f5f9", fontWeight: "bold" }}>
                        <td colSpan={3} style={{ padding: "12px 14px" }}>
                          TOTAL EQUILIBRIUM
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: "#b91c1c", fontSize: "14px" }}>
                          ₹ {Number(data.totalDebit).toLocaleString("en-IN")}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: "#0f766e", fontSize: "14px" }}>
                          ₹ {Number(data.totalCredit).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* Wash Type Breakdown Display */}
            {Array.isArray(data.byWashType) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">WASH SERVICE</th>
                      <th className="data-table__cell data-table__cell--right">VEHICLES WASHED</th>
                      <th className="data-table__cell data-table__cell--right">IMMEDIATE PAYMENT</th>
                      <th className="data-table__cell data-table__cell--right">CREDIT WASHES</th>
                      <th className="data-table__cell data-table__cell--right">TOTAL REVENUE (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(displayItems as Record<string, unknown>[]).map((row, i) => (
                      <tr key={i}>
                        <td className="data-table__cell">
                          <strong style={{ color: "#0f172a" }}>{String(row.washType)}</strong>
                        </td>
                        <td className="data-table__cell data-table__cell--right">{Number(row.count)}</td>
                        <td className="data-table__cell data-table__cell--right">{Number(row.immediate)}</td>
                        <td className="data-table__cell data-table__cell--right">{Number(row.credit)}</td>
                        <td className="data-table__cell data-table__cell--right">
                          <span className="erp-cell-number" style={{ fontWeight: 700, color: "#0f766e" }}>
                            ₹ {Number(row.totalAmount).toLocaleString("en-IN")}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Customer Wise Breakdown Display */}
            {Array.isArray(data.byCustomer) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">CUSTOMER / COMPANY</th>
                      <th className="data-table__cell data-table__cell--right">WASH COUNT</th>
                      <th className="data-table__cell data-table__cell--right">TOTAL TURNOVER</th>
                      <th className="data-table__cell data-table__cell--right">COLLECTIONS</th>
                      <th className="data-table__cell data-table__cell--right">OUTSTANDING DUE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(displayItems as Record<string, unknown>[]).map((row, i) => (
                      <tr key={i}>
                        <td className="data-table__cell">
                          <strong style={{ color: "#0f172a" }}>{String(row.customerName || row.name)}</strong>
                        </td>
                        <td className="data-table__cell data-table__cell--right">{Number(row.count || 0)}</td>
                        <td className="data-table__cell data-table__cell--right">
                          ₹ {Number(row.turnover || row.amount || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#059669" }}>
                          ₹ {Number(row.paid || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="data-table__cell data-table__cell--right">
                          <span
                            className="erp-cell-number"
                            style={{
                              color: Number(row.outstanding || 0) > 0 ? "#b91c1c" : "#0f766e",
                              fontWeight: 700,
                            }}
                          >
                            ₹ {Number(row.outstanding || 0).toLocaleString("en-IN")}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
