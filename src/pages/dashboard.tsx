import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { getDashboardSummary, type DashboardSummary, type DashboardPeriod } from "@/lib/api";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { useAuth } from "@/lib/auth-context";
import ErpSelect, { type SelectOption } from "@/components/common/ErpSelect";
import ErpDateRange from "@/components/common/ErpDateRange";
import MonthlyTargets from "@/components/dashboard/MonthlyTargets";
import TankerWashHeroIllustration from "@/components/dashboard/TankerWashHeroIllustration";
import ErpSkeleton, {
  ErpCardSkeleton,
  ErpChartSkeleton,
} from "@/components/common/ErpSkeleton";
import { formatDate, formatMoney } from "@/lib/format";
import {
  AccountingIcon,
  AlertTriangleIcon,
  BankAccountsIcon,
  CheckCircleIcon,
  EmployeesIcon,
  ExpensesIcon,
  LedgerIcon,
  PlusIcon,
  WashEntriesIcon,
} from "@/components/common/Icons";

const DASHBOARD_PERIOD_OPTIONS: SelectOption[] = [
  { value: "today", label: "Today" },
  { value: "last30", label: "Last 30 Days" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Year" },
  { value: "all", label: "All Time" },
];

function isPreset(value: string): value is Exclude<DashboardPeriod, "custom"> {
  return value === "today" || value === "last30" || value === "month" || value === "year" || value === "all";
}

function localDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dashboardDateRange(
  period: DashboardPeriod,
  customFrom: string,
  customTo: string,
  now = new Date(),
): { from?: string; to?: string } {
  const to = localDateString(now);
  if (period === "custom") {
    return { ...(customFrom && { from: customFrom }), ...(customTo && { to: customTo }) };
  }
  if (period === "all") return {};
  if (period === "today") return { from: to, to };

  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "last30") from.setDate(from.getDate() - 29);
  if (period === "month") from.setDate(1);
  if (period === "year") {
    from.setMonth(0, 1);
  }
  return { from: localDateString(from), to };
}

function linkWithQuery(path: string, values: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  return query.size ? `${path}?${query.toString()}` : path;
}

type DashboardTab = "overview" | "targets";

const DASHBOARD_TABS: { id: DashboardTab; label: string }[] = [
  { id: "overview", label: "Overview & Operations" },
  { id: "targets", label: "Monthly Targets & Achievement" },
];

