import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "react-toastify";
import {
  ApiError,
  deleteMonthlyTarget,
  getMonthlyTarget,
  saveMonthlyTarget,
  type MonthlyTargetResponse,
} from "@/lib/api";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/format";
import {
  AccountingIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EditIcon,
  LedgerIcon,
  PlusIcon,
  SpinnerIcon,
  TrashIcon,
  WashEntriesIcon,
} from "@/components/common/Icons";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "YYYY-MM" for a given date. */
function toMonthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** Shifts a "YYYY-MM" key by whole months, rolling the year over. */
function shiftMonth(monthKey: string, delta: number) {
  const [year, month] = monthKey.split("-").map(Number);
  return toMonthKey(new Date(year, month - 1 + delta, 1));
}

function daysInMonth(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month, 0).getDate();
}

/**
 * Days of the month already elapsed. For the current month that is today's
 * date; past months are fully elapsed and future months have not started.
 */
function daysElapsed(monthKey: string) {
  const now = new Date();
  const currentKey = toMonthKey(now);
  if (monthKey < currentKey) return daysInMonth(monthKey);
  if (monthKey > currentKey) return 0;
  return now.getDate();
}

type FormState = { revenueTarget: string; washesTarget: string; collectionTarget: string; note: string };

const EMPTY_FORM: FormState = { revenueTarget: "", washesTarget: "", collectionTarget: "", note: "" };

