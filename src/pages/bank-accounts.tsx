import { useCallback, useEffect, useMemo, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpLoader from "@/components/common/ErpLoader";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import IconActionButton from "@/components/common/IconActionButton";
import Button from "@/components/common/Button";
import { PlusIcon, RefreshIcon } from "@/components/common/Icons";
import {
  ApiError,
  apiRequest,
  createBusinessResource,
  deleteBusinessResource,
  updateBusinessResource,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { exportToCsv, printDataDocument, PrintColumn } from "@/lib/export-utils";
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
    void load();
  }, [load]);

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
        actions={
          <>
            <button type="button" className="erp-btn erp-btn--secondary" onClick={() => void load()}>
              <RefreshIcon size={14} /> Refresh
            </button>
            {canCreate && (
              <button type="button" className="erp-btn erp-btn--primary" onClick={openCreate}>
                <PlusIcon size={14} /> Add Account
              </button>
            )}
          </>
        }
      />

      <ErpStatsGrid stats={stats} />

      <div className="erp-card">
        <ErpToolbar
          title="Bank Accounts"
          count={filtered.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search bank, account name or number..."
          onExportCsv={
            filtered.length > 0
              ? () => exportToCsv("bank_account_balances", printColumns.map((c) => c.header), exportRows())
              : undefined
          }
          onExportPdf={filtered.length > 0 ? () => exportDocument("pdf") : undefined}
          onPrint={filtered.length > 0 ? () => exportDocument("print") : undefined}
        />

        {loading ? (
          <ErpLoader message="Loading account balances..." />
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
                          <span style={{ color: "#cbd5e1" }}>—</span>
                        )}
                      </td>
                      <td className="data-table__cell data-table__cell--right">
                        {a.totalOut > 0 ? (
                          <span className="erp-cell-number" style={{ color: "#dc2626", fontWeight: 600 }}>
                            − {money(a.totalOut)}
                          </span>
                        ) : (
                          <span style={{ color: "#cbd5e1" }}>—</span>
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
                          {canUpdate && (
                            <IconActionButton action="edit" title="Edit account" onClick={() => openEdit(a)} />
                          )}
                          {canDelete && (
                            <IconActionButton
                              action="delete"
                              title="Delete account"
                              onClick={() => setPendingDelete(a)}
                            />
                          )}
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
                                marginBottom: "16px",
                              }}
                            >
                              <MovementList title="Money in" tone="in" rows={a.inflows} />
                              <MovementList title="Money out" tone="out" rows={a.outflows} />
                            </div>

                            <div
                              style={{ fontSize: "11px", fontWeight: 700, color: "#475569", marginBottom: "6px" }}
                            >
                              RECENT TRANSACTIONS
                            </div>
                            <table className="data-table">
                              <thead>
                                <tr>
                                  <th className="data-table__cell">DATE</th>
                                  <th className="data-table__cell">DETAILS</th>
                                  <th className="data-table__cell">CATEGORY</th>
                                  <th className="data-table__cell data-table__cell--right">AMOUNT</th>
                                </tr>
                              </thead>
                              <tbody>
                                {a.recent.map((m, i) => (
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
                                ))}
                              </tbody>
                            </table>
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
        <div style={{ fontSize: "12px", color: "#94a3b8" }}>Nothing recorded.</div>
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
