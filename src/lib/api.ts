import { getApiUrl } from "@/config/env";

const SESSION_STORAGE_KEY = "tanker.auth.session";
let inMemorySession: { token: string; expiresAt?: string } | null = null;

function isSessionExpired(expiresAt?: string): boolean {
  if (!expiresAt) return false;
  const ts = new Date(expiresAt).getTime();
  return Number.isFinite(ts) && ts <= Date.now();
}

function storeSessionToken(token?: string, expiresAt?: string) {
  if (!token) return;
  inMemorySession = { token, expiresAt };
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token, expiresAt }),
    );
  } catch {
    /* private/restricted storage falls back to inMemorySession */
  }
}

function readStoredSessionToken(): string | null {
  if (inMemorySession && !isSessionExpired(inMemorySession.expiresAt)) {
    return inMemorySession.token;
  }
  inMemorySession = null;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: string } | null;
    if (!parsed?.token || isSessionExpired(parsed.expiresAt)) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    inMemorySession = { token: parsed.token, expiresAt: parsed.expiresAt };
    return parsed.token;
  } catch {
    return null;
  }
}

export function clearStoredSessionToken() {
  inMemorySession = null;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    /* ignore storage errors */
  }
}

function apiBaseUrl(): string {
  return getApiUrl().replace(/\/+$/, "");
}

export interface ApiHealth {
  status: "ok";
  service: string;
  database: {
    status: "connected" | "connecting" | "disconnected" | "disconnecting" | "unknown";
  };
  timestamp: string;
}

export type UserRole = string;

export interface AuthUser {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  employeeId?: string | null;
}

export interface UserRecord extends AuthUser {
  status: "invited" | "active" | "disabled";
  createdAt: string;
  employeeName?: string;
}

/** module name -> granted actions, e.g. { customers: ["view_global", "create"] } */
export type PermissionMap = Record<string, string[]>;

export interface RolePermissionSet {
  role: UserRole;
  name: string;
  permissions: Record<string, string[]>;
  /** Built-in roles cannot be edited, renamed or deleted. */
  system?: boolean;
}

export interface RolePermissionsResponse {
  modules: string[];
  actions: string[];
  roles: RolePermissionSet[];
  /** The built-in Owner / Admin role, which has no editable permission record. */
  ownerRole?: { role: UserRole; name: string; system: true };
}

