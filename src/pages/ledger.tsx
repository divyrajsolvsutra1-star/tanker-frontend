import { useEffect, useMemo, useState, useRef } from "react";
import type { FormEvent } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import { ErpTableSkeleton } from "@/components/common/ErpSkeleton";
import Button from "@/components/common/Button";
import ErpSelect from "@/components/common/ErpSelect";
import DataTable from "@/components/common/DataTable";
import IconActionButton from "@/components/common/IconActionButton";
import { DownloadIcon, PdfIcon, PrintIcon } from "@/components/common/Icons";
import { ApiError, apiRequest, deleteBusinessResource, getBusinessResource } from "@/lib/api";
import { QuickCustomerModal, QuickBankAccountModal } from "@/components/quick-masters";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { toast } from "react-toastify";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { useAuth } from "@/lib/auth-context";

type Ledger = {
  customer?: Record<string, unknown>;
  lines?: {
    date: string;
    type: string;
    reference: string;
    debit: number;
    credit: number;
    balance: number;
    paymentId?: string;
    washEntryId?: string;
  }[];
  pendingEntries?: { _id: string; entryNumber: string; savedRate: number; totalAmount?: number; outstanding: number; entryDate: string }[];
  advance?: number;
  outstanding?: number;
  creditLimit?: number;
  creditPeriod?: number;
};

type LedgerActionDialog =
  | { kind: "payment"; id: string; reference: string }
  | { kind: "wash"; id: string; reference: string }
  | { kind: "info"; title: string; message: string };

function formatRunningBalance(balance: number): string {
  const amount = Number(balance) || 0;
  if (amount === 0) return "₹ 0";
  const sign = amount > 0 ? "+" : "-";
  const side = amount > 0 ? "Dr" : "Cr";
  return `${sign} ₹ ${Math.abs(amount).toLocaleString("en-IN")} ${side}`;
}

