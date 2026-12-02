import { useEffect, useMemo, useState, useCallback } from "react";
import type { FormEvent } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import ErpToolbar from "@/components/common/ErpToolbar";
import { ErpTableSkeleton } from "@/components/common/ErpSkeleton";
import DataTable from "@/components/common/DataTable";
import Button from "@/components/common/Button";
import ErpSelect from "@/components/common/ErpSelect";
import IconActionButton from "@/components/common/IconActionButton";
import { PlusIcon } from "@/components/common/Icons";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { toast } from "react-toastify";
import { useAutoRefresh } from "@/lib/use-auto-refresh";

type AccountItem = {
  _id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "expense";
  openingBalance?: number;
  active: boolean;
  createdAt?: string;
};

type JournalLine = {
  accountId: { _id: string; code: string; name: string; type: string } | string;
  debit: number;
  credit: number;
  description?: string;
};

type JournalItem = {
  _id: string;
  voucherNumber: string;
  voucherType: string;
  date: string;
  narration?: string;
  status: string;
  lines: JournalLine[];
  createdAt: string;
};

interface AccountingData {
  accounts: AccountItem[];
  journals: JournalItem[];
}

export default function AccountingPage() {
  const { can } = useAuth();
  const canCreateAccounting = can("accounting", "create");
  const canUpdateAccounting = can("accounting", "update");
  const canDeleteAccounting = can("accounting", "delete");

  const [activeTab, setActiveTab] = useState<"accounts" | "journals">("accounts");
  const [data, setData] = useState<AccountingData | null>(null);
  const [loading, setLoading] = useState(true);

  // Account edit / delete
  const [editingAccount, setEditingAccount] = useState<AccountItem | null>(null);
  const [pendingDeleteAccount, setPendingDeleteAccount] = useState<AccountItem | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Voucher reversal
  const [pendingReverse, setPendingReverse] = useState<JournalItem | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [isReversing, setIsReversing] = useState(false);

  // Search & Filters
  const [accountsSearch, setAccountsSearch] = useState("");
  const [accountsTypeFilter, setAccountsTypeFilter] = useState("all");
  const [accountsTypeFilterDraft, setAccountsTypeFilterDraft] = useState("all");
  const [accountsFrom, setAccountsFrom] = useState("");
  const [accountsTo, setAccountsTo] = useState("");
  const [journalsSearch, setJournalsSearch] = useState("");
  const [journalsTypeFilter, setJournalsTypeFilter] = useState("all");
  const [journalsTypeFilterDraft, setJournalsTypeFilterDraft] = useState("all");
  const [journalsFrom, setJournalsFrom] = useState("");
  const [journalsTo, setJournalsTo] = useState("");

  // Modal States
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [newAccount, setNewAccount] = useState({
    code: "",
    name: "",
    type: "asset" as "asset" | "liability" | "equity" | "income" | "expense",
    openingBalance: "0",
  });
  const [accountErrors, setAccountErrors] = useState<Record<string, string>>({});
  const [savingAccount, setSavingAccount] = useState(false);

  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [voucherType, setVoucherType] = useState("journal");
  const [voucherNarration, setVoucherNarration] = useState("");
  const [voucherDate, setVoucherDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [voucherDateError, setVoucherDateError] = useState("");
  const [voucherLineErrors, setVoucherLineErrors] = useState<
    Record<number, { accountId?: string; amount?: string }>
  >({});
  const [voucherBalanceError, setVoucherBalanceError] = useState("");
  const [savingVoucher, setSavingVoucher] = useState(false);

  // A voucher is a list of lines, each carrying either a debit or a credit.
  const emptyVoucherLine = { accountId: "", debit: "", credit: "" };
  const [voucherLines, setVoucherLines] = useState<{ accountId: string; debit: string; credit: string }[]>([
    { ...emptyVoucherLine },
    { ...emptyVoucherLine },
  ]);

  function updateVoucherLine(index: number, patch: Partial<{ accountId: string; debit: string; credit: string }>) {
    setVoucherLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
    setVoucherLineErrors((current) => {
      const next = { ...current };
      const lineErrors = { ...next[index] };
      if (patch.accountId !== undefined) delete lineErrors.accountId;
      if (patch.debit !== undefined || patch.credit !== undefined) delete lineErrors.amount;
      if (Object.keys(lineErrors).length > 0) next[index] = lineErrors;
      else delete next[index];
      return next;
    });
    setVoucherBalanceError("");
  }

  function addVoucherLine() {
    setVoucherLines((prev) => [...prev, { ...emptyVoucherLine }]);
  }

  function removeVoucherLine(index: number) {
    setVoucherLines((prev) => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)));
    setVoucherLineErrors((current) =>
      Object.fromEntries(
        Object.entries(current).flatMap(([lineIndex, errors]) => {
          const parsedIndex = Number(lineIndex);
          if (parsedIndex === index) return [];
          return [[parsedIndex > index ? parsedIndex - 1 : parsedIndex, errors]];
        }),
      ),
    );
  }

  function resetVoucherForm() {
    setVoucherNarration("");
    setVoucherLines([{ ...emptyVoucherLine }, { ...emptyVoucherLine }]);
    setVoucherDate(new Date().toISOString().slice(0, 10));
    setVoucherDateError("");
    setVoucherLineErrors({});
    setVoucherBalanceError("");
  }

  const voucherTotals = useMemo(() => {
    return voucherLines.reduce(
      (acc, line) => ({
        debit: acc.debit + (Number(line.debit) || 0),
        credit: acc.credit + (Number(line.credit) || 0),
      }),
      { debit: 0, credit: 0 },
    );
  }, [voucherLines]);

  const isVoucherBalanced =
    voucherTotals.debit > 0 && Math.abs(voucherTotals.debit - voucherTotals.credit) < 0.001;

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AccountingData>("accounting");
      setData(res);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to load accounting data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, [loadData]);

  // No manual Refresh button: this screen re-reads itself when another screen
  // writes data and when this tab regains focus.
  useAutoRefresh(loadData, { intervalMs: 0 });

  // Derived Account Lists & Statistics
  const accounts = useMemo(() => data?.accounts || [], [data?.accounts]);
  const journals = useMemo(() => data?.journals || [], [data?.journals]);

  /**
   * Closing balance per account: opening balance plus the net of every posted
   * journal line. Assets and expenses increase on the debit side, everything
   * else on the credit side.
   */
  const balanceByAccount = useMemo(() => {
    const movement = new Map<string, { debit: number; credit: number }>();
    for (const journal of journals) {
      if (journal.status !== "posted") continue;
      for (const line of journal.lines || []) {
        const id = typeof line.accountId === "object" && line.accountId ? line.accountId._id : String(line.accountId);
        const acc = movement.get(id) || { debit: 0, credit: 0 };
        acc.debit += line.debit || 0;
        acc.credit += line.credit || 0;
        movement.set(id, acc);
      }
    }
    const result = new Map<string, { debit: number; credit: number; closing: number }>();
    for (const account of accounts) {
      const m = movement.get(account._id) || { debit: 0, credit: 0 };
      const opening = Number(account.openingBalance || 0);
      const closing =
        account.type === "asset" || account.type === "expense"
          ? opening + m.debit - m.credit
          : opening + m.credit - m.debit;
      result.set(account._id, { ...m, closing });
    }
    return result;
  }, [accounts, journals]);

  /** Closing-balance totals per account type, used for the summary tiles. */
  const typeTotals = useMemo(() => {
    const totals: Record<AccountItem["type"], number> = {
      asset: 0,
      liability: 0,
      equity: 0,
      income: 0,
      expense: 0,
    };
    for (const account of accounts) {
      totals[account.type] += balanceByAccount.get(account._id)?.closing ?? 0;
    }
    return totals;
  }, [accounts, balanceByAccount]);

  /** Books balance when total debits equal total credits across posted vouchers. */
  const ledgerTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const journal of journals) {
      if (journal.status !== "posted") continue;
      for (const line of journal.lines || []) {
        debit += line.debit || 0;
        credit += line.credit || 0;
      }
    }
    return { debit, credit, balanced: Math.abs(debit - credit) < 0.001 };
  }, [journals]);

  const money = (value: number) => `₹ ${Math.round(value).toLocaleString("en-IN")}`;

  const stats = [
    { label: "TOTAL ACCOUNTS", value: accounts.length, color: "teal" as const },
    { label: "ASSETS", value: money(typeTotals.asset), color: "active" as const },
    { label: "LIABILITIES", value: money(typeTotals.liability), color: "default" as const },
    { label: "INCOME", value: money(typeTotals.income), color: "active" as const },
    { label: "EXPENSES", value: money(typeTotals.expense), color: "default" as const },
    {
      label: ledgerTotals.balanced ? "BOOKS BALANCED" : "OUT OF BALANCE",
      value: ledgerTotals.balanced
        ? money(ledgerTotals.debit)
        : money(Math.abs(ledgerTotals.debit - ledgerTotals.credit)),
      color: ledgerTotals.balanced ? ("active" as const) : ("inactive" as const),
    },
  ];

  // Filtered Accounts
  const filteredAccounts = useMemo(() => {
    return accounts.filter((a) => {
      if (accountsFrom || accountsTo) {
        const createdDate = String(a.createdAt || "").slice(0, 10);
        if (
          !createdDate ||
          (accountsFrom && createdDate < accountsFrom) ||
          (accountsTo && createdDate > accountsTo)
        ) {
          return false;
        }
      }
      const matchesType = accountsTypeFilter === "all" || a.type === accountsTypeFilter;
      if (!matchesType) return false;
      if (!accountsSearch.trim()) return true;
      const q = accountsSearch.toLowerCase().trim();
      return (
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.type.toLowerCase().includes(q)
      );
    });
  }, [accounts, accountsTypeFilter, accountsSearch, accountsFrom, accountsTo]);

  // Filtered Journals
  const filteredJournals = useMemo(() => {
    // Date filter boundaries (inclusive) from the date-to-date range.
    const fromTs = journalsFrom ? new Date(`${journalsFrom}T00:00:00`).getTime() : null;
    const toTs = journalsTo ? new Date(`${journalsTo}T23:59:59.999`).getTime() : null;
    return journals.filter((j) => {
      const matchesType = journalsTypeFilter === "all" || j.voucherType === journalsTypeFilter;
      if (!matchesType) return false;
      if (fromTs !== null || toTs !== null) {
        const ts = j.date ? new Date(j.date).getTime() : NaN;
        if (Number.isNaN(ts)) return false;
        if (fromTs !== null && ts < fromTs) return false;
        if (toTs !== null && ts > toTs) return false;
      }
      if (!journalsSearch.trim()) return true;
      const q = journalsSearch.toLowerCase().trim();
      return (
        j.voucherNumber.toLowerCase().includes(q) ||
        j.voucherType.toLowerCase().includes(q) ||
        (j.narration && j.narration.toLowerCase().includes(q)) ||
        (j.date && j.date.includes(q))
      );
    });
  }, [journals, journalsTypeFilter, journalsSearch, journalsFrom, journalsTo]);

  // Account creation handler
  async function handleCreateAccount(e: FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!newAccount.code.trim()) errors.code = "Account code is required.";
    if (!newAccount.name.trim()) errors.name = "Account name is required.";
    setAccountErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setSavingAccount(true);
    try {
      await apiRequest("accounting/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newAccount.code.trim().toUpperCase(),
          name: newAccount.name.trim(),
          type: newAccount.type,
          openingBalance: Number(newAccount.openingBalance) || 0,
        }),
      });
      toast.success(`Account "${newAccount.name}" created successfully.`);
      setShowAccountModal(false);
      setNewAccount({ code: "", name: "", type: "asset", openingBalance: "0" });
      setAccountErrors({});
      await loadData();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to create account.");
    } finally {
      setSavingAccount(false);
    }
  }

  function openEditAccount(account: AccountItem) {
    setEditingAccount(account);
    setNewAccount({
      code: account.code,
      name: account.name,
      type: account.type,
      openingBalance: String(account.openingBalance ?? 0),
    });
    setAccountErrors({});
    setShowAccountModal(true);
  }

  async function handleUpdateAccount(e: FormEvent) {
    e.preventDefault();
    if (!editingAccount) return;
    if (!newAccount.name.trim()) {
      setAccountErrors({ name: "Account name is required." });
      return;
    }
    setAccountErrors({});
    setSavingAccount(true);
    try {
      await apiRequest(`accounting/accounts/${editingAccount._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newAccount.name.trim(),
          openingBalance: Number(newAccount.openingBalance) || 0,
        }),
      });
      toast.success(`Account "${newAccount.name}" updated.`);
      closeAccountModal();
      await loadData();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to update account.");
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleDeleteAccount() {
    if (!pendingDeleteAccount) return;
    setIsDeletingAccount(true);
    try {
      await apiRequest(`accounting/accounts/${pendingDeleteAccount._id}`, { method: "DELETE" });
      toast.success(`Account "${pendingDeleteAccount.name}" deleted.`);
      setPendingDeleteAccount(null);
      await loadData();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to delete account.");
    } finally {
      setIsDeletingAccount(false);
    }
  }

  function closeAccountModal() {
    setShowAccountModal(false);
    setEditingAccount(null);
    setNewAccount({ code: "", name: "", type: "asset", openingBalance: "0" });
    setAccountErrors({});
  }

  /** Posted vouchers are never edited or deleted - they are reversed. */
  async function handleReverseVoucher() {
    if (!pendingReverse) return;
    setIsReversing(true);
    try {
      await apiRequest(`accounting/vouchers/${pendingReverse._id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reverseReason.trim() || undefined }),
      });
      toast.success(`${pendingReverse.voucherNumber} reversed with a contra adjustment voucher.`);
      setPendingReverse(null);
      setReverseReason("");
      await loadData();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to reverse voucher.");
    } finally {
      setIsReversing(false);
    }
  }

  // Double-entry voucher creation handler
  async function handleCreateVoucher(e: FormEvent) {
    e.preventDefault();
    const lineErrors: Record<number, { accountId?: string; amount?: string }> = {};
    if (!voucherDate) setVoucherDateError("Voucher date is required.");
    else setVoucherDateError("");

    const enteredLines = voucherLines
      .map((line) => ({
        accountId: line.accountId,
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
      }))
      .filter((line) => line.accountId || line.debit > 0 || line.credit > 0);

    const completeLineIndexes: number[] = [];
    voucherLines.forEach((line, index) => {
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;
      const isBlank =
        !line.accountId && !line.debit.trim() && !line.credit.trim();
      if (isBlank) return;
      const errors: { accountId?: string; amount?: string } = {};
      if (!line.accountId) errors.accountId = "Select an account.";
      if (debit <= 0 && credit <= 0) errors.amount = "Enter a debit or credit amount.";
      if (debit > 0 && credit > 0) errors.amount = "Enter either debit or credit, not both.";
      if (Object.keys(errors).length > 0) lineErrors[index] = errors;
      else completeLineIndexes.push(index);
    });
    if (completeLineIndexes.length < 2) {
      for (let index = 0; index < voucherLines.length && completeLineIndexes.length < 2; index += 1) {
        const line = voucherLines[index];
        const isBlank =
          !line.accountId && !line.debit.trim() && !line.credit.trim();
        if (!isBlank) continue;
        lineErrors[index] = {
          accountId: "Select an account.",
          amount: "Enter a debit or credit amount.",
        };
        completeLineIndexes.push(index);
      }
    }
    setVoucherLineErrors(lineErrors);
    if (!voucherDate || Object.keys(lineErrors).length > 0 || completeLineIndexes.length < 2) {
      if (Object.keys(lineErrors).length > 0) {
        toast.error("Complete at least two voucher lines before saving.");
      }
      return;
    }
    const lines = enteredLines;
    if (lines.some((line) => line.debit > 0 && line.credit > 0)) {
      toast.error("A single line cannot carry both a debit and a credit.");
      return;
    }
    if (!isVoucherBalanced) {
      setVoucherBalanceError("Total debit and credit amounts must balance before saving.");
      toast.error(
        `Voucher does not balance: debit ₹${voucherTotals.debit.toLocaleString("en-IN")} vs credit ₹${voucherTotals.credit.toLocaleString("en-IN")}.`,
      );
      return;
    }
    setVoucherBalanceError("");

    setSavingVoucher(true);
    try {
      await apiRequest("accounting/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voucherType,
          date: voucherDate ? new Date(voucherDate).toISOString() : new Date().toISOString(),
          narration: voucherNarration.trim() || undefined,
          lines: lines.map((line) => ({ ...line, description: voucherNarration.trim() || undefined })),
        }),
      });

      toast.success("Journal voucher posted successfully with balanced Dr/Cr entries.");
      setShowVoucherModal(false);
      resetVoucherForm();
      await loadData();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to post journal voucher.");
    } finally {
      setSavingVoucher(false);
    }
  }

  // Export Accounts
  const handleExportAccountsCsv = (format: "csv" | "excel" = "csv") => {
    if (!filteredAccounts.length) return;
    const headers = ["Account Code", "Account Name", "Account Type", "Opening Balance (₹)", "Status"];
    const rows = filteredAccounts.map((a) => [
      a.code,
      a.name,
      a.type.toUpperCase(),
      `₹ ${Number(a.openingBalance || 0).toLocaleString("en-IN")}`,
      a.active ? "ACTIVE" : "INACTIVE",
    ]);
    (format === "excel" ? exportToExcel : exportToCsv)(`chart_of_accounts_${new Date().toISOString().slice(0, 10)}`, headers, rows);
  };

  const handleExportAccountsPdf = (action: "pdf" | "print" = "pdf") => {
    if (!filteredAccounts.length) return;
    const printCols: PrintColumn[] = [
      { id: "code", header: "Code", align: "left" },
      { id: "name", header: "Account Title", align: "left" },
      { id: "type", header: "Type", align: "center" },
      { id: "balance", header: "Opening Balance", align: "right" },
      { id: "status", header: "Status", align: "center" },
    ];
    const printRows = filteredAccounts.map((a) => [
      a.code,
      a.name,
      a.type.toUpperCase(),
      `₹ ${Number(a.openingBalance || 0).toLocaleString("en-IN")}`,
      a.active ? "ACTIVE" : "INACTIVE",
    ]);
    printDataDocument({
      title: "Chart of Accounts Master",
      subtitle: "General Ledger Classification & Account Balances",
      metadata: {
        "Total Accounts": filteredAccounts.length,
        "Filtered By Type": accountsTypeFilter.toUpperCase(),
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [{ label: "Total Accounts Configured", value: filteredAccounts.length }],
      action,
    });
  };

  // Export Journals
  const handleExportJournalsCsv = (format: "csv" | "excel" = "csv") => {
    if (!filteredJournals.length) return;
    const headers = ["Voucher Number", "Voucher Type", "Date", "Narration", "Total Amount (₹)", "Status"];
    const rows = filteredJournals.map((j) => {
      const totalAmt = j.lines.reduce((sum, l) => sum + (l.debit || 0), 0);
      return [
        j.voucherNumber,
        j.voucherType.toUpperCase(),
        j.date ? new Date(j.date).toLocaleDateString("en-IN") : "-",
        j.narration || "-",
        `₹ ${Number(totalAmt).toLocaleString("en-IN")}`,
        j.status.toUpperCase(),
      ];
    });
    (format === "excel" ? exportToExcel : exportToCsv)(`posted_journal_daybook_${new Date().toISOString().slice(0, 10)}`, headers, rows);
  };

  const handleExportJournalsPdf = (action: "pdf" | "print" = "pdf") => {
    if (!filteredJournals.length) return;
    const printCols: PrintColumn[] = [
      { id: "voucher", header: "Voucher Number", align: "left" },
      { id: "type", header: "Type", align: "center" },
      { id: "date", header: "Date", align: "center" },
      { id: "narration", header: "Narration / Particulars", align: "left" },
      { id: "amount", header: "Voucher Amount", align: "right" },
      { id: "status", header: "Status", align: "center" },
    ];
    const printRows = filteredJournals.map((j) => {
      const totalAmt = j.lines.reduce((sum, l) => sum + (l.debit || 0), 0);
      return [
        j.voucherNumber,
        j.voucherType.toUpperCase(),
        j.date ? new Date(j.date).toLocaleDateString("en-IN") : "-",
        j.narration || "-",
        `₹ ${Number(totalAmt).toLocaleString("en-IN")}`,
        j.status.toUpperCase(),
      ];
    });
    printDataDocument({
      title: "Journal Day Book / General Ledger",
      subtitle: "Chronological Balanced Double-Entry Audit Trail",
      metadata: {
        "Total Vouchers": filteredJournals.length,
        "Type Filter": journalsTypeFilter.toUpperCase(),
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [{ label: "Total Balanced Vouchers", value: filteredJournals.length }],
      action,
    });
  };

  // Account select options
  const accountSelectOptions = useMemo(() => {
    return accounts
      .filter((a) => a.active)
      .map((a) => ({
        value: a._id,
        label: `[${a.code}] ${a.name} (${a.type.toUpperCase()})`,
      }));
  }, [accounts]);

  // Account table columns
  const accountColumns = [
    {
      id: "code",
      header: "Code",
      cell: (r: AccountItem) => (
        <span className="erp-pill erp-pill--company" style={{ fontWeight: 700, fontFamily: "monospace" }}>
          {r.code}
        </span>
      ),
    },
    {
      id: "name",
      header: "Account Name",
      cell: (r: AccountItem) => <strong style={{ color: "#0f172a" }}>{r.name}</strong>,
    },
    {
      id: "type",
      header: "Type",
      cell: (r: AccountItem) => {
        const typeColors: Record<string, string> = {
          asset: "#0f766e",
          liability: "#c2410c",
          income: "#15803d",
          expense: "#b91c1c",
          equity: "#4338ca",
        };
        return (
          <span
            style={{
              display: "inline-block",
              padding: "2px 8px",
              borderRadius: "4px",
              fontSize: "11px",
              fontWeight: 700,
              textTransform: "uppercase",
              backgroundColor: "#f1f5f9",
              color: typeColors[r.type] || "#334155",
            }}
          >
            {r.type}
          </span>
        );
      },
    },
    {
      id: "opening",
      header: "Opening",
      align: "right" as const,
      cell: (r: AccountItem) => (
        <span className="erp-cell-number" style={{ color: "#64748b" }}>
          ₹ {Number(r.openingBalance || 0).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      id: "movement",
      header: "Debit / Credit",
      align: "right" as const,
      cell: (r: AccountItem) => {
        const m = balanceByAccount.get(r._id);
        if (!m || (m.debit === 0 && m.credit === 0)) {
          return <span style={{ color: "#64748b" }}>—</span>;
        }
        return (
          <span className="erp-cell-number" style={{ fontSize: "12px" }}>
            <span style={{ color: "#b91c1c" }}>₹ {m.debit.toLocaleString("en-IN")}</span>
            {" / "}
            <span style={{ color: "#0f766e" }}>₹ {m.credit.toLocaleString("en-IN")}</span>
          </span>
        );
      },
    },
    {
      id: "closing",
      header: "Closing Balance",
      align: "right" as const,
      cell: (r: AccountItem) => (
        <span className="erp-cell-number" style={{ fontWeight: 700, color: "#0f172a" }}>
          ₹ {Number(balanceByAccount.get(r._id)?.closing ?? r.openingBalance ?? 0).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (r: AccountItem) => (
        <ErpStatusBadge status={r.active ? "ACTIVE" : "INACTIVE"} type="pill" />
      ),
    },
    ...(canUpdateAccounting || canDeleteAccounting
      ? [{
        id: "actions",
        header: "Actions",
        align: "right" as const,
        cell: (r: AccountItem) => (
          <div className="erp-table-actions">
            {canUpdateAccounting && (
              <IconActionButton
                action="edit"
                title="Edit account"
                onClick={() => openEditAccount(r)}
              />
            )}
            {canDeleteAccounting && (
              <IconActionButton
                action="delete"
                title="Delete account"
                onClick={() => setPendingDeleteAccount(r)}
              />
            )}
          </div>
        ),
      }]
      : []),
  ];

  // Journal table columns
  const journalColumns = [
    {
      id: "voucherNumber",
      header: "Voucher #",
      cell: (r: JournalItem) => (
        <strong style={{ color: "#0f766e", fontFamily: "monospace" }}>
          {r.voucherNumber}
        </strong>
      ),
    },
    {
      id: "voucherType",
      header: "Type",
      cell: (r: JournalItem) => (
        <span className="erp-pill erp-pill--vehicle" style={{ textTransform: "uppercase" }}>
          {r.voucherType}
        </span>
      ),
    },
    {
      id: "date",
      header: "Date",
      cell: (r: JournalItem) => (r.date ? new Date(r.date).toLocaleDateString("en-IN") : "-"),
    },
    {
      id: "narration",
      header: "Narration / Particulars",
      cell: (r: JournalItem) => (
        <div>
          <div style={{ color: "#0f172a", fontSize: "13px" }}>{r.narration || "—"}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "4px" }}>
            {r.lines.map((l, idx) => {
              const accName = typeof l.accountId === "object" && l.accountId ? l.accountId.name : "Account";
              return (
                <span
                  key={idx}
                  style={{
                    fontSize: "11px",
                    background: "#f1f5f9",
                    padding: "2px 6px",
                    borderRadius: "4px",
                    color: l.debit > 0 ? "#b91c1c" : "#0f766e",
                  }}
                >
                  {l.debit > 0 ? `Dr ${accName}: ₹${l.debit}` : `Cr ${accName}: ₹${l.credit}`}
                </span>
              );
            })}
          </div>
        </div>
      ),
    },
    {
      id: "amount",
      header: "Total Amount",
      align: "right" as const,
      cell: (r: JournalItem) => {
        const totalAmt = r.lines.reduce((sum, l) => sum + (l.debit || 0), 0);
        return (
          <span className="erp-cell-number" style={{ fontWeight: 700, color: "#0f172a" }}>
            ₹ {Number(totalAmt).toLocaleString("en-IN")}
          </span>
        );
      },
    },
    {
      id: "status",
      header: "Status",
      cell: (r: JournalItem) => (
        <ErpStatusBadge status={r.status ? r.status.toUpperCase() : "POSTED"} type="pill" />
      ),
    },
    ...(canUpdateAccounting
      ? [{
        id: "actions",
        header: "Actions",
        align: "right" as const,
        cell: (r: JournalItem) =>
          r.status === "cancelled" ? (
            <span style={{ fontSize: "12px", color: "#475569" }}>Reversed</span>
          ) : (
            <button
              type="button"
              className="erp-action-btn"
              title="Post a reversing voucher that cancels this one"
              onClick={() => {
                setReverseReason("");
                setPendingReverse(r);
              }}
            >
              Reverse
            </button>
          ),
      }]
      : []),
  ];

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Accounting & General Ledger Suite"
        description="Double-entry chart of accounts, automated journal entries, voucher audit trails, and balanced books."
      />

      <ErpStatsGrid stats={stats} />

      {/* Tabs Switcher */}
      <div style={{ display: "flex", gap: "8px", borderBottom: "2px solid #e2e8f0", paddingBottom: "2px", marginBottom: "16px" }}>
        <button
          type="button"
          onClick={() => setActiveTab("accounts")}
          style={{
            padding: "8px 16px",
            fontSize: "14px",
            fontWeight: 600,
            border: "none",
            background: "none",
            cursor: "pointer",
            borderBottom: activeTab === "accounts" ? "3px solid #0f766e" : "3px solid transparent",
            color: activeTab === "accounts" ? "#0f766e" : "#64748b",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          Chart of Accounts
          <span
            style={{
              backgroundColor: activeTab === "accounts" ? "#ccfbf1" : "#f1f5f9",
              color: activeTab === "accounts" ? "#0f766e" : "#64748b",
              borderRadius: "10px",
              padding: "2px 8px",
              fontSize: "12px",
            }}
          >
            {accounts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("journals")}
          style={{
            padding: "8px 16px",
            fontSize: "14px",
            fontWeight: 600,
            border: "none",
            background: "none",
            cursor: "pointer",
            borderBottom: activeTab === "journals" ? "3px solid #0f766e" : "3px solid transparent",
            color: activeTab === "journals" ? "#0f766e" : "#64748b",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          Journal Day Book / Audit Trail
          <span
            style={{
              backgroundColor: activeTab === "journals" ? "#ccfbf1" : "#f1f5f9",
              color: activeTab === "journals" ? "#0f766e" : "#64748b",
              borderRadius: "10px",
              padding: "2px 8px",
              fontSize: "12px",
            }}
          >
            {journals.length}
          </span>
        </button>
      </div>

      {loading ? (
        <div className="erp-card">
          <ErpTableSkeleton columns={6} rows={8} caption="Loading accounting records" />
        </div>
      ) : activeTab === "accounts" ? (
        <>
          <ErpToolbar
            search={accountsSearch}
            onSearchChange={setAccountsSearch}
            searchPlaceholder="Search account code, name, or classification..."
            onExportCsv={filteredAccounts.length > 0 ? handleExportAccountsCsv : undefined}
            onExportPdf={filteredAccounts.length > 0 ? () => handleExportAccountsPdf("pdf") : undefined}
            onExportExcel={filteredAccounts.length > 0 ? () => handleExportAccountsCsv("excel") : undefined}
            primaryAction={
              canCreateAccounting ? (
                <Button
                  type="button"
                  className="erp-btn erp-btn--primary"
                  onClick={() => {
                    setEditingAccount(null);
                    setNewAccount({ code: "", name: "", type: "asset", openingBalance: "0" });
                    setShowAccountModal(true);
                  }}
                >
                  <PlusIcon size={14} /> New Account
                </Button>
              ) : undefined
            }
            activeFilterCount={accountsTypeFilter === "all" ? 0 : 1}
            onFilterOpen={() => setAccountsTypeFilterDraft(accountsTypeFilter)}
            onClearFilters={() => setAccountsTypeFilterDraft("all")}
            onApplyFilters={() => setAccountsTypeFilter(accountsTypeFilterDraft)}
            dateRange={{ from: accountsFrom, to: accountsTo }}
            onDateRangeChange={({ from, to }) => {
              setAccountsFrom(from);
              setAccountsTo(to);
            }}
            extraFilters={
              <div className="erp-toolbar-filter-control">
                <label htmlFor="account-type-filter">Account type</label>
                <ErpSelect
                  id="account-type-filter"
                  value={accountsTypeFilterDraft}
                  onChange={setAccountsTypeFilterDraft}
                  options={[
                    { value: "all", label: "All account types" },
                    { value: "asset", label: "Asset" },
                    { value: "liability", label: "Liability" },
                    { value: "income", label: "Income" },
                    { value: "expense", label: "Expense" },
                    { value: "equity", label: "Equity" },
                  ]}
                />
              </div>
            }
          />

          <div className="erp-card">
            <div className="erp-table-container">
              <DataTable
                caption="Chart of Accounts"
                columns={accountColumns}
                loading={loading}
                dateRange={{ from: accountsFrom, to: accountsTo }}
                rows={filteredAccounts}
                emptyMessage={
                  accountsSearch || accountsTypeFilter !== "all" || accountsFrom || accountsTo
                    ? "No accounts match your filter query."
                    : "No accounts configured."
                }
                getRowKey={(r) => r._id}
              />
            </div>
          </div>
        </>
      ) : (
        <>
          <ErpToolbar
            search={journalsSearch}
            onSearchChange={setJournalsSearch}
            searchPlaceholder="Search voucher #, narration, or date..."
            onExportCsv={filteredJournals.length > 0 ? handleExportJournalsCsv : undefined}
            onExportPdf={filteredJournals.length > 0 ? () => handleExportJournalsPdf("pdf") : undefined}
            onExportExcel={filteredJournals.length > 0 ? () => handleExportJournalsCsv("excel") : undefined}
            primaryAction={
              canCreateAccounting ? (
                <Button
                  type="button"
                  className="erp-btn erp-btn--primary"
                  onClick={() => setShowVoucherModal(true)}
                >
                  <PlusIcon size={14} /> New Journal Voucher
                </Button>
              ) : undefined
            }
            activeFilterCount={journalsTypeFilter === "all" ? 0 : 1}
            onFilterOpen={() => setJournalsTypeFilterDraft(journalsTypeFilter)}
            onClearFilters={() => setJournalsTypeFilterDraft("all")}
            onApplyFilters={() => setJournalsTypeFilter(journalsTypeFilterDraft)}
            dateRange={{ from: journalsFrom, to: journalsTo }}
            onDateRangeChange={({ from, to }) => {
              setJournalsFrom(from);
              setJournalsTo(to);
            }}
            extraFilters={
              <div className="erp-toolbar-filter-control">
                <label htmlFor="voucher-type-filter">Voucher type</label>
                <ErpSelect
                  id="voucher-type-filter"
                  value={journalsTypeFilterDraft}
                  onChange={setJournalsTypeFilterDraft}
                  options={[
                    { value: "all", label: "All voucher types" },
                    { value: "receipt", label: "Receipt" },
                    { value: "payment", label: "Payment" },
                    { value: "contra", label: "Contra" },
                    { value: "journal", label: "Journal" },
                    { value: "expense", label: "Expense" },
                    { value: "adjustment", label: "Adjustment" },
                  ]}
                />
              </div>
            }
          />

          <div className="erp-card">
            <div className="erp-table-container">
              <DataTable
                caption="Journal Day Book"
                columns={journalColumns}
                loading={loading}
                rows={filteredJournals}
                emptyMessage={
                  journalsSearch || journalsTypeFilter !== "all"
                    ? "No journal vouchers match your filter query."
                    : "No balanced journal vouchers have been posted yet."
                }
                getRowKey={(r) => r._id}
              />
            </div>
          </div>
        </>
      )}

      {/* New Account Modal */}
      {showAccountModal && (
        <div className="modal-overlay" onClick={() => !savingAccount && closeAccountModal()}>
          <div
            className="modal"
            style={{ maxWidth: "480px" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="modal-header">
              <h3 className="modal-title">{editingAccount ? `Edit Account ${editingAccount.code}` : "Create General Ledger Account"}</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => closeAccountModal()}
                disabled={savingAccount}
              >
                ×
              </button>
            </div>
            <form onSubmit={editingAccount ? handleUpdateAccount : handleCreateAccount} className="modal-body" noValidate>
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div className={`erp-field-group ${accountErrors.code ? "erp-field-group--error" : ""}`}>
                  <label>Account Code*</label>
                  <input
                    type="text"
                    required
                    className={`erp-input ${accountErrors.code ? "erp-input--error" : ""}`}
                    placeholder="e.g. 1010, 2020, 5010"
                    value={newAccount.code}
                    disabled={Boolean(editingAccount)}
                    title={editingAccount ? "An account code cannot change once the account exists." : undefined}
                    onChange={(e) => {
                      setNewAccount({ ...newAccount, code: e.target.value });
                      setAccountErrors((current) => ({ ...current, code: "" }));
                    }}
                  />
                  {accountErrors.code && <span className="erp-field-error-msg">{accountErrors.code}</span>}
                </div>
                <div className={`erp-field-group ${accountErrors.name ? "erp-field-group--error" : ""}`}>
                  <label>Account Name*</label>
                  <input
                    type="text"
                    required
                    className={`erp-input ${accountErrors.name ? "erp-input--error" : ""}`}
                    placeholder="e.g. Chemical Cleaning Supplies"
                    value={newAccount.name}
                    onChange={(e) => {
                      setNewAccount({ ...newAccount, name: e.target.value });
                      setAccountErrors((current) => ({ ...current, name: "" }));
                    }}
                  />
                  {accountErrors.name && <span className="erp-field-error-msg">{accountErrors.name}</span>}
                </div>
                <div className="erp-field-group">
                  <label>Account Classification Type*</label>
                  <ErpSelect
                    value={newAccount.type}
                    disabled={Boolean(editingAccount)}
                    options={[
                      { value: "asset", label: "Asset (Cash, Bank, Receivables, Equipment)" },
                      { value: "liability", label: "Liability (Payables, Loans, Advance)" },
                      { value: "equity", label: "Equity / Capital" },
                      { value: "income", label: "Income / Revenue (Wash Sales)" },
                      { value: "expense", label: "Expense (Diesel, Water, Maintenance)" },
                    ]}
                    onChange={(val) => setNewAccount({ ...newAccount, type: val as AccountItem["type"] })}
                  />
                  {editingAccount && (
                    <span style={{ fontSize: "11px", color: "#64748b" }}>
                      Classification cannot change once the account exists; it decides which side
                      increases the balance.
                    </span>
                  )}
                </div>
                <div className="erp-field-group">
                  <label>Opening Balance (₹)</label>
                  <input
                    type="number"
                    className="erp-input"
                    placeholder="0"
                    value={newAccount.openingBalance}
                    onChange={(e) => setNewAccount({ ...newAccount, openingBalance: e.target.value })}
                  />
                  <span style={{ fontSize: "11px", color: "#64748b" }}>
                    Locked by the server once this account has posted entries.
                  </span>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  onClick={() => closeAccountModal()}
                  disabled={savingAccount}
                >
                  Cancel
                </button>
                <Button type="submit" className="erp-btn erp-btn--primary" disabled={savingAccount}>
                  {savingAccount ? "Saving..." : editingAccount ? "Save Changes" : "Create Account"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Balanced Journal Voucher Modal */}
      {showVoucherModal && (
        <div className="modal-overlay" onClick={() => { if (!savingVoucher) { setShowVoucherModal(false); resetVoucherForm(); } }}>
          <div
            className="modal"
            style={{ maxWidth: "680px" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="modal-header">
              <h3 className="modal-title">Record Double-Entry Journal Voucher</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => { setShowVoucherModal(false); resetVoucherForm(); }}
                disabled={savingVoucher}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleCreateVoucher} className="modal-body" noValidate>
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div className="erp-two-col-grid">
                    <div className="erp-field-group">
                      <label>Voucher Type*</label>
                      <ErpSelect
                        value={voucherType}
                        options={[
                          { value: "journal", label: "Journal Voucher (JV)" },
                          { value: "receipt", label: "Receipt Voucher (RCV)" },
                          { value: "payment", label: "Payment Voucher (PAY)" },
                          { value: "contra", label: "Contra Entry (Cash/Bank)" },
                          { value: "expense", label: "Expense Booking (EXP)" },
                          { value: "adjustment", label: "Adjustment (ADJ)" },
                        ]}
                        onChange={setVoucherType}
                      />
                    </div>
                    <div className={`erp-field-group ${voucherDateError ? "erp-field-group--error" : ""}`}>
                      <label>Voucher Date*</label>
                      <input
                        type="date"
                        required
                        className={`erp-input ${voucherDateError ? "erp-input--error" : ""}`}
                        value={voucherDate}
                        onChange={(e) => {
                          setVoucherDate(e.target.value);
                          setVoucherDateError("");
                        }}
                      />
                      {voucherDateError && <span className="erp-field-error-msg">{voucherDateError}</span>}
                    </div>
                  </div>

                  <div className="erp-field-group">
                    <label>Voucher Lines*</label>
                    <span style={{ fontSize: "11.5px", color: "#64748b", marginBottom: "6px" }}>
                      Enter either a debit or a credit on each line. Total debits must equal total
                      credits before the voucher can be posted.
                    </span>

                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {voucherLines.map((line, index) => (
                        <div
                          key={index}
                          className="accounting-voucher-line"
                        >
                          <div className="erp-field-group">
                            <ErpSelect
                              value={line.accountId}
                              hasError={Boolean(voucherLineErrors[index]?.accountId)}
                              options={accountSelectOptions}
                              placeholder="Select account..."
                              onChange={(val) => updateVoucherLine(index, { accountId: val })}
                            />
                            {voucherLineErrors[index]?.accountId && (
                              <span className="erp-field-error-msg">{voucherLineErrors[index].accountId}</span>
                            )}
                          </div>
                          <input
                            type="number"
                            min="0"
                            className={`erp-input ${voucherLineErrors[index]?.amount ? "erp-input--error" : ""}`}
                            placeholder="Debit"
                            value={line.debit}
                            onChange={(e) => updateVoucherLine(index, { debit: e.target.value, credit: "" })}
                          />
                          <input
                            type="number"
                            min="0"
                            className={`erp-input ${voucherLineErrors[index]?.amount ? "erp-input--error" : ""}`}
                            placeholder="Credit"
                            value={line.credit}
                            onChange={(e) => updateVoucherLine(index, { credit: e.target.value, debit: "" })}
                          />
                          <button
                            type="button"
                            className="erp-action-btn"
                            title="Remove line"
                            disabled={voucherLines.length <= 2}
                            onClick={() => removeVoucherLine(index)}
                            style={{ height: "38px" }}
                          >
                            ×
                          </button>
                          {voucherLineErrors[index]?.amount && (
                            <span className="erp-field-error-msg" style={{ gridColumn: "2 / 4" }}>
                              {voucherLineErrors[index].amount}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="erp-btn erp-btn--secondary"
                      style={{ marginTop: "8px", alignSelf: "flex-start" }}
                      onClick={addVoucherLine}
                    >
                      <PlusIcon size={13} /> Add line
                    </button>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginTop: "10px",
                        padding: "8px 12px",
                        borderRadius: "6px",
                        background: isVoucherBalanced ? "#f0fdf4" : "#fef2f2",
                        color: isVoucherBalanced ? "#15803d" : "#b91c1c",
                        fontSize: "12.5px",
                        fontWeight: 600,
                      }}
                    >
                      <span>Total Debit: ₹ {voucherTotals.debit.toLocaleString("en-IN")}</span>
                      <span>Total Credit: ₹ {voucherTotals.credit.toLocaleString("en-IN")}</span>
                      <span>
                        {isVoucherBalanced
                          ? "Balanced"
                          : `Difference ₹ ${Math.abs(voucherTotals.debit - voucherTotals.credit).toLocaleString("en-IN")}`}
                      </span>
                    </div>
                    {voucherBalanceError && <span className="erp-field-error-msg">{voucherBalanceError}</span>}
                  </div>

                  <div className="erp-field-group">
                    <label>Narration / Particulars</label>
                    <input
                      type="text"
                      className="erp-input"
                      placeholder="e.g. Being payment made for water tanker supply..."
                      value={voucherNarration}
                      onChange={(e) => setVoucherNarration(e.target.value)}
                    />
                  </div>
                </div>
                <div className="modal-footer">
                  <button
                    type="button"
                    className="erp-btn erp-btn--secondary"
                    onClick={() => { setShowVoucherModal(false); resetVoucherForm(); }}
                    disabled={savingVoucher}
                  >
                    Cancel
                  </button>
                  <Button type="submit" className="erp-btn erp-btn--primary" disabled={savingVoucher}>
                    {savingVoucher ? "Posting..." : "Post Balanced Voucher"}
                  </Button>
                </div>
            </form>
          </div>
        </div>
      )}

      {pendingDeleteAccount && (
        <div className="modal-overlay" onClick={() => !isDeletingAccount && setPendingDeleteAccount(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="delete-account-title">
                Delete account {pendingDeleteAccount.code}?
              </h2>
            </div>
            <div className="modal-body">
              <p style={{ marginTop: 0 }}>
                <strong>{pendingDeleteAccount.name}</strong> will be removed from the chart of
                accounts. Accounts that already carry journal entries cannot be deleted — deactivate
                them instead so the history stays intact.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isDeletingAccount}
                onClick={() => setPendingDeleteAccount(null)}
              >
                Keep account
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={isDeletingAccount}
                onClick={() => void handleDeleteAccount()}
              >
                {isDeletingAccount ? "Deleting..." : "Delete account"}
              </button>
            </div>
          </section>
        </div>
      )}

      {pendingReverse && (
        <div className="modal-overlay" onClick={() => !isReversing && setPendingReverse(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reverse-voucher-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="reverse-voucher-title">Reverse {pendingReverse.voucherNumber}?</h2>
            </div>
            <div className="modal-body">
              <p style={{ marginTop: 0 }}>
                A posted voucher is never edited or deleted. A new adjustment voucher will be
                created with the debits and credits swapped, and this voucher will be marked
                reversed. Both stay in the books.
              </p>
              <div className="erp-field-group">
                <label htmlFor="reverse-reason">Reason</label>
                <input
                  id="reverse-reason"
                  className="erp-input"
                  placeholder="e.g. Posted to the wrong account"
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isReversing}
                onClick={() => setPendingReverse(null)}
              >
                Keep as posted
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={isReversing}
                onClick={() => void handleReverseVoucher()}
              >
                {isReversing ? "Reversing..." : "Post reversal"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
