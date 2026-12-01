import { useCallback, useEffect, useMemo, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpDatePicker from "@/components/common/ErpDatePicker";
import DataTable from "@/components/common/DataTable";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { exportToCsv, printDataDocument, PrintColumn } from "@/lib/export-utils";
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

export default function DailySalesPage() {
  const { canSeePrices } = useAuth();
  const [date, setDate] = useState(todayStr());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // The wash-entries list filters by entryDate when from/to are given, so
      // one day of sales is exactly from=to=that day.
      const res = await apiRequest<{ items: Entry[] }>(
        `wash-entries?from=${date}&to=${date}&limit=100`,
      );
      setEntries(res.items || []);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load the day's sales.");
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the register in sync when washes are created or updated elsewhere.
  useAutoRefresh(load);

  const filteredEntries = useMemo(() => {
    if (!search.trim()) return entries;
    const q = search.toLowerCase().trim();
    return entries.filter((item) => {
      const vehicle = refField(item.vehicleId, "vehicleNumber").toLowerCase();
      const customer = refField(item.customerId, "name").toLowerCase();
      const washType = refField(item.washTypeId, "name").toLowerCase();
      const entryNumber = String(item.entryNumber || "").toLowerCase();
      return (
        vehicle.includes(q) || customer.includes(q) || washType.includes(q) || entryNumber.includes(q)
      );
    });
  }, [entries, search]);

  // Cancelled washes are reversed, so they do not count toward the day's sales.
  const liveEntries = useMemo(
    () => entries.filter((e) => String(e.status) !== "cancelled"),
    [entries],
  );

  const totalSales = useMemo(
    () => liveEntries.reduce((sum, e) => sum + Number(e.savedRate || 0), 0),
    [liveEntries],
  );

  const collectedToday = useMemo(
    () =>
      liveEntries
        .filter((e) => String(e.paymentType) === "immediate")
        .reduce((sum, e) => sum + Number(e.savedRate || 0), 0),
    [liveEntries],
  );

  const creditToday = totalSales - collectedToday;

  const stats = [
    { label: "WASHES TODAY", value: liveEntries.length },
    // Money tiles are hidden from no-price roles (e.g. washers).
    ...(canSeePrices
      ? [
          { label: "SALES VALUE", value: money(totalSales), color: "teal" as const },
          { label: "COLLECTED (CASH/UPI/BANK)", value: money(collectedToday), color: "active" as const },
          { label: "ON CREDIT", value: money(creditToday), color: "inactive" as const },
        ]
      : []),
  ];

  const columns = [
    {
      id: "entry",
      header: "ENTRY / TIME",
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
      header: "VEHICLE NO",
      cell: (row: Entry) => (
        <span className="erp-cell-number">{refField(row.vehicleId, "vehicleNumber") || "-"}</span>
      ),
    },
    {
      id: "customer",
      header: "CUSTOMER",
      cell: (row: Entry) => refField(row.customerId, "name") || "-",
    },
    {
      id: "washType",
      header: "WASH TYPE",
      cell: (row: Entry) => refField(row.washTypeId, "name") || "-",
    },
    {
      id: "payment",
      header: "PAYMENT",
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
      header: "AMOUNT",
      align: "right" as const,
      cell: (row: Entry) => (
        <span className="erp-cell-number" style={{ fontWeight: 600, color: "#0f766e" }}>
          {money(Number(row.savedRate || 0))}
        </span>
      ),
    },
    {
      id: "status",
      header: "STATUS",
      align: "center" as const,
      cell: (row: Entry) => {
        const st = String(row.status || "booked");
        return <ErpStatusBadge status={st} label={st.toUpperCase()} />;
      },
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

  function handleExportCsv() {
    if (!filteredEntries.length) return;
    exportToCsv(`daily_sales_${date}`, printColumns.map((c) => c.header), buildRows());
  }

  function exportDocument(action: "pdf" | "print") {
    if (!filteredEntries.length) return;
    printDataDocument({
      title: "Daily Sales & Wash Register",
      subtitle: `Wash operations for ${new Date(date).toLocaleDateString("en-IN")}`,
      metadata: { Date: new Date(date).toLocaleDateString("en-IN"), "Search Query": search || undefined },
      columns: printColumns,
      rows: buildRows(),
      summaryRows: [
        { label: "Washes", value: liveEntries.length },
        { label: "Sales Value", value: money(totalSales) },
        { label: "Collected", value: money(collectedToday) },
        { label: "On Credit", value: money(creditToday) },
      ],
      action,
    });
  }

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Daily Sales & Wash Register"
        description="Every wash for the selected day, what was collected at the counter, and what went on credit."
        backHref="/"
        backLabel="Dashboard"
        actions={
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Date:</span>
            <div style={{ minWidth: "160px" }}>
              <ErpDatePicker type="date" value={date} onChange={(val) => setDate(val || todayStr())} />
            </div>
            {date !== todayStr() && (
              <button type="button" className="erp-btn erp-btn--secondary" onClick={() => setDate(todayStr())}>
                Today
              </button>
            )}
          </div>
        }
      />

      <ErpStatsGrid stats={stats} />

      <div className="erp-card">
        <ErpToolbar
          title="Daily Sales Register"
          count={filteredEntries.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search entry, vehicle, customer, or wash type..."
          onExportCsv={filteredEntries.length > 0 ? handleExportCsv : undefined}
          onExportPdf={filteredEntries.length > 0 ? () => exportDocument("pdf") : undefined}
          onPrint={filteredEntries.length > 0 ? () => exportDocument("print") : undefined}
        />

        <div className="erp-table-container">
          <DataTable
            caption="Daily Sales Register"
            columns={canSeePrices ? columns : columns.filter((c) => c.id !== "amount" && c.id !== "payment")}
            loading={loading}
            emptyMessage={
              loading
                ? "Loading daily sales..."
                : date === todayStr()
                  ? "No washes recorded yet today."
                  : "No washes were recorded on this day."
            }
            getRowKey={(row) => String(row._id)}
            rows={filteredEntries}
          />
        </div>
      </div>
    </div>
  );
}
