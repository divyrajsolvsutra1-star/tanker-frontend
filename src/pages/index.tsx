import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { getDashboardSummary, type DashboardSummary, type DashboardPeriod } from "@/lib/api";
import ErpSelect, { type SelectOption } from "@/components/common/ErpSelect";
import ErpDateRange from "@/components/common/ErpDateRange";
import { formatDate, formatMoney } from "@/lib/format";
import {
  AccountingIcon,
  AlertTriangleIcon,
  BankAccountsIcon,
  CheckCircleIcon,
  ExpensesIcon,
  LedgerIcon,
  PlusIcon,
  ReportsIcon,
  SpinnerIcon,
  WashEntriesIcon,
} from "@/components/common/Icons";

const DASHBOARD_PERIOD_OPTIONS: SelectOption[] = [
  { value: "today", label: "Today" },
  { value: "last30", label: "Last 30 Days" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Year" },
  { value: "all", label: "All Time" },
  { value: "custom", label: "Custom Range" },
];

function isPreset(value: string): value is Exclude<DashboardPeriod, "custom"> {
  return value === "today" || value === "last30" || value === "month" || value === "year" || value === "all";
}

export default function Dashboard() {
  const [metrics, setMetrics] = useState<DashboardSummary | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [period, setPeriod] = useState<DashboardPeriod>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  // A unique key for the window currently requested; the dashboard is "loading"
  // until the response for this exact key arrives.
  const requestKey =
    period === "custom" ? `custom:${customFrom}:${customTo}` : period;

  useEffect(() => {
    // A custom range only fetches once both ends are picked.
    if (period === "custom" && (!customFrom || !customTo)) return;

    let active = true;

    getDashboardSummary(period, period === "custom" ? { from: customFrom, to: customTo } : undefined)
      .then((data) => {
        if (!active) return;
        setMetrics(data);
        setErrorMessage("");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setErrorMessage(
          error instanceof Error ? error.message : "Could not load dashboard data.",
        );
      })
      .finally(() => {
        if (active) setLoadingKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [period, customFrom, customTo, retryCount, requestKey]);

  const loading = loadingKey !== requestKey;
  if (loading && !metrics) {
    return (
      <div className="erp-module dashboard-module">
        <div style={{ padding: "48px 0", textAlign: "center", color: "#64748b", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}>
          <SpinnerIcon size={24} color="#0f766e" />
          <span>Loading live terminal dashboard...</span>
        </div>
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="erp-module dashboard-module">
        <div className="erp-alert erp-alert--danger" role="alert">
          {errorMessage || "Failed to load dashboard data"}
          <button type="button" className="erp-btn erp-btn--secondary" onClick={() => setRetryCount((count) => count + 1)} style={{ marginLeft: "12px" }}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const totalBankBalance = (metrics.bankBalances || []).reduce(
    (sum, b) => sum + (b.balance || 0),
    0,
  );
  const periodLabels: Record<DashboardPeriod, string> = {
    today: "Today",
    last30: "Last 30 Days",
    month: "This Month",
    year: "This Year",
    all: "All Time",
    custom: "Custom Range",
  };
  const displayedPeriod = metrics.period ?? period;
  const periodLabel =
    displayedPeriod === "custom" && customFrom && customTo
      ? `${formatDate(customFrom)} - ${formatDate(customTo)}`
      : periodLabels[displayedPeriod];

  return (
    <div className="erp-module dashboard-module">
      {/* Quick Operations — most-used actions, New Wash front and centre */}
      <div className="erp-card" style={{ padding: "14px 16px", marginBottom: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <Link
            href="/wash-entries?action=new"
            className="erp-btn erp-btn--primary"
            style={{ fontSize: "14px", padding: "11px 20px", boxShadow: "0 2px 8px rgba(15,118,110,0.25)" }}
          >
            <PlusIcon size={17} />
            <span>New Wash Entry</span>
          </Link>
          <span style={{ width: "1px", height: "26px", background: "#e2e8f0" }} aria-hidden="true" />
          <Link href="/customers" className="erp-btn erp-btn--secondary">
            <PlusIcon size={14} /> <span>Add Customer</span>
          </Link>
          <Link href="/ledger" className="erp-btn erp-btn--secondary">
            <LedgerIcon size={14} /> <span>Collect Payment</span>
          </Link>
          <Link href="/expenses" className="erp-btn erp-btn--secondary">
            <ExpensesIcon size={14} /> <span>Record Expense</span>
          </Link>
          <Link href="/reports" className="erp-btn erp-btn--secondary">
            <ReportsIcon size={14} /> <span>Reports</span>
          </Link>
        </div>
      </div>

      {/* Period filter: presets plus a date-to-date range */}
      <div
        className="erp-card"
        style={{
          padding: "12px 16px",
          marginBottom: 0,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <span style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#0f172a", marginBottom: "4px" }}>
            Showing: {periodLabel}
          </span>
          <span style={{ fontSize: "12.5px", color: "#475569" }}>
            Pick a preset, or choose a Custom Range with the From / To dates.
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: "10px", flexWrap: "wrap" }}>
          <div style={{ minWidth: "160px" }}>
            <label style={{ display: "block", fontSize: "11px", fontWeight: 600, color: "#64748b", marginBottom: "3px" }}>Preset</label>
            <ErpSelect
              id="dashboard-period"
              className="dashboard-period-select"
              value={period}
              options={DASHBOARD_PERIOD_OPTIONS}
              searchable={false}
              onChange={(value) => {
                // Picking a preset clears any typed custom range.
                if (value === "custom") setPeriod("custom");
                else if (isPreset(value)) {
                  setPeriod(value);
                  setCustomFrom("");
                  setCustomTo("");
                }
              }}
            />
          </div>
          {/* Date-to-date sits right beside the preset dropdown; typing a range
              switches the dashboard to that custom window automatically. */}
          <ErpDateRange
            from={customFrom}
            to={customTo}
            onChange={({ from, to }) => {
              setCustomFrom(from);
              setCustomTo(to);
              if (from && to) setPeriod("custom");
            }}
          />
          {loading && <span style={{ fontSize: "12px", color: "#475569", paddingBottom: "8px" }}>Updating...</span>}
        </div>
      </div>
      {errorMessage && (
        <div className="erp-alert erp-alert--danger" role="alert" style={{ marginBottom: "18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <span>{errorMessage}</span>
          <button type="button" className="erp-btn erp-btn--secondary" onClick={() => setRetryCount((count) => count + 1)}>
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: "12px",
          marginBottom: 0,
        }}
      >
        <KPICard
          title={`Wash Entries - ${periodLabel}`}
          value={metrics.todayWashEntries || 0}
          subtitle="Wash entries recorded in this period"
          icon={<WashEntriesIcon size={22} color="#0d9488" />}
          color="#0d9488"
        />
        <KPICard
          title={`Finished - ${periodLabel}`}
          value={(metrics.statuses?.completed || 0) + (metrics.statuses?.delivered || 0)}
          subtitle="Completed or delivered wash entries in this period"
          icon={<CheckCircleIcon size={22} color="#10b981" />}
          color="#10b981"
        />
        <KPICard
          title={`Collections - ${periodLabel}`}
          value={formatMoney(metrics.todayCollections)}
          subtitle="Customer payments received in this period"
          icon={<AccountingIcon size={22} color="#16a34a" />}
          color="#16a34a"
        />
        <KPICard
          title="Monthly Collection"
          value={formatMoney(metrics.monthlyCollections)}
          subtitle="Collected so far this calendar month"
          icon={<LedgerIcon size={22} color="#0ea5e9" />}
          color="#0ea5e9"
        />
        <KPICard
          title="Outstanding Balance"
          value={formatMoney(metrics.totalCustomerOutstanding)}
          subtitle="Current total customer dues (all time)"
          icon={<AlertTriangleIcon size={22} color="#d97706" />}
          color="#d97706"
        />
        <KPICard
          title={`Expenses - ${periodLabel}`}
          value={formatMoney(metrics.periodExpenses)}
          subtitle="Operating spend posted in this period"
          icon={<ExpensesIcon size={22} color="#dc2626" />}
          color="#dc2626"
        />
      </div>

      {/* Status Breakdown & Balances */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: "16px",
          marginBottom: 0,
        }}
      >
        {/* Status Breakdown */}
        <div className="erp-card" style={{ padding: "16px" }}>
          <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: "10px", marginBottom: "12px" }}>
            <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
              Wash Status — {periodLabel}
            </h3>
          </div>
          <p style={{ margin: "-4px 0 12px", fontSize: "12px", color: "#475569" }}>
            Entries created in this period, grouped by their latest status. Each wash is counted once; delivered washes are not also counted as completed or booked.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <StatusBar
              label="Booked (Waiting)"
              value={metrics.statuses?.booked || 0}
              total={metrics.todayWashEntries || 0}
              color="#3b82f6"
            />
            <StatusBar
              label="Washing in Bay"
              value={metrics.statuses?.washing || 0}
              total={metrics.todayWashEntries || 0}
              color="#f59e0b"
            />
            <StatusBar
              label="Completed"
              value={metrics.statuses?.completed || 0}
              total={metrics.todayWashEntries || 0}
              color="#10b981"
            />
            <StatusBar
              label="Delivered & Invoiced"
              value={metrics.statuses?.delivered || 0}
              total={metrics.todayWashEntries || 0}
              color="#8b5cf6"
            />
            <StatusBar
              label="Cancelled"
              value={metrics.statuses?.cancelled || 0}
              total={metrics.todayWashEntries || 0}
              color="#94a3b8"
            />
          </div>
        </div>

        {/* Account Balances */}
        <div className="erp-card" style={{ padding: "16px" }}>
          <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: "10px", marginBottom: "12px" }}>
            <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
              Cash & Bank Liquidity
            </h3>
          </div>
          <p style={{ margin: "-4px 0 12px", fontSize: "12px", color: "#475569" }}>
            Current balances are account-wide and do not change with the selected period.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <BalanceItem
              label="Cash in Hand"
              amount={metrics.cashBalance || 0}
              icon={<LedgerIcon size={20} color="#0f766e" />}
            />
            <BalanceItem
              label="Bank Accounts Total"
              amount={totalBankBalance}
              icon={<BankAccountsIcon size={20} color="#2563eb" />}
            />
          </div>
          <p style={{ margin: "10px 0 0", fontSize: "11.5px", lineHeight: 1.45, color: "#475569" }}>
            Cash in hand = opening cash balance + recorded cash receipts + bank-to-cash transfers − cash outflows − cash-to-bank transfers.
            A negative value means recorded outflows are higher than the opening balance plus inflows.
          </p>
          <div style={{ borderTop: "1px solid #e2e8f0", marginTop: "14px", paddingTop: "12px" }}>
            <h4 style={{ margin: "0 0 4px", fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>
              Collections by Payment Method
            </h4>
            <p style={{ margin: "0 0 10px", fontSize: "11.5px", color: "#475569" }}>
              Received during {periodLabel}; separate from the current balances above.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px" }}>
              <BalanceItem
                label="Cash Received"
                amount={metrics.collectionByMethod?.cash || 0}
                icon={<LedgerIcon size={18} color="#0f766e" />}
              />
              <BalanceItem
                label="UPI Received"
                amount={metrics.collectionByMethod?.upi || 0}
                icon={<AccountingIcon size={18} color="#7c3aed" />}
              />
              <BalanceItem
                label="Bank Received"
                amount={metrics.collectionByMethod?.bank || 0}
                icon={<BankAccountsIcon size={18} color="#2563eb" />}
              />
            </div>
          </div>
        </div>
      </div>

      <TrendChart
        trend={metrics.trend || []}
        period={displayedPeriod}
        periodLabel={periodLabel}
      />

      {/* Credit-limit and overdue alerts, one row per affected customer
      <div className="erp-card" style={{ padding: "16px", marginBottom: 0 }}>
          <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: "10px", marginBottom: "12px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertTriangleIcon size={18} color="#d97706" />
              <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
                Operational Alerts
              </h3>
            </div>
            <p style={{ margin: "6px 0 0", fontSize: "12px", color: "#475569" }}>
              Current account-wide warnings: customers over their credit limit, at 80% or more of it, or with unpaid washes past their due date. These are not limited by the selected period.
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {metrics.alerts && metrics.alerts.length > 0 ? metrics.alerts.map((alert, index) => {
              const isSevere = alert.type !== "credit_approaching";
              return (
                <div
                  key={`${alert.type}-${alert.customerId}-${index}`}
                  style={{
                    padding: "8px 12px",
                    borderLeft: `4px solid ${isSevere ? "#ef4444" : "#f59e0b"}`,
                    background: isSevere ? "#fef2f2" : "#fffbeb",
                    color: isSevere ? "#991b1b" : "#92400e",
                    fontSize: "12px",
                    borderRadius: "6px",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                  }}
                >
                  <AlertTriangleIcon size={16} color={isSevere ? "#dc2626" : "#d97706"} />
                  <span>
                    <strong style={{ marginRight: "5px" }}>
                      {alert.type === "overdue"
                        ? "Past due:"
                        : alert.type === "credit_exceeded"
                          ? "Credit limit exceeded:"
                          : "Credit limit nearly reached:"}
                    </strong>
                    {alert.message}
                  </span>
                </div>
              );
            }) : (
              <p style={{ margin: 0, color: "#64748b", fontSize: "13px" }}>
                No current credit-limit or overdue wash alerts.
              </p>
            )}
          </div>
        </div> */}
    </div>
  );
}

function TrendChart({
  trend,
  period,
  periodLabel,
}: {
  trend: { label: string; collections: number; expenses: number }[];
  period: DashboardPeriod;
  periodLabel: string;
}) {
  const chartHeight = 160;
  const maximum = Math.max(1, ...trend.flatMap((point) => [point.collections, point.expenses]));
  const totalCollections = trend.reduce((sum, point) => sum + point.collections, 0);
  const totalExpenses = trend.reduce((sum, point) => sum + point.expenses, 0);
  const labelStep = Math.max(1, Math.ceil(trend.length / 8));
  const axisLabels = [maximum, maximum / 2, 0].map((amount) =>
    `₹${new Intl.NumberFormat("en-IN", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(amount)}`,
  );

  return (
    <div className="erp-card" style={{ padding: "16px", marginBottom: 0 }}>
      <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: "8px", marginBottom: "8px" }}>
        <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
          Collections vs Expenses
        </h3>
        <p style={{ margin: "5px 0 0", fontSize: "13px", color: "#475569" }}>
          {period === "all"
            ? "Monthly totals for the last 12 months; the KPI totals above include all records."
            : `${periodLabel} totals grouped by ${period === "today" ? "hour" : period === "year" ? "month" : "day"}.`}
          {" "}Collections include ledger receipts and immediate wash payments; expenses include active expense records.
        </p>
      </div>
      <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", marginBottom: "4px", fontSize: "11px", color: "#475569" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
          <span aria-hidden="true" style={{ width: "10px", height: "10px", borderRadius: "2px", background: "#0f766e" }} />
          Collections · ₹{totalCollections.toLocaleString("en-IN")}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
          <span aria-hidden="true" style={{ width: "10px", height: "10px", borderRadius: "2px", background: "#f59e0b" }} />
          Expenses · ₹{totalExpenses.toLocaleString("en-IN")}
        </span>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "42px minmax(0, 1fr)",
          gap: "8px",
          alignItems: "start",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            height: `${chartHeight}px`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            color: "#475569",
            fontSize: "10px",
            textAlign: "right",
          }}
        >
          {axisLabels.map((label) => <span key={label}>{label}</span>)}
        </div>
        <div
          role="img"
          aria-label={`Collections and expenses trend for ${periodLabel}`}
          style={{ position: "relative", minWidth: 0, height: `${chartHeight + 20}px` }}
        >
          {[0, 0.5, 1].map((fraction) => (
            <div
              key={fraction}
              style={{
                position: "absolute",
                top: `${fraction * chartHeight}px`,
                left: 0,
                right: 0,
                borderTop: "1px solid #e2e8f0",
                borderStyle: fraction === 1 ? "solid" : "dashed",
                pointerEvents: "none",
              }}
            />
          ))}
          <div style={{ position: "relative", display: "flex", gap: "2px", height: "100%" }}>
            {trend.map((point, index) => {
              const isLast = index === trend.length - 1;
              const showLabel = index % labelStep === 0 ||
                (isLast && (period === "all" || index % labelStep > 1));
              const collectionHeight = (point.collections / maximum) * chartHeight;
              const expenseHeight = (point.expenses / maximum) * chartHeight;

              return (
                <div
                  key={`${period}-${index}`}
                  style={{
                    flex: "1 0 0",
                    minWidth: period === "all" || period === "year" ? "34px" : "18px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: `${chartHeight}px`,
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "flex-end",
                      gap: "2px",
                    }}
                  >
                    <div
                      title={`${point.label}: collections ₹${point.collections.toLocaleString("en-IN")}`}
                      style={{
                        width: "min(10px, 42%)",
                        height: `${collectionHeight}%`,
                        minHeight: point.collections > 0 ? "2px" : 0,
                        background: "#0f766e",
                        borderRadius: "3px 3px 0 0",
                      }}
                    />
                    <div
                      title={`${point.label}: expenses ₹${point.expenses.toLocaleString("en-IN")}`}
                      style={{
                        width: "min(10px, 42%)",
                        height: `${expenseHeight}%`,
                        minHeight: point.expenses > 0 ? "2px" : 0,
                        background: "#f59e0b",
                        borderRadius: "3px 3px 0 0",
                      }}
                    />
                  </div>
                  <span
                    style={{
                      display: "block",
                      height: "20px",
                      paddingTop: "3px",
                      color: "#475569",
                      fontSize: "10px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {showLabel ? point.label : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {!trend.some((point) => point.collections > 0 || point.expenses > 0) && (
        <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#475569" }}>
          No collection or expense entries recorded for {periodLabel.toLowerCase()}.
        </p>
      )}
    </div>
  );
}

function KPICard({
  title,
  value,
  subtitle,
  icon,
  color,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: ReactNode;
  color: string;
}) {
  return (
    <div
      className="erp-card"
      style={{
      padding: "14px 16px",
        borderLeft: `4px solid ${color}`,
        position: "relative",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <p
            style={{
              margin: "0 0 6px",
              fontSize: "11px",
              fontWeight: 700,
              color: "#64748b",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}
          >
            {title}
          </p>
          <p
            style={{
              margin: 0,
              fontSize: "22px",
              fontWeight: 800,
              color: "#0f172a",
              letterSpacing: "-0.02em",
            }}
          >
            {value}
          </p>
          <p style={{ margin: "5px 0 0", fontSize: "12px", color: "#475569" }}>
            {subtitle}
          </p>
        </div>
        <div
          style={{
            background: "#f8fafc",
            padding: "8px",
            borderRadius: "8px",
            border: "1px solid #f1f5f9",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}

function StatusBar({
  label,
  value,
  total,
  color,
}: {
  label: string;
  value: number;
  total: number;
  color: string;
}) {
  const percentage = total > 0 ? (value / total) * 100 : 0;

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: "4px",
          fontSize: "12px",
          color: "#334155",
        }}
      >
        <span>{label}</span>
        <span style={{ fontWeight: 600, color: "#0f172a" }}>
          {value}{total > 0 && ` / ${total}`}
        </span>
      </div>
      <div
        style={{
          height: "6px",
          background: "#e2e8f0",
          borderRadius: "4px",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            background: color,
            width: `${percentage}%`,
            transition: "width 0.3s ease",
            borderRadius: "4px",
          }}
        />
      </div>
    </div>
  );
}

function BalanceItem({
  label,
  amount,
  icon,
  variant = "normal",
}: {
  label: string;
  amount: number;
  icon: ReactNode;
  variant?: "normal" | "expense";
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "8px 10px",
        background: "#f8fafc",
        borderRadius: "8px",
        border: "1px solid #f1f5f9",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "28px",
            height: "28px",
            borderRadius: "6px",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
          }}
        >
          {icon}
        </div>
        <span style={{ fontSize: "12.5px", fontWeight: 500, color: "#334155" }}>
          {label}
        </span>
      </div>
      <span
        style={{
          fontSize: "14px",
          fontWeight: 700,
          color: variant === "expense" ? "#dc2626" : "#0f766e",
        }}
      >
        {variant === "expense" ? "-" : ""}₹{amount.toLocaleString()}
      </span>
    </div>
  );
}