export default function LedgerPage() {
  const { can } = useAuth();
  const [customers, setCustomers] = useState<Record<string, unknown>[]>([]);
  const [bankAccounts, setBankAccounts] = useState<Record<string, unknown>[]>([]);
  const [customerId, setCustomerId] = useState("");
  const hasAutoSelectedCustomer = useRef(false);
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
      setAllocationsMap({});
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load ledger.");
    } finally {
      setLoading(false);
    }
  });

  useEffect(() => {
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
  }, []);

  // No manual Refresh button: the statement re-reads itself when another screen
  // writes data and when this tab regains focus.
  useAutoRefresh(
    () => (customerId ? loadRef.current(customerId) : undefined),
    { intervalMs: 0, enabled: Boolean(customerId) },
  );

  async function receive(e: FormEvent) {
    e.preventDefault();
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
      await loadRef.current(customerId);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not record payment.");
    }
  }

  async function confirmLedgerAction() {
    if (!pendingLedgerAction || pendingLedgerAction.kind === "info") return;
    setIsDeletingLedgerAction(true);
    try {
      if (pendingLedgerAction.kind === "payment") {
        await apiRequest(`ledger/payments/${pendingLedgerAction.id}`, { method: "DELETE" });
        toast.success("Payment cancelled and accounting entries reversed.");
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
            : "Could not delete wash entry.",
      );
    } finally {
      setIsDeletingLedgerAction(false);
    }
  }

  const ledgerLines = ledger?.lines;
  const filteredLines = useMemo(() => {
    if (!ledgerLines) return [];
    const q = statementSearch.toLowerCase().trim();
    return ledgerLines.filter((l) =>
      {
        const parsedDate = l.date ? new Date(l.date) : null;
        const rowDate = parsedDate && Number.isFinite(parsedDate.getTime())
          ? parsedDate.toISOString().slice(0, 10)
          : "";
        const matchesDate =
          (!statementDateRange.from || rowDate >= statementDateRange.from) &&
          (!statementDateRange.to || rowDate <= statementDateRange.to);
        const matchesSearch = !q ||
          (l.reference && l.reference.toLowerCase().includes(q)) ||
          (l.type && l.type.toLowerCase().includes(q)) ||
          (l.date && l.date.toLowerCase().includes(q)) ||
          String(l.debit).includes(q) ||
          String(l.credit).includes(q) ||
          String(l.balance).includes(q);
        return matchesDate && matchesSearch;
      }
    );
  }, [ledgerLines, statementSearch, statementDateRange]);

  function prepareLedgerData() {
    if (!ledger || !ledger.customer) return null;
    const cust = ledger.customer;
    const lines = filteredLines;
    const customerName = String(cust.name || "Customer");
    const columns: PrintColumn[] = [
      { id: "date", header: "Date", align: "left" },
      { id: "type", header: "Transaction Type", align: "left" },
      { id: "reference", header: "Reference", align: "left" },
      { id: "debit", header: "Debit (Charge)", align: "right" },
      { id: "credit", header: "Credit (Payment)", align: "right" },
      { id: "balance", header: "Balance (₹)", align: "right" },
    ];
    const rows = lines.map((l) => [
      l.date ? new Date(l.date).toLocaleDateString("en-IN") : "-",
      l.type,
      l.reference,
      l.debit > 0 ? `₹ ${Number(l.debit).toLocaleString("en-IN")}` : "-",
      l.credit > 0 ? `₹ ${Number(l.credit).toLocaleString("en-IN")}` : "-",
      formatRunningBalance(l.balance),
    ]);
    const metadata = {
      "Customer / Company": customerName,
      "Contact Person": String(cust.contactPerson || cust.ownerName || "-"),
      "Mobile": String(cust.mobileNumber || "-"),
      "Statement Period": statementDateRange.from || statementDateRange.to
        ? `${statementDateRange.from || "Beginning"} to ${statementDateRange.to || "Today"}`
        : "All transactions",
      "Credit Limit": `₹ ${Number(ledger.creditLimit || 0).toLocaleString("en-IN")}`,
      "Credit Period": `${Number(ledger.creditPeriod || 0)} Days`,
      "Advance Balance": `₹ ${Number(ledger.advance || 0).toLocaleString("en-IN")}`,
      "Total Outstanding": `₹ ${Math.max(0, Number(ledger.outstanding || 0)).toLocaleString("en-IN")}`,
    };
    const summaryRows = [
      { label: "Total Transactions", value: lines.length },
      { label: "Current Outstanding Due", value: `₹ ${Math.max(0, Number(ledger.outstanding || 0)).toLocaleString("en-IN")}` },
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
    Number(ledger.outstanding || 0) > Number(ledger.creditLimit || 0)
  );

  const stats = ledger
    ? [
      {
        label: "OUTSTANDING BALANCE",
        value: `₹ ${Math.max(0, Number(ledger.outstanding || 0)).toLocaleString("en-IN")}`,
        color: isOverLimit ? ("inactive" as const) : ("teal" as const),
      },
      {
        label: "CREDIT LIMIT",
        value: `₹ ${Number(ledger.creditLimit || 0).toLocaleString("en-IN")}`,
        color: "blue" as const,
      },
      {
        label: "ADVANCE BALANCE",
        value: `₹ ${Number(ledger.advance || 0).toLocaleString("en-IN")}`,
        color: "teal" as const,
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
      header: "Transaction Type",
      cell: (r: { type: string }) => <strong>{r.type}</strong>,
    },
    {
      id: "reference",
      header: "Reference",
      cell: (r: { reference: string }) => <span className="erp-cell-number">{r.reference}</span>,
    },
    {
      id: "debit",
      header: "Charge / Debit",
      align: "right" as const,
      cell: (r: { debit: number }) => r.debit > 0 ? (
        <span style={{ color: "#b91c1c", fontWeight: 600 }}>
          ₹ {Number(r.debit).toLocaleString("en-IN")}
        </span>
      ) : "-",
    },
    {
      id: "credit",
      header: "Payment / Credit",
      align: "right" as const,
      cell: (r: { credit: number }) => r.credit > 0 ? (
        <span style={{ color: "#920364", fontWeight: 600 }}>
          ₹ {Number(r.credit).toLocaleString("en-IN")}
        </span>
      ) : "-",
    },
    {
      id: "balance",
      header: "Running Balance",
      align: "right" as const,
      cell: (r: { balance: number }) => (
        <span
          className="erp-cell-number"
          style={{ color: r.balance < 0 ? "#920364" : "#0f172a", fontWeight: 700, whiteSpace: "nowrap" }}
          title={r.balance < 0 ? "Credit balance / customer advance" : r.balance > 0 ? "Debit balance / customer due" : "Settled"}
        >
          {formatRunningBalance(r.balance)}
        </span>
      ),
    },
    ...(can("customerLedger", "delete") || can("washEntries", "delete") ? [{
      id: "actions",
      header: "Actions",
      align: "right" as const,
      cell: (r: { paymentId?: string; washEntryId?: string; reference?: string; type?: string }) => {
        function handleDeleteClick() {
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
              title: "Opening balance is protected",
              message: "Opening Balance belongs to the customer record and cannot be deleted from the ledger history.",
            });
          } else if (r.type?.startsWith("Payment Reversal")) {
            setPendingLedgerAction({
              kind: "info",
              title: "Payment reversal is protected",
              message: "This reversal is part of the payment audit history and cannot be deleted separately.",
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
        title="Customer Ledger & Outstanding Management"
        description="Track credit limits, customer-wise wash debits, payments, advance unallocated funds and statements."
        actions={
          ledger ? (
            <div style={{ display: "flex", gap: "8px" }}>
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
          <strong>Credit Limit Alert:</strong> This customer has exceeded their configured credit limit of ₹{Number(ledger?.creditLimit).toLocaleString("en-IN")}. Current outstanding is ₹{Number(ledger?.outstanding).toLocaleString("en-IN")}. New credit washes will require manager authorization.
        </div>
      )}

      {/* Select Customer Box */}
      <div className="erp-card" style={{ padding: "20px" }}>
        <h3 style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 12px", color: "#0f172a" }}>
          Select Customer Account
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
            <ErpTableSkeleton columns={6} rows={7} caption="Loading ledger statement" />
          </div>
        )}

        {/* Payment Collection & Outstanding Washes Allocation Form */}
        {ledger && !loading ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: "20px" }}>
              {/* Payment Collection Form */}
              <div className="erp-card" style={{ padding: "24px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "16px" }}>
                    <h3 style={{ fontSize: "17px", fontWeight: 700, margin: 0, color: "#0f172a" }}>
                      Record Payment Collection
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

                    <Button type="submit" className="erp-btn erp-btn--primary" style={{ marginTop: "8px" }}>
                      Save Payment & Post Journal
                    </Button>
                  </form>
                </div>

                {/* Pending Washes for Allocation */}
                <div className="erp-card" style={{ padding: "24px" }}>
                  <h3 style={{ fontSize: "17px", fontWeight: 700, margin: "0 0 8px", color: "#0f172a" }}>
                    Allocate to Outstanding Washes
                  </h3>
                  <p style={{ color: "#64748b", fontSize: "13px", margin: "0 0 16px" }}>
                    Allocate against specific washes or leave blank to record as advance balance.
                  </p>

                  {(!ledger.pendingEntries || ledger.pendingEntries.length === 0) ? (
                    <p style={{ color: "#059669", fontSize: "13px", fontWeight: 600 }}>
                      No unpaid credit wash entries for this customer.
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
                              <div style={{ color: "#64748b", fontSize: "12px" }}>
                                Total: ₹{pe.totalAmount ?? pe.savedRate} | Due: <span style={{ color: "#b91c1c" }}>₹{pe.outstanding}</span>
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
                                  setAllocationsMap((prev) => ({ ...prev, [pe._id]: pe.outstanding }));
                                  setPayment((prev) => ({
                                    ...prev,
                                    amount: String(Math.max(Number(prev.amount || 0), pe.outstanding)),
                                  }));
                                }}
                              >
                                Full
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

                  <div className="erp-alert erp-alert--info" role="note" style={{ marginTop: "12px" }}>
                    <strong>Balance guide:</strong> + / Dr means the customer owes this amount; - / Cr means customer advance.
                    Counter-paid washes show equal debit and credit, so they do not change the running due.
                  </div>

                  <div className="erp-card" style={{ marginTop: "20px" }}>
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
                            : "Delete this wash entry?"}
                      </h2>
                    </div>
                    <div className="modal-body">
                      <p id="ledger-action-description" style={{ marginTop: 0 }}>
                        {pendingLedgerAction.kind === "info"
                          ? pendingLedgerAction.message
                          : pendingLedgerAction.kind === "payment"
                            ? `Payment ${pendingLedgerAction.reference} will be reversed in the ledger and accounts. Its audit history will be kept.`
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
