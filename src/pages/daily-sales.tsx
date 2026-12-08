import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpTabs from "@/components/common/ErpTabs";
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
type ProfitLossAccount = {
  code: string;
  name: string;
  amount: number;
};
type DailyProfitReport = {
  incomes?: ProfitLossAccount[];
  expenses?: ProfitLossAccount[];
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
};
type UnifiedProfitRow = {
  id: string;
  dateOrSource: string;
  kind: "Income" | "Expense";
  particulars: string;
  subText?: string;
  modeOrCode: string;
  income: number;
  expense: number;
};
type ExpenseRecord = {
  _id: string;
  expenseDate?: string;
  category?: string;
  description?: string;
  paymentMode?: string;
  amount?: number;
};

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
    { label: "Amount", value: money(Number(row.totalAmount ?? row.savedRate ?? 0)) },
    { label: "Status", value: String(row.status || "booked").toUpperCase() },
  ];
}
export default function DailySalesPage() {
  const { can, canSeePrices } = useAuth();
  const canViewProfitTab = can("reports", "view") && can("expenses", "view");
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
  const [activeTab, setActiveTab] = useState<"sales" | "profit">("sales");
  const [profitReport, setProfitReport] = useState<DailyProfitReport | null>(null);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [profitLoading, setProfitLoading] = useState(false);
  const salesLoadGeneration = useRef(0);
  const profitLoadGeneration = useRef(0);

  const load = useCallback(async () => {
    const generation = ++salesLoadGeneration.current;
    try {
      const params = new URLSearchParams();
      if (tableDateRange.from) params.set("from", tableDateRange.from);
      if (tableDateRange.to) params.set("to", tableDateRange.to);
      params.set("limit", "100");
      params.set("page", "1");
      const firstPage = await apiRequest<{
        items: Entry[];
        pagination?: { pages?: number };
      }>(`wash-entries?${params.toString()}`);
      const pages = Math.max(1, Number(firstPage.pagination?.pages) || 1);
      const remainingPages = await Promise.all(
        Array.from({ length: pages - 1 }, (_, index) => {
          const pageParams = new URLSearchParams(params);
          pageParams.set("page", String(index + 2));
          return apiRequest<{ items: Entry[] }>(`wash-entries?${pageParams.toString()}`);
        }),
      );
      if (generation === salesLoadGeneration.current) {
        setEntries([
          ...(firstPage.items || []),
          ...remainingPages.flatMap((page) => page.items || []),
        ]);
      }
    } catch (e) {
      if (generation !== salesLoadGeneration.current) return;
      toast.error(e instanceof ApiError ? e.message : "Could not load the day's sales.");
      setEntries([]);
    } finally {
      if (generation === salesLoadGeneration.current) setLoading(false);
    }
  }, [tableDateRange.from, tableDateRange.to]);

  const loadProfitAndExpenses = useCallback(async () => {
    if (!canViewProfitTab) return;
    const generation = ++profitLoadGeneration.current;
    try {
      const params = new URLSearchParams();
      if (tableDateRange.from) params.set("from", tableDateRange.from);
      if (tableDateRange.to) params.set("to", tableDateRange.to);
      const expenseParams = new URLSearchParams(params);
      expenseParams.set("status", "active");
      expenseParams.set("limit", "100");
      expenseParams.set("page", "1");

      const [report, firstExpensePage] = await Promise.all([
        apiRequest<DailyProfitReport>(`reports/profit-loss?${params.toString()}`),
        apiRequest<{
          items: ExpenseRecord[];
          pagination?: { pages?: number };
        }>(`expenses?${expenseParams.toString()}`),
      ]);
      const expensePages = Math.max(1, Number(firstExpensePage.pagination?.pages) || 1);
      const remainingExpensePages = await Promise.all(
        Array.from({ length: expensePages - 1 }, (_, index) => {
          const pageParams = new URLSearchParams(expenseParams);
          pageParams.set("page", String(index + 2));
          return apiRequest<{ items: ExpenseRecord[] }>(`expenses?${pageParams.toString()}`);
        }),
      );
      if (generation === profitLoadGeneration.current) {
        setProfitReport(report);
        setExpenses([
          ...(firstExpensePage.items || []),
          ...remainingExpensePages.flatMap((page) => page.items || []),
        ]);
      }
    } catch (error) {
      if (generation !== profitLoadGeneration.current) return;
      toast.error(error instanceof ApiError ? error.message : "Could not load profit and expenses.");
      setProfitReport(null);
      setExpenses([]);
    } finally {
      if (generation === profitLoadGeneration.current) setProfitLoading(false);
    }
  }, [canViewProfitTab, tableDateRange.from, tableDateRange.to]);

  useEffect(() => {
    // The request updates state only after the network promise resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // The report and expense requests update state only after the network promise resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (activeTab === "profit") void loadProfitAndExpenses();
  }, [activeTab, loadProfitAndExpenses]);

  // Keep the register in sync when washes are created or updated elsewhere.
  const refresh = useCallback(() => {
    void load();
    if (activeTab === "profit") void loadProfitAndExpenses();
  }, [activeTab, load, loadProfitAndExpenses]);
  useAutoRefresh(refresh);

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

    const unifiedProfitRows = useMemo<UnifiedProfitRow[]>(() => {
      if (!profitReport) return [];
      const incomeRows: UnifiedProfitRow[] = (profitReport.incomes ?? [])
        .filter((acc) => Number(acc.amount) !== 0)
        .map((acc) => ({
          id: `inc-${acc.code || acc.name}`,
          dateOrSource: "Period Summary",
          kind: "Income",
          particulars: acc.name,
          modeOrCode: acc.code ? `Code ${acc.code}` : "-",
          income: Number(acc.amount || 0),
          expense: 0,
        }));

      const voucherExpenseRows: UnifiedProfitRow[] = expenses.map((exp) => ({
        id: `exp-${exp._id}`,
        dateOrSource: exp.expenseDate ? new Date(exp.expenseDate).toLocaleDateString("en-IN") : "-",
        kind: "Expense",
        particulars: exp.category || "Operating Expense",
        subText: exp.description || undefined,
        modeOrCode: String(exp.paymentMode || "-").toUpperCase(),
        income: 0,
        expense: Number(exp.amount || 0),
      }));

      const voucherTotal = expenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
      const otherExpenseRows: UnifiedProfitRow[] = [];
      for (const acc of profitReport.expenses ?? []) {
        const amount = Number(acc.amount || 0);
        if (acc.code === "5001") {
          // Expense vouchers already roll into 5001; only show non-voucher remainder if any.
          const diff = amount - voucherTotal;
          if (Math.abs(diff) > 0.01) {
            otherExpenseRows.push({
              id: `exp-acc-${acc.code}`,
              dateOrSource: "Period Summary",
              kind: "Expense",
              particulars: voucherExpenseRows.length > 0 ? `${acc.name} (Adjustments)` : acc.name,
              modeOrCode: `Code ${acc.code}`,
              income: 0,
              expense: diff,
            });
          }
        } else if (amount !== 0) {
          otherExpenseRows.push({
            id: `exp-acc-${acc.code || acc.name}`,
            dateOrSource: "Period Summary",
            kind: "Expense",
            particulars: acc.name,
            modeOrCode: acc.code ? `Code ${acc.code}` : "-",
            income: 0,
            expense: amount,
          });
        }
      }

      const combined = [...incomeRows, ...voucherExpenseRows, ...otherExpenseRows];
      const query = search.toLowerCase().trim();
    if (!query) return combined;
      return combined.filter((row) =>
        [row.dateOrSource, row.kind, row.particulars, row.subText, row.modeOrCode]
          .some((value) => String(value || "").toLowerCase().includes(query)),
      );
  }, [profitReport, expenses, search]);

  // Cancelled washes are reversed, so they do not count toward the day's sales.
  const liveEntries = useMemo(
    () => entries.filter((e) => String(e.status) !== "cancelled"),
    [entries],
  );

  const totalSales = useMemo(
    () => liveEntries.reduce((sum, e) => sum + Number(e.totalAmount ?? e.savedRate ?? 0), 0),
    [liveEntries],
  );

  const collectedAmount = useMemo(
    () =>
      liveEntries
        .filter((e) => String(e.paymentType) === "immediate")
        .reduce((sum, e) => sum + Number(e.totalAmount ?? e.savedRate ?? 0), 0),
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

  const salesStats = [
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
  const profitStats = profitReport
    ? [
      { label: "TOTAL INCOME", value: money(profitReport.totalIncome), color: "teal" as const },
      { label: "TOTAL EXPENSE", value: money(profitReport.totalExpense), color: "inactive" as const },
      {
        label: profitReport.netProfit >= 0 ? "NET PROFIT" : "NET LOSS",
        value: money(Math.abs(profitReport.netProfit)),
        color: profitReport.netProfit >= 0 ? "active" as const : "danger" as const,
      },
    ]
    : [];
  const stats = activeTab === "profit" ? profitStats : salesStats;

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
        <span className="erp-cell-number" style={{ fontWeight: 600, color: "#920364" }}>
          {money(Number(row.totalAmount ?? row.savedRate ?? 0))}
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
      money(Number(row.totalAmount ?? row.savedRate ?? 0)),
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

  const profitColumns: PrintColumn[] = [
    { id: "date", header: "Date / Source", align: "left" },
    { id: "type", header: "Type", align: "left" },
    { id: "particulars", header: "Particulars / Description", align: "left" },
    { id: "modeOrCode", header: "Code / Mode", align: "left" },
    { id: "income", header: "Income (₹)", align: "right" },
    { id: "expense", header: "Expense (₹)", align: "right" },
  ];

  function profitDetailRows(): (string | number)[][] {
    if (!profitReport) return [];
    return unifiedProfitRows.map((row) => [
      row.dateOrSource,
      row.kind,
      row.subText ? `${row.particulars} — ${row.subText}` : row.particulars,
      row.modeOrCode,
      row.income > 0 ? money(row.income) : "-",
      row.expense !== 0 ? money(row.expense) : "-",
    ]);
  }

  function profitExportRows(): (string | number)[][] {
    if (!profitReport) return [];
    return [
      ...profitDetailRows(),
      ["", "", "TOTAL INCOME & EXPENSES", "", money(profitReport.totalIncome), money(profitReport.totalExpense)],
      [
        "",
        "",
        profitReport.netProfit >= 0 ? "NET PROFIT" : "NET LOSS",
        "",
        profitReport.netProfit >= 0 ? money(profitReport.netProfit) : "-",
        profitReport.netProfit < 0 ? money(Math.abs(profitReport.netProfit)) : "-",
      ],
    ];
  }

  function handleExportCsv(format: "csv" | "excel" = "csv") {
    if (!filteredEntries.length) return;
    (format === "excel" ? exportToExcel : exportToCsv)(
      `daily_sales_${tableDateRange.from || "all"}_${tableDateRange.to || "dates"}`,
      printColumns.map((c) => c.header),
      buildRows(),
    );
  }

  function handleProfitExportCsv(format: "csv" | "excel" = "csv") {
    if (!profitReport) return;
    (format === "excel" ? exportToExcel : exportToCsv)(
      `daily_profit_loss_${tableDateRange.from || "all"}_${tableDateRange.to || "dates"}`,
      profitColumns.map((column) => column.header),
      profitExportRows(),
    );
  }

  function exportDocument(action: "pdf" | "print") {
    if (!filteredEntries.length) return;
    const exportLiveEntries = filteredEntries.filter((entry) => String(entry.status) !== "cancelled");
    const exportSales = exportLiveEntries.reduce(
      (sum, entry) => sum + Number(entry.totalAmount ?? entry.savedRate ?? 0),
      0,
    );
    const exportCollected = exportLiveEntries
      .filter((entry) => String(entry.paymentType) === "immediate")
      .reduce((sum, entry) => sum + Number(entry.totalAmount ?? entry.savedRate ?? 0), 0);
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
        { label: "Washes", value: exportLiveEntries.length },
        { label: "Sales Value", value: money(exportSales) },
        { label: "Collected", value: money(exportCollected) },
        { label: "On Credit", value: money(exportSales - exportCollected) },
      ],
      action,
    });
  }

  function exportProfitDocument(action: "pdf" | "print") {
    if (!profitReport) return;
    printDataDocument({
      title: "Profit & Loss Statement",
      subtitle: `Financial results for ${formatDateRange(tableDateRange.from, tableDateRange.to)}`,
      metadata: {
        "Date from": tableDateRange.from || undefined,
        "Date to": tableDateRange.to || undefined,
        "Search Query": search || undefined,
      },
      columns: profitColumns,
      rows: profitDetailRows(),
      summaryRows: [
        { label: "Total Income", value: money(profitReport.totalIncome) },
        { label: "Total Expense", value: money(profitReport.totalExpense) },
        {
          label: profitReport.netProfit >= 0 ? "Net Profit" : "Net Loss",
          value: money(Math.abs(profitReport.netProfit)),
        },
      ],
      action,
    });
  }

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Daily Sales & Wash Register"
        description="Track wash activity, collections, expenses, and daily net profit."
        backHref="/"
        backLabel="Dashboard"
      />

      {canViewProfitTab && (
        <ErpTabs
          activeTab={activeTab}
          onChange={(tab) => {
            if (tab !== "sales" && tab !== "profit") return;
            setActiveTab(tab);
            if (tab === "profit") {
              setProfitLoading(true);
              setProfitReport(null);
              setExpenses([]);
            }
          }}
          tabs={[
            { id: "sales", label: "Sales Register", count: liveEntries.length },
            { id: "profit", label: "Profit & Expenses", count: expenses.length },
          ]}
        />
      )}

      <ErpStatsGrid stats={stats} />

      {activeTab === "profit" && (
        <div className="erp-alert erp-alert--info" role="status">
          Combined Profit &amp; Loss table covering all posted income, operating expense vouchers,
          and salary expenses for the selected period.
        </div>
      )}

      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={
          activeTab === "sales"
            ? "Search entry, vehicle, customer, or wash type..."
            : "Search income/expense account or expense voucher..."
        }
        onExportCsv={
          activeTab === "sales"
            ? filteredEntries.length > 0 ? handleExportCsv : undefined
            : profitReport ? handleProfitExportCsv : undefined
        }
        onExportPdf={
          activeTab === "sales"
            ? filteredEntries.length > 0 ? () => exportDocument("pdf") : undefined
            : profitReport ? () => exportProfitDocument("pdf") : undefined
        }
        onExportExcel={
          activeTab === "sales"
            ? filteredEntries.length > 0 ? () => handleExportCsv("excel") : undefined
            : profitReport ? () => handleProfitExportCsv("excel") : undefined
        }
        activeFilterCount={activeTab === "sales" && paymentFilter !== "all" ? 1 : 0}
        onFilterOpen={activeTab === "sales" ? () => setPaymentFilterDraft(paymentFilter) : undefined}
        onClearFilters={activeTab === "sales" ? () => setPaymentFilterDraft("all") : undefined}
        onApplyFilters={activeTab === "sales" ? () => setPaymentFilter(paymentFilterDraft) : undefined}
        extraFilters={activeTab === "sales" ? (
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
        ) : undefined}
        dateRange={tableDateRange}
        onDateRangeChange={(range) => {
          setTableDateRange(range);
          setLoading(true);
          if (activeTab === "profit") {
            setProfitLoading(true);
            setProfitReport(null);
            setExpenses([]);
          }
        }}
      />

      <div className="erp-card">
        <div className="erp-table-container">
          {activeTab === "sales" ? (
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
          ) : profitLoading ? (
            <div style={{ padding: "36px 20px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
              Loading Profit &amp; Loss statement...
            </div>
          ) : (
            <table className="data-table" aria-label="Profit and Loss Statement">
              <thead>
                <tr>
                  <th className="data-table__cell">DATE / SOURCE</th>
                  <th className="data-table__cell">TYPE</th>
                  <th className="data-table__cell">PARTICULARS / DESCRIPTION</th>
                  <th className="data-table__cell">CODE / MODE</th>
                  <th className="data-table__cell data-table__cell--right">INCOME (₹)</th>
                  <th className="data-table__cell data-table__cell--right">EXPENSE (₹)</th>
                </tr>
              </thead>
              <tbody>
                {unifiedProfitRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: "36px 20px", textAlign: "center", color: "#64748b" }}>
                      No income or expense entries recorded in the selected date range.
                    </td>
                  </tr>
                ) : (
                  unifiedProfitRows.map((row) => (
                    <tr key={row.id}>
                      <td className="data-table__cell">{row.dateOrSource}</td>
                      <td className="data-table__cell">
                        <span
                          className="erp-pill"
                          style={{
                            color: row.kind === "Income" ? "#047857" : "#b91c1c",
                            background: row.kind === "Income" ? "#ecfdf5" : "#fef2f2",
                          }}
                        >
                          {row.kind}
                        </span>
                      </td>
                      <td className="data-table__cell">
                        <strong style={{ color: "#0f172a", display: "block" }}>{row.particulars}</strong>
                        {row.subText && (
                          <span style={{ fontSize: "12px", color: "#64748b" }}>{row.subText}</span>
                        )}
                      </td>
                      <td className="data-table__cell">{row.modeOrCode}</td>
                      <td className="data-table__cell data-table__cell--right">
                        {row.income > 0 ? (
                          <span className="erp-cell-number" style={{ fontWeight: 600, color: "#047857" }}>
                            {money(row.income)}
                          </span>
                        ) : (
                          <span style={{ color: "#94a3b8" }}>—</span>
                        )}
                      </td>
                      <td className="data-table__cell data-table__cell--right">
                        {row.expense !== 0 ? (
                          <span className="erp-cell-number" style={{ fontWeight: 600, color: "#b91c1c" }}>
                            {money(row.expense)}
                          </span>
                        ) : (
                          <span style={{ color: "#94a3b8" }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {profitReport && (
                <tfoot>
                  <tr style={{ background: "#f8fafc", fontWeight: 700, borderTop: "2px solid #e2e8f0" }}>
                    <td colSpan={4} className="data-table__cell">
                      TOTAL INCOME &amp; EXPENSES
                    </td>
                    <td className="data-table__cell data-table__cell--right" style={{ color: "#047857" }}>
                      {money(profitReport.totalIncome)}
                    </td>
                    <td className="data-table__cell data-table__cell--right" style={{ color: "#b91c1c" }}>
                      {money(profitReport.totalExpense)}
                    </td>
                  </tr>
                  <tr
                    style={{
                      background: profitReport.netProfit >= 0 ? "#ecfdf5" : "#fef2f2",
                      fontWeight: 800,
                      fontSize: "14px",
                      borderTop: "1px solid #cbd5e1",
                    }}
                  >
                    <td
                      colSpan={4}
                      className="data-table__cell"
                      style={{ color: profitReport.netProfit >= 0 ? "#065f46" : "#991b1b" }}
                    >
                      {profitReport.netProfit >= 0 ? "NET PROFIT" : "NET LOSS"}
                    </td>
                    <td
                      colSpan={2}
                      className="data-table__cell data-table__cell--right"
                      style={{ color: profitReport.netProfit >= 0 ? "#047857" : "#b91c1c" }}
                    >
                      {money(Math.abs(profitReport.netProfit))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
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