export interface ApiErrorResponse {
  error?: string;
  message?: string;
  field?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly field?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Broadcast fired after any successful write, so open screens (dashboard,
 * lists) can refresh themselves instead of showing stale figures.
 */
export const DATA_CHANGED_EVENT = "erp:data-changed";

function announceDataChange(path: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail: { path } }));
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const endpoint = `${apiBaseUrl()}/${path.replace(/^\/+/, "")}`;
  const headers = new Headers(init?.headers);
  const isAuthAttempt =
    path.startsWith("auth/login") || path.startsWith("auth/invitations/accept");
  if (!isAuthAttempt && !headers.has("Authorization")) {
    const token = readStoredSessionToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  const response = await fetch(endpoint, {
    ...init,
    headers,
    credentials: init?.credentials ?? "include",
  });

  if (!response.ok) {
    if (response.status === 401 && !isAuthAttempt) {
      clearStoredSessionToken();
    }
    const body = (await response.json().catch(() => null)) as
      | ApiErrorResponse
      | null;
    throw new ApiError(
      body?.error ?? body?.message ?? `API request failed (${response.status} ${response.statusText})`,
      response.status,
      body?.field,
    );
  }

  // Any non-GET that succeeded changed server state; tell the app on the next tick
  // so the calling form handler can mark self-refreshes handled first.
  const method = (init?.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !path.startsWith("auth/")) {
    setTimeout(() => announceDataChange(path), 0);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function getApiHealth(signal?: AbortSignal) {
  return apiRequest<ApiHealth>("health", { signal });
}

export async function login(email: string, password: string) {
  const result = await apiRequest<{
    user: AuthUser;
    permissions: PermissionMap;
    expiresAt: string;
    token?: string;
  }>("auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  storeSessionToken(result.token, result.expiresAt);
  return result;
}

export function getCurrentUser() {
  return apiRequest<{ user: AuthUser; permissions: PermissionMap }>("auth/me");
}

export async function logout() {
  try {
    return await apiRequest<void>("auth/logout", { method: "POST" });
  } finally {
    clearStoredSessionToken();
  }
}

export function changePassword(currentPassword: string, newPassword: string) {
  return apiRequest<{ user: AuthUser }>("auth/password", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function acceptInvitation(token: string, password: string) {
  const result = await apiRequest<{
    user: AuthUser;
    permissions: PermissionMap;
    expiresAt: string;
    token?: string;
  }>("auth/invitations/accept", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  storeSessionToken(result.token, result.expiresAt);
  return result;
}

export function getUsers() {
  return apiRequest<{ users: UserRecord[] }>("users");
}

export function createEmployeeAccount(input: {
  employeeId: string;
  email: string;
  temporaryPassword: string;
}) {
  return apiRequest<{ user: UserRecord }>("users/employee-accounts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function inviteUser(input: {
  displayName: string;
  email: string;
  role: UserRole;
}) {
  return apiRequest<{
    user: UserRecord;
    activationUrl: string;
    expiresAt: string;
  }>("users/invitations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function deleteUserAccount(id: string) {
  return apiRequest<void>(`users/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function updateUserRole(id: string, role: UserRole) {
  return apiRequest<{ user: UserRecord }>(`users/${encodeURIComponent(id)}/role`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
}

export function updateUser(
  id: string,
  input: { displayName?: string; email?: string; role?: UserRole; password?: string },
) {
  return apiRequest<{ user: UserRecord; message?: string }>(`users/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function resetUserPassword(id: string, password: string) {
  return apiRequest<{ user: UserRecord; message?: string }>(
    `users/${encodeURIComponent(id)}/password`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    },
  );
}

export function activateUserAccount(id: string, password: string) {
  return apiRequest<{ user: UserRecord }>(`users/${encodeURIComponent(id)}/activate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
}

export function getRolePermissions() {
  return apiRequest<RolePermissionsResponse>("roles/permissions");
}

export function createRole(name: string) {
  return apiRequest<RolePermissionSet>("roles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export function renameRole(role: UserRole, name: string) {
  return apiRequest<RolePermissionSet>(`roles/${encodeURIComponent(role)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export function deleteRole(role: UserRole) {
  return apiRequest<void>(`roles/${encodeURIComponent(role)}`, {
    method: "DELETE",
  });
}

export function saveRolePermissions(
  role: UserRole,
  permissions: Record<string, string[]>,
) {
  return apiRequest<RolePermissionSet>(`roles/${role}/permissions`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ permissions }),
  });
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

export async function getBusinessResource<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  const suffix = query.size ? `?${query.toString()}` : "";
  return apiRequest<PaginatedResponse<T> | { items: T[];[key: string]: unknown }>(`${path}${suffix}`);
}

export function createBusinessResource<T>(path: string, body: Record<string, unknown>) {
  return apiRequest<{ item: T }>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function updateBusinessResource<T>(path: string, id: string, body: Record<string, unknown>) {
  return apiRequest<{ item: T }>(`${path}/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function deleteBusinessResource(path: string, id: string) {
  return apiRequest<void>(`${path}/${id}`, { method: "DELETE" });
}

export interface DashboardAlert {
  type: "credit_exceeded" | "credit_approaching" | "overdue";
  customerId: string;
  customerName: string;
  message: string;
}

export type DashboardPeriod = "today" | "last30" | "month" | "year" | "all" | "custom";

export interface DashboardSummary {
  period: DashboardPeriod;
  todayWashEntries: number;
  todayVehicles: number;
  washTypeSummary: Record<string, number>;
  statuses: { booked: number; washing: number; completed: number; delivered: number; cancelled: number };
  todayCollections: number;
  collectionByMethod: Record<string, number>;
  totalCustomerOutstanding: number;
  cashBalance: number;
  cashBalanceBreakdown?: {
    openingBalance: number;
    receipts: number;
    bankToCash: number;
    cashOutflows: number;
    cashToBank: number;
  };
  bankBalances: { id: string; name: string; bankName: string; balance: number }[];
  monthlyExpenses: number;
  monthlyCollections: number;
  periodCreditAmount?: number;
  periodCreditCount?: number;
  periodCreditVehicles?: number;
  periodExpenses: number;
  /** Washer leaderboard for the selected period, best first. */
  topWashers?: {
    employeeId: string;
    name: string;
    status: "active" | "inactive";
    washes: number;
    revenue: number;
  }[];
  /** Non-cancelled washes in the period with nobody assigned. */
  unassignedWashes?: number;
  expenseByCategory: { category: string; total: number }[];
  trend: { label: string; collections: number; expenses: number }[];
  alerts?: DashboardAlert[];
}

export function getDashboardSummary(
  period: DashboardPeriod = "today",
  range?: { from: string; to: string },
) {
  const query =
    period === "custom" && range
      ? `dashboard?period=custom&from=${range.from}&to=${range.to}`
      : `dashboard?period=${period}`;
  return apiRequest<DashboardSummary>(query, { cache: "no-store" }).then((summary) => {
    if (
      summary.period !== period ||
      !Number.isFinite(summary.periodExpenses) ||
      !Number.isFinite(summary.periodCreditAmount) ||
      !Array.isArray(summary.trend)
    ) {
      throw new Error(
        "Dashboard API is outdated. Restart or redeploy the backend to enable period filters.",
      );
    }

    return summary;
  });
}

export interface MonthlyTargetMetric {
  revenue: number;
  washes: number;
  collection: number;
}

export interface MonthlyTargetResponse {
  month: string;
  hasTarget: boolean;
  targets: MonthlyTargetMetric;
  note: string;
  achieved: MonthlyTargetMetric;
  /** null when no target is set for that metric, so "0%" is never implied. */
  percent: { revenue: number | null; washes: number | null; collection: number | null };
  expenses: number;
  netProfit: number;
}

/** @param month "YYYY-MM"; omit for the current month. */
export function getMonthlyTarget(month?: string) {
  const query = month ? `targets/monthly?month=${month}` : "targets/monthly";
  return apiRequest<MonthlyTargetResponse>(query, { cache: "no-store" });
}

export function saveMonthlyTarget(payload: {
  month: string;
  revenueTarget: number;
  washesTarget: number;
  collectionTarget: number;
  note?: string;
}) {
  return apiRequest<{ item: Record<string, unknown> }>("targets/monthly", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deleteMonthlyTarget(month: string) {
  return apiRequest<void>(`targets/monthly/${month}`, { method: "DELETE" });
}

/** One number a receipt was sent to, and whether the gateway accepted it. */
export interface WhatsAppRecipient {
  target: "company" | "driver" | "customer" | "extra";
  label: string;
  to: string;
  sent: boolean;
  error?: string;
  messageId?: string;
  remainingCredits?: number | null;
}

export interface WhatsAppShareResult {
  sent: number;
  attempted: number;
  deliveryMode: "link" | "inline";
  recipients: WhatsAppRecipient[];
  error?: string;
}

/**
 * Sends an already-rendered receipt PDF over WhatsApp. The gateway key stays
 * on the server, so the browser hands the API the PDF and the list of people
 * to reach rather than calling the gateway itself.
 */
export function shareReceiptOnWhatsApp(
  washEntryId: string,
  payload: {
    pdfBase64: string;
    filename: string;
    receiptFormat: "thermal" | "a4" | "certificate";
    caption?: string;
    targets: ("company" | "driver" | "customer")[];
  },
) {
  return apiRequest<WhatsAppShareResult>(
    `wash-entries/${encodeURIComponent(washEntryId)}/whatsapp`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
}

export interface WhatsAppStatus {
  enabled: boolean;
  /** A gateway key is saved; the sending device resolves on its own. */
  configured: boolean;
  companyNumber: string;
}

/**
 * The non-secret half of the WhatsApp config, readable by anyone who may
 * print a receipt - enough for the slip chooser to show what it would reach.
 */
export function getWhatsAppStatus() {
  return apiRequest<{ status: WhatsAppStatus }>("whatsapp/status");
}

export type AdjustmentCategory = "customer" | "employee" | "cash_bank" | "general";

export interface AdjustmentAccountRef {
  _id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "expense";
  active?: boolean;
}

export interface AdjustmentRecord {
  _id: string;
  adjustmentNumber: string;
  category: AdjustmentCategory;
  direction:
    | "credit"
    | "debit"
    | "addition"
    | "deduction"
    | "increase"
    | "decrease"
    | "debit_credit";
  amount: number;
  adjustmentDate: string;
  settlementMode: "account" | "cash" | "upi" | "bank";
  reason: string;
  customerId?: { _id: string; name: string; mobileNumber?: string } | null;
  allocations?: { washEntryId?: { _id?: string; entryNumber?: string } | string; amount: number }[];
  unallocatedAmount?: number;
  employeeId?: { _id: string; name: string; mobileNumber?: string; monthlySalary?: number } | null;
  month?: string;
  bankAccountId?: { _id: string; bankName: string; accountName: string } | null;
  counterAccountId?: AdjustmentAccountRef | null;
  debitAccountId?: AdjustmentAccountRef | null;
  creditAccountId?: AdjustmentAccountRef | null;
  journalId?: { _id: string; voucherNumber: string; voucherType: string; date: string } | null;
  status: "active" | "cancelled";
  cancelReason?: string;
  cancelledAt?: string;
  createdBy?: { displayName?: string } | null;
  cancelledBy?: { displayName?: string } | null;
  createdAt?: string;
}

export interface AdjustmentSummary {
  totalActiveCount: number;
  totalCancelledCount: number;
  customerCreditTotal: number;
  customerDebitTotal: number;
  employeeAdditionTotal: number;
  employeeDeductionTotal: number;
  cashBankIncreaseTotal: number;
  cashBankDecreaseTotal: number;
  generalTotal: number;
}

export interface AdjustmentListResponse {
  items: AdjustmentRecord[];
  summary: AdjustmentSummary;
}

export function getAdjustments(params: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== "all") {
      query.set(key, value);
    }
  });
  const suffix = query.size ? `?${query.toString()}` : "";
  return apiRequest<AdjustmentListResponse>(`adjustments${suffix}`);
}

export function getAdjustmentAccounts() {
  return apiRequest<{ items: AdjustmentAccountRef[] }>("adjustments/accounts?active=true");
}

export function createAdjustment(payload: Record<string, unknown>) {
  return apiRequest<{ item: AdjustmentRecord }>("adjustments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function cancelAdjustment(id: string, reason?: string) {
  return apiRequest<{ item: AdjustmentRecord }>(`adjustments/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(reason ? { reason } : {}),
  });
}
