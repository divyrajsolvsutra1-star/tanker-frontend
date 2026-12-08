import { useEffect, useMemo, useState, useCallback } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import { ErpTableSkeleton } from "@/components/common/ErpSkeleton";
import ErpDatePicker from "@/components/common/ErpDatePicker";
import ErpSelect from "@/components/common/ErpSelect";
import { DownloadIcon, PdfIcon, PrintIcon } from "@/components/common/Icons";
import { apiRequest } from "@/lib/api";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { useAutoRefresh } from "@/lib/use-auto-refresh";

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
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState<ReportCategory>("operations");
  const [selectedReport, setSelectedReport] = useState("reports/wash");
  const [queryInitialized, setQueryInitialized] = useState(false);
  const [activePreset, setActivePreset] = useState<string>("all"); // Default: ALL records
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reportSearch, setReportSearch] = useState("");
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [reportError, setReportError] = useState("");

  useEffect(() => {
    if (!router.isReady) return;
    void Promise.resolve().then(() => {
      const reportValue = typeof router.query.report === "string" ? router.query.report : "";
      const definition = REPORT_DEFINITIONS.find((report) => report.value === reportValue);
      if (definition) {
        setSelectedReport(definition.value);
        setActiveCategory(definition.category);
      }
      const queryFrom = typeof router.query.from === "string" ? router.query.from : "";
      const queryTo = typeof router.query.to === "string" ? router.query.to : "";
      setFrom(queryFrom);
      setTo(queryTo);
      setActivePreset(queryFrom || queryTo ? "custom" : "all");
      setQueryInitialized(true);
    });
  }, [router.isReady, router.query.report, router.query.from, router.query.to]);

  // Quick Preset Handlers (Defaults to "All Time")
  const applyPreset = useCallback((preset: string) => {
    setActivePreset(preset);
    const toLocalYmd = (date: Date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const now = new Date();
    const todayStr = toLocalYmd(now);

    if (preset === "all") {
      setFrom("");
      setTo("");
    } else if (preset === "today") {
      setFrom(todayStr);
      setTo(todayStr);
    } else if (preset === "yesterday") {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const yStr = toLocalYmd(y);
      setFrom(yStr);
      setTo(yStr);
    } else if (preset === "week") {
      const w = new Date();
      w.setDate(w.getDate() - 7);
      setFrom(toLocalYmd(w));
      setTo(todayStr);
    } else if (preset === "month") {
      const m = new Date(now.getFullYear(), now.getMonth(), 1);
      setFrom(toLocalYmd(m));
      setTo(todayStr);
    } else if (preset === "last30") {
      const l30 = new Date();
      l30.setDate(l30.getDate() - 30);
      setFrom(toLocalYmd(l30));
      setTo(todayStr);
    }
  }, []);

  const loadReport = useCallback(async () => {
    if (!queryInitialized) return;
    setLoading(true);
    setReportError("");
    setReportSearch("");
    try {
      const q = new URLSearchParams();
      if (from) q.set("from", from);
      if (to) q.set("to", to);
      const res = await apiRequest<Record<string, unknown>>(
        `${selectedReport}${q.size ? "?" + q.toString() : ""}`
      );
      setData(res);
    } catch (error) {
      setData(null);
      setReportError(error instanceof Error ? error.message : "Could not load this report.");
    } finally {
      setLoading(false);
    }
  }, [queryInitialized, selectedReport, from, to]);

  useEffect(() => {
    if (!queryInitialized) return;
    void Promise.resolve().then(loadReport);
  }, [loadReport, queryInitialized]);

  // No manual Refresh button: this screen re-reads itself when another screen
  // writes data and when this tab regains focus.
  useAutoRefresh(loadReport, { intervalMs: 0 });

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

    if (selectedReport === "reports/collections" && Array.isArray(data.lines)) {
      columns = [
        { id: "date", header: "Date", align: "left" },
        { id: "receipt", header: "Receipt / Slip", align: "left" },
        { id: "customer", header: "Customer / Company", align: "left" },
        { id: "source", header: "Collection Type", align: "left" },
        { id: "method", header: "Payment Method", align: "center" },
        { id: "amount", header: "Amount (₹)", align: "right" },
        { id: "allocated", header: "Allocated (₹)", align: "right" },
        { id: "unallocated", header: "Unallocated (₹)", align: "right" },
      ];
      rows = (data.lines as Record<string, unknown>[]).map((line) => [
        line.date ? new Date(String(line.date)).toLocaleDateString("en-IN") : "-",
        String(line.receiptNumber || "-"),
        String(line.customerName || "-"),
        String(line.source || "-"),
        String(line.paymentMethod || "-").toUpperCase(),
        `₹ ${Number(line.amount || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(line.allocated || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(line.unallocated || 0).toLocaleString("en-IN")}`,
      ]);
      const totals = data.totals as { count?: number; amount?: number } | undefined;
      if (totals) {
        summaryRows = [
          { label: "Total Receipts", value: totals.count ?? rows.length },
          { label: "Total Collections", value: `₹ ${Number(totals.amount || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if (selectedReport === "reports/expenses" && Array.isArray(data.details)) {
      columns = [
        { id: "date", header: "Date", align: "left" },
        { id: "category", header: "Category", align: "left" },
        { id: "description", header: "Description", align: "left" },
        { id: "payment", header: "Payment Method", align: "center" },
        { id: "amount", header: "Amount (₹)", align: "right" },
      ];
      rows = (data.details as Record<string, unknown>[]).map((expense) => [
        expense.expenseDate ? new Date(String(expense.expenseDate)).toLocaleDateString("en-IN") : "-",
        String(expense.category || "-"),
        String(expense.description || "-"),
        String(expense.paymentMode || "-").toUpperCase(),
        `₹ ${Number(expense.amount || 0).toLocaleString("en-IN")}`,
      ]);
      summaryRows = [
        { label: "Total Expenses", value: `₹ ${Number(data.totalExpense || 0).toLocaleString("en-IN")}` },
      ];
    } else if (Array.isArray(data.items)) {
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
          `₹ ${Number(item.totalAmount ?? item.savedRate ?? item.amount ?? 0).toLocaleString("en-IN")}`,
        ];
      });
      const totals = data.totals as { amount?: number; count?: number } | undefined;
      if (totals) {
        summaryRows = [
          { label: "Total Entries", value: totals.count ?? rows.length },
          { label: "Total Revenue / Amount", value: `₹ ${Number(totals.amount || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if ((selectedReport === "reports/cash-book" || selectedReport === "reports/bank-book") && Array.isArray(data.lines)) {
      const isBank = selectedReport === "reports/bank-book";
      columns = [
        { id: "date", header: "Date", align: "left" },
        { id: "particulars", header: "Particulars", align: "left" },
        { id: "inflow", header: isBank ? "Deposit (₹)" : "Receipt (₹)", align: "right" },
        { id: "outflow", header: isBank ? "Withdrawal (₹)" : "Payment (₹)", align: "right" },
        { id: "balance", header: "Balance (₹)", align: "right" },
      ];
      rows = (data.lines as Record<string, unknown>[]).map((l) => {
        const inflow = Number(isBank ? l.deposit : l.receipt) || 0;
        const outflow = Number(isBank ? l.withdrawal : l.payment) || 0;
        return [
          l.date ? new Date(String(l.date)).toLocaleDateString("en-IN") : "-",
          String(l.particulars || "-"),
          inflow > 0 ? `₹ ${inflow.toLocaleString("en-IN")}` : "-",
          outflow > 0 ? `₹ ${outflow.toLocaleString("en-IN")}` : "-",
          `₹ ${Number(l.balance || 0).toLocaleString("en-IN")}`,
        ];
      });
      summaryRows = [
        { label: "Closing Balance", value: `₹ ${Number(data.closingBalance || 0).toLocaleString("en-IN")}` },
      ];
    } else if (selectedReport === "reports/salary" && Array.isArray(data.lines)) {
      columns = [
        { id: "employeeName", header: "Employee Name", align: "left" },
        { id: "mobile", header: "Mobile", align: "left" },
        { id: "monthlySalary", header: "Monthly Salary (₹)", align: "right" },
        { id: "advances", header: "Advances (₹)", align: "right" },
        { id: "paid", header: "Salary Paid (₹)", align: "right" },
        { id: "remaining", header: "Remaining Due (₹)", align: "right" },
      ];
      rows = (data.lines as Record<string, unknown>[]).map((l) => [
        String(l.employeeName || "-"),
        String(l.mobileNumber || "-"),
        `₹ ${Number(l.monthlySalary || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(l.advances || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(l.paid || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(l.remaining || 0).toLocaleString("en-IN")}`,
      ]);
      const totals = data.totals as Record<string, unknown> | undefined;
      if (totals) {
        summaryRows = [
          { label: "Total Monthly Salary", value: `₹ ${Number(totals.monthlySalary || 0).toLocaleString("en-IN")}` },
          { label: "Total Advances", value: `₹ ${Number(totals.advances || 0).toLocaleString("en-IN")}` },
          { label: "Total Paid", value: `₹ ${Number(totals.paid || 0).toLocaleString("en-IN")}` },
          { label: "Total Remaining", value: `₹ ${Number(totals.remaining || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if (selectedReport === "reports/overdue" && Array.isArray(data.lines)) {
      columns = [
        { id: "customerName", header: "Customer", align: "left" },
        { id: "mobileNumber", header: "Mobile", align: "left" },
        { id: "overdueCount", header: "Overdue Bills", align: "right" },
        { id: "oldestDueDate", header: "Oldest Due Date", align: "left" },
        { id: "overdueAmount", header: "Overdue Amount (₹)", align: "right" },
      ];
      rows = (data.lines as Record<string, unknown>[]).map((l) => [
        String(l.customerName || "-"),
        String(l.mobileNumber || "-"),
        Number(l.overdueCount || 0),
        l.oldestDueDate ? new Date(String(l.oldestDueDate)).toLocaleDateString("en-IN") : "-",
        `₹ ${Number(l.overdueAmount || 0).toLocaleString("en-IN")}`,
      ]);
      const summary = data.summary as Record<string, unknown> | undefined;
      if (summary) {
        summaryRows = [
          { label: "Total Overdue Entries", value: Number(summary.totalOverdueEntries || 0) },
          { label: "Total Overdue Amount", value: `₹ ${Number(summary.totalOverdueAmount || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if (selectedReport === "reports/vehicle-history" && Array.isArray(data.lines)) {
      columns = [
        { id: "vehicleNumber", header: "Vehicle No.", align: "left" },
        { id: "customerName", header: "Customer", align: "left" },
        { id: "washCount", header: "Washes", align: "right" },
        { id: "lastWashDate", header: "Last Wash", align: "left" },
        { id: "totalAmount", header: "Total Billed (₹)", align: "right" },
      ];
      rows = (data.lines as Record<string, unknown>[]).map((l) => [
        String(l.vehicleNumber || "-"),
        String(l.customerName || "-"),
        Number(l.washCount || 0),
        l.lastWashDate ? new Date(String(l.lastWashDate)).toLocaleDateString("en-IN") : "-",
        `₹ ${Number(l.totalAmount || 0).toLocaleString("en-IN")}`,
      ]);
      const summary = data.summary as Record<string, unknown> | undefined;
      if (summary) {
        summaryRows = [
          { label: "Total Vehicles", value: Number(summary.vehicles || rows.length) },
          { label: "Total Washes", value: Number(summary.totalWashes || 0) },
          { label: "Total Amount", value: `₹ ${Number(summary.totalAmount || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if (selectedReport === "reports/employee-work" && Array.isArray(data.lines)) {
      columns = [
        { id: "employeeName", header: "Employee Name", align: "left" },
        { id: "mobileNumber", header: "Mobile", align: "left" },
        { id: "washCount", header: "Washes", align: "right" },
        { id: "totalWashValue", header: "Wash Value (₹)", align: "right" },
      ];
      rows = (data.lines as Record<string, unknown>[]).map((l) => [
        String(l.employeeName || "-"),
        String(l.mobileNumber || "-"),
        Number(l.washCount || 0),
        `₹ ${Number(l.totalWashValue || 0).toLocaleString("en-IN")}`,
      ]);
      const summary = data.summary as Record<string, unknown> | undefined;
      if (summary) {
        summaryRows = [
          { label: "Total Assignments", value: Number(summary.totalAssignments || 0) },
          { label: "Total Wash Value", value: `₹ ${Number(summary.totalWashValue || 0).toLocaleString("en-IN")}` },
        ];
      }
    } else if (selectedReport === "reports/profit-loss") {
      columns = [
        { id: "category", header: "Group", align: "left" },
        { id: "code", header: "Code", align: "left" },
        { id: "name", header: "Account", align: "left" },
        { id: "amount", header: "Amount (₹)", align: "right" },
      ];
      const inc = Array.isArray(data.incomes) ? (data.incomes as Record<string, unknown>[]) : [];
      const exp = Array.isArray(data.expenses) ? (data.expenses as Record<string, unknown>[]) : [];
      rows = [
        ...inc.map((a) => ["Income", String(a.code || "-"), String(a.name || "-"), `₹ ${Number(a.amount || 0).toLocaleString("en-IN")}`]),
        ...exp.map((a) => ["Expense", String(a.code || "-"), String(a.name || "-"), `₹ ${Number(a.amount || 0).toLocaleString("en-IN")}`]),
      ];
      summaryRows = [
        { label: "Total Income", value: `₹ ${Number(data.totalIncome || 0).toLocaleString("en-IN")}` },
        { label: "Total Expenses", value: `₹ ${Number(data.totalExpense || 0).toLocaleString("en-IN")}` },
        { label: "Net Profit / (Loss)", value: `₹ ${Number(data.netProfit || 0).toLocaleString("en-IN")}` },
      ];
    } else if (selectedReport === "reports/balance-sheet") {
      columns = [
        { id: "section", header: "Section", align: "left" },
        { id: "code", header: "Code", align: "left" },
        { id: "name", header: "Account", align: "left" },
        { id: "amount", header: "Amount (₹)", align: "right" },
      ];
      const assets = Array.isArray(data.assets) ? (data.assets as Record<string, unknown>[]) : [];
      const liab = Array.isArray(data.liabilities) ? (data.liabilities as Record<string, unknown>[]) : [];
      const eq = Array.isArray(data.equity) ? (data.equity as Record<string, unknown>[]) : [];
      rows = [
        ...assets.map((a) => ["Asset", String(a.code || "-"), String(a.name || "-"), `₹ ${Number(a.amount || 0).toLocaleString("en-IN")}`]),
        ...liab.map((a) => ["Liability", String(a.code || "-"), String(a.name || "-"), `₹ ${Number(a.amount || 0).toLocaleString("en-IN")}`]),
        ...eq.map((a) => ["Equity", String(a.code || "-"), String(a.name || "-"), `₹ ${Number(a.amount || 0).toLocaleString("en-IN")}`]),
      ];
      summaryRows = [
        { label: "Total Assets", value: `₹ ${Number(data.totalAssets || 0).toLocaleString("en-IN")}` },
        { label: "Total Liabilities + Equity", value: `₹ ${(Number(data.totalLiabilities || 0) + Number(data.totalEquity || 0)).toLocaleString("en-IN")}` },
      ];
    } else if (selectedReport === "reports/cash-flow" && Array.isArray(data.activities)) {
      columns = [
        { id: "activity", header: "Activity", align: "left" },
        { id: "date", header: "Date", align: "left" },
        { id: "particulars", header: "Particulars", align: "left" },
        { id: "inflow", header: "Inflow (₹)", align: "right" },
        { id: "outflow", header: "Outflow (₹)", align: "right" },
      ];
      rows = (data.activities as { activity: string; amount: number; lines?: Record<string, unknown>[] }[]).flatMap((act) =>
        (act.lines || []).map((l) => [
          act.activity,
          l.date ? new Date(String(l.date)).toLocaleDateString("en-IN") : "-",
          String(l.particulars || l.account || "-"),
          Number(l.inflow) > 0 ? `₹ ${Number(l.inflow).toLocaleString("en-IN")}` : "-",
          Number(l.outflow) > 0 ? `₹ ${Number(l.outflow).toLocaleString("en-IN")}` : "-",
        ]),
      );
      summaryRows = [
        { label: "Opening Cash & Bank", value: `₹ ${Number(data.openingBalance || 0).toLocaleString("en-IN")}` },
        { label: "Net Cash Flow", value: `₹ ${Number(data.netChange || 0).toLocaleString("en-IN")}` },
        { label: "Closing Cash & Bank", value: `₹ ${Number(data.closingBalance || 0).toLocaleString("en-IN")}` },
      ];
    } else if (Array.isArray(data.lines) && selectedReport !== "reports/customer-wise") {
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
    } else if (
      selectedReport === "reports/customer-wise" &&
      (Array.isArray(data.byCustomer) || Array.isArray(data.lines))
    ) {
      const customerRows = Array.isArray(data.byCustomer)
        ? data.byCustomer as Record<string, unknown>[]
        : data.lines as Record<string, unknown>[];
      columns = [
        { id: "customer", header: "Customer / Company", align: "left" },
        { id: "openingBalance", header: "Opening Bal. (₹)", align: "right" },
        { id: "count", header: "Total Washes", align: "right" },
        { id: "turnover", header: "Total Turnover (₹)", align: "right" },
        { id: "paid", header: "Paid / Received (₹)", align: "right" },
        { id: "outstanding", header: "Outstanding Due (₹)", align: "right" },
      ];
      rows = customerRows.map((row) => [
        String(row.customerName || row.name || "-"),
        `₹ ${Number(row.openingBalance || 0).toLocaleString("en-IN")}`,
        Number(row.count || 0),
        `₹ ${Number(row.turnover ?? row.totalAmount ?? row.amount ?? 0).toLocaleString("en-IN")}`,
        `₹ ${Number(row.paid ?? row.payments ?? 0).toLocaleString("en-IN")}`,
        `₹ ${Number(row.outstanding || 0).toLocaleString("en-IN")}`,
      ]);
      const summary = data.summary as Record<string, unknown> | undefined;
      if (summary) {
        summaryRows = [
          { label: "Current Customer Dues", value: `₹ ${Number(summary.totalOutstanding || 0).toLocaleString("en-IN")}` },
          { label: "Turnover in Period", value: `₹ ${Number(summary.totalAmount || 0).toLocaleString("en-IN")}` },
          { label: "Payments in Period", value: `₹ ${Number(summary.totalPayments || 0).toLocaleString("en-IN")}` },
        ];
      }
    }

    return { title, subtitle, columns, rows, summaryRows };
  }

  function exportCSV(format: "csv" | "excel" = "csv") {
    const prepared = prepareReportExport();
    if (!prepared || prepared.columns.length === 0) return;
    const filename = `${selectedReport.replace(/\//g, "_")}_${new Date().toISOString().slice(0, 10)}`;
    (format === "excel" ? exportToExcel : exportToCsv)(filename, prepared.columns.map((c) => c.header), prepared.rows);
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
    const rawList = selectedReport === "reports/customer-wise" && Array.isArray(data.byCustomer)
      ? (data.byCustomer as Record<string, unknown>[])
      : selectedReport === "reports/customer-wise" && Array.isArray(data.lines)
        ? (data.lines as Record<string, unknown>[])
        : selectedReport === "reports/expenses" && Array.isArray(data.details)
          ? (data.details as Record<string, unknown>[])
          : Array.isArray(data.items)
            ? (data.items as Record<string, unknown>[])
            : Array.isArray(data.lines)
              ? (data.lines as Record<string, unknown>[])
              : Array.isArray(data.byWashType)
                ? (data.byWashType as Record<string, unknown>[])
                : Array.isArray(data.byCustomer)
                  ? (data.byCustomer as Record<string, unknown>[])
                  : selectedReport === "reports/profit-loss"
                    ? [
                      ...(Array.isArray(data.incomes) ? (data.incomes as Record<string, unknown>[]).map((a) => ({ ...a, section: "Income" })) : []),
                      ...(Array.isArray(data.expenses) ? (data.expenses as Record<string, unknown>[]).map((a) => ({ ...a, section: "Expense" })) : []),
                    ]
                    : selectedReport === "reports/balance-sheet"
                      ? [
                        ...(Array.isArray(data.assets) ? (data.assets as Record<string, unknown>[]).map((a) => ({ ...a, section: "Asset" })) : []),
                        ...(Array.isArray(data.liabilities) ? (data.liabilities as Record<string, unknown>[]).map((a) => ({ ...a, section: "Liability" })) : []),
                        ...(Array.isArray(data.equity) ? (data.equity as Record<string, unknown>[]).map((a) => ({ ...a, section: "Equity" })) : []),
                      ]
                      : selectedReport === "reports/cash-flow" && Array.isArray(data.activities)
                        ? (data.activities as { activity: string; lines?: Record<string, unknown>[] }[]).flatMap((act) =>
                          (act.lines || []).map((line) => ({ ...line, activity: act.activity })),
                        )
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
  }, [data, reportSearch, selectedReport]);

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
              onClick={() => exportCSV()}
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
              backgroundColor: activeCategory === cat.key ? "#920364" : "#ffffff",
              borderColor: activeCategory === cat.key ? "#920364" : "#cbd5e1",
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
                  backgroundColor: activePreset === p.id ? "#920364" : "#ffffff",
                  borderColor: activePreset === p.id ? "#920364" : "#cbd5e1",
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

      {!loading && data && (
        <ErpToolbar
          search={reportSearch}
          onSearchChange={setReportSearch}
          searchPlaceholder="Search in report (vehicle #, slip, customer, description)..."
          onExportCsv={displayItems.length > 0 ? () => exportCSV() : undefined}
          onExportPdf={displayItems.length > 0 ? exportPDF : undefined}
          onExportExcel={displayItems.length > 0 ? () => exportCSV("excel") : undefined}
        />
      )}

      {/* Report Data Display Card */}
      <div className="erp-card" style={{ marginTop: "20px" }}>
        {loading ? (
          <ErpTableSkeleton columns={6} rows={8} caption="Compiling report" />
        ) : !data ? (
          <div style={{ padding: "40px 20px", textAlign: "center", color: "#64748b" }}>
            {reportError || "No records found for the selected period. Try selecting \"All Time\" to see all historical entries."}
          </div>
        ) : (
          <div>
            {selectedReport === "reports/customer-wise" && Boolean(data.summary) && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", padding: "16px" }}>
                {[
                  { label: "Current customer dues", amount: Number((data.summary as Record<string, unknown>).totalOutstanding) || 0 },
                  { label: "Turnover in this period", amount: Number((data.summary as Record<string, unknown>).totalAmount) || 0 },
                  { label: "Payments in this period", amount: Number((data.summary as Record<string, unknown>).totalPayments) || 0 },
                ].map(({ label, amount }) => (
                  <div key={String(label)} style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px" }}>
                    <div style={{ color: "#64748b", fontSize: "12px" }}>{label}</div>
                    <strong style={{ display: "block", marginTop: "4px", color: "#0f172a" }}>
                      ₹ {amount.toLocaleString("en-IN")}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            {selectedReport === "reports/collections" && Array.isArray(data.lines) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">DATE</th>
                      <th className="data-table__cell">RECEIPT / SLIP</th>
                      <th className="data-table__cell">CUSTOMER / COMPANY</th>
                      <th className="data-table__cell">COLLECTION TYPE</th>
                      <th className="data-table__cell">PAYMENT METHOD</th>
                      <th className="data-table__cell data-table__cell--right">AMOUNT</th>
                      <th className="data-table__cell data-table__cell--right">ALLOCATED</th>
                      <th className="data-table__cell data-table__cell--right">UNALLOCATED</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayItems.length === 0 ? (
                      <tr><td colSpan={8} style={{ padding: "32px", textAlign: "center", color: "#64748b" }}>No collections match this period.</td></tr>
                    ) : (displayItems as Record<string, unknown>[]).map((line, index) => (
                      <tr key={`${String(line.receiptNumber)}-${index}`}>
                        <td className="data-table__cell">{line.date != null && String(line.date) ? new Date(String(line.date)).toLocaleDateString("en-IN") : "-"}</td>
                        <td className="data-table__cell">{String(line.receiptNumber || "-")}</td>
                        <td className="data-table__cell">{String(line.customerName || "-")}</td>
                        <td className="data-table__cell">{String(line.source || "Customer payment")}</td>
                        <td className="data-table__cell">{String(line.paymentMethod || "-").toUpperCase()}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number(line.amount || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number(line.allocated || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number(line.unallocated || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                  {Boolean(data.totals) && (
                    <tfoot>
                      <tr style={{ background: "#f1f5f9", fontWeight: "bold" }}>
                        <td colSpan={5} style={{ padding: "12px 14px" }}>
                          TOTAL ({Number((data.totals as Record<string, unknown>).count || 0)} receipts)
                        </td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number((data.totals as Record<string, unknown>).amount || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number((data.totals as Record<string, unknown>).allocated || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number((data.totals as Record<string, unknown>).unallocated || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {selectedReport === "reports/expenses" && Array.isArray(data.details) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">DATE</th>
                      <th className="data-table__cell">CATEGORY</th>
                      <th className="data-table__cell">DESCRIPTION</th>
                      <th className="data-table__cell">PAYMENT METHOD</th>
                      <th className="data-table__cell data-table__cell--right">AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayItems.length === 0 ? (
                      <tr><td colSpan={5} style={{ padding: "32px", textAlign: "center", color: "#64748b" }}>No expenses match this period.</td></tr>
                    ) : (displayItems as Record<string, unknown>[]).map((expense, index) => (
                      <tr key={String(expense._id || index)}>
                        <td className="data-table__cell">{expense.expenseDate != null && String(expense.expenseDate) ? new Date(String(expense.expenseDate)).toLocaleDateString("en-IN") : "-"}</td>
                        <td className="data-table__cell">{String(expense.category || "-")}</td>
                        <td className="data-table__cell">{String(expense.description || "-")}</td>
                        <td className="data-table__cell">{String(expense.paymentMode || "-").toUpperCase()}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number(expense.amount || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#f1f5f9", fontWeight: "bold" }}>
                      <td colSpan={4} style={{ padding: "12px 14px" }}>TOTAL EXPENSES</td>
                      <td className="data-table__cell data-table__cell--right">₹ {Number(data.totalExpense || 0).toLocaleString("en-IN")}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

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
                              <strong style={{ color: "#920364" }}>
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
                              <span className="erp-cell-number" style={{ fontWeight: 700, color: "#920364" }}>
                                ₹ {Number(item.totalAmount ?? item.savedRate ?? item.amount ?? 0).toLocaleString("en-IN")}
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
                        <td style={{ padding: "12px 14px", textAlign: "right", color: "#920364", fontSize: "14px" }}>
                          ₹ {Number((data.totals as { amount?: number }).amount).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

              {/* Cash Book & Bank Book */ }
            {(selectedReport === "reports/cash-book" || selectedReport === "reports/bank-book") &&
              Array.isArray(data.lines) && (
                <div className="erp-table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="data-table__cell">DATE</th>
                        <th className="data-table__cell">PARTICULARS</th>
                        <th className="data-table__cell data-table__cell--right">
                          {selectedReport === "reports/bank-book" ? "DEPOSIT (₹)" : "RECEIPT (₹)"}
                        </th>
                        <th className="data-table__cell data-table__cell--right">
                          {selectedReport === "reports/bank-book" ? "WITHDRAWAL (₹)" : "PAYMENT (₹)"}
                        </th>
                        <th className="data-table__cell data-table__cell--right">BALANCE (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(displayItems as Record<string, unknown>[]).map((l, i) => {
                        const inflow = Number(selectedReport === "reports/bank-book" ? l.deposit : l.receipt) || 0;
                        const outflow = Number(selectedReport === "reports/bank-book" ? l.withdrawal : l.payment) || 0;
                        return (
                          <tr key={i}>
                            <td className="data-table__cell">
                              {l.date ? new Date(String(l.date)).toLocaleDateString("en-IN") : "-"}
                            </td>
                            <td className="data-table__cell" style={{ fontWeight: 600, color: "#0f172a" }}>
                              {String(l.particulars || "-")}
                            </td>
                            <td className="data-table__cell data-table__cell--right" style={{ color: "#059669", fontWeight: 600 }}>
                              {inflow > 0 ? `₹ ${inflow.toLocaleString("en-IN")}` : "—"}
                            </td>
                            <td className="data-table__cell data-table__cell--right" style={{ color: "#b91c1c", fontWeight: 600 }}>
                              {outflow > 0 ? `₹ ${outflow.toLocaleString("en-IN")}` : "—"}
                            </td>
                            <td className="data-table__cell data-table__cell--right" style={{ fontWeight: 700, color: "#920364" }}>
                              ₹ {Number(l.balance || 0).toLocaleString("en-IN")}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: "#f1f5f9", fontWeight: "bold" }}>
                        <td colSpan={4} style={{ padding: "12px 14px" }}>CLOSING BALANCE</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#920364" }}>
                          ₹ {Number(data.closingBalance || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

            {/* Salary Register Report */}
            {selectedReport === "reports/salary" && Array.isArray(data.lines) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">EMPLOYEE NAME</th>
                      <th className="data-table__cell">MOBILE</th>
                      <th className="data-table__cell data-table__cell--right">MONTHLY SALARY</th>
                      <th className="data-table__cell data-table__cell--right">ADVANCES</th>
                      <th className="data-table__cell data-table__cell--right">SALARY PAID</th>
                      <th className="data-table__cell data-table__cell--right">REMAINING DUE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(displayItems as Record<string, unknown>[]).map((l, i) => (
                      <tr key={i}>
                        <td className="data-table__cell" style={{ fontWeight: 600 }}>{String(l.employeeName || "-")}</td>
                        <td className="data-table__cell">{String(l.mobileNumber || "-")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number(l.monthlySalary || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#d97706" }}>₹ {Number(l.advances || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#059669" }}>₹ {Number(l.paid || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#b91c1c", fontWeight: 700 }}>₹ {Number(l.remaining || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                  {Boolean(data.totals) && (
                    <tfoot>
                      <tr style={{ background: "#f1f5f9", fontWeight: "bold" }}>
                        <td colSpan={2} style={{ padding: "12px 14px" }}>TOTAL</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number((data.totals as Record<string, unknown>).monthlySalary || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number((data.totals as Record<string, unknown>).advances || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number((data.totals as Record<string, unknown>).paid || 0).toLocaleString("en-IN")}</td>
                        <td className="data-table__cell data-table__cell--right">₹ {Number((data.totals as Record<string, unknown>).remaining || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* Overdue Aging Report */}
            {selectedReport === "reports/overdue" && Array.isArray(data.lines) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">CUSTOMER</th>
                      <th className="data-table__cell">MOBILE</th>
                      <th className="data-table__cell data-table__cell--right">OVERDUE BILLS</th>
                      <th className="data-table__cell">OLDEST DUE DATE</th>
                      <th className="data-table__cell data-table__cell--right">OVERDUE AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayItems.length === 0 ? (
                      <tr><td colSpan={5} style={{ padding: "32px", textAlign: "center", color: "#64748b" }}>No overdue payments.</td></tr>
                    ) : (displayItems as Record<string, unknown>[]).map((l, i) => (
                      <tr key={i}>
                        <td className="data-table__cell" style={{ fontWeight: 600 }}>{String(l.customerName || "-")}</td>
                        <td className="data-table__cell">{String(l.mobileNumber || "-")}</td>
                        <td className="data-table__cell data-table__cell--right">{Number(l.overdueCount || 0)}</td>
                        <td className="data-table__cell">{l.oldestDueDate ? new Date(String(l.oldestDueDate)).toLocaleDateString("en-IN") : "-"}</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#b91c1c", fontWeight: 700 }}>₹ {Number(l.overdueAmount || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Vehicle History Report */}
            {selectedReport === "reports/vehicle-history" && Array.isArray(data.lines) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">VEHICLE NO.</th>
                      <th className="data-table__cell">CUSTOMER</th>
                      <th className="data-table__cell data-table__cell--right">WASHES</th>
                      <th className="data-table__cell">LAST WASH DATE</th>
                      <th className="data-table__cell data-table__cell--right">TOTAL BILLED</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(displayItems as Record<string, unknown>[]).map((l, i) => (
                      <tr key={i}>
                        <td className="data-table__cell"><span className="erp-pill erp-pill--vehicle">{String(l.vehicleNumber || "-")}</span></td>
                        <td className="data-table__cell" style={{ fontWeight: 600 }}>{String(l.customerName || "-")}</td>
                        <td className="data-table__cell data-table__cell--right">{Number(l.washCount || 0)}</td>
                        <td className="data-table__cell">{l.lastWashDate ? new Date(String(l.lastWashDate)).toLocaleDateString("en-IN") : "-"}</td>
                        <td className="data-table__cell data-table__cell--right" style={{ fontWeight: 700, color: "#920364" }}>₹ {Number(l.totalAmount || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Employee Work Report */}
            {selectedReport === "reports/employee-work" && Array.isArray(data.lines) && (
              <div className="erp-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="data-table__cell">EMPLOYEE NAME</th>
                      <th className="data-table__cell">MOBILE</th>
                      <th className="data-table__cell data-table__cell--right">WASHES</th>
                      <th className="data-table__cell data-table__cell--right">WASH VALUE (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(displayItems as Record<string, unknown>[]).map((l, i) => (
                      <tr key={i}>
                        <td className="data-table__cell" style={{ fontWeight: 600 }}>{String(l.employeeName || "-")}</td>
                        <td className="data-table__cell">{String(l.mobileNumber || "-")}</td>
                        <td className="data-table__cell data-table__cell--right">{Number(l.washCount || 0)}</td>
                        <td className="data-table__cell data-table__cell--right" style={{ fontWeight: 700, color: "#920364" }}>₹ {Number(l.totalWashValue || 0).toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Profit & Loss Statement */}
            {selectedReport === "reports/profit-loss" && (
              <div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", padding: "16px" }}>
                  {[
                    { label: "Total Income", value: Number(data.totalIncome || 0), color: "#059669" },
                    { label: "Total Expenses", value: Number(data.totalExpense || 0), color: "#b91c1c" },
                    { label: "Net Profit / (Loss)", value: Number(data.netProfit || 0), color: "#920364" },
                  ].map((card) => (
                    <div key={card.label} style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px" }}>
                      <div style={{ color: "#64748b", fontSize: "12px" }}>{card.label}</div>
                      <strong style={{ display: "block", marginTop: "4px", color: card.color }}>
                        ₹ {card.value.toLocaleString("en-IN")}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="erp-table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="data-table__cell">SECTION</th>
                        <th className="data-table__cell">CODE</th>
                        <th className="data-table__cell">ACCOUNT</th>
                        <th className="data-table__cell data-table__cell--right">AMOUNT (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(displayItems as Record<string, unknown>[]).map((row, i) => (
                        <tr key={i}>
                          <td className="data-table__cell"><span className="erp-pill erp-pill--company">{String(row.section || "-")}</span></td>
                          <td className="data-table__cell" style={{ fontFamily: "monospace" }}>{String(row.code || "-")}</td>
                          <td className="data-table__cell" style={{ fontWeight: 600 }}>{String(row.name || "-")}</td>
                          <td className="data-table__cell data-table__cell--right" style={{ fontWeight: 700 }}>
                            ₹ {Number(row.amount || 0).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: "#f8fafc", fontWeight: 700, borderTop: "2px solid #e2e8f0" }}>
                        <td colSpan={3} className="data-table__cell">TOTAL INCOME</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#059669" }}>
                          ₹ {Number(data.totalIncome || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr style={{ background: "#f8fafc", fontWeight: 700 }}>
                        <td colSpan={3} className="data-table__cell">TOTAL EXPENSES</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#b91c1c" }}>
                          ₹ {Number(data.totalExpense || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr
                        style={{
                          background: Number(data.netProfit || 0) >= 0 ? "#ecfdf5" : "#fef2f2",
                          fontWeight: 800,
                          fontSize: "14px",
                        }}
                      >
                        <td
                          colSpan={3}
                          className="data-table__cell"
                          style={{ color: Number(data.netProfit || 0) >= 0 ? "#065f46" : "#991b1b" }}
                        >
                          {Number(data.netProfit || 0) >= 0 ? "NET PROFIT" : "NET LOSS"}
                        </td>
                        <td
                          className="data-table__cell data-table__cell--right"
                          style={{ color: Number(data.netProfit || 0) >= 0 ? "#047857" : "#b91c1c" }}
                        >
                          ₹ {Math.abs(Number(data.netProfit || 0)).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}

            {/* Balance Sheet Statement */}
            {selectedReport === "reports/balance-sheet" && (
              <div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", padding: "16px" }}>
                  {[
                    { label: "Total Assets", value: `₹ ${Number(data.totalAssets || 0).toLocaleString("en-IN")}`, color: "#920364" },
                    { label: "Total Liabilities", value: `₹ ${Number(data.totalLiabilities || 0).toLocaleString("en-IN")}`, color: "#b91c1c" },
                    { label: "Total Equity (incl. Profit)", value: `₹ ${Number(data.totalEquity || 0).toLocaleString("en-IN")}`, color: "#059669" },
                    { label: "Balance Check", value: data.balanced ? "Balanced" : "Mismatch", color: data.balanced ? "#059669" : "#b91c1c" },
                  ].map((card) => (
                    <div key={card.label} style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px" }}>
                      <div style={{ color: "#64748b", fontSize: "12px" }}>{card.label}</div>
                      <strong style={{ display: "block", marginTop: "4px", color: card.color }}>{card.value}</strong>
                    </div>
                  ))}
                </div>
                <div className="erp-table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="data-table__cell">SECTION</th>
                        <th className="data-table__cell">CODE</th>
                        <th className="data-table__cell">ACCOUNT</th>
                        <th className="data-table__cell data-table__cell--right">AMOUNT (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(displayItems as Record<string, unknown>[]).map((row, i) => (
                        <tr key={i}>
                          <td className="data-table__cell"><span className="erp-pill erp-pill--company">{String(row.section || "-")}</span></td>
                          <td className="data-table__cell" style={{ fontFamily: "monospace" }}>{String(row.code || "-")}</td>
                          <td className="data-table__cell" style={{ fontWeight: 600 }}>{String(row.name || "-")}</td>
                          <td className="data-table__cell data-table__cell--right" style={{ fontWeight: 700 }}>
                            ₹ {Number(row.amount || 0).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: "#f8fafc", fontWeight: 700, borderTop: "2px solid #e2e8f0" }}>
                        <td colSpan={3} className="data-table__cell">TOTAL INCOME</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#059669" }}>
                          ₹ {Number(data.totalIncome || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr style={{ background: "#f8fafc", fontWeight: 700 }}>
                        <td colSpan={3} className="data-table__cell">TOTAL EXPENSES</td>
                        <td className="data-table__cell data-table__cell--right" style={{ color: "#b91c1c" }}>
                          ₹ {Number(data.totalExpense || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr
                        style={{
                          background: Number(data.netProfit || 0) >= 0 ? "#ecfdf5" : "#fef2f2",
                          fontWeight: 800,
                          fontSize: "14px",
                        }}
                      >
                        <td
                          colSpan={3}
                          className="data-table__cell"
                          style={{ color: Number(data.netProfit || 0) >= 0 ? "#065f46" : "#991b1b" }}
                        >
                          {Number(data.netProfit || 0) >= 0 ? "NET PROFIT" : "NET LOSS"}
                        </td>
                        <td
                          className="data-table__cell data-table__cell--right"
                          style={{ color: Number(data.netProfit || 0) >= 0 ? "#047857" : "#b91c1c" }}
                        >
                          ₹ {Math.abs(Number(data.netProfit || 0)).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}

            {/* Cash Flow Statement */}
            {selectedReport === "reports/cash-flow" && Array.isArray(data.activities) && (
              <div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", padding: "16px" }}>
                  {[
                    { label: "Opening Cash & Bank", value: Number(data.openingBalance || 0) },
                    { label: "Net Change", value: Number(data.netChange || 0) },
                    { label: "Closing Cash & Bank", value: Number(data.closingBalance || 0) },
                  ].map((card) => (
                    <div key={card.label} style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px" }}>
                      <div style={{ color: "#64748b", fontSize: "12px" }}>{card.label}</div>
                      <strong style={{ display: "block", marginTop: "4px", color: "#0f172a" }}>
                        ₹ {card.value.toLocaleString("en-IN")}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="erp-table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="data-table__cell">ACTIVITY</th>
                        <th className="data-table__cell">DATE</th>
                        <th className="data-table__cell">PARTICULARS</th>
                        <th className="data-table__cell data-table__cell--right">INFLOW (₹)</th>
                        <th className="data-table__cell data-table__cell--right">OUTFLOW (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(displayItems as Record<string, unknown>[]).map((l, i) => (
                        <tr key={i}>
                          <td className="data-table__cell">{String(l.activity || "-")}</td>
                          <td className="data-table__cell">{l.date ? new Date(String(l.date)).toLocaleDateString("en-IN") : "-"}</td>
                          <td className="data-table__cell" style={{ fontWeight: 600 }}>{String(l.particulars || l.account || "-")}</td>
                          <td className="data-table__cell data-table__cell--right" style={{ color: "#059669" }}>
                            {Number(l.inflow) > 0 ? `₹ ${Number(l.inflow).toLocaleString("en-IN")}` : "—"}
                          </td>
                          <td className="data-table__cell data-table__cell--right" style={{ color: "#b91c1c" }}>
                            {Number(l.outflow) > 0 ? `₹ ${Number(l.outflow).toLocaleString("en-IN")}` : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Trial Balance / Voucher & Day Book Display */}
            {(selectedReport === "reports/trial-balance" ||
              selectedReport === "reports/day-book" ||
              selectedReport === "reports/voucher-register") &&
              Array.isArray(data.lines) && (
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
                                {String(l.code || l.accountCode || l.voucherNumber || "-")}
                              </span>
                            </td>
                            <td className="data-table__cell" style={{ fontWeight: 600, color: "#0f172a" }}>
                              {String(l.name || l.accountName || l.narration || "-")}
                            </td>
                            <td className="data-table__cell data-table__cell--center">
                              <span className="erp-pill erp-pill--vehicle" style={{ textTransform: "uppercase" }}>
                                {String(l.type || l.voucherType || "-")}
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
                                <span style={{ color: "#920364", fontWeight: 600 }}>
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
                          <td style={{ padding: "12px 14px", textAlign: "right", color: "#920364", fontSize: "14px" }}>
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
                          <span className="erp-cell-number" style={{ fontWeight: 700, color: "#920364" }}>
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
            {selectedReport === "reports/customer-wise" &&
              (Array.isArray(data.byCustomer) || Array.isArray(data.lines)) && (
                <div className="erp-table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="data-table__cell">CUSTOMER / COMPANY</th>
                        <th className="data-table__cell data-table__cell--right">OPENING BAL.</th>
                        <th className="data-table__cell data-table__cell--right">WASH COUNT</th>
                        <th className="data-table__cell data-table__cell--right">TOTAL TURNOVER</th>
                        <th className="data-table__cell data-table__cell--right">COLLECTIONS</th>
                        <th className="data-table__cell data-table__cell--right">OUTSTANDING DUE</th>
                        <th className="data-table__cell">DETAILS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(displayItems as Record<string, unknown>[]).map((row, i) => (
                        <tr key={String(row.customerId || i)}>
                          <td className="data-table__cell">
                            <strong style={{ color: "#0f172a" }}>{String(row.customerName || row.name)}</strong>
                          </td>
                          <td className="data-table__cell data-table__cell--right">
                            ₹ {Number(row.openingBalance || 0).toLocaleString("en-IN")}
                          </td>
                          <td className="data-table__cell data-table__cell--right">{Number(row.count || 0)}</td>
                          <td className="data-table__cell data-table__cell--right">
                            ₹ {Number(row.turnover ?? row.totalAmount ?? row.amount ?? 0).toLocaleString("en-IN")}
                          </td>
                          <td className="data-table__cell data-table__cell--right" style={{ color: "#059669" }}>
                            ₹ {Number(row.paid ?? row.payments ?? 0).toLocaleString("en-IN")}
                          </td>
                          <td className="data-table__cell data-table__cell--right">
                            <span
                              className="erp-cell-number"
                              style={{
                                color: Number(row.outstanding || 0) > 0 ? "#b91c1c" : "#920364",
                                fontWeight: 700,
                              }}
                            >
                              ₹ {Number(row.outstanding || 0).toLocaleString("en-IN")}
                            </span>
                          </td>
                          <td className="data-table__cell">
                            {row.customerId ? (
                              <Link
                                href={`/ledger?customerId=${encodeURIComponent(String(row.customerId))}`}
                                className="erp-btn erp-btn--secondary"
                                style={{ padding: "5px 10px", fontSize: "12px", whiteSpace: "nowrap" }}
                              >
                                View vehicle-wise ledger
                              </Link>
                            ) : (
                              <span style={{ color: "#64748b", fontSize: "12px" }}>Details unavailable</span>
                            )}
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