/** The dashboard's shape while it loads: KPI tiles, panels, chart. */
function DashboardLoadingSkeleton() {
  return (
    <div className="dashboard-skeleton" role="status" aria-label="Loading dashboard data">
      <ErpCardSkeleton count={6} />

      <div className="dashboard-skeleton__panels">
        {[0, 1].map((panel) => (
          <div className="erp-card dashboard-skeleton__panel" key={panel}>
            <ErpSkeleton height={16} width="42%" />
            <ErpSkeleton height={12} width="76%" />
            {Array.from({ length: 4 }, (_, line) => (
              <ErpSkeleton key={line} height={34} radius={6} />
            ))}
          </div>
        ))}
      </div>

      <div className="erp-card">
        <ErpChartSkeleton bars={12} height={220} />
      </div>
    </div>
  );
}
export default function DashboardPage() {
  const { can, canSeePrices } = useAuth();
  // Targets expose revenue goals, so they follow the reports permission.
  const canViewTargets = can("reports", "view");
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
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

  /** Fetches the current window. Shared by the initial load and auto-refresh. */
  const fetchSummary = useCallback(async () => {
    if (period === "custom" && (!customFrom || !customTo)) return;
    try {
      const data = await getDashboardSummary(
        period,
        period === "custom" ? { from: customFrom, to: customTo } : undefined,
      );
      setMetrics(data);
      setErrorMessage("");
    } catch (error: unknown) {
      setMetrics(null);
      setErrorMessage(error instanceof Error ? error.message : "Could not load dashboard data.");
    } finally {
      setLoadingKey(requestKey);
    }
  }, [period, customFrom, customTo, requestKey]);

  useEffect(() => {
    void Promise.resolve().then(fetchSummary);
  }, [fetchSummary, retryCount]);

  // Re-sync when any screen writes data, when the tab regains focus, and
  // periodically while the tab is visible.
  useAutoRefresh(fetchSummary, { intervalMs: 60_000 });

  const loading = loadingKey !== requestKey;

  /**
   * Hero + tabs are always on screen, so the Targets tab stays reachable even
   * when the operations summary itself fails to load.
   */
  const shell = (overview: ReactNode) => (
    <div className="erp-module dashboard-module">
      {/* The New Wash Entry action sits top-right where the eye lands first,
          with the section tabs directly beneath it. */}
      <div className="erp-card dashboard-hero">
        <div className="dashboard-hero__top">
          <div className="dashboard-hero__header-row">
            <div className="dashboard-hero__copy">
              <strong>Tanker Wash Terminal</strong>
              <span>Live operations, collections and monthly targets in one place.</span>
            </div>
            <Link
              href="/wash-entries?action=new"
              className="erp-btn erp-btn--primary dashboard-new-wash-action"
            >
              <PlusIcon size={18} />
              <span>New Wash Entry</span>
            </Link>
          </div>
          <TankerWashHeroIllustration />
        </div>
        {(canViewTargets || activeTab === "overview") && (
          <div className="dashboard-hero__bar">
            {canViewTargets && (
              <div className="dashboard-tabs" role="tablist" aria-label="Dashboard sections">
                {DASHBOARD_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`dashboard-tab-${tab.id}`}
                    aria-selected={activeTab === tab.id}
                    aria-controls={`dashboard-panel-${tab.id}`}
                    className={`dashboard-tab ${activeTab === tab.id ? "dashboard-tab--active" : ""}`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {(!canViewTargets || activeTab === "overview") && (
              <div className="dashboard-hero__filters" aria-label="Dashboard date range filter">
                <div className="dashboard-hero__preset">
                  <ErpSelect
                    id="dashboard-period"
                    className="dashboard-period-select"
                    value={period}
                    options={DASHBOARD_PERIOD_OPTIONS}
                    placeholder={period === "custom" ? "Custom Range" : "Select period"}
                    searchable={false}
                    onChange={(value) => {
                      if (value === "custom") setPeriod("custom");
                      else if (isPreset(value)) {
                        setPeriod(value);
                        setCustomFrom("");
                        setCustomTo("");
                      }
                    }}
                  />
                </div>
                <ErpDateRange
                  showLabels={false}
                  from={customFrom}
                  to={customTo}
                  onChange={({ from, to }) => {
                    setCustomFrom(from);
                    setCustomTo(to);
                    if (from && to) setPeriod("custom");
                  }}
                />
                {(customFrom || customTo || period !== "today") && (
                  <button
                    type="button"
                    className="erp-btn erp-btn--secondary dashboard-hero__clear"
                    onClick={() => {
                      setCustomFrom("");
                      setCustomTo("");
                      setPeriod("today");
                    }}
                    title="Clear selected dates and reset to Today"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {canViewTargets && activeTab === "targets" ? (
        <div
          role="tabpanel"
          id="dashboard-panel-targets"
          aria-labelledby="dashboard-tab-targets"
          className="dashboard-panel"
        >
          <MonthlyTargets />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="dashboard-panel-overview"
          aria-labelledby="dashboard-tab-overview"
          className="dashboard-panel"
        >
          {overview}
        </div>
      )}
    </div>
  );

  if (loading && !metrics) {
    return shell(<DashboardLoadingSkeleton />);
  }

  if (!metrics) {
    return shell(
      <div className="erp-alert erp-alert--danger" role="alert">
        {errorMessage || "Failed to load dashboard data"}
        <button type="button" className="erp-btn erp-btn--secondary" onClick={() => setRetryCount((count) => count + 1)} style={{ marginLeft: "12px" }}>
          Retry
        </button>
      </div>,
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
  const selectedDateRange = dashboardDateRange(period, customFrom, customTo);
  const washEntriesHref = linkWithQuery("/wash-entries", selectedDateRange);
  const finishedEntriesHref = linkWithQuery("/wash-entries", {
    ...selectedDateRange,
    status: "finished",
  });
  const creditEntriesHref = linkWithQuery("/wash-entries", {
    ...selectedDateRange,
    paymentType: "credit",
    excludeCancelled: "1",
  });
  const reportHref = (report: string, range: { from?: string; to?: string } = selectedDateRange) =>
    linkWithQuery("/reports", { report, ...range });

  return shell(
    <>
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
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: "12px",
          marginBottom: 0,
        }}
      >
        <KPICard
          title={`Wash Entries - ${periodLabel}`}
          value={metrics.todayWashEntries || 0}
          subtitle="Entries created within the selected date range"
          icon={<WashEntriesIcon size={22} color="#920364" />}
          color="#920364"
          href={washEntriesHref}
          linkHint="Open Wash Entries"
        />
        <KPICard
          title={`Finished - ${periodLabel}`}
          value={(metrics.statuses?.completed || 0) + (metrics.statuses?.delivered || 0)}
          subtitle="Completed or delivered wash entries in this period"
          icon={<CheckCircleIcon size={22} color="#10b981" />}
          color="#10b981"
          href={finishedEntriesHref}
          linkHint="Open Wash Entries"
        />
        <KPICard
          title={`Collections - ${periodLabel}`}
          value={formatMoney(metrics.todayCollections)}
          subtitle="Customer payments and counter washes received in this period"
          icon={<AccountingIcon size={22} color="#008acb" />}
          color="#008acb"
          href={reportHref("reports/collections")}
          linkHint="Open Collections"
        />
        <KPICard
          title={`Credit Used - ${periodLabel}`}
          value={formatMoney(metrics.periodCreditAmount || 0)}
          subtitle={
            (metrics.periodCreditCount || 0) > 0
              ? `${metrics.periodCreditVehicles || 0} vehicle${(metrics.periodCreditVehicles || 0) === 1 ? "" : "s"} · ${metrics.periodCreditCount} credit wash${metrics.periodCreditCount === 1 ? "" : "es"}`
              : "No credit washes in this period"
          }
          icon={<LedgerIcon size={22} color="#920364" />}
          color="#920364"
          href={creditEntriesHref}
          linkHint="View Credit Vehicles"
        />
        <KPICard
          title="Outstanding Balance"
          value={formatMoney(metrics.totalCustomerOutstanding)}
          subtitle="Customer dues as of the selected date range end"
          icon={<AlertTriangleIcon size={22} color="#d97706" />}
          color="#d97706"
          href={reportHref("reports/customer-wise", {})}
          linkHint="Open Customer Dues"
        />
        <KPICard
          title={`Expenses - ${periodLabel}`}
          value={formatMoney(metrics.periodExpenses)}
          subtitle="Operating spend posted in this period"
          icon={<ExpensesIcon size={22} color="#dc2626" />}
          color="#dc2626"
          href={reportHref("reports/expenses")}
          linkHint="Open Expenses"
        />
      </div>

      {/* Washer performance and current balances */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
          gap: "16px",
          marginBottom: 0,
        }}
      >
        <TopWashersCard
          washers={metrics.topWashers}
          unassignedWashes={metrics.unassignedWashes || 0}
          periodWashes={metrics.todayWashEntries || 0}
          periodLabel={periodLabel}
          showRevenue={canSeePrices}
        />

        {/* Account Balances */}
        <div className="erp-card" style={{ padding: "16px" }}>
          <div className="dashboard-panel__title">
            <h3 style={{ margin: 0 }}>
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
              icon={<LedgerIcon size={20} color="#920364" />}
            />
            <BalanceItem
              label="Bank Accounts Total"
              amount={totalBankBalance}
              icon={<BankAccountsIcon size={20} color="#2563eb" />}
              href="/bank-accounts"
            />
          </div>
          <p style={{ margin: "8px 0 0", fontSize: "11.5px", lineHeight: 1.45, color: "#475569" }}>
            Cash in Hand is cumulative; Cash Received below is only for the selected period.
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
                icon={<LedgerIcon size={18} color="#920364" />}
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
                href="/bank-accounts"
              />
            </div>
          </div>
          <div style={{ borderTop: "1px solid #e2e8f0", marginTop: "14px", paddingTop: "12px" }}>
            <h4 style={{ margin: "0 0 4px", fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>
              Pending Receivables (To Collect)
            </h4>
            <p style={{ margin: "0 0 8px", fontSize: "11.5px", color: "#475569" }}>
              Total unpaid customer dues left to collect across all credit &amp; opening balances.
            </p>
            <BalanceItem
              label="Total Customer Dues "
              amount={metrics.totalCustomerOutstanding || 0}
              icon={<AlertTriangleIcon size={18} color="#d97706" />}
              href="/ledger"
            />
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
    </>,
  );
}

/** Medal colours for the first three places; the rest use a neutral chip. */
const RANK_STYLES = [
  { background: "linear-gradient(135deg, #f59e0b, #fbbf24)", color: "#ffffff", bar: "#f59e0b" },
  { background: "linear-gradient(135deg, #94a3b8, #cbd5e1)", color: "#ffffff", bar: "#94a3b8" },
  { background: "linear-gradient(135deg, #b45309, #d97706)", color: "#ffffff", bar: "#b45309" },
];
const DEFAULT_RANK_STYLE = { background: "#f1f5f9", color: "#475569", bar: "#008acb" };

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function TopWashersCard({
  washers,
  unassignedWashes,
  periodWashes,
  periodLabel,
  showRevenue,
}: {
  /** undefined when the backend predates this feature. */
  washers: DashboardSummary["topWashers"];
  unassignedWashes: number;
  periodWashes: number;
  periodLabel: string;
  showRevenue: boolean;
}) {
  // A backend that never sent the field is a different problem from a period
  // with no assigned washes, so say so instead of showing a misleading board.
  const isUnsupported = washers === undefined;
  const rows = washers ?? [];
  // Bars are scaled against the leader, so the top washer always fills the row.
  const leaderWashes = rows.reduce((max, w) => Math.max(max, w.washes), 0);
  const totalWashes = rows.reduce((sum, w) => sum + w.washes, 0);

  return (
    <div className="erp-card top-washers" style={{ padding: "16px", marginBottom: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", borderBottom: "1px solid #f1f5f9", paddingBottom: "10px", marginBottom: "12px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
            Top Washers — {periodLabel}
          </h3>
          <p style={{ margin: "5px 0 0", fontSize: "12px", color: "#475569" }}>
            Washes credited to each employee in this period. A team wash credits every member.
          </p>
        </div>
        {rows.length > 0 && (
          <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
            <strong style={{ display: "block", color: "#920364", fontSize: "17px", fontWeight: 800 }}>
              {totalWashes}
            </strong>
            <span style={{ fontSize: "11px", color: "#64748b" }}>
              credits · {rows.length} {rows.length === 1 ? "washer" : "washers"}
            </span>
          </div>
        )}
      </div>

      {rows.length > 0 ? (
        <>
          <ol className="top-washers__list">
            {rows.map((washer, index) => {
              const rank = RANK_STYLES[index] || DEFAULT_RANK_STYLE;
              const share = totalWashes > 0 ? Math.round((washer.washes / totalWashes) * 100) : 0;
              return (
                <li key={washer.employeeId} className="top-washers__row">
                  <span className="top-washers__rank" style={{ background: rank.background, color: rank.color }}>
                    {index + 1}
                  </span>
                  <span className="top-washers__avatar" aria-hidden="true">
                    {initialsOf(washer.name)}
                  </span>
                  <div className="top-washers__body">
                    <div className="top-washers__line">
                      <span className="top-washers__name" title={washer.name}>
                        {washer.name}
                        {washer.status === "inactive" && (
                          <em className="top-washers__flag">inactive</em>
                        )}
                      </span>
                      <strong className="top-washers__count">
                        {washer.washes}
                        <span> {washer.washes === 1 ? "wash" : "washes"}</span>
                      </strong>
                    </div>
                    <div className="top-washers__track">
                      <div
                        className="top-washers__fill"
                        style={{
                          width: `${leaderWashes > 0 ? Math.max(6, (washer.washes / leaderWashes) * 100) : 0}%`,
                          background: rank.bar,
                        }}
                      />
                    </div>
                    <div className="top-washers__meta">
                      <span>{share}% of credited washes</span>
                      {showRevenue && <span>{formatMoney(washer.revenue)} billed</span>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {unassignedWashes > 0 && (
            <p className="top-washers__note">
              {unassignedWashes} {unassignedWashes === 1 ? "wash has" : "washes have"} no employee
              assigned, so {unassignedWashes === 1 ? "it is" : "they are"} not counted above.
            </p>
          )}
        </>
      ) : (
        <div className="top-washers__empty">
          {isUnsupported ? (
            <>
              <AlertTriangleIcon size={26} color="#d97706" />
              <p>Leaderboard not available from the server.</p>
              <span>
                The backend is still running a build without the washer leaderboard. Restart or
                redeploy it, then reload this page.
              </span>
            </>
          ) : (
            <>
              <EmployeesIcon size={26} color="#94a3b8" />
              <p>No washes with an assigned employee for {periodLabel.toLowerCase()}.</p>
              <span>
                {unassignedWashes > 0
                  ? `${unassignedWashes} ${unassignedWashes === 1 ? "wash in this period has" : "washes in this period have"} no washer selected. Open the wash entry, pick the employee who did it, and they will be ranked here.`
                  : periodWashes > 0
                    ? `The ${periodWashes === 1 ? "only wash" : `${periodWashes} washes`} in this period ${periodWashes === 1 ? "is" : "are"} cancelled, and cancelled washes are never credited.`
                    : "No washes recorded in this period yet. Assign an employee while creating a wash entry to rank them here."}
              </span>
            </>
          )}
        </div>
      )}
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
          <span aria-hidden="true" style={{ width: "10px", height: "10px", borderRadius: "2px", background: "#920364" }} />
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
                        height: `${collectionHeight}px`,
                        minHeight: point.collections > 0 ? "2px" : 0,
                        background: "#920364",
                        borderRadius: "3px 3px 0 0",
                      }}
                    />
                    <div
                      title={`${point.label}: expenses ₹${point.expenses.toLocaleString("en-IN")}`}
                      style={{
                        width: "min(10px, 42%)",
                        height: `${expenseHeight}px`,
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
  href,
  linkHint,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: ReactNode;
  color: string;
  /** Screen this tile drills into. Omit for tiles with nowhere to go. */
  href?: string;
  /** Short "opens X" caption so the destination is obvious before clicking. */
  linkHint?: string;
}) {
  const body = (
    <>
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
            // 14 / 29 are hex alpha: a soft tint of the metric's own colour.
            background: `${color}14`,
            padding: "9px",
            borderRadius: "10px",
            border: `1px solid ${color}29`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {icon}
        </div>
      </div>
      {linkHint && (
        <p className="erp-kpi-card__hint" style={{ color }}>
          {linkHint}
          <span aria-hidden="true"> &rsaquo;</span>
        </p>
      )}
    </>
  );

  const cardStyle = {
    padding: "15px 16px 14px",
    borderTop: `3px solid ${color}`,
    position: "relative" as const,
  };

  if (href) {
    return (
      <Link href={href} className="erp-card erp-kpi-card erp-kpi-card--link" style={cardStyle}>
        {body}
      </Link>
    );
  }

  return (
    <div className="erp-card erp-kpi-card" style={cardStyle}>
      {body}
    </div>
  );
}

function BalanceItem({
  label,
  amount,
  icon,
  variant = "normal",
  href,
}: {
  label: string;
  amount: number;
  icon: ReactNode;
  variant?: "normal" | "expense";
  href?: string;
}) {
  const content = (
    <>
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
          color: variant === "expense" ? "#dc2626" : "#920364",
        }}
      >
        {variant === "expense" ? "-" : ""}₹{amount.toLocaleString()}
      </span>
    </>
  );
  const style = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 10px",
    background: "#f8fafc",
    borderRadius: "8px",
    border: "1px solid #f1f5f9",
  };

  return href ? (
    <Link
      href={href}
      aria-label={`${label}, ₹${amount.toLocaleString("en-IN")}. Open bank accounts`}
      className="dashboard-balance-item--link"
      style={{ ...style, color: "inherit", textDecoration: "none" }}
    >
      {content}
    </Link>
  ) : (
    <div style={style}>{content}</div>
  );
}
