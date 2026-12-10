import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import Button from "@/components/common/Button";
import DataTable from "@/components/common/DataTable";
import ErpSelect from "@/components/common/ErpSelect";
import ErpDatePicker from "@/components/common/ErpDatePicker";
import ErpToolbar from "@/components/common/ErpToolbar";
import { ApiError, apiRequest, getBusinessResource } from "@/lib/api";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { toast } from "react-toastify";
import { useAuth } from "@/lib/auth-context";

type SalaryTransaction = {
  _id: string;
  type: "advance" | "salary";
  amount: number;
  month: string;
  paymentDate: string;
  paymentMethod: "cash" | "upi" | "bank";
  note?: string;
  bankAccountId?: { bankName?: string; accountName?: string } | null;
  createdBy?: { displayName?: string } | null;
};

type EmployeeSalaryAdjustment = {
  _id: string;
  adjustmentNumber: string;
  direction: "addition" | "deduction";
  settlementMode: "account" | "cash" | "upi" | "bank";
  amount: number;
  month?: string;
  adjustmentDate: string;
  reason?: string;
  bankAccountId?: { bankName?: string; accountName?: string } | null;
};

type EmployeeSalaryLedger = {
  employee: { _id: string; name: string; monthlySalary?: number; mobileNumber?: string };
  months: {
    month: string;
    monthlySalary: number;
    advances: number;
    paid: number;
    additions?: number;
    deductions?: number;
    netAdjustment?: number;
    remaining: number;
    transactions: SalaryTransaction[];
    adjustments?: EmployeeSalaryAdjustment[];
  }[];
  transactions: SalaryTransaction[];
  adjustments?: EmployeeSalaryAdjustment[];
  totals: { advances: number; paid: number; additions?: number; deductions?: number; netAdjustment?: number };
};

