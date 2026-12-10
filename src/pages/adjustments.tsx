import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/router";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid, { type StatItem } from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpDrawer from "@/components/common/ErpDrawer";
import ErpSelect, { type SelectOption } from "@/components/common/ErpSelect";
import ErpDatePicker from "@/components/common/ErpDatePicker";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import DataTable from "@/components/common/DataTable";
import IconActionButton from "@/components/common/IconActionButton";
import Button from "@/components/common/Button";
import { EyeIcon, PlusIcon, PrintIcon, XIcon } from "@/components/common/Icons";
import {
  ApiError,
  apiRequest,
  cancelAdjustment,
  createAdjustment,
  getAdjustments,
  getBusinessResource,
  type AdjustmentAccountRef,
  type AdjustmentCategory,
  type AdjustmentRecord,
  type AdjustmentSummary,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { markDataChangeHandled, useAutoRefresh } from "@/lib/use-auto-refresh";
import {
  exportToCsv,
  exportToExcel,
  printDataDocument,
  printRecordDocument,
  type PrintColumn,
} from "@/lib/export-utils";
import { toast } from "react-toastify";

type CustomerOption = { _id: string; name: string; mobileNumber?: string; status?: string };
type EmployeeOption = { _id: string; name: string; mobileNumber?: string; monthlySalary?: number; status?: string };
type BankOption = { _id: string; bankName: string; accountName: string; active?: boolean };

type PendingBill = {
  _id: string;
  entryNumber: string;
  entryDate: string;
  vehicleNumber?: string;
  washTypeName?: string;
  totalAmount: number;
  outstanding: number;
};

type CustomerSnapshot = {
  outstanding: number;
  advance: number;
  creditLimit: number;
  creditUsed: number;
  creditRemaining: number | null;
  pendingEntries: PendingBill[];
};

type EmployeeMonthSnapshot = {
  monthlySalary: number;
  advances: number;
  paid: number;
  additions: number;
  deductions: number;
  remaining: number;
};

const CATEGORY_TABS: { key: "all" | AdjustmentCategory; label: string }[] = [
  { key: "all", label: "All" },
  { key: "customer", label: "Customer" },
  { key: "employee", label: "Employee" },
  { key: "cash_bank", label: "Cash & Bank" },
];

const CATEGORY_LABELS: Record<AdjustmentCategory, string> = {
  customer: "Customer",
  employee: "Employee",
  cash_bank: "Cash & Bank",
  general: "Other Account",
};

const DIRECTION_LABELS: Record<AdjustmentRecord["direction"], string> = {
  credit: "Reduce Due / Discount (−)",
  debit: "Add Charge / Refund (+)",
  addition: "Bonus / Extra Pay (+)",
  deduction: "Salary Cut / Recovery (−)",
  increase: "Add Money (+)",
  decrease: "Deduct Money (−)",
  debit_credit: "Account Balance Update",
};

const SETTLEMENT_LABELS: Record<AdjustmentRecord["settlementMode"], string> = {
  account: "Balance Only (No Cash/Bank)",
  cash: "Cash",
  upi: "UPI",
  bank: "Bank",
};

function money(value: number): string {
  return `₹ ${Number(value || 0).toLocaleString("en-IN")}`;
}

function defaultDirectionFor(category: AdjustmentCategory): AdjustmentRecord["direction"] {
  if (category === "customer") return "credit";
  if (category === "employee") return "addition";
  if (category === "cash_bank") return "decrease";
  return "debit_credit";
}

function defaultSettlementFor(category: AdjustmentCategory): AdjustmentRecord["settlementMode"] {
  return category === "cash_bank" ? "cash" : "account";
}

function accountEffectLabel(
  account: AdjustmentAccountRef | null | undefined,
  isDebit: boolean,
): string {
  if (!account) return isDebit ? "Debit Account" : "Credit Account";
  const increasesOnDebit = account.type === "asset" || account.type === "expense";
  const increases = isDebit === increasesOnDebit;
  return `${account.name} (${increases ? "↑ +" : "↓ −"})`;
}

function targetDisplayName(item: AdjustmentRecord): string {
  if (item.category === "customer") return item.customerId?.name || "Customer";
  if (item.category === "employee") {
    const emp = item.employeeId?.name || "Employee";
    return item.month ? `${emp} (${item.month})` : emp;
  }
  if (item.category === "cash_bank") {
    if (item.settlementMode === "cash") return "Cash in Hand";
    return item.bankAccountId
      ? `${item.bankAccountId.bankName} — ${item.bankAccountId.accountName}`
      : "Bank Account";
  }
  const left = accountEffectLabel(item.debitAccountId, true);
  const right = accountEffectLabel(item.creditAccountId, false);
  return `${left} • ${right}`;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function AdjustmentsPage() {
  const router = useRouter();
  const { can } = useAuth();
  const canCreate = can("adjustmentPayments", "create");
  const canDelete = can("adjustmentPayments", "delete");
  const canViewCustomers = can("customers", "view");
  const canViewLedger = can("customerLedger", "view");
  const canViewEmployees = can("employees", "view");
  const canViewSalary = can("salary", "view");
  const canViewBanks = can("cashBank", "view");
  const canCreateCashBank = can("cashBank", "create");

  const [items, setItems] = useState<AdjustmentRecord[]>([]);
  const [summary, setSummary] = useState<AdjustmentSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<"all" | AdjustmentCategory>("all");
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState({ from: "", to: "" });
  const [statusFilter, setStatusFilter] = useState("all");
  const [statusFilterDraft, setStatusFilterDraft] = useState("all");
  const [directionFilter, setDirectionFilter] = useState("all");
  const [directionFilterDraft, setDirectionFilterDraft] = useState("all");

  // Master references for drawer
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankOption[]>([]);

  // Drawer form states
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [category, setCategory] = useState<AdjustmentCategory>("customer");
  const [direction, setDirection] = useState<AdjustmentRecord["direction"]>("credit");
  const [settlementMode, setSettlementMode] = useState<AdjustmentRecord["settlementMode"]>("account");
  const [amount, setAmount] = useState("");
  const [adjustmentDate, setAdjustmentDate] = useState(() => todayIso());
  const [reason, setReason] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [bankAccountId, setBankAccountId] = useState("");
  const [allocationsMap, setAllocationsMap] = useState<Record<string, number>>({});
  const [showBillAllocations, setShowBillAllocations] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  // Live party balances
  const [customerSnapshot, setCustomerSnapshot] = useState<CustomerSnapshot | null>(null);
  const [employeeSnapshot, setEmployeeSnapshot] = useState<EmployeeMonthSnapshot | null>(null);

  // Detail & delete dialogs
  const [viewItem, setViewItem] = useState<AdjustmentRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdjustmentRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadAdjustments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdjustments({
        from: dateRange.from || undefined,
        to: dateRange.to || undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
        direction: directionFilter !== "all" ? directionFilter : undefined,
      });
      setItems(res.items || []);
      setSummary(res.summary || null);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not load adjustment payments.");
    } finally {
      setLoading(false);
    }
  }, [dateRange.from, dateRange.to, statusFilter, directionFilter]);

  const loadMasterLists = useCallback(async () => {
    const [custRes, empRes, bankRes] = await Promise.all([
        canViewCustomers
          ? getBusinessResource<CustomerOption>("customers", { limit: 100 }).catch(() => ({ items: [] as CustomerOption[] }))
          : Promise.resolve({ items: [] as CustomerOption[] }),
        canViewEmployees
          ? getBusinessResource<EmployeeOption>("employees", { limit: 100 }).catch(() => ({ items: [] as EmployeeOption[] }))
          : Promise.resolve({ items: [] as EmployeeOption[] }),
        canViewBanks
          ? getBusinessResource<BankOption>("bank-accounts", { limit: 100 }).catch(() => ({ items: [] as BankOption[] }))
          : Promise.resolve({ items: [] as BankOption[] }),
      ]);
    setCustomers(("items" in custRes ? custRes.items : []).filter((c) => c.status !== "inactive"));
    setEmployees(("items" in empRes ? empRes.items : []).filter((e) => e.status !== "inactive"));
    setBankAccounts(("items" in bankRes ? bankRes.items : []).filter((b) => b.active !== false));
  }, [canViewCustomers, canViewEmployees, canViewBanks]);

  useEffect(() => {
    void Promise.resolve().then(loadAdjustments);
  }, [loadAdjustments]);

  useEffect(() => {
    void Promise.resolve().then(loadMasterLists);
  }, [loadMasterLists]);

  useAutoRefresh(loadAdjustments, { intervalMs: 0 });

  const fetchCustomerSnapshot = useCallback(async (id: string) => {
    if (!id || !canViewLedger) {
      setCustomerSnapshot(null);
      return;
    }
    try {
      const data = await apiRequest<{
        outstanding?: number;
        advance?: number;
        creditLimit?: number;
        creditUsed?: number;
        creditRemaining?: number | null;
        pendingEntries?: PendingBill[];
      }>(`ledger/${encodeURIComponent(id)}`);
      setCustomerSnapshot({
        outstanding: Number(data.outstanding || 0),
        advance: Number(data.advance || 0),
        creditLimit: Number(data.creditLimit || 0),
        creditUsed: Number(data.creditUsed || 0),
        creditRemaining: data.creditRemaining ?? null,
        pendingEntries: data.pendingEntries || [],
      });
    } catch {
      setCustomerSnapshot(null);
    }
  }, [canViewLedger]);

  const fetchEmployeeSnapshot = useCallback(async (empId: string, targetMonth: string) => {
    if (!empId || !targetMonth || !canViewSalary) {
      setEmployeeSnapshot(null);
      return;
    }
    try {
      const data = await apiRequest<{
        rows?: {
          employee?: { _id?: string };
          monthlySalary?: number;
          advances?: number;
          paid?: number;
          additions?: number;
          deductions?: number;
          remaining?: number;
        }[];
      }>(`salary/register?month=${encodeURIComponent(targetMonth)}`);
      const row = (data.rows || []).find((r) => String(r.employee?._id) === empId);
      if (!row) {
        setEmployeeSnapshot(null);
        return;
      }
      setEmployeeSnapshot({
        monthlySalary: Number(row.monthlySalary || 0),
        advances: Number(row.advances || 0),
        paid: Number(row.paid || 0),
        additions: Number(row.additions || 0),
        deductions: Number(row.deductions || 0),
        remaining: Number(row.remaining || 0),
      });
    } catch {
      setEmployeeSnapshot(null);
    }
  }, [canViewSalary]);

  function openNewDrawer(preset?: {
    category?: AdjustmentCategory;
    customerId?: string;
    employeeId?: string;
    month?: string;
  }) {
    const nextCat =
      preset?.category ??
      (activeTab === "all" || activeTab === "general" ? "customer" : activeTab);
    setCategory(nextCat);
    setDirection(defaultDirectionFor(nextCat));
    setSettlementMode(defaultSettlementFor(nextCat));
    setAmount("");
    setAdjustmentDate(todayIso());
    setReason("");
    setCustomerId(preset?.customerId || "");
    setEmployeeId(preset?.employeeId || "");
    setMonth(preset?.month || new Date().toISOString().slice(0, 7));
    setBankAccountId("");
    setAllocationsMap({});
    setShowBillAllocations(false);
    setFieldErrors({});
    setSubmitError("");
    setCustomerSnapshot(null);
    setEmployeeSnapshot(null);
    setIsDrawerOpen(true);
    if (preset?.customerId) void fetchCustomerSnapshot(preset.customerId);
    if (preset?.employeeId) {
      void fetchEmployeeSnapshot(
        preset.employeeId,
        preset.month || new Date().toISOString().slice(0, 7),
      );
    }
  }

  // Deep-link prefill from /ledger or /salary
  const queryAppliedRef = useRef("");
  useEffect(() => {
    if (!router.isReady || !canCreate) return;
    const rawCat = typeof router.query.category === "string" ? router.query.category : "";
    const rawCust = typeof router.query.customerId === "string" ? router.query.customerId : "";
    const rawEmp = typeof router.query.employeeId === "string" ? router.query.employeeId : "";
    const rawMonth = typeof router.query.month === "string" ? router.query.month : "";
    const sig = `${rawCat}|${rawCust}|${rawEmp}|${rawMonth}`;
    if (!rawCat || sig === queryAppliedRef.current) return;
    if (!["customer", "employee", "cash_bank"].includes(rawCat)) return;
    queryAppliedRef.current = sig;
    void Promise.resolve().then(() => {
      openNewDrawer({
        category: rawCat as AdjustmentCategory,
        customerId: rawCust || undefined,
        employeeId: rawEmp || undefined,
        month: rawMonth || undefined,
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.category, router.query.customerId, router.query.employeeId, router.query.month, canCreate]);

  function handleCategoryChange(nextCat: AdjustmentCategory) {
    setCategory(nextCat);
    setDirection(defaultDirectionFor(nextCat));
    setSettlementMode(defaultSettlementFor(nextCat));
    setBankAccountId("");
    setAllocationsMap({});
    setShowBillAllocations(false);
    setFieldErrors({});
    setSubmitError("");
  }

  function clearFieldError(name: string) {
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    setSubmitError("");

    const errors: Record<string, string> = {};
    const numAmount = Number(amount);
    if (!amount.trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      errors.amount = "Enter a valid positive amount.";
    }
    if (!reason.trim() || reason.trim().length < 2) {
      errors.reason = "Reason / narration is required.";
    }

    if (category === "customer") {
      if (!customerId) errors.customerId = "Select a customer.";
      if (settlementMode !== "account" && !canCreateCashBank) {
        errors.settlementMode = "You need Cash & Bank create permission for cash/UPI/bank settlements.";
      }
      if ((settlementMode === "upi" || settlementMode === "bank") && !bankAccountId) {
        errors.bankAccountId = "Select a bank account.";
      }
      const allocSum = Object.values(allocationsMap).reduce((sum, v) => sum + (Number(v) || 0), 0);
      if (direction === "credit" && allocSum - numAmount > 0.01) {
        errors.allocations = "Allocated bill total cannot exceed adjustment amount.";
      }
    } else if (category === "employee") {
      if (!employeeId) errors.employeeId = "Select an employee.";
      if (!/^\d{4}-\d{2}$/.test(month)) errors.month = "Select a salary month.";
      if (settlementMode !== "account" && !canCreateCashBank) {
        errors.settlementMode = "You need Cash & Bank create permission for cash/UPI/bank settlements.";
      }
      if ((settlementMode === "upi" || settlementMode === "bank") && !bankAccountId) {
        errors.bankAccountId = "Select a bank account.";
      }
    } else if (category === "cash_bank") {
      if (!canCreateCashBank) {
        errors.settlementMode = "You need Cash & Bank create permission.";
      }
      if ((settlementMode === "upi" || settlementMode === "bank") && !bankAccountId) {
        errors.bankAccountId = "Select a bank account.";
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const allocations =
      category === "customer" && direction === "credit"
        ? Object.entries(allocationsMap)
          .filter(([, val]) => Number(val) > 0)
          .map(([washEntryId, val]) => ({ washEntryId, amount: Number(val) }))
        : undefined;

    savingRef.current = true;
    setIsSaving(true);
    try {
      await createAdjustment({
        category,
        direction,
        settlementMode,
        amount: numAmount,
        adjustmentDate,
        reason: reason.trim(),
        customerId: category === "customer" ? customerId : undefined,
        allocations,
        employeeId: category === "employee" ? employeeId : undefined,
        month: category === "employee" ? month : undefined,
        bankAccountId:
          settlementMode === "upi" || settlementMode === "bank"
            ? bankAccountId || undefined
            : undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      toast.success("Adjustment payment recorded and accounts updated.");
      markDataChangeHandled();
      setIsDrawerOpen(false);
      await loadAdjustments();
    } catch (error) {
      setSubmitError(
        error instanceof ApiError ? error.message : "Could not save adjustment payment.",
      );
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await cancelAdjustment(pendingDelete._id);
      toast.success(
        `Adjustment ${pendingDelete.adjustmentNumber} and all linked passbook, ledger, and journal entries deleted.`,
      );
      markDataChangeHandled();
      setPendingDelete(null);
      await loadAdjustments();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not delete adjustment.");
    } finally {
      setIsDeleting(false);
    }
  }

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (activeTab !== "all" && item.category !== activeTab) return false;
      if (!q) return true;
      return (
        item.adjustmentNumber.toLowerCase().includes(q) ||
        item.reason.toLowerCase().includes(q) ||
        targetDisplayName(item).toLowerCase().includes(q) ||
        (item.journalId?.voucherNumber || "").toLowerCase().includes(q)
      );
    });
  }, [items, activeTab, search]);

  const stats: StatItem[] = useMemo(() => {
    const s = summary;
    const customerNet = (s?.customerCreditTotal ?? 0) + (s?.customerDebitTotal ?? 0);
    const employeeNet = (s?.employeeAdditionTotal ?? 0) + (s?.employeeDeductionTotal ?? 0);
    const cashBankNet = (s?.cashBankIncreaseTotal ?? 0) + (s?.cashBankDecreaseTotal ?? 0);
    return [
      { label: "ACTIVE ADJUSTMENTS", value: s?.totalActiveCount ?? 0, highlight: true },
      { label: "CUSTOMER ADJUSTMENTS", value: money(customerNet), color: "teal" },
      { label: "EMPLOYEE / SALARY ADJ.", value: money(employeeNet), color: "blue" },
      { label: "CASH & BANK ADJ.", value: money(cashBankNet) },
    ];
  }, [summary]);

  const customerOptions: SelectOption[] = useMemo(
    () =>
      customers.map((c) => ({
        value: c._id,
        label: c.mobileNumber ? `${c.name} · ${c.mobileNumber}` : c.name,
      })),
    [customers],
  );

  const employeeOptions: SelectOption[] = useMemo(
    () =>
      employees.map((e) => ({
        value: e._id,
        label: e.monthlySalary
          ? `${e.name} (₹${Number(e.monthlySalary).toLocaleString("en-IN")})`
          : e.name,
      })),
    [employees],
  );

  const bankOptions: SelectOption[] = useMemo(
    () =>
      bankAccounts.map((b) => ({
        value: b._id,
        label: `${b.bankName} — ${b.accountName}`,
      })),
    [bankAccounts],
  );

  const accountingPreview = useMemo(() => {
    const amtText = Number(amount) > 0 ? money(Number(amount)) : "₹ 0";
    if (category === "customer") {
      if (direction === "credit") {
        if (settlementMode === "account") {
          return `Customer due reduces by ${amtText} (no cash or bank change).`;
        }
        return `Customer due reduces by ${amtText} and ${SETTLEMENT_LABELS[settlementMode]} increases by ${amtText}.`;
      }
      if (settlementMode === "account") {
        return `Customer due increases by ${amtText} (extra charge added).`;
      }
      return `${amtText} given/refunded via ${SETTLEMENT_LABELS[settlementMode]} and customer balance adjusts by ${amtText}.`;
    }
    if (category === "employee") {
      if (settlementMode === "account") {
        return direction === "addition"
          ? `Adds ${amtText} bonus to ${month} salary payable (paid later with salary).`
          : `Deducts ${amtText} from ${month} salary payable.`;
      }
      return direction === "addition"
        ? `Pays ${amtText} bonus now via ${SETTLEMENT_LABELS[settlementMode]}.`
        : `Receives ${amtText} recovery from staff via ${SETTLEMENT_LABELS[settlementMode]}.`;
    }
  return direction === "increase"
    ? `${SETTLEMENT_LABELS[settlementMode]} balance increases (+) by ${amtText}.`
    : `${SETTLEMENT_LABELS[settlementMode]} balance decreases (−) by ${amtText}.`;
}, [category, direction, settlementMode, amount, month]);

const buildExportRows = () => {
  const cols: PrintColumn[] = [
    { id: "number", header: "Adjustment No", align: "left" },
    { id: "date", header: "Date", align: "left" },
    { id: "category", header: "Category", align: "left" },
    { id: "party", header: "Party / Account", align: "left" },
    { id: "type", header: "Direction & Mode", align: "left" },
    { id: "amount", header: "Amount", align: "right" },
    { id: "voucher", header: "Voucher", align: "left" },
    { id: "status", header: "Status", align: "center" },
  ];
  const rows = filteredItems.map((item) => [
    item.adjustmentNumber,
    item.adjustmentDate ? new Date(item.adjustmentDate).toLocaleDateString("en-IN") : "-",
    CATEGORY_LABELS[item.category],
    targetDisplayName(item),
    `${DIRECTION_LABELS[item.direction]} · ${SETTLEMENT_LABELS[item.settlementMode]}`,
    money(item.amount),
    item.journalId?.voucherNumber || "Register only",
    item.status.toUpperCase(),
  ]);
  return { cols, rows };
};

function handleExportCsv(format: "csv" | "excel" = "csv") {
  if (filteredItems.length === 0) return;
  const { cols, rows } = buildExportRows();
  (format === "excel" ? exportToExcel : exportToCsv)(
    `adjustment_payments_${todayIso()}`,
    cols.map((c) => c.header),
    rows,
  );
}

function handleExportPdf() {
  if (filteredItems.length === 0) return;
  const { cols, rows } = buildExportRows();
  const activeTotal = filteredItems
    .filter((item) => item.status !== "cancelled")
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  printDataDocument({
    title: "Adjustment Payments Register",
    subtitle: "Customer, Employee, Cash/Bank & General Account Adjustments",
    metadata: {
      "Category Tab": CATEGORY_TABS.find((t) => t.key === activeTab)?.label || "All",
      "Date Range": dateRange.from || dateRange.to
        ? `${dateRange.from || "Start"} to ${dateRange.to || "Today"}`
        : "All dates",
      "Total Records": filteredItems.length,
    },
    columns: cols,
    rows,
    summaryRows: [{ label: "Active Adjustments Total", value: money(activeTotal) }],
    action: "pdf",
  });
}

function handlePrintVoucher(item: AdjustmentRecord) {
  printRecordDocument({
    title: `Adjustment Voucher — ${item.adjustmentNumber}`,
    subtitle: `${CATEGORY_LABELS[item.category]} · ${DIRECTION_LABELS[item.direction]}`,
    fields: [
      { label: "Adjustment No", value: item.adjustmentNumber },
      {
        label: "Date",
        value: item.adjustmentDate
          ? new Date(item.adjustmentDate).toLocaleDateString("en-IN")
          : "-",
      },
      { label: "Category", value: CATEGORY_LABELS[item.category] },
      { label: "Party / Target", value: targetDisplayName(item) },
      { label: "Direction", value: DIRECTION_LABELS[item.direction] },
      { label: "Settlement Mode", value: SETTLEMENT_LABELS[item.settlementMode] },
      { label: "Amount", value: money(item.amount) },
      { label: "Reason", value: item.reason },
      { label: "Accounting Voucher", value: item.journalId?.voucherNumber || "Salary Register only" },
      { label: "Status", value: item.status.toUpperCase() },
      ...(item.createdBy?.displayName
        ? [{ label: "Recorded By", value: item.createdBy.displayName }]
        : []),
    ],
  });
}

const columns = [
  {
    id: "number",
    header: "Adjustment No",
    cell: (item: AdjustmentRecord) => (
      <div>
        <strong className="erp-cell-number">{item.adjustmentNumber}</strong>
        <div style={{ fontSize: "11px", color: "#64748b" }}>
          {item.adjustmentDate
            ? new Date(item.adjustmentDate).toLocaleDateString("en-IN")
            : "-"}
        </div>
      </div>
    ),
  },
  {
    id: "category",
    header: "Category",
    cell: (item: AdjustmentRecord) => (
      <span className="erp-type-badge">{CATEGORY_LABELS[item.category]}</span>
    ),
  },
  {
    id: "party",
    header: "Party / Account",
    cell: (item: AdjustmentRecord) => (
      <div>
        <strong style={{ color: "#0f172a" }}>{targetDisplayName(item)}</strong>
        <div style={{ fontSize: "11.5px", color: "#64748b" }}>{item.reason}</div>
      </div>
    ),
  },
  {
    id: "mode",
    header: "Type & Mode",
    cell: (item: AdjustmentRecord) => (
      <div style={{ fontSize: "12px" }}>
        <div style={{ fontWeight: 600, color: "#1e293b" }}>
          {DIRECTION_LABELS[item.direction]}
        </div>
        <div style={{ fontSize: "11px", color: "#64748b" }}>
          {SETTLEMENT_LABELS[item.settlementMode]}
        </div>
      </div>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    align: "right" as const,
    cell: (item: AdjustmentRecord) => {
      const isCreditSide =
        item.direction === "credit" ||
        item.direction === "addition" ||
        item.direction === "increase";
      return (
        <span
          className="erp-cell-number"
          style={{
            fontWeight: 700,
            color:
              item.status === "cancelled"
                ? "#94a3b8"
                : isCreditSide
                  ? "#0f766e"
                  : "#b91c1c",
            textDecoration: item.status === "cancelled" ? "line-through" : "none",
            whiteSpace: "nowrap",
          }}
        >
          {money(item.amount)}
        </span>
      );
    },
  },
  {
    id: "voucher",
    header: "Journal",
    cell: (item: AdjustmentRecord) => (
      <span className="erp-cell-number" style={{ fontSize: "12px", color: "#475569" }}>
        {item.journalId?.voucherNumber || "Salary Reg."}
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (item: AdjustmentRecord) => (
      <ErpStatusBadge status={item.status} label={item.status.toUpperCase()} />
    ),
  },
  {
    id: "actions",
    header: "Actions",
    align: "right" as const,
    cell: (item: AdjustmentRecord) => (
      <div style={{ display: "flex", gap: "6px", justifyContent: "flex-end" }}>
        <button
          type="button"
          className="erp-icon-btn"
          title="View adjustment details"
          aria-label="View adjustment details"
          onClick={() => setViewItem(item)}
        >
          <EyeIcon size={15} />
        </button>
        <button
          type="button"
          className="erp-icon-btn"
          title="Print adjustment voucher"
          aria-label="Print adjustment voucher"
          onClick={() => handlePrintVoucher(item)}
        >
          <PrintIcon size={15} />
        </button>
        {canDelete && (
          <IconActionButton
            action="delete"
            title="Delete adjustment and remove from bank, passbook, ledger & books"
            onClick={() => setPendingDelete(item)}
          />
        )}
      </div>
    ),
  },
];

const tabCount = (tab: "all" | AdjustmentCategory) =>
  tab === "all"
    ? items.length
    : items.filter((item) => item.category === tab).length;

return (
  <div className="erp-module">
    <ErpPageHeader
      title="Adjustments"
      description="Easily adjust customer dues, employee salary bonuses/deductions, and cash or bank balances."
    />

    <ErpStatsGrid stats={stats} />

    <div className="erp-tabs" role="tablist" aria-label="Adjustment categories">
      {CATEGORY_TABS.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.key}
          className={`erp-tab ${activeTab === tab.key ? "erp-tab--active" : ""}`}
          onClick={() => setActiveTab(tab.key)}
        >
          {tab.label} ({tabCount(tab.key)})
        </button>
      ))}
    </div>

    <ErpToolbar
      search={search}
      onSearchChange={setSearch}
      searchPlaceholder="Search adjustment no, party, account, or reason..."
      dateRange={dateRange}
      onDateRangeChange={setDateRange}
      onExportCsv={filteredItems.length > 0 ? handleExportCsv : undefined}
      onExportExcel={filteredItems.length > 0 ? () => handleExportCsv("excel") : undefined}
      onExportPdf={filteredItems.length > 0 ? handleExportPdf : undefined}
      activeFilterCount={(statusFilter === "all" ? 0 : 1) + (directionFilter === "all" ? 0 : 1)}
      onFilterOpen={() => {
        setStatusFilterDraft(statusFilter);
        setDirectionFilterDraft(directionFilter);
      }}
      onClearFilters={() => {
        setStatusFilterDraft("all");
        setDirectionFilterDraft("all");
      }}
      onApplyFilters={() => {
        setStatusFilter(statusFilterDraft);
        setDirectionFilter(directionFilterDraft);
      }}
      extraFilters={
        <>
          <div className="erp-toolbar-filter-control">
            <label htmlFor="adj-status-filter">Status</label>
            <ErpSelect
              id="adj-status-filter"
              value={statusFilterDraft}
              onChange={setStatusFilterDraft}
              options={[
                { value: "all", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "cancelled", label: "Cancelled" },
              ]}
            />
          </div>
          <div className="erp-toolbar-filter-control">
            <label htmlFor="adj-direction-filter">Type</label>
            <ErpSelect
              id="adj-direction-filter"
              value={directionFilterDraft}
              onChange={setDirectionFilterDraft}
              options={[
                { value: "all", label: "All types" },
                { value: "credit", label: "Customer: Reduce Due / Discount" },
                { value: "debit", label: "Customer: Add Charge / Refund" },
                { value: "addition", label: "Employee: Bonus / Extra Pay" },
                { value: "deduction", label: "Employee: Salary Cut / Recovery" },
                { value: "increase", label: "Cash/Bank: Add Money" },
                { value: "decrease", label: "Cash/Bank: Deduct Money" },
              ]}
            />
          </div>
        </>
      }
      primaryAction={
        canCreate ? (
          <Button
            type="button"
            className="erp-btn erp-btn--primary"
            onClick={() => openNewDrawer()}
          >
            <PlusIcon size={16} />
            <span>New Adjustment</span>
          </Button>
        ) : undefined
      }
    />

    <div className="erp-card">
      <div className="erp-table-container">
        <DataTable
          caption="Adjustment payments register"
          columns={columns}
          loading={loading}
          rows={filteredItems}
          getRowKey={(r) => r._id}
          emptyMessage={
            loading
              ? "Loading adjustment payments..."
              : "No adjustment payments recorded yet."
          }
        />
      </div>
    </div>

    {/* Create Adjustment Drawer */}
    <ErpDrawer
      isOpen={isDrawerOpen}
      onClose={() => !isSaving && setIsDrawerOpen(false)}
      title="New Adjustment"
      subtitle="Adjust customer due, staff salary, or cash/bank balance simply."
    >
      <form className="erp-drawer-form" onSubmit={handleSubmit} noValidate>
        <div className="erp-form-grid" style={{ gap: "14px 16px", padding: "18px 24px" }}>
          <div className="erp-field-group erp-field-group--full">
            <label>
              Adjust For <span className="erp-required-star">*</span>
            </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" }}>
                  {(["customer", "employee", "cash_bank"] as AdjustmentCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleCategoryChange(cat)}
                      className={`erp-btn ${category === cat ? "erp-btn--primary" : "erp-btn--secondary"}`}
                      style={{ justifyContent: "center", fontSize: "12px", padding: "7px 8px" }}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
                </div>

            {category === "customer" && (
              <>
                <div className={`erp-field-group erp-field-group--full ${fieldErrors.customerId ? "erp-field-group--error" : ""}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                    <label htmlFor="adj-customer">
                      Customer <span className="erp-required-star">*</span>
                    </label>
                    {customerSnapshot && (
                      <span style={{ fontSize: "11.5px", color: "#475569" }}>
                        Due: <strong style={{ color: "#920364" }}>{money(Math.max(0, customerSnapshot.outstanding))}</strong>
                        {customerSnapshot.advance > 0 && (
                          <> · Adv: <strong style={{ color: "#15803d" }}>{money(customerSnapshot.advance)}</strong></>
                        )}
                      </span>
                    )}
                  </div>
                  <ErpSelect
                    id="adj-customer"
                    value={customerId}
                    options={customerOptions}
                    hasError={Boolean(fieldErrors.customerId)}
                    placeholder="Select customer..."
                    onChange={(val) => {
                      setCustomerId(val);
                      setAllocationsMap({});
                      setShowBillAllocations(false);
                      clearFieldError("customerId");
                      void fetchCustomerSnapshot(val);
                    }}
                  />
                  {fieldErrors.customerId && (
                    <span className="erp-field-error-msg">{fieldErrors.customerId}</span>
                  )}
                </div>

                <div className="erp-field-group">
                  <label htmlFor="adj-cust-direction">
                    What to do <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-cust-direction"
                    value={direction}
                    options={[
                      { value: "credit", label: "Reduce Due / Discount (−)" },
                      { value: "debit", label: "Add Extra Charge / Refund (+)" },
                    ]}
                    onChange={(val) => {
                      setDirection(val as AdjustmentRecord["direction"]);
                      if (val !== "credit") {
                        setAllocationsMap({});
                        setShowBillAllocations(false);
                      }
                    }}
                  />
                </div>

                <div className={`erp-field-group ${fieldErrors.settlementMode ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="adj-cust-mode">
                    Payment Mode <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-cust-mode"
                    value={settlementMode}
                    hasError={Boolean(fieldErrors.settlementMode)}
                    options={[
                      { value: "account", label: "Balance Only (No Cash/Bank)" },
                      ...(canCreateCashBank
                        ? [
                          { value: "cash", label: "Cash" },
                          { value: "upi", label: "UPI" },
                          { value: "bank", label: "Bank" },
                        ]
                        : []),
                    ]}
                    onChange={(val) => {
                      setSettlementMode(val as AdjustmentRecord["settlementMode"]);
                      if (val === "account" || val === "cash") setBankAccountId("");
                      clearFieldError("settlementMode");
                      clearFieldError("bankAccountId");
                    }}
                  />
                  {fieldErrors.settlementMode && (
                    <span className="erp-field-error-msg">{fieldErrors.settlementMode}</span>
                  )}
                </div>
              </>
            )}

            {category === "employee" && (
              <>
                <div className={`erp-field-group ${fieldErrors.employeeId ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="adj-employee">
                    Employee <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-employee"
                    value={employeeId}
                    options={employeeOptions}
                    hasError={Boolean(fieldErrors.employeeId)}
                    placeholder="Select employee..."
                    onChange={(val) => {
                      setEmployeeId(val);
                      clearFieldError("employeeId");
                      void fetchEmployeeSnapshot(val, month);
                    }}
                  />
                  {fieldErrors.employeeId && (
                    <span className="erp-field-error-msg">{fieldErrors.employeeId}</span>
                  )}
                </div>

                <div className={`erp-field-group ${fieldErrors.month ? "erp-field-group--error" : ""}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                    <label>
                      Salary Month <span className="erp-required-star">*</span>
                    </label>
                    {employeeSnapshot && (
                      <span style={{ fontSize: "11px", color: "#475569" }}>
                        Left: <strong style={{ color: "#920364" }}>{money(employeeSnapshot.remaining)}</strong>
                      </span>
                    )}
                  </div>
                  <ErpDatePicker
                    type="month"
                    value={month}
                    hasError={Boolean(fieldErrors.month)}
                    onChange={(val) => {
                      setMonth(val);
                      clearFieldError("month");
                      if (employeeId) void fetchEmployeeSnapshot(employeeId, val);
                    }}
                  />
                  {fieldErrors.month && (
                    <span className="erp-field-error-msg">{fieldErrors.month}</span>
                  )}
                </div>

                <div className="erp-field-group">
                  <label htmlFor="adj-emp-direction">
                    What to do <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-emp-direction"
                    value={direction}
                    options={[
                      { value: "addition", label: "Bonus / Extra Pay (+)" },
                      { value: "deduction", label: "Salary Cut / Recovery (−)" },
                    ]}
                    onChange={(val) => setDirection(val as AdjustmentRecord["direction"])}
                  />
                </div>

                <div className={`erp-field-group ${fieldErrors.settlementMode ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="adj-emp-mode">
                    Payment Mode <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-emp-mode"
                    value={settlementMode}
                    hasError={Boolean(fieldErrors.settlementMode)}
                    options={[
                      { value: "account", label: "Salary Only (No Cash/Bank)" },
                      ...(canCreateCashBank
                        ? [
                          { value: "cash", label: "Cash" },
                          { value: "upi", label: "UPI" },
                          { value: "bank", label: "Bank" },
                        ]
                        : []),
                    ]}
                    onChange={(val) => {
                      setSettlementMode(val as AdjustmentRecord["settlementMode"]);
                      if (val === "account" || val === "cash") setBankAccountId("");
                      clearFieldError("settlementMode");
                      clearFieldError("bankAccountId");
                    }}
                  />
                  {fieldErrors.settlementMode && (
                    <span className="erp-field-error-msg">{fieldErrors.settlementMode}</span>
                  )}
                </div>
              </>
            )}

            {category === "cash_bank" && (
              <>
                <div className="erp-field-group">
                  <label htmlFor="adj-cb-direction">
                    What to do <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-cb-direction"
                    value={direction}
                    options={[
                      { value: "decrease", label: "Deduct / Remove Money (−)" },
                      { value: "increase", label: "Add Money (+)" },
                    ]}
                    onChange={(val) => setDirection(val as AdjustmentRecord["direction"])}
                  />
                </div>

                <div className={`erp-field-group ${fieldErrors.settlementMode ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="adj-cb-mode">
                    Cash / Bank <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-cb-mode"
                    value={settlementMode}
                    hasError={Boolean(fieldErrors.settlementMode)}
                    options={[
                      { value: "cash", label: "Cash in Hand" },
                      { value: "bank", label: "Bank Account" },
                      { value: "upi", label: "UPI (Bank Account)" },
                    ]}
                    onChange={(val) => {
                      setSettlementMode(val as AdjustmentRecord["settlementMode"]);
                      if (val === "cash") setBankAccountId("");
                      clearFieldError("bankAccountId");
                    }}
                  />
                  {fieldErrors.settlementMode && (
                    <span className="erp-field-error-msg">{fieldErrors.settlementMode}</span>
                  )}
                </div>
              </>
            )}

              {(settlementMode === "upi" || settlementMode === "bank") && (
                <div className={`erp-field-group erp-field-group--full ${fieldErrors.bankAccountId ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="adj-bank">
                    Bank Account <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="adj-bank"
                    value={bankAccountId}
                    options={bankOptions}
                    hasError={Boolean(fieldErrors.bankAccountId)}
                    placeholder="Select bank account..."
                    onChange={(val) => {
                      setBankAccountId(val);
                      clearFieldError("bankAccountId");
                    }}
                  />
                  {fieldErrors.bankAccountId && (
                    <span className="erp-field-error-msg">{fieldErrors.bankAccountId}</span>
                  )}
                </div>
              )}

            <div className={`erp-field-group ${fieldErrors.amount ? "erp-field-group--error" : ""}`}>
              <label htmlFor="adj-amount">
                Amount (₹) <span className="erp-required-star">*</span>
              </label>
              <input
                id="adj-amount"
                type="number"
                step="0.01"
                min="0.01"
                className={`erp-input ${fieldErrors.amount ? "erp-input--error" : ""}`}
                placeholder="e.g. 500"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  clearFieldError("amount");
                }}
              />
              {fieldErrors.amount && (
                <span className="erp-field-error-msg">{fieldErrors.amount}</span>
              )}
            </div>

            <div className="erp-field-group">
              <label>Date</label>
              <ErpDatePicker
                type="date"
                value={adjustmentDate}
                onChange={setAdjustmentDate}
              />
            </div>

            <div className={`erp-field-group erp-field-group--full ${fieldErrors.reason ? "erp-field-group--error" : ""}`}>
              <label htmlFor="adj-reason">
                Note / Reason <span className="erp-required-star">*</span>
              </label>
              <input
                id="adj-reason"
                type="text"
                maxLength={500}
                className={`erp-input ${fieldErrors.reason ? "erp-input--error" : ""}`}
                placeholder="e.g. Discount given / Staff bonus / Bank charge"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  clearFieldError("reason");
                }}
              />
              {fieldErrors.reason && (
                <span className="erp-field-error-msg">{fieldErrors.reason}</span>
              )}
            </div>

            {category === "customer" &&
              direction === "credit" &&
              customerSnapshot &&
              customerSnapshot.pendingEntries.length > 0 && (
                <div className="erp-field-group erp-field-group--full">
                  <button
                    type="button"
                    onClick={() => setShowBillAllocations((prev) => !prev)}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      color: "#920364",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                      textAlign: "left",
                      textDecoration: "underline",
                    }}
                  >
                    {showBillAllocations
                      ? "Hide pending bills"
                      : `Optional: Apply discount to specific pending bills (${customerSnapshot.pendingEntries.length})`}
                  </button>
                  {showBillAllocations && (
                    <div
                      style={{
                        marginTop: "6px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "8px",
                        maxHeight: "150px",
                        overflowY: "auto",
                      }}
                    >
                      {customerSnapshot.pendingEntries.map((bill) => (
                        <div
                          key={bill._id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "10px",
                            padding: "7px 10px",
                            borderBottom: "1px solid #f1f5f9",
                            fontSize: "12px",
                          }}
                        >
                          <div>
                            <strong>#{bill.entryNumber}</strong>{" "}
                            {bill.vehicleNumber ? `· ${bill.vehicleNumber}` : ""}
                            <span style={{ color: "#64748b", fontSize: "11px", marginLeft: "6px" }}>
                              (Due: {money(bill.outstanding)})
                            </span>
                          </div>
                          <input
                            type="number"
                            min="0"
                            max={bill.outstanding}
                            step="0.01"
                            className="erp-input"
                            style={{ width: "100px" }}
                            placeholder="0"
                            value={allocationsMap[bill._id] || ""}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setAllocationsMap((prev) => ({
                                ...prev,
                                [bill._id]: Math.min(bill.outstanding, val),
                              }));
                              clearFieldError("allocations");
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  {fieldErrors.allocations && (
                    <span className="erp-field-error-msg">{fieldErrors.allocations}</span>
                  )}
                </div>
              )}

            <div
              className="erp-field-group erp-field-group--full"
              style={{
                background: "#fdf2f8",
                border: "1px solid #fbcfe8",
                borderRadius: "8px",
                padding: "8px 12px",
                fontSize: "12px",
                color: "#831843",
              }}
            >
              <strong>Summary:</strong> {accountingPreview}
            </div>

            {submitError && (
              <div className="erp-alert erp-alert--danger erp-field-group--full" role="alert">
                {submitError}
              </div>
            )}
          </div>

          <div className="erp-drawer-footer">
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              disabled={isSaving}
              onClick={() => setIsDrawerOpen(false)}
            >
              Cancel
            </button>
            <Button type="submit" className="erp-btn erp-btn--primary" disabled={isSaving}>
              {isSaving ? "Saving..." : "Save Adjustment"}
            </Button>
          </div>
      </form>
    </ErpDrawer>

    {/* Detail Modal */}
    {viewItem && (
      <div className="modal-overlay" onClick={() => setViewItem(null)}>
        <div
          className="modal"
          style={{ maxWidth: "520px", width: "95%" }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-header">
            <div>
              <h2 className="modal-title">{viewItem.adjustmentNumber}</h2>
              <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                {CATEGORY_LABELS[viewItem.category]} · {DIRECTION_LABELS[viewItem.direction]}
              </p>
            </div>
            <button
              type="button"
              className="quick-master-close-btn"
              onClick={() => setViewItem(null)}
              aria-label="Close"
            >
              <XIcon size={16} />
            </button>
          </div>
          <div className="modal-body" style={{ display: "grid", gap: "10px", fontSize: "13px" }}>
            <div><strong>Target:</strong> {targetDisplayName(viewItem)}</div>
            <div><strong>Amount:</strong> {money(viewItem.amount)}</div>
            <div><strong>Mode:</strong> {SETTLEMENT_LABELS[viewItem.settlementMode]}</div>
            <div>
              <strong>Date:</strong>{" "}
              {viewItem.adjustmentDate
                ? new Date(viewItem.adjustmentDate).toLocaleDateString("en-IN")
                : "-"}
            </div>
            <div><strong>Reason:</strong> {viewItem.reason}</div>
            <div>
              <strong>Journal Voucher:</strong>{" "}
              {viewItem.journalId?.voucherNumber || "Salary Register only (non-cash)"}
            </div>
            {viewItem.debitAccountId && viewItem.creditAccountId && (
              <div>
                <strong>Accounts Impacted:</strong>{" "}
                {accountEffectLabel(viewItem.debitAccountId, true)} /{" "}
                {accountEffectLabel(viewItem.creditAccountId, false)}
              </div>
            )}
            {viewItem.status === "cancelled" && (
              <div className="erp-alert erp-alert--danger">
                Cancelled{viewItem.cancelReason ? `: ${viewItem.cancelReason}` : ""}
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => handlePrintVoucher(viewItem)}
            >
              <PrintIcon size={15} /> Print Voucher
            </button>
            <button
              type="button"
              className="erp-btn erp-btn--primary"
              onClick={() => setViewItem(null)}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Delete Confirmation Modal */}
    {pendingDelete && (
      <div
        className="modal-overlay"
        onClick={() => !isDeleting && setPendingDelete(null)}
      >
        <section
          className="modal"
          style={{ maxWidth: "460px", width: "95%" }}
          onClick={(e) => e.stopPropagation()}
          role="alertdialog"
          aria-modal="true"
        >
          <div className="modal-header">
            <h2 className="modal-title">Delete Adjustment {pendingDelete.adjustmentNumber}?</h2>
          </div>
          <div className="modal-body" style={{ display: "grid", gap: "10px" }}>
            <p style={{ margin: 0, color: "#475569", fontSize: "13px" }}>
              This will permanently delete <strong>{pendingDelete.adjustmentNumber}</strong> ({money(pendingDelete.amount)})
              and remove all linked entries from <strong>Bank Accounts &amp; Passbook</strong>,{" "}
              <strong>Customer Ledger</strong>, <strong>Salary Register</strong>, <strong>Cash Book</strong>, and{" "}
              <strong>Accounting Journals</strong>.
            </p>
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              disabled={isDeleting}
              onClick={() => setPendingDelete(null)}
            >
              Keep
            </button>
            <button
              type="button"
              className="erp-btn btn-danger"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting ? "Deleting..." : "Delete Permanently"}
            </button>
          </div>
        </section>
      </div>
    )}
  </div>
);
}
