import { useEffect, useMemo, useState, useRef } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/router";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import { ErpTableSkeleton } from "@/components/common/ErpSkeleton";
import Button from "@/components/common/Button";
import ErpSelect from "@/components/common/ErpSelect";
import DataTable from "@/components/common/DataTable";
import IconActionButton from "@/components/common/IconActionButton";
import Link from "next/link";
import { DownloadIcon, PdfIcon, PrintIcon } from "@/components/common/Icons";
import { ApiError, apiRequest, cancelAdjustment, deleteBusinessResource, getBusinessResource } from "@/lib/api";
import { QuickCustomerModal, QuickBankAccountModal } from "@/components/quick-masters";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { toast } from "react-toastify";
import { markDataChangeHandled, useAutoRefresh } from "@/lib/use-auto-refresh";
import { useAuth } from "@/lib/auth-context";

type Ledger = {
  customer?: Record<string, unknown>;
  lines?: {
    date: string;
    type: string;
    reference: string;
    debit: number;
    credit: number;
    settled?: number;
    billingMode?: string;
    washAmount?: number;
    gstRate?: number;
    gstAmount?: number;
    cgstAmount?: number;
    sgstAmount?: number;
    igstAmount?: number;
    totalAmount?: number;
    balance: number;
    paymentId?: string;
    adjustmentId?: string;
    reason?: string;
    washEntryId?: string;
    vehicleNumber?: string;
    washTypeName?: string;
    allocationDetails?: {
      entryNumber: string;
      vehicleNumber: string;
      amount: number;
    }[];
  }[];
  pendingEntries?: {
    _id: string;
    entryNumber: string;
    savedRate: number;
    washAmount?: number;
    gstRate?: number;
    gstAmount?: number;
    cgstAmount?: number;
    sgstAmount?: number;
    igstAmount?: number;
    billingMode?: string;
    totalAmount?: number;
    outstanding: number;
    entryDate: string;
    dueDate?: string;
    overdue?: boolean;
    vehicleNumber?: string;
    washTypeName?: string;
    allocatedAmount?: number;
    ageDays?: number;
    daysOverdue?: number;
  }[];
  advance?: number;
  outstanding?: number;
  creditLimit?: number;
  creditUsed?: number;
  creditRemaining?: number | null;
  creditPeriod?: number;
};

type LedgerActionDialog =
  | { kind: "payment"; id: string; reference: string }
  | { kind: "adjustment"; id: string; reference: string }
  | { kind: "wash"; id: string; reference: string }
  | { kind: "info"; title: string; message: string };

function formatRunningBalance(balance: number): string {
  const amount = Number(balance) || 0;
  if (Math.abs(amount) < 0.005) return "Settled";
  const formattedAmount = `₹ ${Math.abs(amount).toLocaleString("en-IN")}`;
  return amount > 0 ? `${formattedAmount} still due` : `${formattedAmount} advance`;
}

function formatLedgerType(type: string): string {
  if (type === "Opening Balance") return "Starting due";
  if (type === "Wash Charge") return "Wash provided on credit";
  if (type === "Immediate Wash (Paid at Counter)") return "Wash paid at counter";
  return type;
}

function getLedgerColumnAmounts(line: {
  type: string;
  debit: number;
  credit: number;
  settled?: number;
}) {
  const startingBalance = line.type === "Opening Balance"
    ? line.debit > 0
      ? `₹ ${Number(line.debit).toLocaleString("en-IN")} due`
      : line.credit > 0
        ? `₹ ${Number(line.credit).toLocaleString("en-IN")} advance`
        : "-"
    : "-";
  const counterPaid = line.type === "Immediate Wash (Paid at Counter)"
    ? Number(line.settled || line.debit || line.credit || 0)
    : Number(line.settled || 0);
  const isAdjustmentDebit = line.type.startsWith("Adjustment Debit");
  const isAdjustmentCredit = line.type.startsWith("Adjustment Credit");
  const isAdjustmentReversal = line.type.startsWith("Adjustment Reversal");
  return {
    startingBalance,
    washOnCredit: line.type === "Wash Charge" ? Number(line.debit || 0) : isAdjustmentDebit ? Number(line.debit || 0) : 0,
    isAdjustmentDebit,
    paymentReceived: line.type.startsWith("Payment (") ? Number(line.credit || 0) : isAdjustmentCredit ? Number(line.credit || 0) : 0,
    isAdjustmentCredit,
    paymentReversed: line.type.startsWith("Payment Reversal") || isAdjustmentReversal
      ? Number(line.debit || 0) - Number(line.credit || 0)
      : 0,
    counterPaid,
  };
}

function getWashDueDetails(entryDate: string, dueDate?: string): string {
  if (!dueDate) return "No due date set";
  const entry = new Date(entryDate);
  const due = new Date(dueDate);
  if (!Number.isFinite(entry.getTime()) || !Number.isFinite(due.getTime())) return "Due date unavailable";

  const dayMs = 24 * 60 * 60 * 1000;
  const entryDay = Date.UTC(entry.getFullYear(), entry.getMonth(), entry.getDate());
  const dueDay = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
  const today = new Date();
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const termDays = Math.max(0, Math.round((dueDay - entryDay) / dayMs));
  const remainingDays = Math.round((dueDay - todayDay) / dayMs);
  const termLabel = termDays === 0
    ? "Due on wash date"
    : `${termDays}-day payment term`;
  const dueStatus = remainingDays < 0
    ? `Overdue by ${Math.abs(remainingDays)} day${Math.abs(remainingDays) === 1 ? "" : "s"}`
    : remainingDays === 0
      ? "Due today"
      : `${remainingDays} day${remainingDays === 1 ? "" : "s"} left`;
  return `${termLabel} · Due ${due.toLocaleDateString("en-IN")} · ${dueStatus}`;
}

function getCustomerPaymentTerm(ledger: Ledger): string {
  const customDays = Number(ledger.creditPeriod || ledger.customer?.creditPeriod || 0);
  if (customDays > 0) return `${customDays} days`;
  const terms = String(ledger.customer?.paymentTerms || "");
  if (terms === "15_days") return "15 days";
  if (terms === "30_days") return "30 days";
  if (terms === "immediate") return "Immediate";
  return "Not set";
}

