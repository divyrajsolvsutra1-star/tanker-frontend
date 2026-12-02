import { useCallback, useEffect, useMemo, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import { ErpTableSkeleton } from "@/components/common/ErpSkeleton";
import ErpDrawer from "@/components/common/ErpDrawer";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import ErpRowActions from "@/components/common/ErpRowActions";
import Button from "@/components/common/Button";
import { PlusIcon, DownloadIcon, PdfIcon, PrintIcon } from "@/components/common/Icons";
import {
  ApiError,
  apiRequest,
  createBusinessResource,
  deleteBusinessResource,
  updateBusinessResource,
} from "@/lib/api";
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

type Movement = { source: string; amount: number };

type RecentMovement = {
  date: string;
  description?: string;
  source: string;
  direction: "in" | "out";
  amount: number;
};

type AccountSummary = {
  _id: string;
  bankName: string;
  accountName: string;
  accountNumber?: string;
  ifsc?: string;
  openingBalance?: number;
  active?: boolean;
  totalIn: number;
  totalOut: number;
  closingBalance: number;
  inflows: Movement[];
  outflows: Movement[];
  recent: RecentMovement[];
};

type SummaryResponse = {
  items: AccountSummary[];
  totals: { openingBalance: number; totalIn: number; totalOut: number; closingBalance: number };
};

const emptyForm = {
  bankName: "",
  accountName: "",
  accountNumber: "",
  ifsc: "",
  openingBalance: "0",
  active: "true",
};

const money = (value: number) => `₹ ${Number(value || 0).toLocaleString("en-IN")}`;

export default function BankAccountsPage() {
  const { can } = useAuth();
  const canCreate = can("cashBank", "create");
  const canUpdate = can("cashBank", "update");
  const canDelete = can("cashBank", "delete");

  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AccountSummary | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pendingDelete, setPendingDelete] = useState<AccountSummary | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Passbook Drawer & Pagination States
  const [selectedPassbookAccount, setSelectedPassbookAccount] = useState<AccountSummary | null>(null);
  const [passbookSearch, setPassbookSearch] = useState("");
  const [passbookFilter, setPassbookFilter] = useState<"all" | "in" | "out">("all");
  const [passbookPage, setPassbookPage] = useState(1);
  const PASSBOOK_PAGE_SIZE = 10;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSummary(await apiRequest<SummaryResponse>("cash-bank/account-summaries"));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load bank accounts.");
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  // Balances move whenever a payment, expense or transfer is recorded.
  useAutoRefresh(load);

  const accounts = useMemo(() => summary?.items ?? [], [summary]);

  const filtered = useMemo(() => {
    if (!search.trim()) return accounts;
    const q = search.toLowerCase().trim();
    return accounts.filter(
      (a) =>
        a.bankName.toLowerCase().includes(q) ||
        a.accountName.toLowerCase().includes(q) ||
        String(a.accountNumber ?? "").toLowerCase().includes(q),
    );
  }, [accounts, search]);

  const stats = useMemo(() => {
    const t = summary?.totals;
    return [
      { label: "ACCOUNTS", value: accounts.length },
      { label: "TOTAL RECEIVED", value: money(t?.totalIn ?? 0), color: "active" as const },
      { label: "TOTAL PAID OUT", value: money(t?.totalOut ?? 0), color: "inactive" as const },
      { label: "NET BALANCE", value: money(t?.closingBalance ?? 0), color: "teal" as const },
    ];
  }, [accounts.length, summary]);

  const filteredPassbookTransactions = useMemo(() => {
    if (!selectedPassbookAccount) return [];
    let list = selectedPassbookAccount.recent ?? [];
    if (passbookFilter === "in") list = list.filter((m) => m.direction === "in");
    if (passbookFilter === "out") list = list.filter((m) => m.direction === "out");
    if (!passbookSearch.trim()) return list;
    const q = passbookSearch.toLowerCase().trim();
    return list.filter(
      (m) =>
        (m.description && m.description.toLowerCase().includes(q)) ||
        (m.source && m.source.toLowerCase().includes(q)) ||
        (m.date && m.date.includes(q)) ||
        String(m.amount).includes(q)
    );
  }, [selectedPassbookAccount, passbookFilter, passbookSearch]);

  const totalPassbookPages = Math.max(1, Math.ceil(filteredPassbookTransactions.length / PASSBOOK_PAGE_SIZE));

  const paginatedPassbookTransactions = useMemo(() => {
    const start = (passbookPage - 1) * PASSBOOK_PAGE_SIZE;
    return filteredPassbookTransactions.slice(start, start + PASSBOOK_PAGE_SIZE);
  }, [filteredPassbookTransactions, passbookPage]);

  function exportPassbookCsv() {
    if (!selectedPassbookAccount) return;
    const headers = ["Date", "Description / Particulars", "Category / Source", "Type", "Amount (₹)"];
    const rows = filteredPassbookTransactions.map((m) => [
      m.date ? new Date(m.date).toLocaleDateString("en-IN") : "-",
      m.description || "-",
      m.source,
      m.direction === "in" ? "CREDIT (+)" : "DEBIT (-)",
      money(m.amount),
    ]);
    exportToCsv(`passbook_${selectedPassbookAccount.bankName.replace(/\s+/g, "_")}`, headers, rows);
  }

  function exportPassbookPdf(action: "pdf" | "print" = "pdf") {
    if (!selectedPassbookAccount) return;
    const printCols: PrintColumn[] = [
      { id: "date", header: "Date", align: "left" },
      { id: "desc", header: "Description", align: "left" },
      { id: "cat", header: "Category", align: "left" },
      { id: "type", header: "Type", align: "center" },
      { id: "amt", header: "Amount (₹)", align: "right" },
    ];
    const printRows = filteredPassbookTransactions.map((m) => [
      m.date ? new Date(m.date).toLocaleDateString("en-IN") : "-",
      m.description || "-",
      m.source,
      m.direction === "in" ? "CREDIT (+)" : "DEBIT (-)",
      money(m.amount),
    ]);
    printDataDocument({
      title: "Bank Passbook Statement",
      subtitle: `${selectedPassbookAccount.bankName} - ${selectedPassbookAccount.accountName} (${selectedPassbookAccount.accountNumber || "N/A"})`,
      metadata: {
        "Account Holder": selectedPassbookAccount.accountName,
        "Bank Name": selectedPassbookAccount.bankName,
        "Account Number": selectedPassbookAccount.accountNumber || "N/A",
        "IFSC Code": selectedPassbookAccount.ifsc || "N/A",
        "Closing Balance": money(selectedPassbookAccount.closingBalance),
        "Total Transactions": filteredPassbookTransactions.length,
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [
        { label: "Opening Balance", value: money(selectedPassbookAccount.openingBalance || 0) },
        { label: "Total Money In", value: money(selectedPassbookAccount.totalIn || 0) },
        { label: "Total Money Out", value: money(selectedPassbookAccount.totalOut || 0) },
        { label: "Current Balance", value: money(selectedPassbookAccount.closingBalance || 0) },
      ],
      action,
    });
  }

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
    setFieldErrors({});
    setShowForm(true);
  }

  function openEdit(account: AccountSummary) {
    setEditing(account);
    setForm({
      bankName: account.bankName ?? "",
      accountName: account.accountName ?? "",
      accountNumber: account.accountNumber ?? "",
      ifsc: account.ifsc ?? "",
      openingBalance: String(account.openingBalance ?? 0),
      active: account.active === false ? "false" : "true",
    });
    setFieldErrors({});
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditing(null);
    setForm({ ...emptyForm });
    setFieldErrors({});
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!form.bankName.trim()) errors.bankName = "Bank name is required.";
    if (!form.accountName.trim()) errors.accountName = "Account name is required.";
    if (form.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.ifsc.toUpperCase())) {
      errors.ifsc = "Enter a valid 11-character IFSC (e.g. HDFC0001234).";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error("Please correct the highlighted fields.");
      return;
    }

    setSaving(true);
    try {
      const body = {
        bankName: form.bankName.trim(),
        accountName: form.accountName.trim(),
        accountNumber: form.accountNumber.trim() || undefined,
        ifsc: form.ifsc.trim().toUpperCase() || undefined,
        openingBalance: Number(form.openingBalance) || 0,
        active: form.active === "true",
      };
      if (editing) {
        await updateBusinessResource("bank-accounts", editing._id, body);
        toast.success(`${body.bankName} updated.`);
      } else {
        await createBusinessResource("bank-accounts", body);
        toast.success(`${body.bankName} added.`);
      }
      closeForm();
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not save this account.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await deleteBusinessResource("bank-accounts", pendingDelete._id);
      toast.success(`${pendingDelete.bankName} deleted.`);
      setPendingDelete(null);
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not delete this account.");
    } finally {
      setIsDeleting(false);
    }
  }

  // --- export ---------------------------------------------------------------
  /** Row menu Print: this one account rather than the whole register. */
  function printAccount(account: AccountSummary) {
    printRecordDocument({
      title: `${account.bankName} - ${account.accountName}`,
      subtitle: "Cash & bank account details",
      fields: [
        { label: "Bank", value: account.bankName },
        { label: "Account Holder / Name", value: account.accountName },
        { label: "Account Number", value: account.accountNumber || "-" },
        { label: "IFSC", value: account.ifsc || "-" },
        { label: "Opening Balance", value: money(account.openingBalance || 0) },
        { label: "Status", value: account.active === false ? "INACTIVE" : "ACTIVE" },
      ],
    });
  }

  const printColumns: PrintColumn[] = [
    { id: "bank", header: "Bank", align: "left" },
    { id: "account", header: "Account", align: "left" },
    { id: "number", header: "Account No", align: "left" },
    { id: "opening", header: "Opening (₹)", align: "right" },
    { id: "in", header: "Money In (₹)", align: "right" },
    { id: "out", header: "Money Out (₹)", align: "right" },
    { id: "closing", header: "Balance (₹)", align: "right" },
  ];

  const exportRows = () =>
    filtered.map((a) => [
      a.bankName,
      a.accountName,
      a.accountNumber || "-",
      money(a.openingBalance || 0),
      money(a.totalIn),
      money(a.totalOut),
      money(a.closingBalance),
    ]);

  function exportDocument(action: "pdf" | "print") {
    if (!filtered.length) return;
    printDataDocument({
      title: "Cash & Bank Account Balances",
      subtitle: "Opening balance, money received, money paid out and current balance",
      columns: printColumns,
      rows: exportRows(),
      summaryRows: [
        { label: "Total Received", value: money(summary?.totals.totalIn ?? 0) },
        { label: "Total Paid Out", value: money(summary?.totals.totalOut ?? 0) },
        { label: "Net Balance", value: money(summary?.totals.closingBalance ?? 0) },
      ],
      action,
    });
  }

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Cash & Bank Accounts"
        description="Each account's opening balance, everything received and paid out of it, and where that money went."
        backHref="/"
        backLabel="Dashboard"
      />

      <ErpStatsGrid stats={stats} />

      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search bank, account name or number..."
        onExportCsv={
          filtered.length > 0
            ? () => exportToCsv("bank_account_balances", printColumns.map((c) => c.header), exportRows())
            : undefined
        }
        onExportPdf={filtered.length > 0 ? () => exportDocument("pdf") : undefined}
        onExportExcel={
          filtered.length > 0
            ? () => exportToExcel("bank_account_balances", printColumns.map((c) => c.header), exportRows())
            : undefined
        }
        primaryAction={
          canCreate ? (
            <button type="button" className="erp-btn erp-btn--primary" onClick={openCreate}>
              <PlusIcon size={14} /> Add Account
            </button>
          ) : undefined
        }
      />

      <div className="erp-card">
        {loading ? (
          <ErpTableSkeleton columns={7} rows={5} caption="Loading account balances" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "40px 20px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
            No bank accounts yet. Add one to start tracking balances.
          </div>
        ) : (
          <div className="table-scroll-region">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="data-table__cell">ACCOUNT</th>
                  <th className="data-table__cell data-table__cell--right">OPENING</th>
                  <th className="data-table__cell data-table__cell--right">MONEY IN</th>
                  <th className="data-table__cell data-table__cell--right">MONEY OUT</th>
                  <th className="data-table__cell data-table__cell--right">BALANCE</th>
                  <th className="data-table__cell data-table__cell--center">STATUS</th>
                  <th className="data-table__cell data-table__cell--right">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a) => {
                  const hasMovement = a.totalIn > 0 || a.totalOut > 0;
                  const isOpen = expanded === a._id;
                  return [
                    <tr
                      key={a._id}
                      onClick={() => hasMovement && setExpanded(isOpen ? null : a._id)}
                      style={{
                        cursor: hasMovement ? "pointer" : "default",
                        background: isOpen ? "#f0fdfa" : undefined,
                      }}
                      title={hasMovement ? "Click to see where this money went" : undefined}
                    >
                      <td className="data-table__cell">
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          {hasMovement && (
                            <span
                              aria-hidden="true"
                              style={{
                                color: "#0f766e",
                                fontSize: "10px",
                                transform: isOpen ? "rotate(90deg)" : "none",
                                transition: "transform 0.15s ease",
                              }}
                            >
                              ▶
                            </span>
                          )}
                          <div>
                            <strong style={{ color: "#0f172a", display: "block" }}>{a.bankName}</strong>
                            <span style={{ fontSize: "11px", color: "#64748b" }}>
                              {a.accountName}
                              {a.accountNumber ? ` · ${a.accountNumber}` : ""}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="data-table__cell data-table__cell--right">
                        <span className="erp-cell-number" style={{ color: "#64748b" }}>
                          {money(a.openingBalance || 0)}
                        </span>
                      </td>
                      <td className="data-table__cell data-table__cell--right">
                        {a.totalIn > 0 ? (
                          <span className="erp-cell-number" style={{ color: "#059669", fontWeight: 600 }}>
                            + {money(a.totalIn)}
                          </span>
                        ) : (
                          <span style={{ color: "#64748b" }}>—</span>
                        )}
                      </td>
                      <td className="data-table__cell data-table__cell--right">
                        {a.totalOut > 0 ? (
                          <span className="erp-cell-number" style={{ color: "#dc2626", fontWeight: 600 }}>
                            − {money(a.totalOut)}
                          </span>
                        ) : (
                          <span style={{ color: "#64748b" }}>—</span>
                        )}
                      </td>
                      <td className="data-table__cell data-table__cell--right">
                        <span
                          className="erp-cell-number"
                          style={{ fontWeight: 700, color: a.closingBalance < 0 ? "#dc2626" : "#0f172a" }}
                        >
                          {money(a.closingBalance)}
                        </span>
                      </td>
                      <td className="data-table__cell data-table__cell--center">
                        <ErpStatusBadge status={a.active === false ? "inactive" : "active"} />
                      </td>
                      <td className="data-table__cell data-table__cell--right">
                        <div className="erp-table-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="erp-btn erp-btn--secondary"
                            style={{
                              fontSize: "11.5px",
                              padding: "4px 8px",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                            onClick={() => {
                              setSelectedPassbookAccount(a);
                              setPassbookPage(1);
                              setPassbookSearch("");
                              setPassbookFilter("all");
                            }}
                            title="View full passbook & statement"
                          >
                            <span>Passbook</span>
                            {a.recent && a.recent.length > 0 && (
                              <span
                                style={{
                                  background: "#e2e8f0",
                                  borderRadius: "10px",
                                  padding: "1px 6px",
                                  fontSize: "10.5px",
                                  fontWeight: 700,
                                }}
                              >
                                {a.recent.length}
                              </span>
                            )}
                          </button>
                          <ErpRowActions
                            onEdit={canUpdate ? () => openEdit(a) : undefined}
                            onPrint={() => printAccount(a)}
                            onDelete={canDelete ? () => setPendingDelete(a) : undefined}
                          />
                        </div>
                      </td>
                    </tr>,

                    isOpen ? (
                      <tr key={`${a._id}-detail`}>
                        <td colSpan={7} style={{ padding: 0, background: "#f8fafc" }}>
                          <div style={{ padding: "16px 20px" }}>
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                                gap: "14px",
                                marginBottom: "14px",
                              }}
                            >
                              <MovementList title="Money in" tone="in" rows={a.inflows} />
                              <MovementList title="Money out" tone="out" rows={a.outflows} />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginBottom: "6px",
                              }}
                            >
                              <span style={{ fontSize: "11px", fontWeight: 700, color: "#475569" }}>
                                RECENT TRANSACTIONS (PREVIEW)
                              </span>
                              <span style={{ fontSize: "12px", color: "#64748b" }}>
                                Showing {Math.min(a.recent.length, 5)} of {a.recent.length}
                              </span>
                            </div>

                            <div style={{ maxHeight: "200px", overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                              <table className="data-table" style={{ margin: 0 }}>
                                <thead>
                                  <tr>
                                    <th className="data-table__cell">DATE</th>
                                    <th className="data-table__cell">DETAILS</th>
                                    <th className="data-table__cell">CATEGORY</th>
                                    <th className="data-table__cell data-table__cell--right">AMOUNT</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {a.recent.length === 0 ? (
                                    <tr>
                                      <td colSpan={4} style={{ padding: "16px", textAlign: "center", color: "#64748b" }}>
                                        No recent transactions.
                                      </td>
                                    </tr>
                                  ) : (
                                    a.recent.slice(0, 5).map((m, i) => (
                                      <tr key={`${m.date}-${i}`}>
                                        <td className="data-table__cell">
                                          {m.date ? new Date(m.date).toLocaleDateString("en-IN") : "-"}
                                        </td>
                                        <td className="data-table__cell">{m.description || "-"}</td>
                                        <td className="data-table__cell" style={{ color: "#64748b" }}>
                                          {m.source}
                                        </td>
                                        <td className="data-table__cell data-table__cell--right">
                                          <span
                                            className="erp-cell-number"
                                            style={{
                                              color: m.direction === "in" ? "#059669" : "#dc2626",
                                              fontWeight: 600,
                                            }}
                                          >
                                            {m.direction === "in" ? "+" : "−"} {money(m.amount)}
                                          </span>
                                        </td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>

                            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "12px" }}>
                              <button
                                type="button"
                                className="erp-btn erp-btn--primary"
                                style={{ fontSize: "12px", padding: "6px 14px" }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPassbookAccount(a);
                                  setPassbookPage(1);
                                  setPassbookSearch("");
                                  setPassbookFilter("all");
                                }}
                              >
                                Open Full Passbook & Statement ({a.recent.length} Entries) →
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null,
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => !saving && closeForm()}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bank-form-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title" id="bank-form-title">
                {editing ? `Edit ${editing.bankName}` : "Add Bank Account"}
              </h2>
              <button type="button" className="modal-close" onClick={closeForm} disabled={saving}>
                ×
              </button>
            </div>
            <form onSubmit={save}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <Field
                  label="Bank Name"
                  required
                  value={form.bankName}
                  error={fieldErrors.bankName}
                  placeholder="e.g. HDFC Bank"
                  onChange={(v) => setForm({ ...form, bankName: v })}
                />
                <Field
                  label="Account Name"
                  required
                  value={form.accountName}
                  error={fieldErrors.accountName}
                  placeholder="e.g. Current Account"
                  onChange={(v) => setForm({ ...form, accountName: v })}
                />
                <Field
                  label="Account Number"
                  value={form.accountNumber}
                  placeholder="Account number"
                  onChange={(v) => setForm({ ...form, accountNumber: v })}
                />
                <Field
                  label="IFSC"
                  value={form.ifsc}
                  error={fieldErrors.ifsc}
                  placeholder="e.g. HDFC0001234"
                  onChange={(v) => setForm({ ...form, ifsc: v.toUpperCase() })}
                />
                <div className="erp-field-group">
                  <label htmlFor="bank-opening">Opening Balance (₹)</label>
                  <input
                    id="bank-opening"
                    type="number"
                    className="erp-input"
                    placeholder="Balance in this account before using this system"
                    value={form.openingBalance}
                    onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
                  />
                  {editing && (
                    <span style={{ fontSize: "11px", color: "#64748b" }}>
                      Money received and paid out is tracked separately, so changing this only
                      shifts the starting point.
                    </span>
                  )}
                </div>
                <div className="erp-field-group">
                  <label htmlFor="bank-active">Status</label>
                  <select
                    id="bank-active"
                    className="erp-input"
                    value={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.value })}
                  >
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeForm} disabled={saving}>
                  Cancel
                </button>
                <Button type="submit" className="erp-btn erp-btn--primary" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Save Changes" : "Add Account"}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {pendingDelete && (
        <div className="modal-overlay" onClick={() => !isDeleting && setPendingDelete(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bank-delete-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title" id="bank-delete-title">
                Delete {pendingDelete.bankName}?
              </h2>
            </div>
            <div className="modal-body">
              <p style={{ marginTop: 0 }}>
                An account that already has payments, expenses or transfers against it cannot be
                deleted — mark it <strong>Inactive</strong> instead so the history stays intact.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPendingDelete(null)}
                disabled={isDeleting}
              >
                Keep account
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void remove()} disabled={isDeleting}>
                {isDeleting ? "Deleting..." : "Delete account"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Dedicated Bank Passbook / Statement Drawer */}
      <ErpDrawer
        isOpen={Boolean(selectedPassbookAccount)}
        onClose={() => setSelectedPassbookAccount(null)}
        title={`Passbook Statement: ${selectedPassbookAccount?.bankName || ""}`}
        subtitle={`Account Holder: ${selectedPassbookAccount?.accountName || ""}`}
        maxWidth={880}
        footer={
          selectedPassbookAccount && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px" }}>
                <span style={{ color: "#64748b" }}>Current Balance:</span>
                <span
                  style={{
                    fontWeight: 700,
                    color: (selectedPassbookAccount.closingBalance || 0) < 0 ? "#dc2626" : "#0f766e",
                    fontSize: "15px",
                  }}
                >
                  {money(selectedPassbookAccount.closingBalance || 0)}
                </span>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  onClick={() => exportPassbookPdf("print")}
                  disabled={filteredPassbookTransactions.length === 0}
                >
                  <PrintIcon size={14} /> Print
                </button>
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  onClick={() => exportPassbookPdf("pdf")}
                  disabled={filteredPassbookTransactions.length === 0}
                >
                  <PdfIcon size={14} /> Download PDF
                </button>
                <button
                  type="button"
                  className="erp-btn erp-btn--primary"
                  onClick={() => setSelectedPassbookAccount(null)}
                >
                  Close
                </button>
              </div>
            </div>
          )
        }
      >
        {selectedPassbookAccount && (
          <div
            style={{
              padding: "20px 24px",
              display: "flex",
              flexDirection: "column",
              gap: "18px",
              flex: 1,
              overflowY: "auto",
              background: "#f8fafc",
            }}
          >
            {/* Account Info Header Strip */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "10px",
                padding: "14px 18px",
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div>
                <div style={{ fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                  {selectedPassbookAccount.bankName}
                </div>
                <div style={{ fontSize: "12.5px", color: "#64748b", marginTop: "3px" }}>
                  A/C Name: <strong>{selectedPassbookAccount.accountName}</strong>
                  {selectedPassbookAccount.accountNumber && (
                    <span> · A/C No: <strong style={{ fontFamily: "monospace", color: "#334155" }}>{selectedPassbookAccount.accountNumber}</strong></span>
                  )}
                  {selectedPassbookAccount.ifsc && (
                    <span> · IFSC: <strong style={{ fontFamily: "monospace", color: "#334155" }}>{selectedPassbookAccount.ifsc}</strong></span>
                  )}
                </div>
              </div>
              <div>
                <ErpStatusBadge status={selectedPassbookAccount.active === false ? "inactive" : "active"} />
              </div>
            </div>

            {/* KPI Summary Cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "12px" }}>
              <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "12px 16px", boxShadow: "0 1px 2px rgba(0,0,0,0.03)" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", letterSpacing: "0.03em" }}>OPENING BALANCE</span>
                <div style={{ fontSize: "16px", fontWeight: 700, color: "#0f172a", marginTop: "4px" }}>
                  {money(selectedPassbookAccount.openingBalance || 0)}
                </div>
              </div>
              <div style={{ background: "#ffffff", border: "1px solid #bbf7d0", borderRadius: "10px", padding: "12px 16px", boxShadow: "0 1px 2px rgba(0,0,0,0.03)" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#15803d", letterSpacing: "0.03em" }}>TOTAL RECEIVED (IN)</span>
                <div style={{ fontSize: "16px", fontWeight: 700, color: "#15803d", marginTop: "4px" }}>
                  + {money(selectedPassbookAccount.totalIn || 0)}
                </div>
              </div>
              <div style={{ background: "#ffffff", border: "1px solid #fecaca", borderRadius: "10px", padding: "12px 16px", boxShadow: "0 1px 2px rgba(0,0,0,0.03)" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#b91c1c", letterSpacing: "0.03em" }}>TOTAL PAID OUT (OUT)</span>
                <div style={{ fontSize: "16px", fontWeight: 700, color: "#b91c1c", marginTop: "4px" }}>
                  − {money(selectedPassbookAccount.totalOut || 0)}
                </div>
              </div>
              <div style={{ background: "#ffffff", border: "1.5px solid #0f766e", borderRadius: "10px", padding: "12px 16px", boxShadow: "0 1px 3px rgba(15, 118, 110, 0.08)" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#0f766e", letterSpacing: "0.03em" }}>NET BALANCE</span>
                <div style={{ fontSize: "17px", fontWeight: 800, color: "#0f766e", marginTop: "4px" }}>
                  {money(selectedPassbookAccount.closingBalance || 0)}
                </div>
              </div>
            </div>

            {/* Passbook Controls: Filter Tabs, Search, Export */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "10px",
                padding: "12px 16px",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              {/* Filter Pills */}
              <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                {(["all", "in", "out"] as const).map((filterType) => {
                  const count =
                    filterType === "all"
                      ? selectedPassbookAccount.recent.length
                      : filterType === "in"
                      ? selectedPassbookAccount.recent.filter((r) => r.direction === "in").length
                      : selectedPassbookAccount.recent.filter((r) => r.direction === "out").length;
                  const label =
                    filterType === "all"
                      ? `All (${count})`
                      : filterType === "in"
                      ? `Money In (${count})`
                      : `Money Out (${count})`;
                  const isSel = passbookFilter === filterType;
                  return (
                    <button
                      key={filterType}
                      type="button"
                      onClick={() => {
                        setPassbookFilter(filterType);
                        setPassbookPage(1);
                      }}
                      style={{
                        padding: "5px 12px",
                        borderRadius: "6px",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                        border: "1px solid",
                        backgroundColor: isSel ? "#0f766e" : "#f1f5f9",
                        borderColor: isSel ? "#0f766e" : "#e2e8f0",
                        color: isSel ? "#ffffff" : "#475569",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Search & Actions */}
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flex: "1 1 260px", justifyContent: "flex-end" }}>
                <input
                  type="text"
                  className="erp-input"
                  style={{ maxWidth: "260px", height: "34px", fontSize: "12.5px" }}
                  placeholder="Search particulars, category..."
                  value={passbookSearch}
                  onChange={(e) => {
                    setPassbookSearch(e.target.value);
                    setPassbookPage(1);
                  }}
                />
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  style={{ height: "34px", fontSize: "12px", padding: "0 10px" }}
                  onClick={exportPassbookCsv}
                  disabled={filteredPassbookTransactions.length === 0}
                  title="Download CSV"
                >
                  <DownloadIcon size={14} /> CSV
                </button>
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  style={{ height: "34px", fontSize: "12px", padding: "0 10px" }}
                  onClick={() => exportPassbookPdf("pdf")}
                  disabled={filteredPassbookTransactions.length === 0}
                  title="Download PDF"
                >
                  <PdfIcon size={14} /> PDF
                </button>
              </div>
            </div>

            {/* Transactions Table inside an ERP Card */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "10px",
                overflow: "hidden",
                boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                display: "flex",
                flexDirection: "column",
                minHeight: "220px",
              }}
            >
              <div style={{ overflowX: "auto", flex: 1 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                  <thead>
                    <tr style={{ background: "#f8fafc", borderBottom: "1.5px solid #e2e8f0", color: "#475569" }}>
                      <th style={{ padding: "11px 16px", textAlign: "left", fontWeight: 700, fontSize: "11px" }}>DATE</th>
                      <th style={{ padding: "11px 16px", textAlign: "left", fontWeight: 700, fontSize: "11px" }}>PARTICULARS</th>
                      <th style={{ padding: "11px 16px", textAlign: "left", fontWeight: 700, fontSize: "11px" }}>CATEGORY</th>
                      <th style={{ padding: "11px 16px", textAlign: "center", fontWeight: 700, fontSize: "11px" }}>FLOW</th>
                      <th style={{ padding: "11px 16px", textAlign: "right", fontWeight: 700, fontSize: "11px" }}>AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedPassbookTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: "48px 20px", textAlign: "center", color: "#64748b" }}>
                          <div style={{ fontSize: "14px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                            No transactions found
                          </div>
                          <div style={{ fontSize: "12px" }}>
                            {passbookSearch || passbookFilter !== "all"
                              ? "No entries match your current search or filter."
                              : "No transactions recorded for this account yet."}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedPassbookTransactions.map((m, i) => {
                        const isIn = m.direction === "in";
                        return (
                          <tr
                            key={`${m.date}-${i}`}
                            style={{
                              borderBottom: "1px solid #f1f5f9",
                              transition: "background 0.12s ease",
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f8fafc")}
                            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                          >
                            <td style={{ padding: "10px 16px", whiteSpace: "nowrap", color: "#334155" }}>
                              {m.date ? new Date(m.date).toLocaleDateString("en-IN") : "-"}
                            </td>
                            <td style={{ padding: "10px 16px", fontWeight: 500, color: "#0f172a" }}>
                              {m.description || "-"}
                            </td>
                            <td style={{ padding: "10px 16px" }}>
                              <span
                                className="erp-pill"
                                style={{
                                  fontSize: "11px",
                                  background: "#f1f5f9",
                                  color: "#475569",
                                  border: "1px solid #e2e8f0",
                                }}
                              >
                                {m.source}
                              </span>
                            </td>
                            <td style={{ padding: "10px 16px", textAlign: "center" }}>
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: "12px",
                                  background: isIn ? "#dcfce7" : "#fee2e2",
                                  color: isIn ? "#15803d" : "#b91c1c",
                                }}
                              >
                                {isIn ? "Credit (+)" : "Debit (−)"}
                              </span>
                            </td>
                            <td style={{ padding: "10px 16px", textAlign: "right", whiteSpace: "nowrap" }}>
                              <span
                                className="erp-cell-number"
                                style={{
                                  color: isIn ? "#059669" : "#dc2626",
                                  fontWeight: 700,
                                  fontSize: "13px",
                                }}
                              >
                                {isIn ? "+" : "−"} {money(m.amount)}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Summary Footer on the Card */}
              <div
                style={{
                  background: "#f8fafc",
                  borderTop: "1px solid #e2e8f0",
                  padding: "10px 16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: "12px",
                  color: "#64748b",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <div>
                  Showing <strong>{filteredPassbookTransactions.length}</strong> transaction
                  {filteredPassbookTransactions.length === 1 ? "" : "s"}
                </div>
                <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
                  <span>
                    Total In:{" "}
                    <strong style={{ color: "#15803d" }}>
                      + {money(filteredPassbookTransactions.filter((r) => r.direction === "in").reduce((s, r) => s + r.amount, 0))}
                    </strong>
                  </span>
                  <span>
                    Total Out:{" "}
                    <strong style={{ color: "#b91c1c" }}>
                      − {money(filteredPassbookTransactions.filter((r) => r.direction === "out").reduce((s, r) => s + r.amount, 0))}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Pagination Controls */}
            {totalPassbookPages > 1 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "4px 2px",
                  fontSize: "12.5px",
                  color: "#64748b",
                }}
              >
                <span>
                  Page <strong>{passbookPage}</strong> of <strong>{totalPassbookPages}</strong> (
                  {(passbookPage - 1) * PASSBOOK_PAGE_SIZE + 1}–
                  {Math.min(passbookPage * PASSBOOK_PAGE_SIZE, filteredPassbookTransactions.length)} of{" "}
                  {filteredPassbookTransactions.length} items)
                </span>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    type="button"
                    className="erp-btn erp-btn--secondary"
                    style={{ padding: "4px 12px", fontSize: "12px" }}
                    onClick={() => setPassbookPage((p) => Math.max(1, p - 1))}
                    disabled={passbookPage === 1}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="erp-btn erp-btn--secondary"
                    style={{ padding: "4px 12px", fontSize: "12px" }}
                    onClick={() => setPassbookPage((p) => Math.min(totalPassbookPages, p + 1))}
                    disabled={passbookPage === totalPassbookPages}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </ErpDrawer>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  error,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  required?: boolean;
}) {
  const id = `bank-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <div className={`erp-field-group ${error ? "erp-field-group--error" : ""}`}>
      <label htmlFor={id}>
        {label} {required && <span className="erp-required-star">*</span>}
      </label>
      <input
        id={id}
        className={`erp-input ${error ? "erp-input--error" : ""}`}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <span className="erp-field-error-msg">{error}</span>}
    </div>
  );
}

function MovementList({ title, tone, rows }: { title: string; tone: "in" | "out"; rows: Movement[] }) {
  const color = tone === "in" ? "#059669" : "#dc2626";
  const total = rows.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
        <span style={{ fontSize: "11px", fontWeight: 700, color: "#475569" }}>{title.toUpperCase()}</span>
        <span style={{ fontSize: "12.5px", fontWeight: 700, color }}>{money(total)}</span>
      </div>
      {rows.length === 0 ? (
        <div style={{ fontSize: "13px", color: "#475569" }}>Nothing recorded.</div>
      ) : (
        rows.map((row) => (
          <div
            key={row.source}
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "5px 0",
              fontSize: "12.5px",
              borderTop: "1px solid #f1f5f9",
            }}
          >
            <span style={{ color: "#334155" }}>{row.source}</span>
            <span className="erp-cell-number" style={{ color }}>{money(row.amount)}</span>
          </div>
        ))
      )}
    </div>
  );
}