export default function MonthlyTargets() {
  const { can } = useAuth();
  const canEdit = can("reports", "create");
  const canDelete = can("reports", "delete");

  const [monthKey, setMonthKey] = useState(() => toMonthKey(new Date()));
  const [data, setData] = useState<MonthlyTargetResponse | null>(null);
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await getMonthlyTarget(monthKey);
      setData(result);
      setErrorMessage("");
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Could not load targets for this month.",
      );
    } finally {
      setLoadedMonth(monthKey);
    }
  }, [monthKey]);

  useEffect(() => {
    void load();
  }, [load]);

  // Achievement is computed from live washes/payments, so re-pull on any write.
  useAutoRefresh(load, { intervalMs: 60_000 });

  const loading = loadedMonth !== monthKey;
  const currentMonthKey = toMonthKey(new Date());
  const isCurrentMonth = monthKey === currentMonthKey;

  const elapsed = daysElapsed(monthKey);
  const totalDays = daysInMonth(monthKey);

  const cards = useMemo(() => {
    if (!data?.hasTarget) return [];
    return [
      {
        key: "revenue",
        title: "Revenue",
        caption: "Value of washes billed this month",
        icon: <AccountingIcon size={18} />,
        accent: "#008acb",
        achieved: data.achieved.revenue,
        target: data.targets.revenue,
        percent: data.percent.revenue,
        format: (value: number) => formatMoney(value),
      },
      {
        key: "washes",
        title: "Washes",
        caption: "Wash entries recorded this month",
        icon: <WashEntriesIcon size={18} />,
        accent: "#2563eb",
        achieved: data.achieved.washes,
        target: data.targets.washes,
        percent: data.percent.washes,
        format: (value: number) => String(Math.round(value)),
      },
      {
        key: "collection",
        title: "Collection",
        caption: "Money actually received this month",
        icon: <LedgerIcon size={18} />,
        accent: "#7c3aed",
        achieved: data.achieved.collection,
        target: data.targets.collection,
        percent: data.percent.collection,
        format: (value: number) => formatMoney(value),
      },
    ].filter((card) => card.target > 0);
  }, [data]);

  function openModal() {
    setForm({
      revenueTarget: data?.targets.revenue ? String(data.targets.revenue) : "",
      washesTarget: data?.targets.washes ? String(data.targets.washes) : "",
      collectionTarget: data?.targets.collection ? String(data.targets.collection) : "",
      note: data?.note || "",
    });
    setFormError("");
    setShowModal(true);
  }

  function closeModal() {
    if (saving) return;
    setShowModal(false);
    setForm(EMPTY_FORM);
    setFormError("");
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const revenueTarget = Number(form.revenueTarget) || 0;
    const washesTarget = Number(form.washesTarget) || 0;
    const collectionTarget = Number(form.collectionTarget) || 0;

    if (revenueTarget < 0 || washesTarget < 0 || collectionTarget < 0) {
      setFormError("Targets cannot be negative.");
      return;
    }
    if (revenueTarget === 0 && washesTarget === 0 && collectionTarget === 0) {
      setFormError("Set at least one target above zero.");
      return;
    }
    if (!Number.isInteger(washesTarget)) {
      setFormError("Wash target must be a whole number of washes.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      await saveMonthlyTarget({
        month: monthKey,
        revenueTarget,
        washesTarget,
        collectionTarget,
        note: form.note.trim(),
      });
      toast.success(`Target saved for ${monthLabel(monthKey)}.`);
      setShowModal(false);
      setForm(EMPTY_FORM);
      await load();
    } catch (error: unknown) {
      setFormError(error instanceof ApiError ? error.message : "Could not save the target.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    setRemoving(true);
    try {
      await deleteMonthlyTarget(monthKey);
      toast.success(`Target cleared for ${monthLabel(monthKey)}.`);
      await load();
    } catch (error: unknown) {
      toast.error(error instanceof ApiError ? error.message : "Could not clear the target.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      {/* Month navigation */}
      <div className="erp-card target-toolbar">
        <div className="target-month-nav">
          <button
            type="button"
            className="erp-btn erp-btn--secondary target-month-nav__arrow"
            onClick={() => setMonthKey((key) => shiftMonth(key, -1))}
            aria-label="Previous month"
            title="Previous month"
          >
            <ChevronLeftIcon size={16} />
          </button>
          <div className="target-month-nav__label">
            <CalendarIcon size={16} color="#920364" />
            <strong>{monthLabel(monthKey)}</strong>
            {loading && <SpinnerIcon size={14} color="#920364" />}
          </div>
          <button
            type="button"
            className="erp-btn erp-btn--secondary target-month-nav__arrow"
            onClick={() => setMonthKey((key) => shiftMonth(key, 1))}
            aria-label="Next month"
            title="Next month"
          >
            <ChevronRightIcon size={16} />
          </button>
          {!isCurrentMonth && (
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => setMonthKey(currentMonthKey)}
            >
              This Month
            </button>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {isCurrentMonth && (
            <span className="target-day-chip">
              Day {elapsed} of {totalDays}
            </span>
          )}
          {canEdit && (
            <button type="button" className="erp-btn erp-btn--primary" onClick={openModal}>
              {data?.hasTarget ? <EditIcon size={15} /> : <PlusIcon size={15} />}
              <span style={{ marginLeft: "6px" }}>
                {data?.hasTarget ? "Edit Target" : "Set Target"}
              </span>
            </button>
          )}
          {data?.hasTarget && canDelete && (
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={handleRemove}
              disabled={removing}
              title="Clear this month's target"
            >
              <TrashIcon size={15} />
              <span style={{ marginLeft: "6px" }}>{removing ? "Clearing..." : "Clear"}</span>
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="erp-alert erp-alert--danger" role="alert">
          {errorMessage}
        </div>
      )}

      {loading && !data ? (
        <div className="erp-card target-empty">
          <SpinnerIcon size={22} color="#920364" />
          <p>Loading targets for {monthLabel(monthKey)}...</p>
        </div>
      ) : !data?.hasTarget ? (
        <div className="erp-card target-empty">
          <div className="target-empty__icon" aria-hidden="true">
            <CalendarIcon size={26} color="#920364" />
          </div>
          <h3>No Targets Set for {monthLabel(monthKey)}</h3>
          <p>
            Set a monthly revenue, wash-count, or collection target and this page will track the
            achievement live against the washes and payments actually recorded.
          </p>
          {canEdit ? (
            <button type="button" className="erp-btn erp-btn--primary" onClick={openModal}>
              <PlusIcon size={16} />
              <span style={{ marginLeft: "6px" }}>Set Target for {monthLabel(monthKey)}</span>
            </button>
          ) : (
            <p style={{ fontSize: "12px", color: "#94a3b8" }}>
              Your role cannot set targets. Ask an administrator to configure them.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="target-card-grid">
            {cards.map((card) => (
              <TargetCard
                key={card.key}
                title={card.title}
                caption={card.caption}
                icon={card.icon}
                accent={card.accent}
                achievedLabel={card.format(card.achieved)}
                targetLabel={card.format(card.target)}
                percent={card.percent ?? 0}
                remainingLabel={card.format(Math.max(0, card.target - card.achieved))}
                paceLabel={
                  elapsed > 0
                    ? `${card.format(card.achieved / elapsed)} / day so far`
                    : "Month has not started"
                }
                requiredLabel={
                  totalDays > elapsed && card.target > card.achieved
                    ? `${card.format((card.target - card.achieved) / (totalDays - elapsed))} / day needed`
                    : card.achieved >= card.target
                      ? "Target reached"
                      : "Month is over"
                }
              />
            ))}
          </div>

          {/* Month-level result, independent of which targets were set. */}
          <div className="erp-card target-summary">
            <h4>{monthLabel(monthKey)} Result</h4>
            <div className="target-summary__grid">
              <SummaryTile label="Revenue Billed" value={formatMoney(data.achieved.revenue)} />
              <SummaryTile label="Collected" value={formatMoney(data.achieved.collection)} />
              <SummaryTile label="Expenses" value={formatMoney(data.expenses)} />
              <SummaryTile
                label="Net Profit"
                value={formatMoney(data.netProfit)}
                tone={data.netProfit < 0 ? "negative" : "positive"}
              />
            </div>
            {data.note && <p className="target-summary__note">Note: {data.note}</p>}
          </div>
        </>
      )}

      {showModal && (
        <div className="modal-overlay" onClick={closeModal}>
          <div
            className="modal"
            style={{ maxWidth: "520px" }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {data?.hasTarget ? "Edit Target" : "Set Target"} — {monthLabel(monthKey)}
              </h3>
              <button type="button" className="modal-close" onClick={closeModal} disabled={saving}>
                ×
              </button>
            </div>
            <form onSubmit={handleSave} className="modal-body" noValidate>
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                {formError && (
                  <div className="erp-alert erp-alert--danger" role="alert" style={{ margin: 0 }}>
                    {formError}
                  </div>
                )}
                <div className="erp-field-group">
                  <label htmlFor="target-revenue">Revenue Target (₹)</label>
                  <input
                    id="target-revenue"
                    type="number"
                    className="erp-input"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="e.g. 500000"
                    value={form.revenueTarget}
                    onChange={(event) => setForm((f) => ({ ...f, revenueTarget: event.target.value }))}
                  />
                  <span style={{ fontSize: "11px", color: "#64748b" }}>
                    Total value of washes you aim to bill this month, cash and credit together.
                  </span>
                </div>
                <div className="erp-field-group">
                  <label htmlFor="target-washes">Wash Count Target</label>
                  <input
                    id="target-washes"
                    type="number"
                    className="erp-input"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="e.g. 400"
                    value={form.washesTarget}
                    onChange={(event) => setForm((f) => ({ ...f, washesTarget: event.target.value }))}
                  />
                  <span style={{ fontSize: "11px", color: "#64748b" }}>
                    Number of tankers you aim to wash. Cancelled entries are not counted.
                  </span>
                </div>
                <div className="erp-field-group">
                  <label htmlFor="target-collection">Collection Target (₹)</label>
                  <input
                    id="target-collection"
                    type="number"
                    className="erp-input"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="e.g. 450000"
                    value={form.collectionTarget}
                    onChange={(event) =>
                      setForm((f) => ({ ...f, collectionTarget: event.target.value }))
                    }
                  />
                  <span style={{ fontSize: "11px", color: "#64748b" }}>
                    Money you aim to actually receive: ledger receipts plus counter payments.
                  </span>
                </div>
                <div className="erp-field-group">
                  <label htmlFor="target-note">Note (optional)</label>
                  <textarea
                    id="target-note"
                    className="erp-input erp-textarea"
                    rows={2}
                    maxLength={300}
                    placeholder="Why this target, or what it assumes"
                    value={form.note}
                    onChange={(event) => setForm((f) => ({ ...f, note: event.target.value }))}
                  />
                </div>
                <p style={{ margin: 0, fontSize: "11.5px", color: "#64748b" }}>
                  Leave a field blank or zero to skip tracking that metric for this month.
                </p>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="erp-btn erp-btn--secondary"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="erp-btn erp-btn--primary" disabled={saving}>
                  {saving ? "Saving..." : "Save Target"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function TargetCard({
  title,
  caption,
  icon,
  accent,
  achievedLabel,
  targetLabel,
  percent,
  remainingLabel,
  paceLabel,
  requiredLabel,
}: {
  title: string;
  caption: string;
  icon: ReactNode;
  accent: string;
  achievedLabel: string;
  targetLabel: string;
  percent: number;
  remainingLabel: string;
  paceLabel: string;
  requiredLabel: string;
}) {
  const barWidth = Math.min(100, Math.max(0, percent));
  // Green once met, amber when on the way, red when badly behind.
  const barColor = percent >= 100 ? "#16a34a" : percent >= 50 ? "#f59e0b" : "#dc2626";

  return (
    <div className="erp-card target-card" style={{ borderTop: `3px solid ${accent}` }}>
      <div className="target-card__head">
        <span className="target-card__icon" style={{ color: accent }}>
          {icon}
        </span>
        <div>
          <strong>{title}</strong>
          <span>{caption}</span>
        </div>
      </div>
      <p className="target-card__value">
        {achievedLabel} <span>of {targetLabel} target</span>
      </p>
      <div className="target-card__meter">
        <div className="target-card__meter-head">
          <span style={{ color: barColor, fontWeight: 800 }}>{percent}% Achieved</span>
          <span>{remainingLabel} to go</span>
        </div>
        <div
          className="target-card__track"
          role="progressbar"
          aria-valuenow={barWidth}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${title} target achievement`}
        >
          <div className="target-card__fill" style={{ width: `${barWidth}%`, background: barColor }} />
        </div>
      </div>
      <div className="target-card__foot">
        <span>{paceLabel}</span>
        <span>{requiredLabel}</span>
      </div>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "positive" | "negative";
}) {
  const color = tone === "negative" ? "#dc2626" : tone === "positive" ? "#16a34a" : "#0f172a";
  return (
    <div className="target-summary__tile">
      <span>{label}</span>
      <strong style={{ color }}>{value}</strong>
    </div>
  );
}