export default function LedgerPage() {
  const { can } = useAuth();
  const router = useRouter();
  const [customers, setCustomers] = useState<Record<string, unknown>[]>([]);
  const [bankAccounts, setBankAccounts] = useState<Record<string, unknown>[]>([]);
  const [customerId, setCustomerId] = useState("");
  const hasAutoSelectedCustomer = useRef(false);
  const lastQueryCustomerId = useRef("");
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [payment, setPayment] = useState<Record<string, string>>({
    paymentMethod: "cash",
    amount: "",
    bankAccountId: "",
  });
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});
  const [allocationsMap, setAllocationsMap] = useState<Record<string, number>>({});
  const [pendingLedgerAction, setPendingLedgerAction] = useState<LedgerActionDialog | null>(null);
  const [isDeletingLedgerAction, setIsDeletingLedgerAction] = useState(false);
  const [isRecordingPayment, setIsRecordingPayment] = useState(false);
  const isRecordingPaymentRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [statementSearch, setStatementSearch] = useState("");
  const [statementDateRange, setStatementDateRange] = useState({ from: "", to: "" });

  // Quick Master States
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankSearch, setBankSearch] = useState("");

  function handleCustomerCreated(created: Record<string, unknown>) {
    const newId = String(created._id || (created as { id?: string }).id || "");
    if (!newId) return;
    hasAutoSelectedCustomer.current = true;
    setCustomers((prev) => [created, ...prev.filter((c) => String(c._id || (c as { id?: string }).id) !== newId)]);
    setCustomerId(newId);
    void loadRef.current(newId);
  }

  function handleBankCreated(created: Record<string, unknown>) {
    const newId = String(created._id || (created as { id?: string }).id || "");
    if (!newId) return;
    setBankAccounts((prev) => [created, ...prev.filter((b) => String(b._id || (b as { id?: string }).id) !== newId)]);
    setPayment((prev) => ({ ...prev, bankAccountId: newId }));
  }

  const loadRef = useRef(async (idToLoad: string) => {
    if (!idToLoad) return;
    setLoading(true);
    try {
      const data = await apiRequest<Ledger>(`ledger/${idToLoad}`);
      setLedger(data);
      if (data.customer) {
        const ledgerCustomer = data.customer;
        const ledgerCustomerId = String(ledgerCustomer._id || idToLoad);
        setCustomers((previous) => previous.some((item) =>
          String(item._id || (item as { id?: string }).id || "") === ledgerCustomerId
        ) ? previous : [ledgerCustomer, ...previous]);
      }
      setAllocationsMap({});
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load ledger.");
    } finally {
      setLoading(false);
    }
  });

  useEffect(() => {
    if (!router.isReady) return;
    const requestedCustomerId = typeof router.query.customerId === "string"
      ? router.query.customerId
      : "";
    if (!requestedCustomerId) {
      lastQueryCustomerId.current = "";
      return;
    }
    if (requestedCustomerId === lastQueryCustomerId.current) return;
    lastQueryCustomerId.current = requestedCustomerId;
    hasAutoSelectedCustomer.current = true;
    setCustomerId(requestedCustomerId);
    void loadRef.current(requestedCustomerId);
  }, [router.isReady, router.query.customerId]);

  useEffect(() => {
    if (!router.isReady) return;
    let active = true;
    getBusinessResource<Record<string, unknown>>("customers", { limit: 100 })
      .then((res) => {
        if (!active) return;
        const loadedCustomers = "items" in res ? res.items : [];
        setCustomers(loadedCustomers);
        if (!hasAutoSelectedCustomer.current && loadedCustomers[0]) {
          const firstCustomer = loadedCustomers[0];
          const firstCustomerId = String(
            firstCustomer._id || (firstCustomer as { id?: string }).id || "",
          );
          if (firstCustomerId) {
            hasAutoSelectedCustomer.current = true;
            setCustomerId(firstCustomerId);
            void loadRef.current(firstCustomerId);
          }
        }
      })
      .catch(() => { });
    getBusinessResource<Record<string, unknown>>("bank-accounts", { limit: 100 })
      .then((res) => {
        if (active) setBankAccounts("items" in res ? res.items : []);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [router.isReady]);

  // No manual Refresh button: the statement re-reads itself when another screen
  // writes data and when this tab regains focus.
  useAutoRefresh(
    () => (customerId ? loadRef.current(customerId) : undefined),
    { intervalMs: 0, enabled: Boolean(customerId) },
  );

  async function receive(e: FormEvent) {
    e.preventDefault();
    if (isRecordingPaymentRef.current) return;
    const errors: Record<string, string> = {};
    const amount = Number(payment.amount);
    if (!payment.amount.trim() || !Number.isFinite(amount) || amount <= 0) {
      errors.amount = "Enter an amount greater than zero.";
    }
    if (!payment.paymentMethod) {
      errors.paymentMethod = "Payment mode is required.";
    }
    if (payment.paymentMethod !== "cash" && !payment.bankAccountId) {
      errors.bankAccountId = "Select the receiving bank account.";
    }
    setPaymentErrors(errors);
    if (Object.keys(errors).length > 0) return;

    isRecordingPaymentRef.current = true;
    setIsRecordingPayment(true);
    try {
      const allocations = Object.entries(allocationsMap)
        .filter(([, amt]) => amt > 0)
        .map(([washEntryId, amount]) => ({ washEntryId, amount }));

      await apiRequest("ledger/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          amount: Number(payment.amount),
          paymentMethod: payment.paymentMethod,
          allocations,
          idempotencyKey: crypto.randomUUID(),
          bankAccountId: payment.bankAccountId || undefined,
        }),
      });
      toast.success("Payment recorded and ledger updated successfully.");
      setPayment({ paymentMethod: "cash", amount: "", bankAccountId: "" });
      setPaymentErrors({});
      setAllocationsMap({});
      markDataChangeHandled();
      await loadRef.current(customerId);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not record payment.");
    } finally {
      isRecordingPaymentRef.current = false;
      setIsRecordingPayment(false);
    }
  }

  async function confirmLedgerAction() {
    if (!pendingLedgerAction || pendingLedgerAction.kind === "info") return;
    setIsDeletingLedgerAction(true);
    try {
      if (pendingLedgerAction.kind === "payment") {
        await apiRequest(`ledger/payments/${pendingLedgerAction.id}`, { method: "DELETE" });
        toast.success("Payment cancelled and accounting entries reversed.");
      } else if (pendingLedgerAction.kind === "adjustment") {
        await cancelAdjustment(pendingLedgerAction.id);
        toast.success("Adjustment deleted and removed from bank, passbook, ledger & accounting.");
      } else {
        await deleteBusinessResource("wash-entries", pendingLedgerAction.id);
        toast.success(`Wash entry ${pendingLedgerAction.reference} deleted and linked ledger records adjusted.`);
      }
      setPendingLedgerAction(null);
      await loadRef.current(customerId);
    } catch (e) {
      toast.error(
        e instanceof ApiError
          ? e.message
          : pendingLedgerAction.kind === "payment"
            ? "Could not cancel payment."
            : pendingLedgerAction.kind === "adjustment"
              ? "Could not cancel adjustment."
              : "Could not delete wash entry.",
      );
    } finally {
      setIsDeletingLedgerAction(false);
    }
  }

  const ledgerLines = ledger?.lines;
  const pendingEntryById = useMemo(
    () => new Map((ledger?.pendingEntries || []).map((entry) => [entry._id, entry])),
    [ledger?.pendingEntries],
  );
  const filteredLines = useMemo(() => {
    if (!ledgerLines) return [];
    const q = statementSearch.toLowerCase().trim();
    return ledgerLines.filter((l) => {
      const parsedDate = l.date ? new Date(l.date) : null;
      const rowDate = parsedDate && Number.isFinite(parsedDate.getTime())
        ? parsedDate.toISOString().slice(0, 10)
        : "";
      const matchesDate =
        (!statementDateRange.from || rowDate >= statementDateRange.from) &&
        (!statementDateRange.to || rowDate <= statementDateRange.to);
      const matchesSearch = !q ||
        (l.reference && l.reference.toLowerCase().includes(q)) ||
        (l.vehicleNumber && l.vehicleNumber.toLowerCase().includes(q)) ||
        (l.washTypeName && l.washTypeName.toLowerCase().includes(q)) ||
        (l.allocationDetails || []).some((allocation) =>
          allocation.vehicleNumber.toLowerCase().includes(q) ||
          allocation.entryNumber.toLowerCase().includes(q)
        ) ||
        (l.type && l.type.toLowerCase().includes(q)) ||
        (l.date && l.date.toLowerCase().includes(q)) ||
        String(l.debit).includes(q) ||
        String(l.credit).includes(q) ||
        String(l.settled || "").includes(q) ||
        String(l.washAmount || "").includes(q) ||
        String(l.gstAmount || "").includes(q) ||
        String(l.balance).includes(q);
      return matchesDate && matchesSearch;
    }
    );
  }, [ledgerLines, statementSearch, statementDateRange]);

  const statementSummary = useMemo(() => {
    return filteredLines.reduce(
      (acc, line) => {
        if (line.type === "Wash Charge" || line.type === "Immediate Wash (Paid at Counter)") {
          const total = line.type === "Wash Charge" ? Number(line.debit || 0) : Number(line.settled || 0);
          const gst = Number(line.gstAmount || 0);
          const base = Number(line.washAmount ?? Math.max(0, total - gst));
          acc.washBase += base;
          acc.gstTotal += gst;
          acc.cgstTotal += Number(line.cgstAmount || 0);
          acc.sgstTotal += Number(line.sgstAmount || 0);
          acc.igstTotal += Number(line.igstAmount || 0);
          acc.billedTotal += total;
          if (line.type === "Wash Charge") {
            acc.creditWashBase += base;
            acc.creditGst += gst;
            acc.creditBilled += total;
          } else {
            acc.counterPaid += total;
          }
        } else if (line.type.startsWith("Payment (") || line.type.startsWith("Adjustment Credit")) {
          acc.paymentsReceived += Number(line.credit || 0);
        } else if (line.type.startsWith("Adjustment Debit")) {
          acc.creditBilled += Number(line.debit || 0);
        } else if (line.type.startsWith("Payment Reversal") || line.type.startsWith("Adjustment Reversal")) {
          acc.paymentsReversed += Number(line.debit || 0) - Number(line.credit || 0);
        }
        return acc;
      },
      {
        washBase: 0,
        gstTotal: 0,
        cgstTotal: 0,
        sgstTotal: 0,
        igstTotal: 0,
        billedTotal: 0,
        creditWashBase: 0,
        creditGst: 0,
        creditBilled: 0,
        counterPaid: 0,
        paymentsReceived: 0,
        paymentsReversed: 0,
      },
    );
  }, [filteredLines]);

  function prepareLedgerData() {
    if (!ledger || !ledger.customer) return null;
    const cust = ledger.customer;
    const lines = filteredLines;
    const customerName = String(cust.name || "Customer");
    const columns: PrintColumn[] = [
      { id: "date", header: "Date", align: "left" },
      { id: "type", header: "What happened", align: "left" },
      { id: "reference", header: "Reference", align: "left" },
      { id: "vehicle", header: "Vehicle / wash", align: "left" },
      { id: "startingBalance", header: "Starting balance", align: "right" },
      { id: "washAmount", header: "Wash Amt (₹)", align: "right" },
      { id: "gstAmount", header: "GST (₹)", align: "right" },
      { id: "debit", header: "Wash provided on credit", align: "right" },
      { id: "credit", header: "Payment received", align: "right" },
      { id: "paymentReversed", header: "Payment reversed", align: "right" },
      { id: "paymentDue", header: "Payment term and due date", align: "left" },
      { id: "settled", header: "Paid at Counter", align: "right" },
      { id: "balance", header: "Balance after entry (− due, + advance)", align: "right" },
    ];
    const rows = lines.map((l) => {
      const pendingEntry = l.washEntryId ? pendingEntryById.get(l.washEntryId) : undefined;
      const amounts = getLedgerColumnAmounts(l);
      const isWashRow = l.type === "Wash Charge" || l.type === "Immediate Wash (Paid at Counter)";
      const washTotal = amounts.washOnCredit > 0 ? amounts.washOnCredit : amounts.counterPaid;
      const washGst = Number(l.gstAmount || 0);
      const washBase = Number(l.washAmount ?? Math.max(0, washTotal - washGst));
      return [
        l.date ? new Date(l.date).toLocaleDateString("en-IN") : "-",
        formatLedgerType(l.type),
        l.reference,
        l.vehicleNumber
          ? [l.vehicleNumber, l.washTypeName].filter(Boolean).join(" · ")
          : (l.allocationDetails || []).map((allocation) =>
            `${allocation.entryNumber ? `#${allocation.entryNumber}` : "Wash"}${allocation.vehicleNumber ? ` · ${allocation.vehicleNumber}` : ""} · ₹ ${Number(allocation.amount).toLocaleString("en-IN")}`
          ).join("; ") || "-",
        amounts.startingBalance,
        isWashRow ? `₹ ${washBase.toLocaleString("en-IN")}` : "-",
        isWashRow && washGst > 0 ? `₹ ${washGst.toLocaleString("en-IN")}${l.gstRate ? ` (${l.gstRate}%)` : ""}` : "-",
        amounts.washOnCredit > 0 ? `₹ ${amounts.washOnCredit.toLocaleString("en-IN")}` : "-",
        amounts.paymentReceived > 0 ? `₹ ${amounts.paymentReceived.toLocaleString("en-IN")}` : "-",
        amounts.paymentReversed !== 0
          ? `₹ ${amounts.paymentReversed.toLocaleString("en-IN")}`
          : "-",
        l.type === "Immediate Wash (Paid at Counter)"
          ? "Paid at counter"
          : l.type === "Wash Charge"
            ? pendingEntry
              ? getWashDueDetails(pendingEntry.entryDate, pendingEntry.dueDate)
              : "Paid"
            : "-",
        amounts.counterPaid > 0 ? `₹ ${amounts.counterPaid.toLocaleString("en-IN")}` : "-",
        formatRunningBalance(l.balance),
      ];
    });
    const metadata = {
      "Customer / Company": customerName,
      "Contact Person": String(cust.contactPerson || cust.ownerName || "-"),
      "Mobile": String(cust.mobileNumber || "-"),
      "Statement Period": statementDateRange.from || statementDateRange.to
        ? `${statementDateRange.from || "Beginning"} to ${statementDateRange.to || "Today"}`
        : "All transactions",
      "Credit Limit": `₹ ${Number(ledger.creditLimit || 0).toLocaleString("en-IN")}`,
      "Credit Period": `${Number(ledger.creditPeriod || 0)} Days`,
      "Wash Charges (Excl. GST)": `₹ ${statementSummary.washBase.toLocaleString("en-IN")}`,
      "Total GST Charged": `₹ ${statementSummary.gstTotal.toLocaleString("en-IN")}`,
      "Total Billed (Wash + GST)": `₹ ${statementSummary.billedTotal.toLocaleString("en-IN")}`,
      "Advance Balance": `₹ ${Number(ledger.advance || 0).toLocaleString("en-IN")}`,
      "Amount Still Due": `₹ ${Math.max(0, Number(ledger.outstanding || 0)).toLocaleString("en-IN")}`,
    };
    const summaryRows = [
      { label: "Total Transactions", value: lines.length },
      { label: "Wash Charges (Excl. GST)", value: `₹ ${statementSummary.washBase.toLocaleString("en-IN")}` },
      { label: "Total GST Charged", value: `₹ ${statementSummary.gstTotal.toLocaleString("en-IN")}` },
      { label: "Total Billed (Wash + GST)", value: `₹ ${statementSummary.billedTotal.toLocaleString("en-IN")}` },
      { label: "Amount Still Due", value: `₹ ${Math.max(0, Number(ledger.outstanding || 0)).toLocaleString("en-IN")}` },
    ];
    return { customerName, columns, rows, metadata, summaryRows };
  }

  function exportCsv(format: "csv" | "excel" = "csv") {
    const data = prepareLedgerData();
    if (!data) return;
    const headers = data.columns.map((c) => c.header);
    (format === "excel" ? exportToExcel : exportToCsv)(`customer_ledger_${data.customerName.replace(/\s+/g, "_")}`, headers, data.rows);
  }

  function exportPdf() {
    const data = prepareLedgerData();
    if (!data) return;
    printDataDocument({
      title: "Customer Ledger Statement",
      subtitle: `Account Statement for ${data.customerName}`,
      metadata: data.metadata,
      columns: data.columns,
      rows: data.rows,
      summaryRows: data.summaryRows,
      action: "pdf",
    });
  }

  function printStatement() {
    const data = prepareLedgerData();
    if (!data) return;
    printDataDocument({
      title: "Customer Ledger Statement",
      subtitle: `Account Statement for ${data.customerName}`,
      metadata: data.metadata,
      columns: data.columns,
      rows: data.rows,
      summaryRows: data.summaryRows,
      action: "print",
    });
  }

  const customerOptions = useMemo(() => {
    return customers.map((c) => ({
      value: String(c._id),
      label: c.customerType
        ? `${String(c.name)} (${String(c.customerType)})`
        : String(c.name),
    }));
  }, [customers]);

  const bankOptions = useMemo(() => {
    return bankAccounts.map((b) => ({
      value: String(b._id),
      label: `${String(b.bankName)} - ${String(b.accountName)}`,
    }));
  }, [bankAccounts]);

  const paymentMethodOptions = [
    { value: "cash", label: "Cash Counter" },
    { value: "upi", label: "UPI / QR Code" },
    { value: "bank", label: "Bank Transfer / NEFT" },
  ];

  const isOverLimit = Boolean(
    ledger &&
    Number(ledger.creditLimit || 0) > 0 &&
    Number(ledger.creditUsed || 0) > Number(ledger.creditLimit || 0)
  );
  const overLimitAmount = isOverLimit && ledger
    ? Number(ledger.creditUsed || 0) - Number(ledger.creditLimit || 0)
    : 0;
  const openingBalance = Number(ledger?.customer?.openingBalance || 0);

  const stats = ledger
    ? [
      {
        label: "CUSTOMER STILL OWES",
        value: `₹ ${Math.max(0, Number(ledger.outstanding || 0)).toLocaleString("en-IN")}`,
        color: isOverLimit ? ("inactive" as const) : ("teal" as const),
      },
      {
        label: "CREDIT LIMIT",
        value: `₹ ${Number(ledger.creditLimit || 0).toLocaleString("en-IN")}`,
        color: "blue" as const,
      },
      {
        label: "CREDIT USED",
        value: `₹ ${Number(ledger.creditUsed || 0).toLocaleString("en-IN")}`,
        color: "inactive" as const,
      },
      {
        label: "AVAILABLE CREDIT",
        value: ledger.creditRemaining === null || ledger.creditRemaining === undefined
          ? "Not set"
          : `₹ ${Number(ledger.creditRemaining).toLocaleString("en-IN")}`,
        color: "teal" as const,
      },
      {
        label: "EXTRA PAYMENT (ADVANCE)",
        value: `₹ ${Number(ledger.advance || 0).toLocaleString("en-IN")}`,
        color: "teal" as const,
      },
      {
        label: "PAYMENT TERM",
        value: getCustomerPaymentTerm(ledger),
        color: "blue" as const,
      },
    ]
    : [
      { label: "REGISTERED CUSTOMERS", value: customers.length, color: "teal" as const },
      { label: "BANK ACCOUNTS", value: bankAccounts.length, color: "blue" as const },
    ];

  const statementCols = [
    {
      id: "date",
      header: "Date",
      cell: (r: { date: string }) => r.date ? new Date(r.date).toLocaleDateString("en-IN") : "-",
    },
    {
      id: "type",
      header: "What happened",
      cell: (r: { type: string; reason?: string }) => (
        <div>
          <strong>{formatLedgerType(r.type)}</strong>
          {r.reason && (
            <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
              {r.reason}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "reference",
      header: "Reference",
      cell: (r: { reference: string }) => <span className="erp-cell-number">{r.reference}</span>,
    },
    {
      id: "vehicle",
      header: "Vehicle / wash",
      cell: (r: {
        vehicleNumber?: string;
        washTypeName?: string;
        allocationDetails?: { entryNumber: string; vehicleNumber: string; amount: number }[];
      }) => {
        if (r.vehicleNumber) {
          return (
            <div style={{ fontSize: "12px", lineHeight: 1.5 }}>
              <strong>{r.vehicleNumber}</strong>
              {r.washTypeName && <div style={{ color: "#64748b" }}>{r.washTypeName}</div>}
            </div>
          );
        }
        if (!r.allocationDetails?.length) return "-";
        return (
          <div style={{ fontSize: "12px", lineHeight: 1.5 }}>
            {r.allocationDetails.map((allocation, index) => (
              <div key={`${allocation.entryNumber}-${index}`}>
                {allocation.entryNumber ? `#${allocation.entryNumber}` : "Wash"}
                {allocation.vehicleNumber ? ` · ${allocation.vehicleNumber}` : ""}
                {" · "}₹ {Number(allocation.amount).toLocaleString("en-IN")}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      id: "startingBalance",
      header: "Starting balance",
      align: "right" as const,
      cell: (r: { type: string; debit: number; credit: number }) => {
        const value = getLedgerColumnAmounts(r).startingBalance;
        return value !== "-" ? <span style={{ fontWeight: 600 }}>{value}</span> : "-";
      },
    },
    {
      id: "washBase",
      header: "Wash (₹)",
      align: "right" as const,
      cell: (r: {
        type: string;
        debit: number;
        settled?: number;
        washAmount?: number;
        gstAmount?: number;
      }) => {
        if (r.type !== "Wash Charge" && r.type !== "Immediate Wash (Paid at Counter)") return "-";
        const total = r.type === "Wash Charge" ? Number(r.debit || 0) : Number(r.settled || 0);
        const gst = Number(r.gstAmount || 0);
        const base = Number(r.washAmount ?? Math.max(0, total - gst));
        return (
          <span className="erp-cell-number" style={{ color: "#334155", fontWeight: 600, whiteSpace: "nowrap" }}>
            ₹ {base.toLocaleString("en-IN")}
          </span>
        );
      },
    },
    {
      id: "gstAmount",
      header: "GST (₹)",
      align: "right" as const,
      cell: (r: {
        type: string;
        gstAmount?: number;
        gstRate?: number;
        cgstAmount?: number;
        sgstAmount?: number;
        igstAmount?: number;
      }) => {
        if (r.type !== "Wash Charge" && r.type !== "Immediate Wash (Paid at Counter)") return "-";
        const gst = Number(r.gstAmount || 0);
        if (gst <= 0) return <span style={{ color: "#cbd5e1" }}>—</span>;
        const rate = Number(r.gstRate || 0);
        const cgst = Number(r.cgstAmount || 0);
        const sgst = Number(r.sgstAmount || 0);
        const igst = Number(r.igstAmount || 0);
        const gstTitle = igst > 0
          ? `IGST (${rate}%): ₹ ${igst.toLocaleString("en-IN")}`
          : cgst > 0 || sgst > 0
            ? `CGST: ₹ ${cgst.toLocaleString("en-IN")} + SGST: ₹ ${sgst.toLocaleString("en-IN")}`
            : `GST${rate > 0 ? ` (${rate}%)` : ""}: ₹ ${gst.toLocaleString("en-IN")}`;
        return (
          <div title={gstTitle} style={{ whiteSpace: "nowrap" }}>
            <span className="erp-cell-number" style={{ color: "#0f766e", fontWeight: 600 }}>
              ₹ {gst.toLocaleString("en-IN")}
            </span>
            {rate > 0 && (
              <small style={{ display: "block", fontSize: "10px", color: "#64748b", lineHeight: 1.1 }}>
                {rate}%
              </small>
            )}
          </div>
        );
      },
    },
    {
      id: "debit",
      header: "On Credit / Debit (Total)",
      align: "right" as const,
      cell: (r: { type: string; debit: number; credit: number }) => {
        const cols = getLedgerColumnAmounts(r);
        return cols.washOnCredit > 0 ? (
          <div style={{ color: "#b91c1c", fontWeight: 600, whiteSpace: "nowrap" }}>
            ₹ {cols.washOnCredit.toLocaleString("en-IN")}
            {cols.isAdjustmentDebit && (
              <small style={{ display: "block", fontSize: "10px", color: "#920364" }}>Adjustment</small>
            )}
          </div>
        ) : "-";
      },
    },
    {
      id: "credit",
      header: "Payment / Adj. Credit",
      align: "right" as const,
      cell: (r: { type: string; debit: number; credit: number }) => {
        const cols = getLedgerColumnAmounts(r);
        return cols.paymentReceived > 0 ? (
          <div style={{ color: "#920364", fontWeight: 600, whiteSpace: "nowrap" }}>
            ₹ {cols.paymentReceived.toLocaleString("en-IN")}
            {cols.isAdjustmentCredit && (
              <small style={{ display: "block", fontSize: "10px", color: "#0f766e" }}>Adjustment</small>
            )}
          </div>
        ) : "-";
      },
    },
    {
      id: "paymentReversed",
      header: "Reversed",
      align: "right" as const,
      cell: (r: { type: string; debit: number; credit: number }) => {
        const amount = getLedgerColumnAmounts(r).paymentReversed;
        return amount !== 0 ? (
          <span style={{ color: "#b91c1c", fontWeight: 600 }}>
            ₹ {Math.abs(amount).toLocaleString("en-IN")}
          </span>
        ) : "-";
      },
    },
    {
      id: "paymentDue",
      header: "Term and amount still due",
      cell: (r: { type: string; washEntryId?: string }) => {
        if (r.type === "Immediate Wash (Paid at Counter)") return "Paid at counter";
        if (r.type !== "Wash Charge") return "-";
        const pendingEntry = r.washEntryId ? pendingEntryById.get(r.washEntryId) : undefined;
        if (!pendingEntry) return "Paid";
        return (
          <div style={{ fontSize: "12px", lineHeight: 1.5 }}>
            <div>{getWashDueDetails(pendingEntry.entryDate, pendingEntry.dueDate)}</div>
            <strong style={{ color: "#b91c1c" }}>
              Still due: ₹ {Number(pendingEntry.outstanding).toLocaleString("en-IN")}
            </strong>
          </div>
        );
      },
    },
    {
      id: "settled",
      header: "Paid at Counter",
      align: "right" as const,
      cell: (r: { type: string; debit: number; credit: number; settled?: number }) => {
        const amount = getLedgerColumnAmounts(r).counterPaid;
        return amount > 0 ? (
          <span style={{ color: "#15803d", fontWeight: 600, whiteSpace: "nowrap" }}>
            ₹ {amount.toLocaleString("en-IN")}
          </span>
        ) : "-";
      },
    },
    {
      id: "balance",
      header: "Balance after entry",
      align: "right" as const,
      cell: (r: { balance: number }) => (
        <span
          className="erp-cell-number"
          style={{ color: r.balance > 0 ? "#b91c1c" : r.balance < 0 ? "#15803d" : "#0f172a", fontWeight: 700, whiteSpace: "nowrap" }}
          title={r.balance < 0 ? "Extra payment received; customer has an advance" : r.balance > 0 ? "Amount still due from the customer" : "Nothing is due"}
        >
          {formatRunningBalance(r.balance)}
        </span>
      ),
    },
    ...(can("customerLedger", "delete") || can("washEntries", "delete") || can("adjustmentPayments", "delete") ? [{
      id: "actions",
      header: "Actions",
      align: "right" as const,
      cell: (r: { paymentId?: string; adjustmentId?: string; washEntryId?: string; reference?: string; type?: string }) => {
        function handleDeleteClick() {
          if (r.adjustmentId) {
            if (!can("adjustmentPayments", "delete")) {
              setPendingLedgerAction({
                kind: "info",
                title: "Adjustment cannot be cancelled",
                message: "Your role does not have permission to cancel adjustment payments.",
              });
              return;
            }
            setPendingLedgerAction({
              kind: "adjustment",
              id: r.adjustmentId,
              reference: String(r.reference || ""),
            });
            return;
          }
          if (r.paymentId) {
            if (!can("customerLedger", "delete")) {
              setPendingLedgerAction({
                kind: "info",
                title: "Payment cannot be cancelled",
                message: "Your role does not have permission to cancel customer payments.",
              });
              return;
            }
            setPendingLedgerAction({
              kind: "payment",
              id: r.paymentId,
              reference: String(r.reference || ""),
            });
            return;
          }
          if (r.washEntryId) {
            if (!can("washEntries", "delete")) {
              setPendingLedgerAction({
                kind: "info",
                title: "Wash entry cannot be deleted",
                message: "Your role does not have permission to delete wash entries.",
              });
              return;
            }
            setPendingLedgerAction({
              kind: "wash",
              id: r.washEntryId,
              reference: String(r.reference || ""),
            });
            return;
          }
          if (r.type === "Opening Balance") {
            setPendingLedgerAction({
              kind: "info",
              title: "Starting due is protected",
              message: "The starting due belongs to the customer record and cannot be deleted from the transaction history.",
            });
          } else if (r.type?.startsWith("Payment Reversal") || r.type?.startsWith("Adjustment Reversal")) {
            setPendingLedgerAction({
              kind: "info",
              title: "Reversal is protected",
              message: "This reversal is part of the audit history and cannot be deleted separately.",
            });
          } else {
            setPendingLedgerAction({
              kind: "info",
              title: "Ledger history is protected",
              message: "This transaction is retained as accounting history and cannot be deleted separately.",
            });
          }
        }

        return (
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
            <IconActionButton
              action="delete"
              title="Delete or view transaction options"
              onClick={handleDeleteClick}
            />
          </div>
        );
      },
    }] : []),
  ];

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Customer Balance & Payments"
        description="See how much a customer still owes, record money received, and check any extra payment."
        actions={
          ledger ? (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {can("adjustmentPayments", "create") && customerId && (
                <Link
                  href={`/adjustments?category=customer&customerId=${encodeURIComponent(customerId)}`}
                  className="erp-btn erp-btn--secondary"
                >
                  + Adjustment
                </Link>
              )}
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={() => exportCsv()}
                title="Download CSV / Excel"
              >
                <DownloadIcon size={14} /> CSV
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={exportPdf}
                title="Download PDF"
              >
                <PdfIcon size={14} /> PDF
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={printStatement}
                title="Print Clean Statement"
              >
                <PrintIcon size={14} /> Print
              </button>
            </div>
          ) : undefined
        }
      />

      <ErpStatsGrid stats={stats} />

      {isOverLimit && (
        <div className="erp-alert erp-alert--error" role="alert" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <strong>Credit limit exceeded:</strong> New credit usage is ₹{Number(ledger?.creditUsed).toLocaleString("en-IN")}, which is ₹{overLimitAmount.toLocaleString("en-IN")} above the ₹{Number(ledger?.creditLimit).toLocaleString("en-IN")} limit. Increase the limit manually before adding another credit wash.
        </div>
      )}

      {/* Select Customer Box */}
      <div className="erp-card" style={{ padding: "20px" }}>
        <h3 style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 12px", color: "#0f172a" }}>
          Choose Customer
        </h3>
        <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ minWidth: 0, width: "100%", flex: "1 1 240px" }}>
            <ErpSelect
              value={customerId}
              options={customerOptions}
              placeholder="Select Customer Account..."
              onAddNew={(query) => {
                setCustomerSearch(query || "");
                setShowCustomerModal(true);
              }}
              addNewLabel="Add New Customer"
              onChange={(val) => {
                hasAutoSelectedCustomer.current = true;
                setCustomerId(val);
                if (val) {
                  void loadRef.current(val);
                } else {
                  setLedger(null);
                }
              }}
            />
          </div>
        </div>
      </div>

      {loading && (
        <div className="erp-card" style={{ marginTop: "20px" }}>
          <ErpTableSkeleton columns={10} rows={7} caption="Loading ledger statement" />
        </div>
      )}

      {/* Payment Collection & Outstanding Washes Allocation Form */}
      {ledger && !loading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: "20px" }}>
          {/* Payment Collection Form */}
          <div className="erp-card" style={{ padding: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "16px" }}>
              <h3 style={{ fontSize: "17px", fontWeight: 700, margin: 0, color: "#0f172a" }}>
                Receive Customer Payment
              </h3>
              {Number(ledger.outstanding || 0) > 0 && (
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  style={{ fontSize: "12px", padding: "4px 8px" }}
                  onClick={() => setPayment((prev) => ({ ...prev, amount: String(ledger.outstanding || 0) }))}
                >
                  Autofill Full Due (₹{Number(ledger.outstanding || 0).toLocaleString("en-IN")})
                </button>
              )}
            </div>
            <p style={{ color: "#64748b", fontSize: "13px", margin: "0 0 16px" }}>
              A payment reduces the customer&apos;s total outstanding. If it is more than the due, the extra becomes an advance.
            </p>
            <form onSubmit={receive} noValidate style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div className={`erp-field-group ${paymentErrors.amount ? "erp-field-group--error" : ""}`}>
                <label>Received Amount (₹)*</label>
                <input
                  type="number"
                  min="1"
                  required
                  className={`erp-input ${paymentErrors.amount ? "erp-input--error" : ""}`}
                  placeholder="Enter payment amount"
                  value={payment.amount}
                  onChange={(e) => {
                    setPayment({ ...payment, amount: e.target.value });
                    setPaymentErrors((current) => ({ ...current, amount: "" }));
                  }}
                />
                {paymentErrors.amount && <span className="erp-field-error-msg">{paymentErrors.amount}</span>}
              </div>

              <div className={`erp-field-group ${paymentErrors.paymentMethod ? "erp-field-group--error" : ""}`}>
                <label>Payment Mode*</label>
                <ErpSelect
                  value={payment.paymentMethod}
                  hasError={Boolean(paymentErrors.paymentMethod)}
                  options={paymentMethodOptions}
                  onChange={(val) => {
                    setPayment({
                      ...payment,
                      paymentMethod: val,
                      // Cash never lands in a bank account, so drop any
                      // account picked before switching.
                      bankAccountId: val === "cash" ? "" : payment.bankAccountId,
                    });
                    setPaymentErrors((current) => ({
                      ...current,
                      paymentMethod: "",
                      ...(val === "cash" ? { bankAccountId: "" } : {}),
                    }));
                  }}
                />
                {paymentErrors.paymentMethod && <span className="erp-field-error-msg">{paymentErrors.paymentMethod}</span>}
              </div>

              {/* UPI settles into a bank account too, so both need one. */}
              {payment.paymentMethod !== "cash" && (
                <div className={`erp-field-group ${paymentErrors.bankAccountId ? "erp-field-group--error" : ""}`}>
                  <label>
                    {payment.paymentMethod === "upi" ? "UPI Settles Into*" : "Receiving Bank Account*"}
                  </label>
                  <ErpSelect
                    required
                    hasError={Boolean(paymentErrors.bankAccountId)}
                    value={payment.bankAccountId}
                    options={bankOptions}
                    placeholder="Select Bank Account..."
                    onAddNew={(query) => {
                      setBankSearch(query || "");
                      setShowBankModal(true);
                    }}
                    addNewLabel="Add Bank Account"
                    onChange={(val) => {
                      setPayment({ ...payment, bankAccountId: val });
                      setPaymentErrors((current) => ({ ...current, bankAccountId: "" }));
                    }}
                  />
                  {paymentErrors.bankAccountId && <span className="erp-field-error-msg">{paymentErrors.bankAccountId}</span>}
                </div>
              )}

              <Button
                type="submit"
                className="erp-btn erp-btn--primary"
                style={{ marginTop: "8px" }}
                disabled={isRecordingPayment}
              >
                {isRecordingPayment ? "Processing..." : "Save Payment"}
              </Button>
            </form>
          </div>

          {/* Pending Washes for Allocation */}
          <div className="erp-card" style={{ padding: "24px" }}>
            <h3 style={{ fontSize: "17px", fontWeight: 700, margin: "0 0 8px", color: "#0f172a" }}>
              Unpaid Credit Washes (Optional)
            </h3>
            <p style={{ color: "#64748b", fontSize: "13px", margin: "0 0 16px" }}>
              Use this only when the customer has unpaid credit wash bills. Enter how much of this payment settles each bill.
            </p>

            {(!ledger.pendingEntries || ledger.pendingEntries.length === 0) ? (
              <p style={{ color: "#334155", fontSize: "13px", lineHeight: 1.6 }}>
                <strong>No unpaid credit wash bills to link.</strong>{" "}
                {openingBalance > 0
                  ? `This customer's starting due is ₹${openingBalance.toLocaleString("en-IN")}—an older/general amount owed, not a specific wash bill.`
                  : "There is no individual unpaid wash bill for this customer."}{" "}
                Record the received amount on the left; it reduces the total outstanding. Only an amount received above the total due becomes an advance.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxHeight: "260px", overflowY: "auto" }}>
                {ledger.pendingEntries.map((pe) => {
                  const currentAlloc = allocationsMap[pe._id] || 0;
                  return (
                    <div
                      key={pe._id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "6px",
                      }}
                    >
                      <div>
                        <strong>#{pe.entryNumber}</strong>
                        <div style={{ color: "#0f172a", fontSize: "13px", marginTop: "2px" }}>
                          Vehicle: {pe.vehicleNumber || "Not recorded"}
                          {pe.washTypeName ? ` · ${pe.washTypeName}` : ""}
                        </div>
                        <div style={{ color: "#64748b", fontSize: "12px" }}>
                          Wash date: {new Date(pe.entryDate).toLocaleDateString("en-IN")} ·{" "}
                          {Number(pe.gstAmount || 0) > 0 ? (
                            <>
                              Wash: ₹{Number(pe.washAmount ?? pe.savedRate).toLocaleString("en-IN")} + GST
                              {Number(pe.gstRate || 0) > 0 ? ` (${pe.gstRate}%)` : ""}: ₹{Number(pe.gstAmount).toLocaleString("en-IN")} ={" "}
                              <strong>Bill: ₹{Number(pe.totalAmount ?? pe.savedRate).toLocaleString("en-IN")}</strong>
                            </>
                          ) : (
                            <>Bill: ₹{Number(pe.totalAmount ?? pe.savedRate).toLocaleString("en-IN")}</>
                          )}
                          {Number(pe.allocatedAmount || 0) > 0
                            ? ` · Payment linked: ₹${Number(pe.allocatedAmount).toLocaleString("en-IN")}`
                            : ""}
                          {" "}· Still due:{" "}
                          <span style={{ color: "#b91c1c" }}>₹{Number(pe.outstanding).toLocaleString("en-IN")}</span>
                        </div>
                        <div style={{ color: "#64748b", fontSize: "12px", marginTop: "3px" }}>
                          {getWashDueDetails(pe.entryDate, pe.dueDate)}
                          {typeof pe.ageDays === "number" && ` · Unpaid for ${pe.ageDays} days`}
                          {Number(pe.daysOverdue || 0) > 0 && ` · ${pe.daysOverdue} days overdue`}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <input
                          type="number"
                          min="0"
                          max={pe.outstanding}
                          className="erp-input"
                          style={{ width: "90px", padding: "4px 8px" }}
                          placeholder="₹ Amt"
                          value={currentAlloc || ""}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setAllocationsMap((prev) => ({ ...prev, [pe._id]: val }));
                          }}
                        />
                        <button
                          type="button"
                          className="erp-btn erp-btn--secondary"
                          style={{ padding: "4px 8px", fontSize: "11px" }}
                          onClick={() => {
                            const isAlreadyFull = Math.abs(currentAlloc - pe.outstanding) < 0.005;
                            const nextMap = { ...allocationsMap, [pe._id]: isAlreadyFull ? 0 : pe.outstanding };
                            const totalAllocated = Object.values(nextMap).reduce(
                              (sum, amt) => sum + (Number(amt) > 0 ? Number(amt) : 0),
                              0,
                            );
                            setAllocationsMap(nextMap);
                            setPayment((prev) => ({
                              ...prev,
                              amount: totalAllocated > 0
                                ? String(Math.max(Number(prev.amount || 0), totalAllocated))
                                : isAlreadyFull
                                  ? ""
                                  : prev.amount,
                            }));
                          }}
                        >
                          {Math.abs(currentAlloc - pe.outstanding) < 0.005 ? "Clear" : "Full"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Customer Ledger Statement Table */}
      {ledger && !loading && (
        <>
          <ErpToolbar
            search={statementSearch}
            onSearchChange={setStatementSearch}
            searchPlaceholder="Search statement reference, type, amount..."
            onExportCsv={filteredLines.length > 0 ? () => exportCsv() : undefined}
            onExportPdf={filteredLines.length > 0 ? exportPdf : undefined}
            onExportExcel={filteredLines.length > 0 ? () => exportCsv("excel") : undefined}
            dateRange={statementDateRange}
            onDateRangeChange={setStatementDateRange}
          />

          <div
            className="erp-card"
            style={{
              marginTop: "12px",
              padding: "14px 18px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "12px",
            }}
          >
            <div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                Wash Charges (Base)
              </div>
              <div style={{ fontSize: "16px", fontWeight: 700, color: "#0f172a", marginTop: "2px" }}>
                ₹ {statementSummary.washBase.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>
                Credit: ₹ {statementSummary.creditWashBase.toLocaleString("en-IN")}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#0f766e", textTransform: "uppercase" }}>
                Total GST Charged
              </div>
              <div style={{ fontSize: "16px", fontWeight: 700, color: "#0f766e", marginTop: "2px" }}>
                ₹ {statementSummary.gstTotal.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>
                {statementSummary.igstTotal > 0
                  ? `IGST: ₹ ${statementSummary.igstTotal.toLocaleString("en-IN")}`
                  : statementSummary.cgstTotal > 0 || statementSummary.sgstTotal > 0
                    ? `CGST ₹ ${statementSummary.cgstTotal.toLocaleString("en-IN")} · SGST ₹ ${statementSummary.sgstTotal.toLocaleString("en-IN")}`
                    : `On credit bills: ₹ ${statementSummary.creditGst.toLocaleString("en-IN")}`}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#920364", textTransform: "uppercase" }}>
                Total Billed (Wash + GST)
              </div>
              <div style={{ fontSize: "16px", fontWeight: 700, color: "#920364", marginTop: "2px" }}>
                ₹ {statementSummary.billedTotal.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>
                Credit: ₹ {statementSummary.creditBilled.toLocaleString("en-IN")} · Counter: ₹ {statementSummary.counterPaid.toLocaleString("en-IN")}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#15803d", textTransform: "uppercase" }}>
                Net Payments Received
              </div>
              <div style={{ fontSize: "16px", fontWeight: 700, color: "#15803d", marginTop: "2px" }}>
                ₹ {Math.max(0, statementSummary.paymentsReceived - statementSummary.paymentsReversed).toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>
                {openingBalance > 0
                  ? `Opening due: ₹ ${openingBalance.toLocaleString("en-IN")}`
                  : openingBalance < 0
                    ? `Opening adv: ₹ ${Math.abs(openingBalance).toLocaleString("en-IN")}`
                    : "No opening due"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#b91c1c", textTransform: "uppercase" }}>
                Closing Balance
              </div>
              <div
                style={{
                  fontSize: "16px",
                  fontWeight: 700,
                  color: Number(ledger.outstanding || 0) > 0 ? "#b91c1c" : Number(ledger.advance || 0) > 0 ? "#15803d" : "#0f172a",
                  marginTop: "2px",
                }}
              >
                {Number(ledger.outstanding || 0) > 0
                  ? `₹ ${Number(ledger.outstanding || 0).toLocaleString("en-IN")} due`
                  : Number(ledger.advance || 0) > 0
                    ? `₹ ${Number(ledger.advance || 0).toLocaleString("en-IN")} adv`
                    : "Settled"}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>
                {statementSearch.trim() || statementDateRange.from || statementDateRange.to
                  ? "Account total (all dates)"
                  : "Opening + Credit Bills − Net Payments"}
              </div>
            </div>
          </div>

          <div className="erp-card" style={{ marginTop: "12px" }}>
            <div className="erp-table-container">
              <DataTable
                caption="Ledger Statement"
                columns={statementCols}
                loading={loading}
                rows={filteredLines}
                emptyMessage={
                  statementSearch
                    ? "No ledger transactions match your search filter."
                    : "No ledger transactions recorded for this customer yet."
                }
                getRowKey={(r) => `${r.date}-${r.reference}-${r.type}`}
              />
            </div>
          </div>
        </>
      )}

      <QuickCustomerModal
        isOpen={showCustomerModal}
        onClose={() => setShowCustomerModal(false)}
        onSuccess={handleCustomerCreated}
        initialName={customerSearch}
      />

      <QuickBankAccountModal
        isOpen={showBankModal}
        onClose={() => setShowBankModal(false)}
        onSuccess={handleBankCreated}
        initialName={bankSearch}
      />

      {pendingLedgerAction && (
        <div
          className="modal-overlay"
          onClick={() => !isDeletingLedgerAction && setPendingLedgerAction(null)}
        >
          <section
            aria-describedby="ledger-action-description"
            aria-labelledby="ledger-action-title"
            aria-modal="true"
            className="modal"
            onClick={(event) => event.stopPropagation()}
            role={pendingLedgerAction.kind === "info" ? "dialog" : "alertdialog"}
          >
            <div className="modal-header">
              <h2 id="ledger-action-title">
                {pendingLedgerAction.kind === "info"
                  ? pendingLedgerAction.title
                  : pendingLedgerAction.kind === "payment"
                    ? "Cancel this payment?"
                    : pendingLedgerAction.kind === "adjustment"
                        ? "Delete this adjustment?"
                        : "Delete this wash entry?"}
              </h2>
            </div>
            <div className="modal-body">
              <p id="ledger-action-description" style={{ marginTop: 0 }}>
                {pendingLedgerAction.kind === "info"
                  ? pendingLedgerAction.message
                  : pendingLedgerAction.kind === "payment"
                    ? `Payment ${pendingLedgerAction.reference} will be reversed in the ledger and accounts. Its audit history will be kept.`
                    : pendingLedgerAction.kind === "adjustment"
                        ? `Adjustment ${pendingLedgerAction.reference} and all linked entries in Bank Passbook, Customer Ledger, and Accounting will be permanently deleted.`
                        : `Wash entry ${pendingLedgerAction.reference} and its linked accounting records and receipt allocations will be adjusted.`}
              </p>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={isDeletingLedgerAction}
                onClick={() => setPendingLedgerAction(null)}
              >
                {pendingLedgerAction.kind === "info" ? "Close" : "Cancel"}
              </button>
              {pendingLedgerAction.kind !== "info" && (
                <button
                  className="btn btn-danger"
                  type="button"
                  disabled={isDeletingLedgerAction}
                  onClick={() => void confirmLedgerAction()}
                >
                  {isDeletingLedgerAction
                    ? "Processing..."
                    : pendingLedgerAction.kind === "payment"
                      ? "Cancel payment"
                      : pendingLedgerAction.kind === "adjustment"
                          ? "Delete adjustment"
                          : "Delete wash entry"}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
