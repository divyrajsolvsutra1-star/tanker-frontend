import { useCallback, useEffect, useMemo, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpSelect from "@/components/common/ErpSelect";
import DataTable from "@/components/common/DataTable";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import ErpRowActions from "@/components/common/ErpRowActions";
import { XIcon } from "@/components/common/Icons";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import {
  exportToCsv,
  exportToExcel,
  printDataDocument,
  printRecordDocument,
  PrintColumn,
} from "@/lib/export-utils";
import { toast } from "react-toastify";

type Entry = Record<string, unknown>;

/** Reads a field off a populated ref (customerId, vehicleId, washTypeId). */
function refField(value: unknown, key: string): string {
  if (value && typeof value === "object") {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === "string") return v;
  }
  return "";
}

const money = (value: number) => `₹ ${Number(value || 0).toLocaleString("en-IN")}`;
const todayStr = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local
const formatDateRange = (from: string, to: string) => {
  const format = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-IN");
  if (!from && !to) return "All dates";
  if (from && from === to) return format(from);
  return `${from ? format(from) : "Beginning"} to ${to ? format(to) : "Today"}`;
};

/** The fields shown in the view dialog and on the printed slip. */
function entryDetailFields(row: Entry) {
  const area = row.washAreaId as { name?: string; code?: string } | undefined;
  const areaName = area?.name
    ? area.code
      ? `${area.name} (${area.code})`
      : area.name
    : "Common queue";
  return [
    { label: "Entry No", value: `#${String(row.entryNumber || "-")}` },
    {
      label: "Date / Time",
      value: row.entryDate ? new Date(String(row.entryDate)).toLocaleString("en-IN") : "-",
    },
    { label: "Customer", value: refField(row.customerId, "name") || "-" },
    { label: "Vehicle No", value: refField(row.vehicleId, "vehicleNumber") || "-" },
    { label: "Driver", value: String(row.driverName || "-") },
    { label: "Wash Service", value: refField(row.washTypeId, "name") || "-" },
    { label: "Wash Area", value: areaName },
    { label: "Token No", value: row.areaTokenNumber ? `#${String(row.areaTokenNumber)}` : "-" },
    {
      label: "Payment",
      value: String(row.paymentType) === "credit"
        ? "Credit / Ledger"
        : `Immediate (${String(row.paymentMethod || "-")})`,
    },
    { label: "Amount", value: money(Number(row.savedRate || 0)) },
    { label: "Status", value: String(row.status || "booked").toUpperCase() },
  ];
}
export default function DailySalesPage() {
  const { canSeePrices } = useAuth();
  const [tableDateRange, setTableDateRange] = useState(() => {
    const today = todayStr();
    return { from: today, to: today };
  });
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [viewEntry, setViewEntry] = useState<Entry | null>(null);
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [paymentFilterDraft, setPaymentFilterDraft] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (tableDateRange.from) params.set("from", tableDateRange.from);
      if (tableDateRange.to) params.set("to", tableDateRange.to);
      params.set("limit", "100");
      const res = await apiRequest<{ items: Entry[] }>(
        `wash-entries?${params.toString()}`,
      );
      setEntries(res.items || []);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load the day's sales.");
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [tableDateRange.from, tableDateRange.to]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the register in sync when washes are created or updated elsewhere.
  useAutoRefresh(load);

  const filteredEntries = useMemo(() => {
    const q = search.toLowerCase().trim();
    return entries.filter((item) => {
      if (paymentFilter !== "all" && String(item.paymentType || "immediate") !== paymentFilter) {
        return false;
      }
      if (!q) return true;
      const vehicle = refField(item.vehicleId, "vehicleNumber").toLowerCase();
      const customer = refField(item.customerId, "name").toLowerCase();
      const washType = refField(item.washTypeId, "name").toLowerCase();
      const entryNumber = String(item.entryNumber || "").toLowerCase();
      return (
        vehicle.includes(q) || customer.includes(q) || washType.includes(q) || entryNumber.includes(q)
      );
    });
  }, [entries, search, paymentFilter]);

  // Cancelled washes are reversed, so they do not count toward the day's sales.
  const liveEntries = useMemo(
    () => entries.filter((e) => String(e.status) !== "cancelled"),
    [entries],
  );

  const totalSales = useMemo(
    () => liveEntries.reduce((sum, e) => sum + Number(e.savedRate || 0), 0),
    [liveEntries],
  );

  const collectedAmount = useMemo(
    () =>
      liveEntries
        .filter((e) => String(e.paymentType) === "immediate")
        .reduce((sum, e) => sum + Number(e.savedRate || 0), 0),
    [liveEntries],
  );

  const creditAmount = totalSales - collectedAmount;
  const cancelledCount = entries.filter((entry) => String(entry.status) === "cancelled").length;
  const periodLabel =
    !tableDateRange.from && !tableDateRange.to
      ? "ALL DATES"
      : tableDateRange.from === tableDateRange.to
        ? "SELECTED DAY"
        : "IN RANGE";

  const stats = [
    { label: `WASHES ${periodLabel}`, value: liveEntries.length },
    { label: "CANCELLED", value: cancelledCount, color: "danger" as const },
    // Money tiles are hidden from no-price roles (e.g. washers).
    ...(canSeePrices
      ? [
          { label: "SALES VALUE", value: money(totalSales), color: "teal" as const },
          { label: "COLLECTED (CASH/UPI/BANK)", value: money(collectedAmount), color: "active" as const },
          { label: "ON CREDIT", value: money(creditAmount), color: "inactive" as const },
        ]
      : []),
  ];

  /** Row menu Print: this wash slip rather than the whole register. */
  function printEntrySlip(row: Entry) {
    printRecordDocument({
      title: `Wash slip #${String(row.entryNumber || "-")}`,
      subtitle: "Tanker wash entry details",
      fields: entryDetailFields(row),
    });
  }
  const columns = [
    {
      id: "entry",
      header: "Entry / Time",
      cell: (row: Entry) => (
        <div>
          <strong style={{ color: "#0f172a", display: "block" }}>#{String(row.entryNumber || "-")}</strong>
          <span style={{ fontSize: "11px", color: "#64748b" }}>
            {row.entryDate
              ? new Date(String(row.entryDate)).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "-"}
          </span>
        </div>
      ),
    },
    {
      id: "vehicle",
      header: "Vehicle No",
      cell: (row: Entry) => (
        <span className="erp-cell-number">{refField(row.vehicleId, "vehicleNumber") || "-"}</span>
      ),
    },
    {
      id: "customer",
      header: "Customer",
      cell: (row: Entry) => refField(row.customerId, "name") || "-",
    },
    {
      id: "washType",
      header: "Wash Type",
      cell: (row: Entry) => refField(row.washTypeId, "name") || "-",
    },
    {
      id: "payment",
      header: "Payment",
      cell: (row: Entry) => {
        const isCredit = String(row.paymentType) === "credit";
        return (
          <span className={`erp-pill ${isCredit ? "erp-pill--individual" : "erp-pill--company"}`}>
            {isCredit ? "Credit" : `Immediate (${String(row.paymentMethod || "—")})`}
          </span>
        );
      },
    },
    {
      id: "amount",
      header: "Amount",
      align: "right" as const,
      cell: (row: Entry) => (
        <span className="erp-cell-number" style={{ fontWeight: 600, color: "#0f766e" }}>
          {money(Number(row.savedRate || 0))}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      align: "center" as const,
      cell: (row: Entry) => {
        const st = String(row.status || "booked");
        return <ErpStatusBadge status={st} label={st.toUpperCase()} />;
      },
    },
    {
      id: "actions",
      header: "Actions",
      align: "right" as const,
      cell: (row: Entry) => (
        <ErpRowActions
          items={[{ label: "View details", onClick: () => setViewEntry(row) }]}
          onPrint={() => printEntrySlip(row)}
        />
      ),
    },
  ];

  function buildRows() {
    return filteredEntries.map((row) => [
      `#${String(row.entryNumber || "-")}`,
      refField(row.vehicleId, "vehicleNumber") || "-",
      refField(row.customerId, "name") || "-",
      refField(row.washTypeId, "name") || "-",
      String(row.paymentType) === "credit" ? "Credit" : `Immediate (${String(row.paymentMethod || "-")})`,
      money(Number(row.savedRate || 0)),
      String(row.status || "booked").toUpperCase(),
    ]);
  }

  const printColumns: PrintColumn[] = [
    { id: "entry", header: "Entry No", align: "left" },
    { id: "vehicle", header: "Vehicle No", align: "left" },
    { id: "customer", header: "Customer", align: "left" },
    { id: "washType", header: "Wash Type", align: "left" },
    { id: "payment", header: "Payment", align: "left" },
    { id: "amount", header: "Amount (₹)", align: "right" },
    { id: "status", header: "Status", align: "center" },
  ];

  function handleExportCsv(format: "csv" | "excel" = "csv") {
    if (!filteredEntries.length) return;
    (format === "excel" ? exportToExcel : exportToCsv)(
      `daily_sales_${tableDateRange.from || "all"}_${tableDateRange.to || "dates"}`,
      printColumns.map((c) => c.header),
      buildRows(),
    );
  }

  function exportDocument(action: "pdf" | "print") {
    if (!filteredEntries.length) return;
    printDataDocument({
      title: "Daily Sales & Wash Register",
      subtitle: `Wash operations for ${formatDateRange(tableDateRange.from, tableDateRange.to)}`,
      metadata: {
        "Date from": tableDateRange.from || undefined,
        "Date to": tableDateRange.to || undefined,
        "Search Query": search || undefined,
      },
      columns: printColumns,
      rows: buildRows(),
      summaryRows: [
        { label: "Washes", value: liveEntries.length },
        { label: "Sales Value", value: money(totalSales) },
        { label: "Collected", value: money(collectedAmount) },
        { label: "On Credit", value: money(creditAmount) },
      ],
      action,
    });
  }

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Daily Sales & Wash Register"
        description="Wash activity, collections, and credit totals for the selected date range."
        backHref="/"
        backLabel="Dashboard"
      />

      <ErpStatsGrid stats={stats} />

      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search entry, vehicle, customer, or wash type..."
        onExportCsv={filteredEntries.length > 0 ? handleExportCsv : undefined}
        onExportPdf={filteredEntries.length > 0 ? () => exportDocument("pdf") : undefined}
        onExportExcel={filteredEntries.length > 0 ? () => handleExportCsv("excel") : undefined}
        activeFilterCount={paymentFilter === "all" ? 0 : 1}
        onFilterOpen={() => setPaymentFilterDraft(paymentFilter)}
        onClearFilters={() => setPaymentFilterDraft("all")}
        onApplyFilters={() => setPaymentFilter(paymentFilterDraft)}
        extraFilters={
          <div className="erp-toolbar-filter-control">
            <label htmlFor="sales-payment-filter">Payment type</label>
            <ErpSelect
              id="sales-payment-filter"
              value={paymentFilterDraft}
              onChange={setPaymentFilterDraft}
              options={[
                { value: "all", label: "All payment types" },
                { value: "immediate", label: "Immediate payment" },
                { value: "credit", label: "Credit / ledger" },
              ]}
            />
          </div>
        }
        dateRange={tableDateRange}
        onDateRangeChange={setTableDateRange}
      />

      <div className="erp-card">
        <div className="erp-table-container">
          <DataTable
            caption="Daily Sales Register"
            columns={canSeePrices ? columns : columns.filter((c) => c.id !== "amount" && c.id !== "payment")}
            loading={loading}
            dateRange={tableDateRange}
            emptyMessage={
              loading
                ? "Loading daily sales..."
                : tableDateRange.from === todayStr() && tableDateRange.to === todayStr()
                  ? "No washes recorded yet today."
                  : "No washes were recorded in the selected date range."
            }
            getRowKey={(row) => String(row._id)}
            rows={filteredEntries}
          />
        </div>
      </div>
      {viewEntry && (
        <div className="modal-overlay" onClick={() => setViewEntry(null)}>
          <div
            className="modal"
            onClick={(event) => event.stopPropagation()}
            style={{ maxWidth: "520px" }}
          >
            <div className="modal-header">
              <h2 className="modal-title">
                Wash slip #{String(viewEntry.entryNumber || "-")}
              </h2>
              <button
                type="button"
                className="quick-master-close-btn"
                onClick={() => setViewEntry(null)}
                aria-label="Close"
              >
                <XIcon size={18} />
              </button>
            </div>
            <div className="modal-body">
              <dl className="erp-detail-list">
                {entryDetailFields(viewEntry).map((field) => (
                  <div key={field.label}>
                    <dt>{field.label}</dt>
                    <dd>{field.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={() => setViewEntry(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--primary"
                onClick={() => printEntrySlip(viewEntry)}
              >
                Print slip
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