export default function SalaryPage() {
  const { user, can } = useAuth();
  const canRecordPayments = can("salary", "create");
  const canViewBankAccounts = can("cashBank", "view");
  const canRecordBankPayments =
    canViewBankAccounts && can("cashBank", "create");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [register, setRegister] = useState<Record<string, unknown> | null>(null);
  const [tx, setTx] = useState<Record<string, string>>({
    employeeId: "",
    type: "salary",
    amount: "",
    paymentMethod: "cash",
  });
  const [bankAccounts, setBankAccounts] = useState<Record<string, unknown>[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [search, setSearch] = useState("");
  const [tableDateRange, setTableDateRange] = useState({ from: "", to: "" });

  // Per-employee payment history drill-down
  const [ledger, setLedger] = useState<EmployeeSalaryLedger | null>(null);
  const [ledgerName, setLedgerName] = useState("");
  const [ledgerLoading, setLedgerLoading] = useState(false);

  async function openLedger(employeeId: string, employeeName: string) {
    setLedgerName(employeeName);
    setLedgerLoading(true);
    setLedger(null);
    try {
      const data = await apiRequest<EmployeeSalaryLedger>(`salary/ledger/${employeeId}`);
      setLedger(data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load this employee's salary history.");
      setLedgerName("");
    } finally {
      setLedgerLoading(false);
    }
  }

  function closeLedger() {
    setLedger(null);
    setLedgerName("");
  }

  useEffect(() => {
    if (!canViewBankAccounts) return;
    getBusinessResource<Record<string, unknown>>("bank-accounts", { limit: 100 })
      .then((res) => setBankAccounts("items" in res ? res.items : []))
      .catch((error: unknown) => {
        toast.error(error instanceof ApiError ? error.message : "Could not load bank accounts.");
      });
  }, [canViewBankAccounts]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (user?.employeeId) {
        const data = await apiRequest<EmployeeSalaryLedger>(
          `salary/ledger/${encodeURIComponent(user.employeeId)}`,
        );
        const monthLedger = data.months.find((item) => item.month === month);
        const monthlySalary = Number(data.employee.monthlySalary || 0);
        setRegister({
          month,
          rows: [{
            employee: data.employee,
            monthlySalary,
            advances: monthLedger?.advances ?? 0,
            paid: monthLedger?.paid ?? 0,
            remaining: monthLedger?.remaining ?? monthlySalary,
          }],
        });
      } else {
        const data = await apiRequest<Record<string, unknown>>(
          `salary/register?month=${encodeURIComponent(month)}`,
        );
        setRegister(data);
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load salary register.");
    } finally {
      setLoading(false);
    }
  }, [month, user]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const errors: Record<string, string> = {};
    if (!month) {
      errors.month = "Month is required.";
    }
    if (!user?.employeeId && !tx.employeeId) {
      errors.employeeId = "Employee is required. Please choose an employee.";
    }
    if (!tx.amount || Number(tx.amount) <= 0) {
      errors.amount = "Valid amount is required (greater than ₹ 0).";
    }
    if (!tx.paymentMethod) {
      errors.paymentMethod = "Payment mode is required.";
    }
    // The server rejects a bank payment that does not say which account.
    if (tx.paymentMethod !== "cash" && !tx.bankAccountId) {
      errors.bankAccountId = "Select which bank account this payment is paid from.";
    }
    if (tx.paymentMethod !== "cash" && !canRecordBankPayments) {
      errors.paymentMethod = "Cash & Bank create permission is required for bank payments.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error("Please fill in all required fields marked with *.");
      return;
    }

    setFieldErrors({});
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      await apiRequest("salary/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...tx,
          employeeId: user?.employeeId ?? tx.employeeId,
          month,
          amount: Number(tx.amount),
        }),
      });
      toast.success("Salary transaction recorded successfully.");
      setTx({
        employeeId: user?.employeeId ?? "",
        type: "salary",
        amount: "",
        paymentMethod: "cash",
      });
      setFieldErrors({});
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not record salary transaction.");
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  const rows = useMemo(
    () => {
      const allRows = Array.isArray(register?.rows)
        ? (register.rows as Record<string, unknown>[])
        : [];
      if (!user?.employeeId) return allRows;
      return allRows.filter((row) => {
        const employee = row.employee as { _id?: string } | undefined;
        return employee?._id === user.employeeId;
      });
    },
    [register, user],
  );

  const filteredRows = useMemo(() => {
    if (!search) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) => {
      const emp = r.employee as { name?: string } | undefined;
      return String(emp?.name || "").toLowerCase().includes(q);
    });
  }, [rows, search]);

  const handleExportCsv = (format: "csv" | "excel" = "csv") => {
    if (filteredRows.length === 0) return;
    const headers = ["Employee Name", "Monthly Salary (₹)", "Advances (₹)", "Paid (₹)", "Balance Due (₹)"];
    const exportData = filteredRows.map((r) => {
      const emp = r.employee as { name?: string } | undefined;
      return [
        emp?.name || "-",
        Number(r.monthlySalary || 0),
        Number(r.advances || 0),
        Number(r.paid || 0),
        Number(r.remaining || 0),
      ];
    });
    (format === "excel" ? exportToExcel : exportToCsv)(`salary_payroll_register_${month}`, headers, exportData);
  };

  const handleExportPdf = () => {
    if (filteredRows.length === 0) return;
    const printCols: PrintColumn[] = [
      { id: "name", header: "Employee Name", align: "left" },
      { id: "salary", header: "Monthly Salary (₹)", align: "right" },
      { id: "advances", header: "Advances (₹)", align: "right" },
      { id: "paid", header: "Paid (₹)", align: "right" },
      { id: "remaining", header: "Balance Due (₹)", align: "right" },
    ];
    const printRows = filteredRows.map((r) => {
      const emp = r.employee as { name?: string } | undefined;
      return [
        emp?.name || "-",
        `₹ ${Number(r.monthlySalary || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(r.advances || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(r.paid || 0).toLocaleString("en-IN")}`,
        `₹ ${Number(r.remaining || 0).toLocaleString("en-IN")}`,
      ];
    });
    const subTotalSal = filteredRows.reduce((acc, r) => acc + Number(r.monthlySalary || 0), 0);
    const subTotalAdv = filteredRows.reduce((acc, r) => acc + Number(r.advances || 0), 0);
    const subTotalPaid = filteredRows.reduce((acc, r) => acc + Number(r.paid || 0), 0);
    const subTotalRem = filteredRows.reduce((acc, r) => acc + Number(r.remaining || 0), 0);
    printDataDocument({
      title: "Monthly Staff Payroll Register",
      subtitle: `Payroll Statement for Period: ${month}`,
      metadata: {
        "Payroll Month": month,
        "Total Employees": filteredRows.length,
        "Search Query": search || undefined,
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [
        { label: "Total Payroll Commitment", value: `₹ ${subTotalSal.toLocaleString("en-IN")}` },
        { label: "Total Advances", value: `₹ ${subTotalAdv.toLocaleString("en-IN")}` },
        { label: "Total Salary Paid", value: `₹ ${subTotalPaid.toLocaleString("en-IN")}` },
        { label: "Net Balance Pending", value: `₹ ${subTotalRem.toLocaleString("en-IN")}` },
      ],
      action: "pdf",
    });
  };

  const totalPayroll = useMemo(() => {
    return rows.reduce((acc, r) => acc + Number(r.monthlySalary || 0), 0);
  }, [rows]);

  const totalAdvances = useMemo(() => {
    return rows.reduce((acc, r) => acc + Number(r.advances || 0), 0);
  }, [rows]);

  const totalPaid = useMemo(() => {
    return rows.reduce((acc, r) => acc + Number(r.paid || 0), 0);
  }, [rows]);

  const stats = [
    { label: user?.employeeId ? "MY PAYROLL" : "PAYROLL EMPLOYEES", value: rows.length },
    {
      label: user?.employeeId ? "MY MONTHLY SALARY" : "TOTAL PAYROLL COMMITMENT",
      value: `₹ ${totalPayroll.toLocaleString("en-IN")}`,
      color: "teal" as const,
    },
    {
      label: user?.employeeId ? "MY ADVANCES THIS MONTH" : "ADVANCES THIS MONTH",
      value: `₹ ${totalAdvances.toLocaleString("en-IN")}`,
    },
    {
      label: user?.employeeId ? "MY SALARY PAID" : "SALARY PAID THIS MONTH",
      value: `₹ ${totalPaid.toLocaleString("en-IN")}`,
      color: "active" as const,
    },
  ];

  const employeeOptions = useMemo(() => {
    return rows.flatMap((row) => {
      const employee = row.employee as { _id?: string; name?: string } | undefined;
      const id = employee?._id ?? "";
      const name = employee?.name?.trim() ?? "";
      if (!id || !name) return [];
      return [{ value: id, label: name }];
    });
  }, [rows]);

  const paymentTypeOptions = [
    { value: "salary", label: "Monthly Salary Payment" },
    { value: "advance", label: "Salary Advance" },
  ];

  const bankOptions = useMemo(
    () =>
      bankAccounts.flatMap((acc) => {
        const id = typeof acc._id === "string" ? acc._id : "";
        if (!id) return [];
        return [{ value: id, label: `${String(acc.bankName ?? "")} — ${String(acc.accountName ?? "")}`.trim() }];
      }),
    [bankAccounts],
  );

  const paymentMethodOptions = [
    { value: "cash", label: "Cash Counter" },
    ...(canRecordBankPayments
      ? [
        { value: "bank", label: "Bank / NEFT Transfer" },
        { value: "upi", label: "UPI / QR Code" },
      ]
      : []),
  ];

  const columns = [
    {
      id: "name",
      header: "Employee Name",
      cell: (r: Record<string, unknown>) => {
        const emp = r.employee as { name?: string } | undefined;
        return <strong style={{ color: "#0f172a" }}>{emp?.name || "—"}</strong>;
      },
    },
    {
      id: "salary",
      header: "Monthly Salary",
      cell: (r: Record<string, unknown>) => (
        <span className="erp-cell-number">₹ {Number(r.monthlySalary || 0).toLocaleString("en-IN")}</span>
      ),
    },
    {
      id: "advances",
      header: "Advances",
      cell: (r: Record<string, unknown>) => (
        <span className="erp-cell-number" style={{ color: "#d97706" }}>
          ₹ {Number(r.advances || 0).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      id: "paid",
      header: "Paid",
      cell: (r: Record<string, unknown>) => (
        <span className="erp-cell-number" style={{ color: "#059669" }}>
          ₹ {Number(r.paid || 0).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      id: "adjustments",
      header: "Adjustments",
      cell: (r: Record<string, unknown>) => {
        const additions = Number(r.additions || 0);
        const deductions = Number(r.deductions || 0);
        if (additions === 0 && deductions === 0) return "—";
        const net = additions - deductions;
        return (
          <span
            className="erp-cell-number"
            style={{ color: net >= 0 ? "#0f766e" : "#b91c1c", fontWeight: 600 }}
            title={`Additions: ₹${additions.toLocaleString("en-IN")} · Deductions: ₹${deductions.toLocaleString("en-IN")}`}
          >
            {net >= 0 ? "+" : "−"} ₹ {Math.abs(net).toLocaleString("en-IN")}
          </span>
        );
      },
    },
    {
      id: "remaining",
      header: "Balance Due",
      cell: (r: Record<string, unknown>) => (
        <span className="erp-cell-number" style={{ color: "#ef4444" }}>
          ₹ {Number(r.remaining || 0).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right" as const,
      cell: (r: Record<string, unknown>) => {
        const emp = r.employee as { _id?: string; name?: string } | undefined;
        if (!emp?._id) return null;
        return (
          <button
            type="button"
            className="erp-action-btn"
            title="See every advance and payment for this employee"
            onClick={() => void openLedger(emp._id as string, emp.name || "Employee")}
          >
            History
          </button>
        );
      },
    },
  ];

  return (
    <div className="erp-module">
      <ErpPageHeader
        title={user?.employeeId ? "My Salary & Advances" : "Staff Payroll & Salary Register"}
        description={
          user?.employeeId
            ? "View your salary, advances, and payment history."
            : "Monthly employee salary disbursement, advance tracking, and cash/bank payroll ledger."
        }
        actions={
          !user?.employeeId && can("adjustmentPayments", "create") ? (
            <Link
              href={`/adjustments?category=employee&month=${encodeURIComponent(month)}`}
              className="erp-btn erp-btn--secondary"
            >
              + Salary Adjustment
            </Link>
          ) : undefined
        }
      />

      <ErpStatsGrid stats={stats} />

      {/* Disburse Salary Form using Custom Dropdowns & Date Picker */}
      {canRecordPayments && <div className="erp-card erp-card--popover-visible" style={{ padding: "24px" }}>
        <h3 style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 16px", color: "#0f172a" }}>
          {user?.employeeId ? "Record My Salary or Advance Payment" : "Disburse Salary or Advance Payment"}
        </h3>
        <form
          onSubmit={submit}
          noValidate
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "16px",
            alignItems: "flex-end",
          }}
        >
          {/* Custom Month Picker */}
          <div className={`erp-field-group ${fieldErrors.month ? "erp-field-group--error" : ""}`}>
            <label>Select Month <span className="erp-required-star">*</span></label>
            <ErpDatePicker
              type="month"
              value={month}
              hasError={Boolean(fieldErrors.month)}
              onChange={(val) => {
                setMonth(val);
                if (fieldErrors.month) {
                  setFieldErrors((prev) => {
                    const n = { ...prev };
                    delete n.month;
                    return n;
                  });
                }
              }}
              placeholder="Pick payroll month..."
            />
            {fieldErrors.month && <span className="erp-field-error-msg">{fieldErrors.month}</span>}
          </div>

          {/* Custom Employee Select */}
          {!user?.employeeId && (
            <div className={`erp-field-group ${fieldErrors.employeeId ? "erp-field-group--error" : ""}`}>
              <label>Employee <span className="erp-required-star">*</span></label>
              <ErpSelect
                required
                hasError={Boolean(fieldErrors.employeeId)}
                value={tx.employeeId}
                options={employeeOptions}
                placeholder="Select Employee..."
                onChange={(val) => {
                  setTx({ ...tx, employeeId: val });
                  if (fieldErrors.employeeId) {
                    setFieldErrors((prev) => {
                      const n = { ...prev };
                      delete n.employeeId;
                      return n;
                    });
                  }
                }}
              />
              {fieldErrors.employeeId && <span className="erp-field-error-msg">{fieldErrors.employeeId}</span>}
            </div>
          )}

          {/* Custom Payment Type Select */}
          <div className="erp-field-group">
            <label>Payment Type <span className="erp-required-star">*</span></label>
            <ErpSelect
              value={tx.type}
              options={paymentTypeOptions}
              onChange={(val) => setTx({ ...tx, type: val })}
            />
          </div>

          <div className={`erp-field-group ${fieldErrors.amount ? "erp-field-group--error" : ""}`}>
            <label>Amount (₹) <span className="erp-required-star">*</span></label>
            <input
              type="number"
              min="1"
              required
              className={`erp-input ${fieldErrors.amount ? "erp-input--error" : ""}`}
              placeholder="e.g. 15000"
              value={tx.amount}
              onChange={(e) => {
                setTx({ ...tx, amount: e.target.value });
                if (fieldErrors.amount) {
                  setFieldErrors((prev) => {
                    const n = { ...prev };
                    delete n.amount;
                    return n;
                  });
                }
              }}
            />
            {fieldErrors.amount && <span className="erp-field-error-msg">{fieldErrors.amount}</span>}
          </div>

          {/* Custom Payment Mode Select */}
          <div className={`erp-field-group ${fieldErrors.paymentMethod ? "erp-field-group--error" : ""}`}>
            <label>Payment Mode <span className="erp-required-star">*</span></label>
            <ErpSelect
              value={tx.paymentMethod}
              hasError={Boolean(fieldErrors.paymentMethod)}
              options={paymentMethodOptions}
              onChange={(val) => {
                // Cash is paid at the counter, so no bank account applies.
                setTx({ ...tx, paymentMethod: val, bankAccountId: val === "cash" ? "" : tx.bankAccountId });
                if (fieldErrors.paymentMethod) {
                  setFieldErrors((prev) => {
                    const n = { ...prev };
                    delete n.paymentMethod;
                    return n;
                  });
                }
              }}
            />
            {fieldErrors.paymentMethod && <span className="erp-field-error-msg">{fieldErrors.paymentMethod}</span>}
          </div>

          {tx.paymentMethod !== "cash" && canRecordBankPayments && (
            <div className={`erp-field-group ${fieldErrors.bankAccountId ? "erp-field-group--error" : ""}`}>
              <label>{tx.paymentMethod === "upi" ? "UPI Paid From Account" : "Pay From Bank Account"} <span className="erp-required-star">*</span></label>
              <ErpSelect
                value={tx.bankAccountId || ""}
                hasError={Boolean(fieldErrors.bankAccountId)}
                options={bankOptions}
                placeholder="Select bank account..."
                onChange={(val) => {
                  setTx({ ...tx, bankAccountId: val });
                  if (fieldErrors.bankAccountId) {
                    setFieldErrors((prev) => {
                      const n = { ...prev };
                      delete n.bankAccountId;
                      return n;
                    });
                  }
                }}
              />
              {fieldErrors.bankAccountId && (
                <span className="erp-field-error-msg">{fieldErrors.bankAccountId}</span>
              )}
            </div>
          )}

          <div>
            <Button
              type="submit"
              className="erp-btn erp-btn--primary"
              style={{ width: "100%" }}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Processing..." : "Record Payment"}
            </Button>
          </div>
        </form>
      </div>}

      {/* Salary Register Table */}
      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search employee name..."
        onExportCsv={filteredRows.length > 0 ? handleExportCsv : undefined}
        onExportPdf={filteredRows.length > 0 ? handleExportPdf : undefined}
        onExportExcel={filteredRows.length > 0 ? () => handleExportCsv("excel") : undefined}
        dateRange={tableDateRange}
        onDateRangeChange={setTableDateRange}
      />

      <div className="erp-card">
        <div className="erp-table-container">
          <DataTable
            caption={`Salary Register for ${month}`}
            columns={columns}
            loading={loading}
            dateRange={tableDateRange}
            emptyMessage={loading ? "Loading salary register..." : "No salary records loaded for this month."}
            getRowKey={(r) => String((r.employee as { _id?: string } | undefined)?._id ?? "")}
            rows={filteredRows}
          />
        </div>

      </div>

      {(ledgerLoading || ledger) && (
        <div className="modal-overlay" onClick={closeLedger}>
          <section
            className="modal"
            style={{ maxWidth: "820px" }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="salary-ledger-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title" id="salary-ledger-title">
                Salary History — {ledgerName}
              </h2>
              <button type="button" className="modal-close" onClick={closeLedger}>
                ×
              </button>
            </div>

            <div className="modal-body">
              {ledgerLoading ? (
                <p style={{ margin: 0, color: "#64748b" }}>Loading payment history...</p>
              ): !ledger || (ledger.transactions.length === 0 && (ledger.adjustments?.length ?? 0) === 0) ? (
              <p style={{ margin: 0, color: "#64748b" }}>
                No advances, salary payments, or adjustments recorded for this employee yet.
              </p>
              ) : (
              <>
                <div style={{ display: "flex", gap: "20px", flexWrap: "wrap", marginBottom: "18px" }}>
                  <div>
                    <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>MONTHLY SALARY</div>
                    <div style={{ fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                      ₹ {Number(ledger.employee.monthlySalary || 0).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>TOTAL ADVANCES</div>
                    <div style={{ fontSize: "16px", fontWeight: 700, color: "#d97706" }}>
                      ₹ {ledger.totals.advances.toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>TOTAL PAID</div>
                    <div style={{ fontSize: "16px", fontWeight: 700, color: "#059669" }}>
                      ₹ {ledger.totals.paid.toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>TOTAL BALANCE DUE</div>
                    <div style={{ fontSize: "16px", fontWeight: 700, color: "#ef4444" }}>
                      ₹ {ledger.months
                        .reduce((total, bucket) => total + Number(bucket.remaining || 0), 0)
                        .toLocaleString("en-IN")}
                    </div>
                  </div>
                </div>

                {ledger.months.map((bucket) => (
                  <div key={bucket.month} style={{ marginBottom: "18px" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "8px 12px",
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "6px",
                        marginBottom: "8px",
                        flexWrap: "wrap",
                        gap: "8px",
                      }}
                    >
                      <strong style={{ fontSize: "13px", color: "#0f172a" }}>{bucket.month}</strong>
                      <span style={{ fontSize: "12px", color: "#475569" }}>
                        Advance ₹{bucket.advances.toLocaleString("en-IN")} · Paid ₹
                        {bucket.paid.toLocaleString("en-IN")}
                        {(bucket.additions || 0) > 0 ? ` · +Bonus ₹${Number(bucket.additions).toLocaleString("en-IN")}` : ""}
                        {(bucket.deductions || 0) > 0 ? ` · −Deduction ₹${Number(bucket.deductions).toLocaleString("en-IN")}` : ""}
                        {" · "}
                        <strong style={{ color: bucket.remaining > 0 ? "#ef4444" : "#059669" }}>
                          Balance ₹{bucket.remaining.toLocaleString("en-IN")}
                        </strong>
                      </span>
                    </div>

                    <div className="table-scroll-region">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th className="data-table__cell">DATE</th>
                            <th className="data-table__cell">TYPE</th>
                            <th className="data-table__cell data-table__cell--right">AMOUNT</th>
                            <th className="data-table__cell">MODE</th>
                            <th className="data-table__cell">RECORDED BY</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bucket.transactions.map((t) => (
                            <tr key={t._id}>
                              <td className="data-table__cell">
                                {t.paymentDate
                                  ? new Date(t.paymentDate).toLocaleDateString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })
                                  : "-"}
                              </td>
                              <td className="data-table__cell">
                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 700,
                                    textTransform: "uppercase",
                                    color: t.type === "advance" ? "#d97706" : "#059669",
                                  }}
                                >
                                  {t.type === "advance" ? "Advance" : "Salary"}
                                </span>
                              </td>
                              <td className="data-table__cell data-table__cell--right">
                                <span className="erp-cell-number">
                                  ₹ {Number(t.amount).toLocaleString("en-IN")}
                                </span>
                              </td>
                              <td className="data-table__cell">
                                {t.paymentMethod === "cash"
                                  ? "Cash"
                                  : t.bankAccountId?.bankName
                                    ? `${t.paymentMethod === "upi" ? "UPI" : "Bank"} — ${t.bankAccountId.bankName}`
                                    : t.paymentMethod === "upi" ? "UPI" : "Bank"}
                              </td>
                              <td className="data-table__cell" style={{ color: "#64748b" }}>
                                {t.createdBy?.displayName || "-"}
                              </td>
                            </tr>
                          ))}
                          {(bucket.adjustments || []).map((adj) => (
                            <tr key={adj._id}>
                              <td className="data-table__cell">
                                {adj.adjustmentDate
                                  ? new Date(adj.adjustmentDate).toLocaleDateString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })
                                  : "-"}
                              </td>
                              <td className="data-table__cell">
                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 700,
                                    textTransform: "uppercase",
                                    color: adj.direction === "addition" ? "#0f766e" : "#b91c1c",
                                  }}
                                >
                                  {adj.direction === "addition" ? "Adj. Bonus (+)" : "Adj. Deduction (−)"}
                                </span>
                                {adj.reason && (
                                  <div style={{ fontSize: "11px", color: "#64748b" }}>{adj.reason}</div>
                                )}
                              </td>
                              <td className="data-table__cell data-table__cell--right">
                                <span className="erp-cell-number">
                                  ₹ {Number(adj.amount).toLocaleString("en-IN")}
                                </span>
                              </td>
                              <td className="data-table__cell">
                                {adj.settlementMode === "account"
                                  ? "Salary Register"
                                  : adj.settlementMode === "cash"
                                    ? "Cash"
                                    : adj.bankAccountId?.bankName
                                      ? `${adj.settlementMode.toUpperCase()} — ${adj.bankAccountId.bankName}`
                                      : adj.settlementMode.toUpperCase()}
                              </td>
                              <td className="data-table__cell" style={{ color: "#64748b" }}>
                                {adj.adjustmentNumber}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={closeLedger}>
                Close
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
