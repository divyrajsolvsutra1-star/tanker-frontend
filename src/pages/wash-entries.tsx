import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/router";
import Button from "@/components/common/Button";
import DataTable from "@/components/common/DataTable";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpDrawer from "@/components/common/ErpDrawer";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import ErpSelect from "@/components/common/ErpSelect";
import ErpRowActions, { type RowActionItem } from "@/components/common/ErpRowActions";
import ErpTabs from "@/components/common/ErpTabs";
import { PlusIcon, PrintIcon } from "@/components/common/Icons";
import {
  ApiError,
  apiRequest,
  deleteBusinessResource,
  getBusinessResource,
  getWhatsAppStatus,
  shareReceiptOnWhatsApp,
  updateBusinessResource,
  type WhatsAppStatus,
} from "@/lib/api";
import {
  CERTIFICATE_STAGES,
  buildReceiptPdf,
  downloadReceiptPdf,
  openSlipWindow,
  printReceiptWindow,
  receiptCaption,
  type CertificateChecklistAnswer,
  type ReceiptData,
  type ReceiptFormat,
} from "@/lib/receipt-slip";
import {
  QuickCustomerModal,
  QuickVehicleModal,
  QuickWashTypeModal,
  QuickEmployeeModal,
  QuickBankAccountModal,
} from "@/components/quick-masters";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { useAuth } from "@/lib/auth-context";
import { markDataChangeHandled, useAutoRefresh } from "@/lib/use-auto-refresh";
import { toast } from "react-toastify";

type Item = Record<string, unknown>;
type WashStatus = "all" | "booked" | "washing" | "completed" | "delivered" | "finished" | "cancelled";
type BillingModeFilter = "all" | "gst" | "non_gst";
type CertificateVerificationRecord = {
  answers?: unknown[];
  verifiedAt?: string | Date;
  verifiedBy?: { displayName?: string } | string;
};
const GST_RATE = 18;
const CERTIFICATE_VERIFIER_ROLES = new Set([
  "owner_admin",
  "admin",
  "manager",
  "washer",
  "washer_employee",
]);

const PAYMENT_FILTER_OPTIONS = [
  { value: "all", label: "All payment methods" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI / Online" },
  { value: "bank", label: "Bank Card / Transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "credit", label: "Credit / Ledger" },
];

const BILLING_MODE_FILTER_OPTIONS = [
  { value: "all", label: "All bill types" },
  { value: "gst", label: "GST bills" },
  { value: "non_gst", label: "Non-GST bills" },
];

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI / Online",
  bank: "Bank Card / Transfer",
  cheque: "Cheque",
};

function paymentMethodLabel(value: unknown): string {
  const method = String(value ?? "").toLowerCase();
  return PAYMENT_METHOD_LABELS[method] ?? (method || "—");
}

function certificateVerificationOf(row: Item): CertificateVerificationRecord | undefined {
  const verification = row.certificateVerification;
  return verification && typeof verification === "object"
    ? verification as CertificateVerificationRecord
    : undefined;
}

function certificateAnswersOf(row: Item): CertificateChecklistAnswer[] {
  const answers = certificateVerificationOf(row)?.answers ?? [];
  return CERTIFICATE_STAGES.map((_, index) => {
    const answer = answers[index];
    return answer === "yes" || answer === "no" || answer === "na" ? answer : "";
  });
}

function isCertificateVerified(row: Item): boolean {
  return Boolean(certificateVerificationOf(row)?.verifiedAt) &&
    ["completed", "delivered"].includes(String(row.status || "").toLowerCase());
}

function canVerifyCertificateForStatus(row: Item): boolean {
  return ["completed", "delivered"].includes(String(row.status || "").toLowerCase());
}

function cleaningTimesOf(row: Item): { start: string; end: string } {
  const history = Array.isArray(row.statusHistory)
    ? (row.statusHistory as { status?: string; changedAt?: string | Date }[])
      .map((item) => ({ ...item, time: new Date(String(item.changedAt || "")).getTime() }))
      .filter((item) => Number.isFinite(item.time))
      .sort((a, b) => a.time - b.time)
    : [];
  let startIndex = -1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index].status === "washing") {
      startIndex = index;
      break;
    }
  }
  if (startIndex < 0) return { start: "", end: "" };

  const timeLabel = (timestamp: number) =>
    new Date(timestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const finish = history.slice(startIndex + 1).find((item) =>
    item.status === "completed" || item.status === "delivered",
  );
  return {
    start: timeLabel(history[startIndex].time),
    end: finish ? timeLabel(finish.time) : "",
  };
}

/** Id of the bay an entry runs in; entries with no area share one queue. */
function washAreaKeyOf(entry: Item): string {
  const area = entry.washAreaId as { _id?: string } | string | undefined;
  if (!area) return "unassigned";
  return typeof area === "object" ? String(area._id) : String(area);
}

/** Readable bay name for an entry, with the bay code when one is set. */
function washAreaNameOf(entry: Item): string {
  const area = entry.washAreaId as { name?: string; code?: string } | string | undefined;
  if (!area || typeof area !== "object" || !area.name) return "Common queue";
  return area.code ? `${area.name} (${area.code})` : area.name;
}

/** Minutes one wash of this type takes, defaulting to the backend default. */
function durationOf(entry: Item): number {
  const washType = entry.washTypeId as { durationMinutes?: number } | undefined;
  const minutes = Number(washType?.durationMinutes);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 30;
}

/** The note recorded on the status-history row that set "cancelled". */
function cancellationReason(entry: Item): string {
  const history = Array.isArray(entry.statusHistory)
    ? (entry.statusHistory as { status?: string; note?: string }[])
    : [];
  return [...history].reverse().find((h) => h.status === "cancelled")?.note?.trim() || "";
}

export default function WashEntriesPage() {
  const { can, canSeePrices, user } = useAuth();
  const canCreateEntry = can("washEntries", "create");
  const canEditEntry = can("washEntries", "update");
  const canDeleteEntry = can("washEntries", "delete");
  const canUpdateStatus = can("washStatuses", "update");
  const canPrintReceipt = can("receipts", "view");
  const canVerifyCertificate =
    Boolean(user?.role && CERTIFICATE_VERIFIER_ROLES.has(user.role)) &&
    can("washStatuses", "update");

  const [items, setItems] = useState<Item[]>([]);
  const [customers, setCustomers] = useState<Item[]>([]);
  const [vehicles, setVehicles] = useState<Item[]>([]);
  const [washTypes, setWashTypes] = useState<Item[]>([]);
  const [employees, setEmployees] = useState<Item[]>([]);
  const [bankAccounts, setBankAccounts] = useState<Item[]>([]);
  const [washAreas, setWashAreas] = useState<Item[]>([]);
  const [activeTab, setActiveTab] = useState<WashStatus>("all");
  const [washTypeFilter, setWashTypeFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [billingModeFilter, setBillingModeFilter] = useState<BillingModeFilter>("all");
  const [draftWashStatusFilter, setDraftWashStatusFilter] = useState<WashStatus>("all");
  const [draftWashTypeFilter, setDraftWashTypeFilter] = useState("all");
  const [draftPaymentFilter, setDraftPaymentFilter] = useState("all");
  const [draftBillingModeFilter, setDraftBillingModeFilter] = useState<BillingModeFilter>("all");
  const [search, setSearch] = useState("");
  const [tableDateRange, setTableDateRange] = useState({ from: "", to: "" });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  // Set when the drawer is editing an existing entry rather than creating one.
  const [editingEntry, setEditingEntry] = useState<Item | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const updatingStatusIdsRef = useRef<Set<string>>(new Set());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  // The slip chooser, opened by both the thermal icon and the A4 row action.
  // Holds the entry it was opened for and which layout that action asks for.
  const [shareTarget, setShareTarget] = useState<{ row: Item; format: ReceiptFormat } | null>(null);
  const [shareActions, setShareActions] = useState({ print: true, download: false, whatsapp: false });
  const [shareNumbers, setShareNumbers] = useState({ driver: true, customer: true });
  const [isSharing, setIsSharing] = useState(false);
  const [certificateVerificationTarget, setCertificateVerificationTarget] = useState<Item | null>(null);
  const [certificateAnswers, setCertificateAnswers] = useState<CertificateChecklistAnswer[]>([]);
  const [isSavingCertificateVerification, setIsSavingCertificateVerification] = useState(false);
  // Null until it loads, and whenever the request is refused; the chooser
  // then simply offers WhatsApp without previewing what it would reach.
  const [whatsapp, setWhatsapp] = useState<WhatsAppStatus | null>(null);
  const shareCustomer = shareTarget?.row.customerId as
    | { name?: string; customerType?: string; mobileNumber?: string }
    | undefined;
  const shareCustomerMobile = String(shareCustomer?.mobileNumber || "").trim();
  const certificateChecklistComplete =
    certificateAnswers.length === CERTIFICATE_STAGES.length &&
    certificateAnswers.every((answer) => answer !== "");

  // Quick Master Modals State
  const router = useRouter();
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [showWashTypeModal, setShowWashTypeModal] = useState(false);
  const [washTypeSearch, setWashTypeSearch] = useState("");
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankSearch, setBankSearch] = useState("");

  const [form, setForm] = useState<Record<string, string | number | boolean | undefined>>({
    paymentType: "immediate",
    paymentMethod: "cash",
    status: "booked",
    gstRate: GST_RATE,
  });
  const [loading, setLoading] = useState(true);
  // Business profile printed on receipts, configured under Settings.
  const [business, setBusiness] = useState<{
    businessName?: string;
    address?: string;
    phone?: string;
    gstNumber?: string;
    panNumber?: string;
    email?: string;
  }>({});
  // Live credit position for the customer chosen in the form.
  const [creditStatus, setCreditStatus] = useState<{
    customerId: string;
    creditAllowed?: boolean;
    creditLimit: number;
    creditPeriod?: number;
    effectiveCreditDays?: number;
    paymentTerms?: string;
    outstanding: number;
    creditUsed: number;
    remaining: number | null;
    overdueCount?: number;
    overdueAmount?: number;
  } | null>(null);
  const [creditStatusError, setCreditStatusError] = useState<{
    customerId: string;
    message: string;
  } | null>(null);
  const [creditStatusRefreshKey, setCreditStatusRefreshKey] = useState(0);
  const [creditLimitEditCustomerId, setCreditLimitEditCustomerId] = useState<string | null>(null);
  const [creditLimitDraft, setCreditLimitDraft] = useState("");
  const [isSavingCreditLimit, setIsSavingCreditLimit] = useState(false);
  const canUpdateCustomer = can("customers", "update");

  useEffect(() => {
    const id = form.customerId ? String(form.customerId) : "";
    if (!id) return;
    let active = true;
    apiRequest<{
      creditAllowed?: boolean;
      creditLimit: number;
      creditPeriod?: number;
      effectiveCreditDays?: number;
      paymentTerms?: string;
      outstanding: number;
      creditUsed: number;
      remaining: number | null;
      overdueCount?: number;
      overdueAmount?: number;
    }>(
      `customers/${id}/credit-status`,
    )
      .then((d) => {
        if (active) setCreditStatus({ ...d, customerId: id });
      })
      .catch((error: unknown) => {
        if (active) {
          setCreditStatusError({
            customerId: id,
            message: error instanceof ApiError ? error.message : "Could not load customer credit position.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [form.customerId, creditStatusRefreshKey]);

  // Keyboard shortcut listener for Wash Entries page
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (canCreateEntry && e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        openCreateDrawer();
      }
      if (isDrawerOpen && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        const formEl = document.querySelector(".erp-drawer-form") as HTMLFormElement | null;
        formEl?.requestSubmit();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDrawerOpen, canCreateEntry]);

  useEffect(() => {
    if (router.query.action === "new" && canCreateEntry) {
      openCreateDrawer();
    }
  }, [router.query.action, canCreateEntry]);

  const load = useCallback(async () => {
    if (!router.isReady) return;
    setLoading(true);
    try {
      const query = new URLSearchParams({ limit: "100", page: "1" });
      const from = typeof router.query.from === "string" ? router.query.from : "";
      const to = typeof router.query.to === "string" ? router.query.to : "";
      if (from) query.set("from", from);
      if (to) query.set("to", to);

      const firstPage = await apiRequest<{
        items: Item[];
        pagination?: { pages?: number };
      }>(`wash-entries?${query.toString()}`);
      const allItems = firstPage.items || [];
      const pages = Math.max(1, Number(firstPage.pagination?.pages) || 1);
      for (let page = 2; page <= pages; page += 1) {
        query.set("page", String(page));
        const nextPage = await apiRequest<{ items: Item[] }>(`wash-entries?${query.toString()}`);
        allItems.push(...(nextPage.items || []));
      }
      setItems(allItems);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load wash entries.");
    } finally {
      setLoading(false);
    }
  }, [router.isReady, router.query.from, router.query.to]);

  useEffect(() => {
    if (!router.isReady) return;
    void Promise.resolve().then(() => {
      const status = typeof router.query.status === "string" ? router.query.status : "";
      const initialTab: WashStatus = status === "finished" ? "finished" : "all";
      setActiveTab(initialTab);
      setDraftWashStatusFilter(initialTab);

      const requestedPaymentType = typeof router.query.paymentType === "string" ? router.query.paymentType : "";
      const validPayment = PAYMENT_FILTER_OPTIONS.some((o) => o.value === requestedPaymentType)
        ? requestedPaymentType
        : "all";
      setPaymentFilter(validPayment);
      setDraftPaymentFilter(validPayment);
    });
  }, [router.isReady, router.query.status, router.query.paymentType]);

  // The queue changes constantly, so keep this list in sync with the server.
  useAutoRefresh(load, { intervalMs: 45_000 });

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    getBusinessResource<Item>("customers", { limit: 100 })
      .then((res) => setCustomers("items" in res ? res.items : []))
      .catch(() => { });
    getBusinessResource<Item>("vehicles", { limit: 100 })
      .then((res) => setVehicles("items" in res ? res.items : []))
      .catch(() => { });
    getBusinessResource<Item>("wash-types", { limit: 100 })
      .then((res) => setWashTypes("items" in res ? res.items : []))
      .catch(() => { });
    getBusinessResource<Item>("wash-areas", { limit: 100 })
      .then((res) => setWashAreas("items" in res ? res.items : []))
      .catch(() => { });
    getBusinessResource<Item>("employees", { limit: 100 })
      .then((res) => setEmployees("items" in res ? res.items : []))
      .catch(() => { });
    getBusinessResource<Item>("bank-accounts", { limit: 100 })
      .then((res) => setBankAccounts("items" in res ? res.items : []))
      .catch(() => { });
    apiRequest<{ items: { key: string; value: Record<string, string> }[] }>("settings")
      .then((res) => {
        const profile = res.items?.find((s) => s.key === "business")?.value;
        if (profile) setBusiness(profile);
      })
      .catch(() => { });
    getWhatsAppStatus()
      .then((res) => setWhatsapp(res.status))
      .catch(() => { });
  }, []);

  /**
   * The rate the business has configured for this customer + wash type, or
   * undefined when neither a company rate nor a base rate exists.
   */
  function configuredRateFor(customerId: string, washTypeId: string): number | undefined {
    const wt = washTypes.find((w) => String(w._id) === washTypeId);
    if (!wt) return undefined;
    const rates = Array.isArray(wt.rates) ? (wt.rates as { customerId?: string; amount?: number }[]) : [];
    const companyRate = rates.find((r) => String(r.customerId) === customerId)?.amount;
    if (companyRate !== undefined) return companyRate;
    const base = Number(wt.baseRate ?? 0);
    return base > 0 ? base : undefined;
  }

  // Auto-fetch rate helper when customer or wash type changes
  function updateRate(customerId: string, washTypeId: string) {
    if (!washTypeId) return;
    // No invented fallback: if nothing is configured the field stays at 0 so
    // the gap is visible to the operator, who can type the price in.
    const rate = configuredRateFor(customerId, washTypeId);
    setForm((prev) => ({ ...prev, savedRate: rate ?? 0, rateModified: false }));
  }

  /**
   * True only when a configured rate exists and the typed value deviates from
   * it. Typing a price where none is configured is not an override.
   */
  const isRateOverride = useMemo(() => {
    const configured = configuredRateFor(String(form.customerId || ""), String(form.washTypeId || ""));
    if (configured === undefined) return false;
    return Math.abs(Number(form.savedRate || 0) - configured) > 0.001;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.customerId, form.washTypeId, form.savedRate, washTypes]);
  const selectedCreditCustomerId = String(form.customerId || "");
  const selectedCreditStatus =
    creditStatus?.customerId === selectedCreditCustomerId ? creditStatus : null;
  const selectedCreditStatusError =
    creditStatusError?.customerId === selectedCreditCustomerId ? creditStatusError.message : null;
  const isCreditStatusLoading =
    Boolean(selectedCreditCustomerId) && !selectedCreditStatus && !selectedCreditStatusError;
  const selectedCustomer = customers.find(
    (customer) => String(customer._id) === selectedCreditCustomerId,
  );
  const selectedBillMode = String(form.billingMode || "non_gst");
  const billingPreview = useMemo(() => {
    const taxableAmount = Math.max(0, Number(form.savedRate) || 0);
    const gstRateInput = String(form.gstRate ?? GST_RATE).trim();
    const gstRate = Number(gstRateInput);
    const isGstRateValid =
      gstRateInput !== "" && Number.isFinite(gstRate) && gstRate >= 0 && gstRate <= 100;
    if (selectedBillMode !== "gst") {
      return {
        taxableAmount,
        gstRate,
        isGstRateValid: true,
        gstAmount: 0,
        totalAmount: taxableAmount,
        taxLabel: "",
      };
    }

    const gstAmount = isGstRateValid
      ? Math.round((taxableAmount * gstRate / 100 + Number.EPSILON) * 100) / 100
      : 0;
    const customerGst = String(selectedCustomer?.gstNumber || "");
    const sellerGst = String(business.gstNumber || "");
    const hasBothGstins = customerGst.length >= 2 && sellerGst.length >= 2;
    const taxLabel = !isGstRateValid
      ? "GST rate required"
      : !hasBothGstins
        ? "GSTIN setup required"
        : customerGst.slice(0, 2) === sellerGst.slice(0, 2)
          ? `CGST + SGST (${gstRate / 2}% each)`
          : `IGST (${gstRate}%)`;
    return {
      taxableAmount,
      gstRate,
      isGstRateValid,
      gstAmount,
      totalAmount: Math.round((taxableAmount + gstAmount + Number.EPSILON) * 100) / 100,
      taxLabel,
    };
  }, [business.gstNumber, form.gstRate, form.savedRate, selectedCustomer, selectedBillMode]);
  const projectedCreditOutstanding =
    (selectedCreditStatus?.outstanding ?? 0) + billingPreview.totalAmount;
  const projectedCreditUsed =
    (selectedCreditStatus?.creditUsed ?? 0) + billingPreview.totalAmount;
  const isImmediatePaymentTerms = Boolean(
    selectedCreditStatus &&
    (selectedCreditStatus.creditAllowed === false || selectedCreditStatus.paymentTerms === "immediate"),
  );
  const exceedsCreditLimit = Boolean(
    selectedCreditStatus &&
    (isImmediatePaymentTerms ||
      selectedCreditStatus.creditLimit <= 0 ||
      projectedCreditUsed > selectedCreditStatus.creditLimit),
  );
  const projectedCreditRemaining = selectedCreditStatus && !isImmediatePaymentTerms && selectedCreditStatus.creditLimit > 0
    ? Math.max(0, selectedCreditStatus.creditLimit - projectedCreditUsed)
    : null;
  const projectedCreditOverage = selectedCreditStatus
    ? Math.max(0, projectedCreditUsed - selectedCreditStatus.creditLimit)
    : 0;
  const creditSubmissionBlocked = Boolean(
    !editingEntry &&
    form.paymentType === "credit" &&
    (isCreditStatusLoading || selectedCreditStatusError || !selectedCreditStatus || isImmediatePaymentTerms || exceedsCreditLimit),
  );
  async function saveCreditLimit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCreditCustomerId || creditLimitEditCustomerId !== selectedCreditCustomerId) return;
    const limit = Number(creditLimitDraft);
    if (!Number.isFinite(limit) || limit <= 0) {
      toast.error("Enter a credit limit greater than ₹0 to enable credit.");
      return;
    }

    setIsSavingCreditLimit(true);
    try {
      await updateBusinessResource<Item>("customers", selectedCreditCustomerId, {
        creditLimit: limit,
      });
      setCreditStatus((current) =>
        current?.customerId === selectedCreditCustomerId
          ? {
            ...current,
            creditLimit: limit,
            remaining: Math.max(0, limit - current.creditUsed),
          }
          : current,
      );
      setCreditLimitEditCustomerId(null);
      setCreditLimitDraft("");
      setCreditStatusRefreshKey((key) => key + 1);
      toast.success("Customer credit limit saved.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not save the customer credit limit.");
    } finally {
      setIsSavingCreditLimit(false);
    }
  }

  function handleCustomerCreated(newCust: Item) {
    const cid = String(newCust._id || newCust.id || "");
    if (!cid) return;
    setCustomers((prev) => [newCust, ...prev.filter((c) => String(c._id || c.id) !== cid)]);
    setForm((prev) => ({
      ...prev,
      customerId: cid,
      billingMode: "non_gst",
    }));
    if (form.washTypeId) {
      updateRate(cid, String(form.washTypeId));
    }
  }

  function handleVehicleCreated(newVeh: Item) {
    const vid = String(newVeh._id || newVeh.id || "");
    if (!vid) return;
    setVehicles((prev) => [newVeh, ...prev.filter((v) => String(v._id || v.id) !== vid)]);
    const custId =
      newVeh.customerId && typeof newVeh.customerId === "object"
        ? String((newVeh.customerId as { _id: string })._id)
        : String(newVeh.customerId || "");
    setForm((prev) => ({
      ...prev,
      vehicleId: vid,
      customerId: prev.customerId || custId,
      billingMode: prev.customerId ? prev.billingMode : "non_gst",
      driverName: prev.driverName || String(newVeh.driverName || ""),
      driverMobileNumber: prev.driverMobileNumber || String(newVeh.driverMobileNumber || ""),
    }));
  }

  function handleWashTypeCreated(newWt: Item) {
    const wid = String(newWt._id || newWt.id || "");
    if (!wid) return;
    setWashTypes((prev) => [newWt, ...prev.filter((w) => String(w._id || w.id) !== wid)]);
    const baseRate = Number(newWt.baseRate ?? 0);
    setForm((prev) => ({ ...prev, washTypeId: wid, savedRate: baseRate, rateModified: false }));
  }

  function handleEmployeeCreated(newEmp: Item) {
    const eid = String(newEmp._id || newEmp.id || "");
    if (!eid) return;
    setEmployees((prev) => [newEmp, ...prev.filter((e) => String(e._id || e.id) !== eid)]);
    setForm((prev) => ({ ...prev, employeeId: eid }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.employeeId;
      return next;
    });
  }

  function handleBankAccountCreated(newBank: Item) {
    const bid = String(newBank._id || newBank.id || "");
    if (!bid) return;
    setBankAccounts((prev) => [newBank, ...prev.filter((b) => String(b._id || b.id) !== bid)]);
    setForm((prev) => ({ ...prev, bankAccountId: bid }));
    if (fieldErrors.bankAccountId) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.bankAccountId;
        return next;
      });
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const errors: Record<string, string> = {};
    if (!form.customerId) {
      errors.customerId = "Customer is required. Please select a customer.";
    }
    if (!form.vehicleId) {
      errors.vehicleId = "Vehicle is required. Please select a tanker vehicle.";
    }
    if (!form.washTypeId) {
      errors.washTypeId = "Wash service type is required. Please choose a service.";
    }
    if (!form.employeeId) {
      errors.employeeId = "Assign at least one washer before registering this wash entry.";
    }
    if (form.savedRate === undefined || form.savedRate === null || form.savedRate === "" || Number(form.savedRate) < 0) {
      errors.savedRate = "Wash charge rate is required (minimum ₹ 0).";
    }
    if (selectedBillMode === "gst") {
      const gstRateInput = String(form.gstRate ?? "").trim();
      const gstRate = Number(gstRateInput);
      if (
        gstRateInput === "" ||
        !Number.isFinite(gstRate) ||
        gstRate < 0 ||
        gstRate > 100
      ) {
        errors.gstRate = "Enter a GST rate between 0 and 100.";
      }
    }
    if (!form.paymentType) {
      errors.paymentType = "Payment terms is required.";
    }
    if (!editingEntry && form.paymentType === "credit" && form.customerId) {
      if (!selectedCreditStatus) {
        errors.paymentType = selectedCreditStatusError
          ? `Could not check credit availability: ${selectedCreditStatusError}`
          : "Wait for the customer's credit position to load before using credit.";
      } else if (exceedsCreditLimit) {
        errors.paymentType =
          selectedCreditStatus.creditLimit <= 0
            ? "Set a positive credit limit for this customer before using credit, or choose Immediate payment."
            : "Credit limit would be exceeded. Use immediate payment or increase the customer's credit limit.";
      }
    }
    if (form.paymentType === "immediate" && !form.paymentMethod) {
      errors.paymentMethod = "Payment method is required for immediate counter payment.";
    }
    if (
      form.paymentType === "immediate" &&
      ["bank", "upi", "cheque"].includes(String(form.paymentMethod)) &&
      !form.bankAccountId
    ) {
      errors.bankAccountId = "Deposit bank account is required for bank, UPI, or cheque payments.";
    }
    const driverMobile = String(form.driverMobileNumber || "").trim();
    if (driverMobile && !/^[6-9]\d{9}$/.test(driverMobile)) {
      errors.driverMobileNumber = "Enter a valid 10-digit mobile number (starting 6-9).";
    }
    // The server records rate overrides and rejects them without a reason.
    if (isRateOverride && !String(form.rateModificationReason || "").trim()) {
      errors.rateModificationReason = "A reason is required when you change the fetched rate.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error("Please fill in all required fields marked with * before registering wash entry.");
      return;
    }

    setFieldErrors({});
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const employeeIds = form.employeeId ? [String(form.employeeId)] : [];

      if (editingEntry) {
        // Only operational fields are editable; the server rejects charge,
        // bill-type, payment and customer changes once the entry is posted.
        await apiRequest(`wash-entries/${String(editingEntry._id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            vehicleId: form.vehicleId,
            employeeIds,
            driverName: form.driverName,
            driverMobileNumber: form.driverMobileNumber,
          }),
        });
        toast.success(`Wash entry #${String(editingEntry.entryNumber)} updated.`);
      } else {
        const r = await apiRequest<{ item: Item }>("wash-entries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...form,
            washAreaId: effectiveWashAreaId || undefined,
            employeeIds,
            rateModified: isRateOverride,
          }),
        });
        toast.success(`Wash entry #${String(r.item.entryNumber)} registered successfully.`);
      }
      closeDrawer();
      setForm({ paymentType: "immediate", paymentMethod: "cash", status: "booked", gstRate: GST_RATE });
      await load();
    } catch (e) {
      toast.error(
        e instanceof ApiError
          ? e.message
          : editingEntry
            ? "Could not update wash entry."
            : "Could not create wash entry.",
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      markDataChangeHandled();
    }
  }

  function refId(value: unknown): string {
    if (value && typeof value === "object") return String((value as { _id?: string })._id ?? "");
    return String(value ?? "");
  }

  function openCreateDrawer() {
    setEditingEntry(null);
    setForm({ paymentType: "immediate", paymentMethod: "cash", status: "booked", gstRate: GST_RATE });
    setFieldErrors({});
    setIsDrawerOpen(true);
  }

  function openEditDrawer(row: Item) {
    setEditingEntry(row);
    const employeeIds = Array.isArray(row.employeeIds) ? row.employeeIds : [];
    setForm({
      customerId: refId(row.customerId),
      vehicleId: refId(row.vehicleId),
      washTypeId: refId(row.washTypeId),
      savedRate: Number(row.savedRate || 0),
      gstRate: Number(row.gstRate ?? GST_RATE),
      billingMode: String(row.billingMode || "non_gst"),
      paymentType: String(row.paymentType || "immediate"),
      paymentMethod: String(row.paymentMethod || "cash"),
      employeeId: employeeIds.length ? refId(employeeIds[0]) : "",
      bankAccountId: refId(row.bankAccountId),
      driverName: String(row.driverName || ""),
      driverMobileNumber: String(row.driverMobileNumber || ""),
    });
    setFieldErrors({});
    setIsDrawerOpen(true);
  }

  function closeDrawer() {
    setIsDrawerOpen(false);
    setEditingEntry(null);
    setFieldErrors({});
  }

  async function updateStatus(id: string, newStatus: string, note?: string) {
    if (updatingStatusIdsRef.current.has(id)) return null;
    updatingStatusIdsRef.current.add(id);
    try {
      const res = await apiRequest<{ item: Item }>(`wash-entries/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus, note }),
      });
      toast.success(`Entry status updated to ${newStatus}.`);
      markDataChangeHandled();
      await load();
      return res.item;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not update status.");
      return null;
    } finally {
      updatingStatusIdsRef.current.delete(id);
    }
  }

  /**
   * Handing the vehicle over is the point the driver gets their slip, so the
   * thermal receipt is printed automatically on delivery. The row already in
   * the table carries the populated customer/vehicle/wash-type refs that the
   * PATCH response does not, so the slip is built from it.
   */
  async function deliverAndPrint(row: Item) {
    if (!isCertificateVerified(row)) {
      toast.error("Verify the cleaning certificate before delivering this vehicle.");
      if (canVerifyCertificate) {
        openCertificateVerificationDialog(row);
      }
      return;
    }
    // Opened first, while still inside the click, so it is not blocked.
    const slipWindow = openSlipWindow("thermal");
    const updated = await updateStatus(String(row._id), "delivered");
    if (!updated) {
      slipWindow?.close();
      return;
    }
    printReceipt({ ...row, status: "delivered" }, "thermal", slipWindow);
  }

  async function confirmCancel() {
    if (!pendingCancelId) return;
    if (!cancelReason.trim()) {
      toast.error("A cancellation reason is required.");
      return;
    }
    setIsCancelling(true);
    try {
      await updateStatus(pendingCancelId, "cancelled", cancelReason.trim());
      setPendingCancelId(null);
      setCancelReason("");
    } finally {
      setIsCancelling(false);
    }
  }

  async function deleteEntry() {
    if (!pendingDeleteId) return;
    setIsDeleting(true);
    try {
      await deleteBusinessResource("wash-entries", pendingDeleteId);
      setPendingDeleteId(null);
      toast.success("Wash entry deleted. Linked accounting amounts, allocations, and audit records were removed; shared receipts were adjusted.");
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not delete wash entry.");
    } finally {
      setIsDeleting(false);
    }
  }

  /**
   * Flattens an entry's populated refs, its live queue position and the
   * business profile into the one shape every rendering of the slip is built
   * from - the printed sheet, the downloaded PDF and the WhatsApp attachment.
   */
  function buildReceiptData(r: Item): ReceiptData {
    const customer =
      typeof r.customerId === "object" && r.customerId
        ? (r.customerId as { name: string }).name
        : String(r.customerId || "-");
    const vehicle =
      typeof r.vehicleId === "object" && r.vehicleId
        ? (r.vehicleId as { vehicleNumber: string }).vehicleNumber
        : String(r.vehicleId || "-");
    const vehicleMake =
      typeof r.vehicleId === "object" && r.vehicleId
        ? String((r.vehicleId as { make?: string }).make || "")
        : "";
    const vehicleOwner =
      typeof r.vehicleId === "object" && r.vehicleId
        ? (r.vehicleId as { customerId?: { name?: string } | string }).customerId
        : undefined;
    const vehicleCompany =
      vehicleOwner && typeof vehicleOwner === "object" ? String(vehicleOwner.name || "") : "";
    const washType =
      typeof r.washTypeId === "object" && r.washTypeId
        ? (r.washTypeId as { name: string }).name
        : "-";
    const cargoName =
      String(r.cargoName || "") ||
      (typeof r.cargoId === "object" && r.cargoId
        ? String((r.cargoId as { name?: string }).name || "")
        : "");
    // Which bay runs this wash and when its turn is estimated to start, so the
    // driver knows where to wait. Blank once the wash is done.
    const slipEta = queueEta.map[String(r._id)];
    const slipStatus = String(r.status || "");
    const isWaiting = slipStatus === "booked" || slipStatus === "washing";
    const turnText =
      isWaiting && slipEta
        ? slipStatus === "washing"
          ? `In the bay now (ready approx. ${hhmm(slipEta.ready)})`
          : `Approx. ${hhmm(slipEta.start)} (ready approx. ${hhmm(slipEta.ready)})`
        : "";
    const employees = Array.isArray(r.employeeIds)
      ? r.employeeIds
        .map((e) => (typeof e === "object" && e ? (e as { name: string }).name : String(e)))
        .join(", ")
      : "";
    const cleaningTimes = cleaningTimesOf(r);

    // Credit limit / remaining, from the snapshot taken when the entry was made.
    const snap = r.creditSnapshot as { limit?: number; remainingAfter?: number | null } | undefined;
    const showCredit = String(r.paymentType) === "credit" && snap && Number(snap.limit) > 0;

    return {
      entryNumber: String(r.entryNumber),
      entryDate: r.entryDate
        ? new Date(String(r.entryDate)).toLocaleString("en-IN")
        : new Date().toLocaleString("en-IN"),
      customer,
      vehicle,
      vehicleMake,
      vehicleCompany,
      driverName: String(r.driverName || ""),
      driverMobile: String(r.driverMobileNumber || ""),
      washType,
      cargoName,
      cleaningStartTime: cleaningTimes.start,
      cleaningEndTime: cleaningTimes.end,
      certificateAnswers: certificateAnswersOf(r),
      washArea: washAreaNameOf(r),
      areaToken: Number(r.areaTokenNumber) || 0,
      queuePosition: isWaiting && slipEta ? slipEta.position : 0,
      turnText,
      employees: employees || "-",
      amount: Number(r.savedRate || 0),
      totalAmount: Number(r.totalAmount ?? r.savedRate ?? 0),
      billingMode: r.billingMode === "gst" ? "gst" : "non_gst",
      gstRate: Number(r.gstRate || 0),
      cgstAmount: Number(r.cgstAmount || 0),
      sgstAmount: Number(r.sgstAmount || 0),
      igstAmount: Number(r.igstAmount || 0),
      gstAmount: Number(r.gstAmount || 0),
      paymentType: String(r.paymentType || ""),
      paymentMethod: String(r.paymentMethod || ""),
      status: slipStatus,
      credit: showCredit
        ? { limit: Number(snap!.limit), remaining: Number(snap!.remainingAfter ?? 0) }
        : undefined,
      business: {
        name: business.businessName || "",
        address: business.address || "",
        phone: business.phone || "",
        gstNumber: String(r.sellerGstNumber || business.gstNumber || ""),
        panNumber: business.panNumber || "",
        email: business.email || "",
      },
      customerGstNumber:
        String(
          r.customerGstNumber ||
          (typeof r.customerId === "object" && r.customerId
            ? (r.customerId as { gstNumber?: string }).gstNumber
            : "") ||
          "",
        ),
    };
  }

  /**
   * Browsers only allow window.open from inside a click. When the slip is
   * printed after an await (delivery), the caller opens the window first and
   * passes it in here - otherwise the popup is blocked and nothing prints.
   */
  function printReceipt(
    r: Item,
    format: ReceiptFormat = "thermal",
    targetWindow?: Window | null,
  ) {
    if (format === "certificate" && !isCertificateVerified(r)) {
      toast.error("Verify the cleaning certificate before printing or downloading it.");
      return;
    }
    if (!printReceiptWindow(buildReceiptData(r), format, targetWindow)) {
      toast.error("Allow pop-ups for this site to print the slip.");
    }
  }

  function openCertificateVerificationDialog(row: Item) {
    if (!canVerifyCertificate) {
      toast.error("Only Admin, Manager, or Washer accounts can verify cleaning certificates.");
      return;
    }
    if (!["washing", "completed", "delivered"].includes(String(row.status || "").toLowerCase())) {
      toast.error("Start the wash before completing its certificate checklist.");
      return;
    }
    setCertificateAnswers(certificateAnswersOf(row));
    setCertificateVerificationTarget(row);
  }

  async function saveCertificateVerification(verify: boolean) {
    if (!certificateVerificationTarget) return;
    if (!canVerifyCertificate) {
      toast.error("Only Admin, Manager, or Washer accounts can verify cleaning certificates.");
      return;
    }
    if (verify && !certificateChecklistComplete) {
      toast.error("Answer every checklist step before marking the certificate verified.");
      return;
    }
    if (verify && !canVerifyCertificateForStatus(certificateVerificationTarget)) {
      toast.error("Complete the wash before verifying its cleaning certificate.");
      return;
    }

    const entryId = String(certificateVerificationTarget._id || "");
    if (!entryId) {
      toast.error("Could not identify the wash entry for certificate verification.");
      return;
    }

    setIsSavingCertificateVerification(true);
    try {
      const result = await apiRequest<{ item: Item }>(
        `wash-entries/${encodeURIComponent(entryId)}/certificate-verification`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: certificateAnswers, verify }),
        },
      );
      const updatedRow = {
        ...certificateVerificationTarget,
        certificateVerification: result.item.certificateVerification,
      };
      setItems((previous) =>
        previous.map((item) =>
          String(item._id) === entryId ? updatedRow : item,
        ),
      );
      if (verify) {
        setCertificateVerificationTarget(null);
        toast.success("Certificate verified. Printing and download are now available.");
      } else {
        setCertificateVerificationTarget(updatedRow);
        toast.success("Certificate checklist progress saved.");
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Could not save certificate verification.",
      );
    } finally {
      setIsSavingCertificateVerification(false);
    }
  }

  /**
   * Opens the print / WhatsApp chooser for one entry in the given layout.
   * Nothing starts ticked: only what the operator picks happens, so choosing
   * "download" or "WhatsApp" never also spits out a printed slip.
   */
  function openShareDialog(row: Item, format: ReceiptFormat) {
    if (format === "certificate" && !isCertificateVerified(row)) {
      toast.error("Verify the cleaning certificate before printing or downloading it.");
      return;
    }
    setShareActions({ print: false, download: false, whatsapp: false });
    setShareNumbers({
      driver: Boolean(String(row.driverMobileNumber || "").trim()),
      customer: Boolean(
        String(
          (row.customerId as { mobileNumber?: string } | undefined)?.mobileNumber || "",
        ).trim(),
      ),
    });
    setShareTarget({ row, format });
  }

  /**
   * Runs whatever the chooser was left ticked: the print dialog, a PDF
   * download, and a WhatsApp send to selected recipients. All three are built
   * from one `ReceiptData`, so they are the same slip.
   */
  async function confirmShare() {
    if (!shareTarget) return;
    const { row, format } = shareTarget;
    if (format === "certificate" && !isCertificateVerified(row)) {
      toast.error("Verify the cleaning certificate before printing or downloading it.");
      setShareTarget(null);
      return;
    }
    if (shareActions.whatsapp && !canPrintReceipt) {
      toast.error("You do not have permission to share receipts on WhatsApp.");
      return;
    }
    const targets = (["driver", "customer"] as const).filter((t) => shareNumbers[t]);

    if (!shareActions.print && !shareActions.download && !shareActions.whatsapp) {
      toast.error("Choose at least one of print, download or WhatsApp.");
      return;
    }
    if (shareActions.whatsapp && targets.length === 0) {
      toast.error("Choose at least one WhatsApp recipient.");
      return;
    }

    const data = buildReceiptData(row);

    // Opened inside the click that confirmed the dialog, before any await, or
    // the browser treats the print window as an unsolicited pop-up.
    const slipWindow = shareActions.print ? openSlipWindow(format) : null;
    if (shareActions.print && !slipWindow) {
      toast.error("Allow pop-ups for this site to print the slip.");
      return;
    }
    if (slipWindow) printReceiptWindow(data, format, slipWindow);

    if (!shareActions.download && !shareActions.whatsapp) {
      setShareTarget(null);
      return;
    }

    setIsSharing(true);
    try {
      const pdf = await buildReceiptPdf(data, format);
      if (shareActions.download) downloadReceiptPdf(pdf);
      if (!shareActions.whatsapp) {
        setShareTarget(null);
        return;
      }

      // Each message is a round trip to the WhatsApp gateway and takes a few
      // seconds. The dialog closes as soon as the slip is on its way and the
      // outcome lands as a toast, so the desk is free for the next tanker
      // instead of waiting on a spinner.
      const pending = shareReceiptOnWhatsApp(String(row._id), {
        pdfBase64: pdf.base64,
        filename: pdf.filename,
        receiptFormat: format,
        caption: receiptCaption(data),
        targets: [...targets],
      });
      setShareTarget(null);
      toast.info(`Sending slip #${data.entryNumber} on WhatsApp...`);

      void pending
        .then((result) => {
          const delivered = result.recipients.filter((r) => r.sent);
          if (delivered.length) {
            toast.success(`Slip sent on WhatsApp to ${delivered.map((r) => r.to).join(", ")}.`);
          }
          // Reported one by one: reaching the driver but not the company is a
          // partial success the operator needs to see, not a silent half-send.
          result.recipients
            .filter((r) => !r.sent)
            .forEach((r) => toast.error(`${r.label}: ${r.error || "WhatsApp send failed."}`));
        })
        .catch((e) => {
          toast.error(e instanceof ApiError ? e.message : "Could not send this slip on WhatsApp.");
        });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not share this slip.");
    } finally {
      setIsSharing(false);
    }
  }

  const customerOptions = useMemo(
    () =>
      customers.map((c) => ({
        value: String(c._id),
        label: c.customerType
          ? `${String(c.name)} (${String(c.customerType)})`
          : String(c.name),
      })),
    [customers]
  );

  const activeVehicleWashes = useMemo(() => {
    const activeStatuses = new Set(["booked", "washing", "completed"]);
    return new Map(
      items
        .filter((entry) => activeStatuses.has(String(entry.status || "").toLowerCase()))
        .map((entry) => {
          const vehicle = entry.vehicleId as { _id?: string } | string | undefined;
          const vehicleId =
            vehicle && typeof vehicle === "object" ? String(vehicle._id || "") : String(vehicle || "");
          return [vehicleId, String(entry.status || "").toLowerCase()] as const;
        })
        .filter(([vehicleId]) => Boolean(vehicleId)),
    );
  }, [items]);

  const vehicleOptions = useMemo(() => {
    const list = form.customerId
      ? vehicles.filter((v) => {
        const cid = typeof v.customerId === "object" && v.customerId ? (v.customerId as { _id: string })._id : v.customerId;
        return String(cid) === String(form.customerId);
      })
      : vehicles;

    return list.map((v) => {
      const owner =
        typeof v.customerId === "object" && v.customerId
          ? String((v.customerId as { name?: string }).name || "")
          : "";
      // Plate first, then whose truck it is, then who usually drives it.
      const parts = [String(v.vehicleNumber)];
      if (owner) parts.push(owner);
      if (v.driverName) parts.push(`Driver: ${String(v.driverName)}`);
      const activeStatus = activeVehicleWashes.get(String(v._id));
      if (activeStatus) {
        parts.push(
          activeStatus === "completed" ? "Ready for delivery" : `${activeStatus} in wash`,
        );
      }
      return {
        value: String(v._id),
        label: parts.join(" · "),
        disabled: Boolean(activeStatus),
        note: activeStatus ? "Unavailable until delivered or cancelled" : undefined,
      };
    });
  }, [vehicles, form.customerId, activeVehicleWashes]);

  const washTypeOptions = useMemo(
    () =>
      washTypes.map((wt) => ({
        value: String(wt._id),
        label: `${String(wt.name)}`,
      })),
    [washTypes]
  );

  const washServiceFilterOptions = useMemo(
    () => [{ value: "all", label: "All wash services" }, ...washTypeOptions],
    [washTypeOptions],
  );

  const employeeOptions = useMemo(
    () =>
      employees
        .filter((employee) => employee.status === "active")
        .map((employee) => ({
          value: String(employee._id),
          label: String(employee.name),
        })),
    [employees]
  );

  const bankOptions = useMemo(
    () =>
      bankAccounts
        .filter((b) => b.active !== false)
        .map((b) => ({
          value: String(b._id),
          label: `${String(b.bankName)} - ${String(b.accountName)}${b.accountNumber ? ` (${String(b.accountNumber)})` : ""}`,
        })),
    [bankAccounts]
  );

  const paymentTypeOptions = [
    { value: "immediate", label: "Immediate Counter Payment" },
    { value: "credit", label: "Credit Line (Customer Ledger)" },
  ];

  const paymentMethodOptions = [
    { value: "cash", label: "Cash" },
    { value: "upi", label: "UPI / Online" },
    { value: "bank", label: "Bank Card / Transfer" },
    { value: "cheque", label: "Cheque" },
  ];

  const excludeCancelledFromCreditView = router.query.excludeCancelled === "1";

  const filteredItems = useMemo(() => {
    return items.filter((row) => {
      const st = String(row.status || "").toLowerCase();
      if (activeTab === "finished") {
        if (st !== "completed" && st !== "delivered") return false;
      } else if (activeTab !== "all" && st !== activeTab) return false;
      else if (excludeCancelledFromCreditView && paymentFilter === "credit" && activeTab === "all" && st === "cancelled") return false;
      if (washTypeFilter !== "all") {
        const rowWashType = row.washTypeId;
        const rowWashTypeId =
          rowWashType && typeof rowWashType === "object"
            ? String((rowWashType as { _id?: string })._id || "")
            : String(rowWashType || "");
        if (rowWashTypeId !== washTypeFilter) return false;
      }
      if (paymentFilter !== "all") {
        const paymentType = String(row.paymentType || "immediate").toLowerCase();
        if (paymentFilter === "credit") {
          if (paymentType !== "credit") return false;
        } else if (
          paymentType === "credit" ||
          String(row.paymentMethod || "").toLowerCase() !== paymentFilter
        ) {
          return false;
        }
      }
      if (
        billingModeFilter !== "all" &&
        String(row.billingMode || "non_gst").toLowerCase() !== billingModeFilter
      ) {
        return false;
      }
      if (!search) return true;
      const q = search.toLowerCase();
      const num = String(row.entryNumber || "");
      const cust = String((row.customerId as { name?: string })?.name || row.customerId || "").toLowerCase();
      const veh = String((row.vehicleId as { vehicleNumber?: string })?.vehicleNumber || row.vehicleId || "").toLowerCase();
      return num.includes(q) || cust.includes(q) || veh.includes(q) || String(row.cargoName || "").toLowerCase().includes(q);
    });
  }, [items, activeTab, washTypeFilter, paymentFilter, billingModeFilter, search, excludeCancelledFromCreditView]);

  const activeWashCount = useMemo(
    () => items.filter((r) => String(r.status).toLowerCase() === "washing").length,
    [items]
  );
  const bookedCount = useMemo(
    () => items.filter((r) => String(r.status).toLowerCase() === "booked").length,
    [items]
  );
  const completedCount = useMemo(
    () => items.filter((r) => String(r.status).toLowerCase() === "completed").length,
    [items]
  );
  const deliveredCount = useMemo(
    () => items.filter((r) => String(r.status).toLowerCase() === "delivered").length,
    [items]
  );
  const finishedCount = completedCount + deliveredCount;
  const cancelledCount = useMemo(
    () => items.filter((r) => String(r.status).toLowerCase() === "cancelled").length,
    [items]
  );
  const washStatusTabs: { id: WashStatus; label: string; count: number }[] = [
    { id: "all", label: "All Washes", count: items.length },
    { id: "booked", label: "Booked Queue", count: bookedCount },
    { id: "washing", label: "Washing Bay", count: activeWashCount },
    { id: "finished", label: "Finished", count: finishedCount },
    { id: "completed", label: "Ready", count: completedCount },
    { id: "delivered", label: "Delivered", count: deliveredCount },
    { id: "cancelled", label: "Cancelled", count: cancelledCount },
  ];
  const totalRevenue = useMemo(
    () =>
      filteredItems
        .filter((r) => activeTab === "cancelled" || String(r.status).toLowerCase() !== "cancelled")
        .reduce((acc, r) => acc + Number(r.totalAmount ?? r.savedRate ?? 0), 0),
    [filteredItems, activeTab],
  );

  /**
   * Queue estimate per wash area. Each bay works through its own line, oldest
   * first, so a normal wash never waits behind a urea wash in another bay - it
   * only waits for the normal washes booked ahead of it.
   *
   * Each entry gets its estimated start, ready time and its position in the
   * bay queue. bayFreeAt is keyed by area, so the form can quote a start
   * time for the area the operator just picked.
   */
  /** 11:05 am style clock label. Declared as a function so the memos that
   *  format queue times can call it wherever they sit in the component. */
  function hhmm(ms: number) {
    return new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  }

  const queueEta = useMemo(() => {
    const map: Record<string, { start: number; ready: number; position: number }> = {};
    const bayFreeAt: Record<string, number> = {};
    const queued: Record<string, number> = {};
    const now = Date.now();

    // Employee accounts only receive their own jobs, so the server sends the
    // ETA it computed across the whole queue.
    if (user?.employeeId) {
      for (const entry of items) {
        const status = String(entry.status || "");
        const eta = entry.queueEta as
          | { start?: number; ready?: number; position?: number }
          | null;
        if (
          (status === "booked" || status === "washing") &&
          eta &&
          Number.isFinite(Number(eta.start)) &&
          Number.isFinite(Number(eta.ready))
        ) {
          const areaKey = washAreaKeyOf(entry);
          map[String(entry._id)] = {
            start: Number(eta.start),
            ready: Number(eta.ready),
            position: Number(eta.position) || 1,
          };
          bayFreeAt[areaKey] = Math.max(bayFreeAt[areaKey] ?? now, Number(eta.ready));
          queued[areaKey] = (queued[areaKey] ?? 0) + 1;
        }
      }
      return { map, bayFreeAt, queued, pendingCount: Object.keys(map).length };
    }

    const pending = items
      .filter((entry) => entry.status === "booked" || entry.status === "washing")
      .sort(
        (a, b) =>
          new Date(String(a.entryDate)).getTime() - new Date(String(b.entryDate)).getTime(),
      );

    for (const entry of pending) {
      const areaKey = washAreaKeyOf(entry);
      const start = bayFreeAt[areaKey] ?? now;
      const ready = start + durationOf(entry) * 60000;
      const position = (queued[areaKey] ?? 0) + 1;
      map[String(entry._id)] = { start, ready, position };
      bayFreeAt[areaKey] = ready;
      queued[areaKey] = position;
    }

    return { map, bayFreeAt, queued, pendingCount: pending.length };
  }, [items, user?.employeeId]);

  /** Minutes one wash of the picked service takes. */
  const selectedWashMinutes = useMemo(() => {
    const washType = washTypes.find((type) => String(type._id) === String(form.washTypeId || ""));
    const minutes = Number(washType?.durationMinutes);
    return Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
  }, [form.washTypeId, washTypes]);

  /**
   * Every bay that runs the picked service, soonest-free first. A service can
   * run in more than one bay, so the operator sees the real choice and the
   * wait behind each one.
   */
  const washAreaCandidates = useMemo(() => {
    const washTypeId = String(form.washTypeId || "");
    if (!washTypeId) return [];
    const now = Date.now();

    return washAreas
      .filter(
        (area) =>
          String(area.status ?? "active") === "active" &&
          (area.washTypeIds as { _id?: string }[] | undefined)?.some(
            (type) => String(type?._id ?? type) === washTypeId,
          ),
      )
      .map((area) => {
        const key = String(area._id);
        return {
          id: key,
          name: area.code ? `${String(area.name)} (${String(area.code)})` : String(area.name),
          freeAt: queueEta.bayFreeAt[key] ?? now,
          waiting: queueEta.queued[key] ?? 0,
        };
      })
      .sort((a, b) => a.freeAt - b.freeAt);
  }, [form.washTypeId, washAreas, queueEta]);

  /** Bay options for the dropdown, each showing when it frees up. */
  const washAreaOptions = useMemo(
    () =>
      washAreaCandidates.map((area) => ({
        value: area.id,
        label: `${area.name} — free ${hhmm(area.freeAt)}${area.waiting > 0 ? ` · ${area.waiting} waiting` : " · empty"
          }`,
      })),
    [washAreaCandidates],
  );

  /**
   * The bay this booking goes to: the operator's pick when it still runs the
   * chosen service, otherwise the bay that clears soonest.
   */
  const effectiveWashAreaId = useMemo(() => {
    const current = String(form.washAreaId || "");
    if (washAreaCandidates.some((area) => area.id === current)) return current;
    return washAreaCandidates[0]?.id ?? "";
  }, [form.washAreaId, washAreaCandidates]);

  /**
   * What the operator sees once a service is picked: the bay this tanker goes
   * to, how many tankers are already in THAT bay, and when its turn starts.
   * Other bays are irrelevant - they do not hold this one up.
   */
  const selectedAreaPreview = useMemo(() => {
    const washTypeId = String(form.washTypeId || "");
    if (!washTypeId) return null;

    const chosen =
      washAreaCandidates.find((area) => area.id === effectiveWashAreaId) ??
      washAreaCandidates[0] ??
      null;

    const washType = washTypes.find((type) => String(type._id) === washTypeId);
    const duration = Number(washType?.durationMinutes);
    const washMinutes = Number.isFinite(duration) && duration > 0 ? duration : 30;

    // A new booking joins the end of this bay's line, so it starts when the
    // bay frees up - not when every other bay frees up.
    const start = chosen ? chosen.freeAt : queueEta.bayFreeAt.unassigned ?? Date.now();
    const ahead = chosen ? chosen.waiting : queueEta.queued.unassigned ?? 0;

    return {
      areaName: chosen ? chosen.name : "Common queue (service not mapped to a bay)",
      ahead,
      start,
      ready: start + washMinutes * 60000,
      washMinutes,
      mapped: Boolean(chosen),
      alternatives: washAreaCandidates.length,
    };
  }, [form.washTypeId, effectiveWashAreaId, washAreaCandidates, washTypes, queueEta]);



  const hasListFilter =
    activeTab !== "all" ||
    washTypeFilter !== "all" ||
    paymentFilter !== "all" ||
    billingModeFilter !== "all" ||
    Boolean(search.trim());

  const stats = [
    { label: user?.employeeId ? "MY ASSIGNED JOBS" : hasListFilter ? "MATCHING ENTRIES" : "TOTAL ENTRIES", value: filteredItems.length },
    { label: "CURRENTLY WASHING", value: activeWashCount, color: "teal" as const },
    { label: "COMPLETED TODAY", value: completedCount, color: "active" as const },
    {
      label: user?.employeeId ? "MY LAST JOB READY" : "ALL BAYS FREE AT",
      // Bays run in parallel now, so this is whichever bay clears last.
      value:
        queueEta.pendingCount > 0
          ? hhmm(Math.max(...Object.values(queueEta.bayFreeAt)))
          : "Now",
      color: "teal" as const,
    },
    // The billed-amount tile is money, so it is hidden from no-price roles.
    ...(canSeePrices
      ? [{
        label: hasListFilter ? "FILTERED BILLED AMOUNT" : "TOTAL BILLED AMOUNT",
        value: `₹ ${totalRevenue.toLocaleString("en-IN")}`,
        color: "active" as const,
      }]
      : []),
  ];

  const cols = [
    {
      id: "number",
      header: "Entry No",
      cell: (r: Item) => (
        <div>
          <strong style={{ color: "#0f172a", display: "block" }}>#{String(r.entryNumber)}</strong>
          <span style={{ fontSize: "11px", color: "#64748b" }}>
            {r.entryDate
              ? new Date(String(r.entryDate)).toLocaleString("en-IN", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })
              : "-"}
          </span>
        </div>
      ),
    },
    {
      id: "customer",
      header: "Customer",
      cell: (r: Item) => {
        const c = r.customerId as { name?: string } | undefined;
        return c?.name || String(r.customerId || "-");
      },
    },
    {
      id: "vehicle",
      header: "Vehicle / Driver",
      cell: (r: Item) => {
        const v = r.vehicleId as { vehicleNumber?: string } | undefined;
        const driver = String(r.driverName || "");
        return (
          <div>
            <span className="erp-cell-number" style={{ display: "block", fontWeight: 600 }}>
              {v?.vehicleNumber || String(r.vehicleId || "-")}
            </span>
            {driver && <span style={{ fontSize: "11px", color: "#64748b" }}>{driver}</span>}
          </div>
        );
      },
    },
    {
      id: "washType",
      header: "Service",
      cell: (r: Item) => {
        const w = r.washTypeId as { name?: string } | undefined;
        const washers = Array.isArray(r.employeeIds)
          ? (r.employeeIds as { name?: string }[])
            .map((e) => (e && typeof e === "object" ? e.name : undefined))
            .filter(Boolean)
          : [];
        const cargo = String(r.cargoName || "").trim();
        const washerText = washers.length === 1 ? washers[0] : washers.length > 1 ? `${washers.length} washers` : "";
        const subMeta = [washerText, cargo ? `Cargo: ${cargo}` : ""].filter(Boolean).join(" · ");
        return (
          <div>
            <span style={{ display: "block", color: "#0f172a", fontWeight: 500 }}>{w?.name || "-"}</span>
            {subMeta && (
              <span style={{ display: "block", fontSize: "11px", color: "#64748b" }}>
                {subMeta}
              </span>
            )}
          </div>
        );
      },
    },
    ...(canSeePrices ? [
      {
        id: "washAmount",
        header: "Wash (₹)",
        align: "right" as const,
        cell: (r: Item) => {
          const rate = Number(r.savedRate || 0);
          if (rate === 0) {
            return (
              <span
                title="No rate is configured for this customer and wash type. Set it under Wash Types."
                style={{ color: "#b45309", fontWeight: 600, fontSize: "11.5px", whiteSpace: "nowrap" }}
              >
                ₹ 0
              </span>
            );
          }
          return (
            <span className="erp-cell-number" style={{ color: "#334155", fontWeight: 600, whiteSpace: "nowrap" }}>
              ₹ {rate.toLocaleString("en-IN")}
              {r.rateModified ? (
                <span
                  title="This rate was overridden at entry time."
                  style={{ color: "#b45309", fontSize: "10px", marginLeft: "3px" }}
                >
                  ●
                </span>
              ) : null}
            </span>
          );
        },
      },
      {
        id: "gstAmount",
        header: "GST (₹)",
        align: "right" as const,
        cell: (r: Item) => {
          const rate = Number(r.savedRate || 0);
          const total = Number(r.totalAmount ?? rate);
          const rawGst = Number(r.gstAmount ?? 0);
          const gstAmount = rawGst > 0
            ? rawGst
            : String(r.billingMode || "") === "gst" && total > rate
              ? Math.round((total - rate) * 100) / 100
              : 0;
          const gstRate = Number(r.gstRate || 0);
          const cgst = Number(r.cgstAmount || 0);
          const sgst = Number(r.sgstAmount || 0);
          const igst = Number(r.igstAmount || 0);
          if (gstAmount <= 0 && String(r.billingMode || "") !== "gst") {
            return <span style={{ color: "#cbd5e1" }}>—</span>;
          }
          const gstBreakdownTitle = igst > 0
            ? `IGST (${gstRate}%): ₹ ${igst.toLocaleString("en-IN")}`
            : cgst > 0 || sgst > 0
              ? `CGST: ₹ ${cgst.toLocaleString("en-IN")} + SGST: ₹ ${sgst.toLocaleString("en-IN")}`
              : `GST${gstRate > 0 ? ` (${gstRate}%)` : ""}: ₹ ${gstAmount.toLocaleString("en-IN")}`;
          return (
            <div title={gstBreakdownTitle} style={{ whiteSpace: "nowrap" }}>
              <span className="erp-cell-number" style={{ color: "#0f766e", fontWeight: 600 }}>
                ₹ {gstAmount.toLocaleString("en-IN")}
              </span>
              {gstRate > 0 && (
                <small style={{ display: "block", fontSize: "10px", color: "#64748b", lineHeight: 1.1 }}>
                  {gstRate}%
                </small>
              )}
            </div>
          );
        },
      },
      {
        id: "charge",
        header: "Total & Pay",
        align: "right" as const,
        cell: (r: Item) => {
          const rate = Number(r.savedRate || 0);
          const total = Number(r.totalAmount ?? rate);
          const isCredit = String(r.paymentType).toLowerCase() === "credit";
          const methodKey = String(r.paymentMethod ?? "").toLowerCase();
          const shortMethod =
            methodKey === "bank" ? "Bank"
              : methodKey === "upi" ? "UPI"
                : paymentMethodLabel(r.paymentMethod);
          const paymentFullLabel = isCredit
            ? "Credit / Ledger"
            : `Immediate (${paymentMethodLabel(r.paymentMethod)})`;
          return (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px" }}>
              <span className="erp-cell-number" style={{ color: "#920364", fontWeight: 700, whiteSpace: "nowrap" }}>
                ₹ {total.toLocaleString("en-IN")}
              </span>
              <span
                className={`erp-pill ${isCredit ? "erp-pill--individual" : "erp-pill--company"}`}
                title={paymentFullLabel}
                style={{ fontSize: "10px", padding: "1px 6px", whiteSpace: "nowrap", lineHeight: 1.35 }}
              >
                {isCredit ? "Credit" : shortMethod}
              </span>
            </div>
          );
        },
      },
    ] : []),
    {
      id: "status",
      header: "Status & Bay",
      cell: (r: Item) => {
        const st = String(r.status || "booked");
        const reason = st === "cancelled" ? cancellationReason(r) : "";
        const eta = queueEta.map[String(r._id)];
        const areaName = washAreaNameOf(r);
        const token = Number(r.areaTokenNumber) || 0;
        return (
          <div className="wash-status-cell" style={{ gap: "3px" }}>
            <ErpStatusBadge status={st} label={st.toUpperCase()} />
            {eta && (st === "booked" || st === "washing") ? (
              <span
                style={{ fontSize: "10.5px", color: st === "washing" ? "#920364" : "#0f766e", fontWeight: 600 }}
                title={`${areaName}: ${st === "washing" ? "washing now" : `estimated start ${hhmm(eta.start)}`}; ready around ${hhmm(eta.ready)}`}
              >
                {areaName} · {st === "washing" ? `Ready ${hhmm(eta.ready)}` : `#${eta.position} (${hhmm(eta.start)})`}
                {token ? ` · T${token}` : ""}
              </span>
            ) : st === "cancelled" ? (
              <span className="wash-cancel-reason" title={reason || undefined}>
                <strong>Reason:</strong> {reason || "Not recorded"}
              </span>
            ) : (
              <span style={{ fontSize: "11px", color: "#64748b" }}>{areaName}</span>
            )}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "Actions",
      align: "right" as const,
      cell: (r: Item) => {
        const id = String(r._id);
        const st = String(r.status || "");
        const hasAssignedWasher = Array.isArray(r.employeeIds) && r.employeeIds.length > 0;
        const certificateVerified = isCertificateVerified(r);
        const canFinalizeVerification = canVerifyCertificateForStatus(r);
        const showCertificateButton =
          (canPrintReceipt || canVerifyCertificate) &&
          ["washing", "completed", "delivered"].includes(st);
        const actionItems: RowActionItem[] = [];
        if (canPrintReceipt) {
          actionItems.push({
            label: "A4 print / WhatsApp",
            title: "Print, download or WhatsApp the A4 receipt",
            onClick: () => openShareDialog(r, "a4"),
          });
        }
        if (canEditEntry && st !== "cancelled") {
          actionItems.push({
            label: st === "booked" && !hasAssignedWasher ? "Assign Washer" : "Edit",
            title: hasAssignedWasher
              ? "Edit vehicle, driver or assigned washers"
              : "Assign a washer before starting this wash",
            onClick: () => openEditDrawer(r),
          });
        }
        if (canUpdateStatus && !user?.employeeId && st !== "cancelled" && st !== "delivered") {
          actionItems.push({
            label: "Cancel",
            title: "Cancel this wash entry and reverse its accounting entries",
            onClick: () => {
              setCancelReason("");
              setPendingCancelId(id);
            },
          });
        }
        if (canDeleteEntry) {
          actionItems.push({
            label: "Delete",
            title: "Delete wash entry and linked records",
            danger: true,
            disabled: isDeleting,
            onClick: () => setPendingDeleteId(id),
          });
        }
        return (
          <ErpRowActions
            items={actionItems}
            triggerLabel="More wash entry actions"
            triggerTitle="More actions"
          >
            {canPrintReceipt && (
              <button
                type="button"
                className="erp-action-btn erp-action-btn--icon"
                title="Print or WhatsApp the thermal slip (72mm)"
                aria-label="Print or share thermal slip"
                onClick={() => openShareDialog(r, "thermal")}
              >
                <PrintIcon size={16} />
              </button>
            )}
            {canUpdateStatus && st === "booked" && (
              <button
                type="button"
                className="erp-action-btn erp-action-btn--edit"
                style={{ whiteSpace: "nowrap" }}
                title={
                  hasAssignedWasher
                    ? "Move this vehicle into the washing bay"
                    : "Assign a washer before starting this wash"
                }
                onClick={() => {
                  if (!hasAssignedWasher) {
                    toast.error("Assign at least one washer before starting this wash.");
                    return;
                  }
                  void updateStatus(id, "washing");
                }}
              >
                Start Wash
              </button>
            )}
            {canUpdateStatus && st === "washing" && (
              <button
                type="button"
                className="erp-action-btn erp-action-btn--password"
                style={{ whiteSpace: "nowrap" }}
                title="Mark the wash finished and ready for verification"
                onClick={() => {
                  void updateStatus(id, "completed");
                }}
              >
                Complete
              </button>
            )}
            {showCertificateButton && (
              <button
                type="button"
                className={`erp-action-btn ${certificateVerified ? "erp-action-btn--password" : "erp-action-btn--edit"}`}
                style={{
                  whiteSpace: "nowrap",
                  ...(certificateVerified
                    ? {}
                    : canVerifyCertificate
                      ? { background: "#fdf2f8", color: "#920364", borderColor: "#f5d0fe" }
                      : { opacity: 0.65, cursor: "not-allowed" }),
                }}
                disabled={!certificateVerified && !canVerifyCertificate}
                title={
                  certificateVerified
                    ? "Print, download or WhatsApp the verified cleaning certificate"
                    : canVerifyCertificate
                      ? canFinalizeVerification
                        ? "Complete the checklist and verify before delivery"
                        : "Record checklist progress now; verification unlocks after the wash is completed"
                      : "A permitted user must verify this certificate before delivery"
                }
                onClick={() =>
                  certificateVerified
                    ? openShareDialog(r, "certificate")
                    : openCertificateVerificationDialog(r)
                }
              >
                {certificateVerified
                  ? "Certificate"
                  : canVerifyCertificate
                    ? canFinalizeVerification
                      ? "Verify Cert"
                      : "Checklist"
                    : "Unverified"}
              </button>
            )}
            {canUpdateStatus && !user?.employeeId && st === "completed" && (
              <button
                type="button"
                className="erp-action-btn erp-action-btn--edit"
                style={{
                  whiteSpace: "nowrap",
                  ...(certificateVerified
                    ? { background: "#920364", color: "#ffffff", borderColor: "#920364" }
                    : { opacity: 0.6 }),
                }}
                title={
                  certificateVerified
                    ? "Hand over the vehicle and print the thermal slip"
                    : "Verify the cleaning certificate first before delivering"
                }
                onClick={() => {
                  void deliverAndPrint(r);
                }}
              >
                Deliver &amp; Print
              </button>
            )}
          </ErpRowActions>
        );
      },
    },
  ];

  const handleExportCsv = (format: "csv" | "excel" = "csv") => {
    if (filteredItems.length === 0) return;
            const headers = [
            "Entry No",
            "Customer",
            "Vehicle No",
            "Wash Service",
            "Previous Cargo",
            ...(canSeePrices ? ["Wash Amount (₹)", "GST Rate (%)", "GST Amount (₹)", "Bill Total (₹)", "Payment Type", "Payment Method"] : []),
            "Status",
            "Date",
            ];
    const rows = filteredItems.map((r) => {
      const c = r.customerId as {name ?: string} | undefined;
            const v = r.vehicleId as {vehicleNumber ?: string} | undefined;
            const w = r.washTypeId as {name ?: string} | undefined;
            const rate = Number(r.savedRate || 0);
            const total = Number(r.totalAmount ?? rate);
            const gstAmt = Number(r.gstAmount ?? Math.max(0, total - rate));
            return [
            `#${String(r.entryNumber || "")}`,
            c?.name || String(r.customerId || "-"),
            v?.vehicleNumber || String(r.vehicleId || "-"),
            w?.name || String(r.washTypeId || "-"),
            String(r.cargoName || "-"),
            ...(canSeePrices
            ? [
            rate,
            Number(r.gstRate || 0),
            gstAmt,
            total,
            String(r.paymentType || "").toUpperCase(),
            paymentMethodLabel(r.paymentMethod || "-"),
            ]
            : []),
            String(r.status || "").toUpperCase(),
            r.entryDate ? new Date(String(r.entryDate)).toLocaleDateString("en-IN") : "-",
            ];
    });
            (format === "excel" ? exportToExcel : exportToCsv)(`wash_entries_${activeTab}_${new Date().toISOString().slice(0, 10)}`, headers, rows);
  };

  const handleExportPdf = () => {
    if (filteredItems.length === 0) return;
            const printCols: PrintColumn[] = [
            {id: "number", header: "Entry No", align: "left" },
            {id: "customer", header: "Customer", align: "left" },
            {id: "vehicle", header: "Vehicle No", align: "left" },
            {id: "service", header: "Wash Service", align: "left" },
            {id: "cargo", header: "Previous Cargo", align: "left" },
            ...(canSeePrices
            ? [
            {id: "payment", header: "Payment", align: "left" as const },
            {id: "washAmount", header: "Wash (₹)", align: "right" as const },
            {id: "gstAmount", header: "GST (₹)", align: "right" as const },
            {id: "charge", header: "Total (₹)", align: "right" as const },
            ]
            : []),
            {id: "status", header: "Status", align: "center" },
            ];
    const printRows = filteredItems.map((r) => {
      const c = r.customerId as {name ?: string} | undefined;
            const v = r.vehicleId as {vehicleNumber ?: string} | undefined;
            const w = r.washTypeId as {name ?: string} | undefined;
            const rate = Number(r.savedRate || 0);
            const total = Number(r.totalAmount ?? rate);
            const gstAmt = Number(r.gstAmount ?? Math.max(0, total - rate));
            return [
            `#${String(r.entryNumber || "")}`,
            c?.name || String(r.customerId || "-"),
            v?.vehicleNumber || String(r.vehicleId || "-"),
            w?.name || "-",
            String(r.cargoName || "-"),
            ...(canSeePrices
            ? [
            String(r.paymentType || "").toUpperCase(),
            `₹ ${rate.toLocaleString("en-IN")}`,
            gstAmt > 0 ? `₹ ${gstAmt.toLocaleString("en-IN")}` : "₹ 0",
            `₹ ${total.toLocaleString("en-IN")}`,
            ]
            : []),
            String(r.status || "").toUpperCase(),
            ];
    });
    const totalWashBase = filteredItems.reduce((acc, r) => acc + Number(r.savedRate || 0), 0);
    const totalGst = filteredItems.reduce((acc, r) => {
      const rate = Number(r.savedRate || 0);
            const total = Number(r.totalAmount ?? rate);
            return acc + Number(r.gstAmount ?? Math.max(0, total - rate));
    }, 0);
    const totalAmount = filteredItems.reduce((acc, r) => acc + Number(r.totalAmount ?? r.savedRate ?? 0), 0);
            printDataDocument({
              title: "Wash Operations Register",
            subtitle: `Status Queue: ${activeTab.toUpperCase()}`,
            metadata: {
              "Total Entries": filteredItems.length,
            "Status Queue": activeTab.toUpperCase(),
            "Search Query": search || undefined,
      },
            columns: printCols,
            rows: printRows,
            summaryRows: [
            {label: "Total Washes", value: filteredItems.length },
            ...(canSeePrices
            ? [
            {label: "Total Wash Base", value: `₹ ${totalWashBase.toLocaleString("en-IN")}` },
            {label: "Total GST", value: `₹ ${totalGst.toLocaleString("en-IN")}` },
            {label: "Total Billed Amount", value: `₹ ${totalAmount.toLocaleString("en-IN")}` },
            ]
            : []),
            ],
            action: "pdf",
    });
  };

            return (
            <div className="erp-module">
              <ErpPageHeader
                title="Tanker Wash Operations"
                description="Check-in tanker vehicles, assign washers, track live washing stage and print service receipts."
              />

              <ErpStatsGrid
                stats={stats}
                loading={loading}
                skeletonCount={canSeePrices ? 5 : 4}
              />

              <ErpTabs
                tabs={washStatusTabs}
                activeTab={activeTab}
                onChange={(tabId) => {
                  setActiveTab(tabId as typeof activeTab);
                }}
              />

              <ErpToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search entry number, customer, or vehicle number..."
                showDatePresets={false}
                activeFilterCount={
                  (activeTab === "all" ? 0 : 1) +
                  (washTypeFilter === "all" ? 0 : 1) +
                  (paymentFilter === "all" ? 0 : 1) +
                  (billingModeFilter === "all" ? 0 : 1)
                }
                onFilterOpen={() => {
                  setDraftWashStatusFilter(activeTab);
                  setDraftWashTypeFilter(washTypeFilter);
                  setDraftPaymentFilter(paymentFilter);
                  setDraftBillingModeFilter(billingModeFilter);
                }}
                onClearFilters={() => {
                  setDraftWashStatusFilter("all");
                  setDraftWashTypeFilter("all");
                  setDraftPaymentFilter("all");
                  setDraftBillingModeFilter("all");
                }}
                onApplyFilters={() => {
                  setActiveTab(draftWashStatusFilter);
                  setWashTypeFilter(draftWashTypeFilter);
                  setPaymentFilter(draftPaymentFilter);
                  setBillingModeFilter(draftBillingModeFilter);
                }}
                extraFilters={
                  <>
                    <div className="erp-toolbar-filter-control">
                      <label htmlFor="wash-entry-status-filter">Wash status</label>
                      <ErpSelect
                        id="wash-entry-status-filter"
                        value={draftWashStatusFilter}
                        onChange={(value) => setDraftWashStatusFilter(value as WashStatus)}
                        options={washStatusTabs.map(({ id, label }) => ({
                          value: id,
                          label: id === "all" ? "All wash statuses" : label,
                        }))}
                      />
                    </div>
                    <div className="erp-toolbar-filter-control">
                      <label htmlFor="wash-entry-service-filter">Wash service</label>
                      <ErpSelect
                        id="wash-entry-service-filter"
                        value={draftWashTypeFilter}
                        onChange={setDraftWashTypeFilter}
                        options={washServiceFilterOptions}
                      />
                    </div>
                    <div className="erp-toolbar-filter-control">
                      <label htmlFor="wash-entry-payment-filter">Payment</label>
                      <ErpSelect
                        id="wash-entry-payment-filter"
                        value={draftPaymentFilter}
                        onChange={setDraftPaymentFilter}
                        options={PAYMENT_FILTER_OPTIONS}
                      />
                    </div>
                    <div className="erp-toolbar-filter-control">
                      <label htmlFor="wash-entry-bill-type-filter">Bill type</label>
                      <ErpSelect
                        id="wash-entry-bill-type-filter"
                        value={draftBillingModeFilter}
                        onChange={(value) => setDraftBillingModeFilter(value as BillingModeFilter)}
                        options={BILLING_MODE_FILTER_OPTIONS}
                      />
                    </div>
                  </>
                }
                onExportCsv={filteredItems.length > 0 ? handleExportCsv : undefined}
                onExportPdf={filteredItems.length > 0 ? handleExportPdf : undefined}
                onExportExcel={filteredItems.length > 0 ? () => handleExportCsv("excel") : undefined}
                primaryAction={
                  canCreateEntry ? (
                    <button
                      type="button"
                      className="erp-btn erp-btn--primary"
                      onClick={openCreateDrawer}
                    >
                      <PlusIcon size={14} /> New Wash Entry
                    </button>
                  ) : undefined
                }
                dateRange={tableDateRange}
                onDateRangeChange={setTableDateRange}
              />

              <div className="erp-card">
                <div className="erp-table-container">
                  <DataTable
                    caption="Wash Entries"
                    /* Washers and other no-price roles do not see the charge column. */
                    columns={canSeePrices ? cols : cols.filter((c) => c.id !== "charge")}
                    loading={loading}
                    dateRange={tableDateRange}
                    emptyMessage={loading ? "Loading wash entries..." : "No wash entries match these filters."}
                    getRowKey={(r) => String(r._id || Math.random())}
                    rows={filteredItems}
                  />
                </div>

              </div>

              {pendingDeleteId && (
                <div className="modal-overlay" onClick={() => !isDeleting && setPendingDeleteId(null)}>
                  <section
                    aria-describedby="delete-wash-entry-description"
                    aria-labelledby="delete-wash-entry-title"
                    aria-modal="true"
                    className="modal"
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                  >
                    <div className="modal-header">
                      <h2 id="delete-wash-entry-title">Permanently delete wash entry?</h2>
                    </div>
                    <div className="modal-body">
                      <p>
                        <span id="delete-wash-entry-description">
                          This permanently removes the wash entry and its linked accounting transactions,
                          receipts, payment allocations, and audit history. If a receipt also covers other
                          wash entries, only this entry&apos;s allocation and amount will be removed.
                        </span>
                      </p>
                    </div>
                    <div className="modal-footer">
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setPendingDeleteId(null)}
                      >
                        Keep entry
                      </button>
                      <button
                        className="btn btn-danger"
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void deleteEntry()}
                      >
                        {isDeleting ? "Deleting..." : "Delete permanently"}
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {pendingCancelId && (
                <div className="modal-overlay" onClick={() => !isCancelling && setPendingCancelId(null)}>
                  <section
                    aria-labelledby="cancel-wash-entry-title"
                    aria-modal="true"
                    className="modal"
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                  >
                    <div className="modal-header">
                      <h2 id="cancel-wash-entry-title">Cancel this wash entry?</h2>
                    </div>
                    <div className="modal-body">
                      <p style={{ marginTop: 0 }}>
                        The entry is kept for audit but marked <strong>Cancelled</strong>, and a reversing
                        journal voucher is posted so the wash income and any cash/bank movement are undone.
                        Entries that already have a payment allocated to them cannot be cancelled.
                      </p>
                      <div className="erp-field-group">
                        <label htmlFor="cancel-reason">
                          Reason <span className="erp-required-star">*</span>
                        </label>
                        <input
                          id="cancel-reason"
                          className="erp-input"
                          placeholder="e.g. Vehicle left without washing"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="modal-footer">
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={isCancelling}
                        onClick={() => setPendingCancelId(null)}
                      >
                        Keep entry
                      </button>
                      <button
                        className="btn btn-danger"
                        type="button"
                        disabled={isCancelling}
                        onClick={() => void confirmCancel()}
                      >
                        {isCancelling ? "Cancelling..." : "Cancel wash entry"}
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {/*
        One chooser behind both slip buttons: tick print, download, WhatsApp,
        or any combination, and every output is rendered from the same slip.
      */}
              {shareTarget && (
                <div className="modal-overlay" onClick={() => !isSharing && setShareTarget(null)}>
                  <section
                    aria-labelledby="share-slip-title"
                    aria-modal="true"
                    className="modal"
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                  >
                    <div className="modal-header">
                      <h2 id="share-slip-title">
                        {shareTarget.format === "thermal"
                          ? "Thermal slip"
                          : shareTarget.format === "certificate" ? "Cleaning certificate" : "A4 receipt"} #
                        {String(shareTarget.row.entryNumber)}
                      </h2>
                    </div>
                    <div className="modal-body">
                      <p style={{ marginTop: 0, color: "var(--erp-text-muted, #64748b)" }}>
                        Choose whether to print, download or share this
                        {shareTarget.format === "certificate" ? " cleaning certificate" : " slip"}.
                        Printing, downloading and WhatsApp use the same {shareTarget.format === "thermal" ? "72mm" : "A4"} layout.
                      </p>

                      <div className="slip-share-options">
                        <label className="slip-share-option">
                          <input
                            type="checkbox"
                            checked={shareActions.print}
                            onChange={(e) => setShareActions((s) => ({ ...s, print: e.target.checked }))}
                          />
                          <span>
                            <strong>Print slip</strong>
                            <small>Opens the printer dialog in a new window.</small>
                          </span>
                        </label>

                        <label className="slip-share-option">
                          <input
                            type="checkbox"
                            checked={shareActions.download}
                            onChange={(e) => setShareActions((s) => ({ ...s, download: e.target.checked }))}
                          />
                          <span>
                            <strong>Download PDF</strong>
                            <small>Saves the slip as a PDF file.</small>
                          </span>
                        </label>
                        {canPrintReceipt && (
                          <label className="slip-share-option">
                            <input
                              type="checkbox"
                              checked={shareActions.whatsapp}
                              onChange={(e) => setShareActions((s) => ({ ...s, whatsapp: e.target.checked }))}
                            />
                            <span>
                              <strong>Send on WhatsApp</strong>
                              <small>Sends the same slip as a PDF attachment.</small>
                            </span>
                          </label>
                        )}
                        {shareActions.whatsapp && (
                          <div className="slip-share-recipients">
                            <label className="slip-share-option slip-share-option--nested">
                              <input
                                type="checkbox"
                                checked={shareNumbers.customer}
                                disabled={!shareCustomerMobile}
                                onChange={(e) =>
                                  setShareNumbers((n) => ({ ...n, customer: e.target.checked }))
                                }
                              />
                              <span>
                                <strong>
                                  {shareCustomer?.customerType === "company"
                                    ? "Company customer number"
                                    : shareCustomer?.customerType === "individual"
                                      ? "Individual customer number"
                                      : "Customer number"}
                                </strong>
                                <small>
                                  {shareCustomerMobile
                                    ? `${String(shareCustomer?.name || "Customer")} — ${shareCustomerMobile}`
                                    : "No customer mobile number is recorded."}
                                </small>
                              </span>
                            </label>

                            <label className="slip-share-option slip-share-option--nested">
                              <input
                                type="checkbox"
                                checked={shareNumbers.driver}
                                disabled={!String(shareTarget.row.driverMobileNumber || "").trim()}
                                onChange={(e) =>
                                  setShareNumbers((n) => ({ ...n, driver: e.target.checked }))
                                }
                              />
                              <span>
                                <strong>Driver number</strong>
                                <small>
                                  {String(shareTarget.row.driverMobileNumber || "").trim()
                                    ? `${String(shareTarget.row.driverName || "Driver")} — ${String(shareTarget.row.driverMobileNumber)}`
                                    : "No driver mobile recorded on this entry."}
                                </small>
                              </span>
                            </label>
                          </div>
                        )}
                      </div>

                      {shareActions.whatsapp && whatsapp && !(whatsapp.enabled && whatsapp.configured) && (
                        <div className="erp-alert erp-alert--info" role="status" style={{ marginTop: "14px" }}>
                          {whatsapp.enabled
                            ? "WhatsApp sending is not set up yet. Add the gateway key and sending device under Settings → WhatsApp."
                            : "WhatsApp sharing is switched off under Settings → WhatsApp."}
                        </div>
                      )}
                    </div>
                    <div className="modal-footer">
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={isSharing}
                        onClick={() => setShareTarget(null)}
                      >
                        Close
                      </button>
                      <button
                        className="btn btn-primary"
                        type="button"
                        disabled={isSharing}
                        onClick={() => void confirmShare()}
                      >
                        {isSharing ? "Working..." : "Continue"}
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {certificateVerificationTarget && (
                <div
                  className="modal-overlay"
                  onClick={() => !isSavingCertificateVerification && setCertificateVerificationTarget(null)}
                >
                  <section
                    aria-labelledby="certificate-verification-title"
                    aria-modal="true"
                    className="modal certificate-verification-modal"
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                  >
                    <div className="modal-header">
                      <h2 id="certificate-verification-title">
                        Verify Cleaning Certificate #{String(certificateVerificationTarget.entryNumber)}
                      </h2>
                    </div>
                    <div className="modal-body">
                      <p className="certificate-verification-note">
                        Select Yes, No or N/A for each checklist step. You can save progress at any time;
                        every step must have an answer before you mark the certificate verified.
                        {canVerifyCertificateForStatus(certificateVerificationTarget)
                          ? " The wash is complete, so verification is available."
                          : " Final verification unlocks after the wash is marked Completed."}
                      </p>
                      <div className="certificate-checklist">
                        <div className="certificate-checklist-heading" aria-hidden="true">
                          <span>Step</span>
                          <span>Process description</span>
                          <span>Yes</span>
                          <span>No</span>
                          <span>N/A</span>
                        </div>
                        {CERTIFICATE_STAGES.map((stage, index) => (
                          <div className="certificate-checklist-row" key={stage}>
                            <span className="certificate-checklist-step">Step {index + 1}</span>
                            <span className="certificate-checklist-description">{stage}</span>
                            {([
                              { value: "yes", label: "Yes" },
                              { value: "no", label: "No" },
                              { value: "na", label: "Not applicable" },
                            ] as const).map((choice) => (
                              <label className="certificate-checklist-choice" key={choice.value}>
                                <input
                                  type="checkbox"
                                  aria-label={`Step ${index + 1}: ${choice.label}`}
                                  checked={certificateAnswers[index] === choice.value}
                                  onChange={(event) =>
                                    setCertificateAnswers((current) => {
                                      const next = [...current];
                                      next[index] = event.target.checked ? choice.value : "";
                                      return next;
                                    })
                                  }
                                />
                              </label>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="modal-footer certificate-verification-footer">
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={isSavingCertificateVerification}
                        onClick={() => setCertificateVerificationTarget(null)}
                      >
                        Close
                      </button>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={isSavingCertificateVerification}
                        onClick={() => void saveCertificateVerification(false)}
                      >
                        {isSavingCertificateVerification ? "Saving..." : "Save Progress"}
                      </button>
                      <button
                        className="btn btn-primary"
                        type="button"
                        disabled={
                          isSavingCertificateVerification ||
                          !certificateChecklistComplete ||
                          !canVerifyCertificateForStatus(certificateVerificationTarget)
                        }
                        onClick={() => void saveCertificateVerification(true)}
                      >
                        {isSavingCertificateVerification ? "Verifying..." : "Mark Verified"}
                      </button>
                    </div>
                  </section>
                </div>
              )}
              <ErpDrawer
                isOpen={isDrawerOpen}
                onClose={closeDrawer}
                title={editingEntry ? `Edit Wash Entry #${String(editingEntry.entryNumber)}` : "New Tanker Wash Check-In"}
                subtitle={
                  editingEntry
                    ? "Correct the vehicle, driver or assigned washers. Charge, bill type and payment are fixed once posted."
                    : "Record entry details, select vehicle, choose wash service, bill type and payment method."
                }
              >
                <form className="erp-drawer-form" onSubmit={submit} noValidate>
                  {editingEntry && (
                    <div className="erp-alert erp-alert--info" role="status" style={{ marginBottom: "14px" }}>
                      Charge, bill type, payment method and customer cannot change after posting, because the
                      accounting entries are already in the books. To change those, cancel this entry and create a new one.
                    </div>
                  )}
                  <div className="erp-form-grid">
                    <div className={`erp-field-group ${fieldErrors.customerId ? "erp-field-group--error" : ""}`}>
                      <label>Select Customer <span className="erp-required-star">*</span></label>
                      <ErpSelect
                        required
                        hasError={Boolean(fieldErrors.customerId)}
                        disabled={Boolean(editingEntry)}
                        value={String(form.customerId || "")}
                        options={customerOptions}
                        placeholder="Select Customer..."
                        onAddNew={(query) => {
                          setCustomerSearch(query || "");
                          setShowCustomerModal(true);
                        }}
                        addNewLabel="Add New Customer"
                        onChange={(val) => {
                          setForm((prev) => ({
                            ...prev,
                            customerId: val,
                            vehicleId: "",
                            billingMode: "non_gst",
                          }));
                          if (form.paymentType === "credit" && canUpdateCustomer && val) {
                            const customer = customers.find((item) => String(item._id) === val);
                            const existingLimit = Number(customer?.creditLimit || 0);
                            setCreditLimitDraft(existingLimit > 0 ? String(existingLimit) : "");
                            setCreditLimitEditCustomerId(val);
                          }
                          if (fieldErrors.customerId) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.customerId;
                              return next;
                            });
                          }
                          if (form.washTypeId) {
                            updateRate(val, String(form.washTypeId));
                          }
                        }}
                      />
                      {fieldErrors.customerId && (
                        <span className="erp-field-error-msg">{fieldErrors.customerId}</span>
                      )}
                    </div>

                    <div className="erp-field-group">
                      <label>Bill Type <span className="erp-required-star">*</span></label>
                      <ErpSelect
                        disabled={!form.customerId || Boolean(editingEntry)}
                        value={selectedBillMode}
                        options={[
                          { value: "gst", label: "GST Tax Invoice" },
                          { value: "non_gst", label: "Non-GST Bill" },
                        ]}
                        onChange={(val) => setForm((prev) => ({ ...prev, billingMode: val }))}
                      />
                      {selectedBillMode === "gst" && (
                        <div className={`erp-field-group ${fieldErrors.gstRate ? "erp-field-group--error" : ""}`}>
                          <label>GST Rate (%) <span className="erp-required-star">*</span></label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            required
                            disabled={Boolean(editingEntry)}
                            className={`erp-input ${fieldErrors.gstRate ? "erp-input--error" : ""}`}
                            value={String(form.gstRate ?? GST_RATE)}
                            onChange={(event) => {
                              setForm((prev) => ({ ...prev, gstRate: event.target.value }));
                              if (fieldErrors.gstRate) {
                                setFieldErrors((prev) => {
                                  const next = { ...prev };
                                  delete next.gstRate;
                                  return next;
                                });
                              }
                            }}
                          />
                          {fieldErrors.gstRate && (
                            <span className="erp-field-error-msg">{fieldErrors.gstRate}</span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className={`erp-field-group ${fieldErrors.vehicleId ? "erp-field-group--error" : ""}`}>
                      <label>Select Vehicle <span className="erp-required-star">*</span></label>
                      <ErpSelect
                        required
                        hasError={Boolean(fieldErrors.vehicleId)}
                        value={String(form.vehicleId || "")}
                        options={vehicleOptions}
                        placeholder="Select Vehicle..."
                        onAddNew={(query) => {
                          setVehicleSearch(query || "");
                          setShowVehicleModal(true);
                        }}
                        addNewLabel="Add New Vehicle"
                        onChange={(val) => {
                          const veh = vehicles.find((v) => String(v._id) === val);
                          const custId = veh && typeof veh.customerId === "object" && veh.customerId ? String((veh.customerId as { _id: string })._id) : String(veh?.customerId || "");
                          setForm((prev) => ({
                            ...prev,
                            vehicleId: val,
                            customerId: prev.customerId || custId,
                            billingMode: prev.customerId ? prev.billingMode : "non_gst",
                            driverName: prev.driverName || String(veh?.driverName || ""),
                            driverMobileNumber: prev.driverMobileNumber || String(veh?.driverMobileNumber || ""),
                          }));
                          if (fieldErrors.vehicleId) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.vehicleId;
                              return next;
                            });
                          }
                        }}
                      />
                      {fieldErrors.vehicleId && (
                        <span className="erp-field-error-msg">{fieldErrors.vehicleId}</span>
                      )}
                    </div>
                    {!editingEntry && (
                      <div className="erp-field-group">
                        <label>Previous Cargo</label>
                        <input
                          type="text"
                          maxLength={150}
                          className="erp-input"
                          placeholder="Enter previous cargo carried"
                          value={String(form.cargoName || "")}
                          onChange={(event) =>
                            setForm((previous) => ({ ...previous, cargoName: event.target.value }))
                          }
                        />

                      </div>
                    )}
                    <div className={`erp-field-group ${fieldErrors.washTypeId ? "erp-field-group--error" : ""}`}>
                      <label>Wash Type Service <span className="erp-required-star">*</span></label>
                      <ErpSelect
                        required
                        hasError={Boolean(fieldErrors.washTypeId)}
                        disabled={Boolean(editingEntry)}
                        value={String(form.washTypeId || "")}
                        options={washTypeOptions}
                        placeholder="Select Wash Service..."
                        onAddNew={(query) => {
                          setWashTypeSearch(query || "");
                          setShowWashTypeModal(true);
                        }}
                        addNewLabel="Add Wash Service"
                        onChange={(val) => {
                          setForm((prev) => ({ ...prev, washTypeId: val }));
                          if (fieldErrors.washTypeId) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.washTypeId;
                              return next;
                            });
                          }
                          updateRate(String(form.customerId || ""), val);
                        }}
                      />
                      {fieldErrors.washTypeId ? (
                        <span className="erp-field-error-msg">{fieldErrors.washTypeId}</span>
                      ) : (
                        selectedWashMinutes > 0 && (
                          <span className="erp-field-hint">
                            Takes about <strong>{selectedWashMinutes} min</strong> per wash.
                          </span>
                        )
                      )}
                    </div>
                    {!editingEntry && selectedAreaPreview && (
                      <div className="erp-field-group">
                        <label>Wash Area</label>
                        <ErpSelect
                          value={effectiveWashAreaId}
                          options={washAreaOptions}
                          placeholder={
                            washAreaOptions.length === 0
                              ? "No bay runs this service — add in Wash Areas"
                              : "Select wash area..."
                          }
                          onChange={(val) => setForm((prev) => ({ ...prev, washAreaId: val }))}
                        />

                        {washAreaOptions.length === 0 && (
                          <p className="erp-field-hint">
                            Add or map wash areas from Operations &rarr; Wash Areas.
                          </p>
                        )}
                      </div>
                    )}
                    {selectedAreaPreview && !editingEntry && (
                      <div className="erp-field-group erp-field-group--full">
                        <div
                          className={`wash-area-strip ${selectedAreaPreview.mapped ? "" : "wash-area-strip--unmapped"
                            }`}
                        >
                          <span>
                            <small>Bay</small>
                            <strong>{selectedAreaPreview.areaName}</strong>
                          </span>
                          <span>
                            <small>In this bay</small>
                            <strong>
                              {selectedAreaPreview.ahead} tanker{selectedAreaPreview.ahead === 1 ? "" : "s"}
                            </strong>
                          </span>
                          <span>
                            <small>This tanker</small>
                            <strong>No. {selectedAreaPreview.ahead + 1}</strong>
                          </span>
                          <span>
                            <small>Turn / ready</small>
                            <strong>
                              {hhmm(selectedAreaPreview.start)} → {hhmm(selectedAreaPreview.ready)}
                            </strong>
                          </span>
                          <span>
                            <small>Wash time</small>
                            <strong>{selectedAreaPreview.washMinutes} min</strong>
                          </span>
                        </div>
                      </div>
                    )}
                    <div className={`erp-field-group ${fieldErrors.savedRate ? "erp-field-group--error" : ""}`}>
                      <label>Wash Charge Rate (₹) <span className="erp-required-star">*</span></label>
                      <input
                        type="number"
                        min="0"
                        required
                        disabled={Boolean(editingEntry)}
                        className={`erp-input ${fieldErrors.savedRate ? "erp-input--error" : ""}`}
                        placeholder="Rate in ₹"
                        value={String(form.savedRate ?? "")}
                        onChange={(e) => {
                          setForm({ ...form, savedRate: Number(e.target.value) });
                          if (fieldErrors.savedRate) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.savedRate;
                              return next;
                            });
                          }
                        }}
                      />
                      {fieldErrors.savedRate && (
                        <span className="erp-field-error-msg">{fieldErrors.savedRate}</span>
                      )}
                      {!fieldErrors.savedRate && form.washTypeId && Number(form.savedRate) === 0 && (
                        <span style={{ fontSize: "11.5px", color: "#b45309" }}>
                          No rate is configured for this customer and wash service. Set a base rate or a
                          company rate under Wash Types, or type the charge here.
                        </span>
                      )}
                      {!fieldErrors.savedRate && isRateOverride && (
                        <span style={{ fontSize: "11.5px", color: "#b45309" }}>
                          You have changed the fetched rate — a reason is required and the override is
                          recorded against this entry.
                        </span>
                      )}
                    </div>

                    {isRateOverride && (
                      <div
                        className={`erp-field-group ${fieldErrors.rateModificationReason ? "erp-field-group--error" : ""}`}
                      >
                        <label>Reason for Rate Change <span className="erp-required-star">*</span></label>
                        <input
                          className={`erp-input ${fieldErrors.rateModificationReason ? "erp-input--error" : ""}`}
                          placeholder="e.g. Agreed discount for bulk washes"
                          value={String(form.rateModificationReason || "")}
                          onChange={(e) => {
                            setForm({ ...form, rateModificationReason: e.target.value });
                            if (fieldErrors.rateModificationReason) {
                              setFieldErrors((prev) => {
                                const next = { ...prev };
                                delete next.rateModificationReason;
                                return next;
                              });
                            }
                          }}
                        />
                        {fieldErrors.rateModificationReason && (
                          <span className="erp-field-error-msg">{fieldErrors.rateModificationReason}</span>
                        )}
                      </div>
                    )}

                    <div className={`erp-field-group ${fieldErrors.employeeId ? "erp-field-group--error" : ""}`}>
                      <label>
                        Assign Washer / Employee <span className="erp-required-star">*</span>
                      </label>
                      <ErpSelect
                        required
                        value={String(form.employeeId || "")}
                        hasError={Boolean(fieldErrors.employeeId)}
                        options={employeeOptions}
                        placeholder="Assign Washer..."
                        onAddNew={(query) => {
                          setEmployeeSearch(query || "");
                          setShowEmployeeModal(true);
                        }}
                        addNewLabel="Add Washer / Employee"
                        onChange={(val) => {
                          setForm((prev) => ({ ...prev, employeeId: val }));
                          if (fieldErrors.employeeId) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.employeeId;
                              return next;
                            });
                          }
                        }}
                      />
                      {fieldErrors.employeeId && (
                        <span className="erp-field-error-msg">{fieldErrors.employeeId}</span>
                      )}
                    </div>

                    <div className={`erp-field-group ${fieldErrors.paymentType ? "erp-field-group--error" : ""}`}>
                      <label>Payment Terms <span className="erp-required-star">*</span></label>
                      <ErpSelect
                        value={String(form.paymentType)}
                        hasError={Boolean(fieldErrors.paymentType)}
                        options={paymentTypeOptions}
                        onChange={(val) => {
                          setForm((prev) => ({ ...prev, paymentType: val }));
                          if (val !== "credit") setCreditLimitEditCustomerId(null);
                          if (val === "credit" && !editingEntry && canUpdateCustomer && selectedCreditCustomerId) {
                            const currentLimit = Number(
                              selectedCreditStatus?.creditLimit ?? selectedCustomer?.creditLimit ?? 0,
                            );
                            setCreditLimitDraft(currentLimit > 0 ? String(currentLimit) : "");
                            setCreditLimitEditCustomerId(currentLimit > 0 ? null : selectedCreditCustomerId);
                          }
                          if (fieldErrors.paymentType) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.paymentType;
                              return next;
                            });
                          }
                        }}
                      />
                      {fieldErrors.paymentType && (
                        <span className="erp-field-error-msg">{fieldErrors.paymentType}</span>
                      )}
                      {form.paymentType === "credit" && !selectedCreditCustomerId && (
                        <span className="erp-field-hint">
                          Select a customer first to set their credit limit.
                        </span>
                      )}
                    </div>

                    {form.paymentType === "immediate" ? (
                      <>
                        <div className={`erp-field-group ${fieldErrors.paymentMethod ? "erp-field-group--error" : ""}`}>
                          <label>Counter Payment Method <span className="erp-required-star">*</span></label>
                          <ErpSelect
                            value={String(form.paymentMethod)}
                            hasError={Boolean(fieldErrors.paymentMethod)}
                            options={paymentMethodOptions}
                            onChange={(val) => {
                              setForm((prev) => {
                                const next: Record<string, string | number | boolean | undefined> = { ...prev, paymentMethod: val };
                                if (["bank", "upi", "cheque"].includes(val) && !next.bankAccountId && bankOptions.length > 0) {
                                  next.bankAccountId = bankOptions[0].value;
                                } else if (val === "cash") {
                                  delete next.bankAccountId;
                                }
                                return next;
                              });
                              if (fieldErrors.paymentMethod || fieldErrors.bankAccountId) {
                                setFieldErrors((prev) => {
                                  const next = { ...prev };
                                  delete next.paymentMethod;
                                  delete next.bankAccountId;
                                  return next;
                                });
                              }
                            }}
                          />
                          {fieldErrors.paymentMethod && (
                            <span className="erp-field-error-msg">{fieldErrors.paymentMethod}</span>
                          )}
                        </div>

                        {["bank", "upi", "cheque"].includes(String(form.paymentMethod)) ? (
                          <div className={`erp-field-group ${fieldErrors.bankAccountId ? "erp-field-group--error" : ""}`}>
                            <label>Deposit To Bank Account <span className="erp-required-star">*</span></label>
                            <ErpSelect
                              value={String(form.bankAccountId || "")}
                              hasError={Boolean(fieldErrors.bankAccountId)}
                              options={bankOptions}
                              placeholder="-- Select Bank Account --"
                              onAddNew={(query) => {
                                setBankSearch(query || "");
                                setShowBankModal(true);
                              }}
                              addNewLabel="Add Bank Account"
                              onChange={(val) => {
                                setForm((prev) => ({ ...prev, bankAccountId: val }));
                                if (fieldErrors.bankAccountId) {
                                  setFieldErrors((prev) => {
                                    const next = { ...prev };
                                    delete next.bankAccountId;
                                    return next;
                                  });
                                }
                              }}
                            />
                            {fieldErrors.bankAccountId && (
                              <span className="erp-field-error-msg">{fieldErrors.bankAccountId}</span>
                            )}
                          </div>
                        ) : null}
                      </>
                    ) : null}

                    <div className="erp-field-group erp-field-group--full">
                      <section className="wash-billing-preview" aria-live="polite">
                        <h3 className="wash-billing-preview__title">Bill Total Preview</h3>
                        <div className="wash-billing-preview__row">
                          <span>Wash Charge</span>
                          <strong>
                            ₹ {billingPreview.taxableAmount.toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </strong>
                        </div>
                        <div className="wash-billing-preview__row">
                          <span>
                            {selectedBillMode === "gst"
                              ? `GST (${billingPreview.isGstRateValid ? billingPreview.gstRate : "—"}%)${billingPreview.taxLabel ? ` · ${billingPreview.taxLabel}` : ""}`
                              : "GST"}
                          </span>
                          <strong>
                            {selectedBillMode === "gst"
                              ? billingPreview.isGstRateValid
                                ? `₹ ${billingPreview.gstAmount.toLocaleString("en-IN", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}`
                                : "Enter GST rate"
                              : selectedCustomer
                                ? "Not applicable (Non-GST)"
                                : "Select a customer"}
                          </strong>
                        </div>
                        <div className="wash-billing-preview__total">
                          <span>Total Payable</span>
                          <strong>
                            ₹ {billingPreview.totalAmount.toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </strong>
                        </div>
                        {selectedBillMode === "gst" && !billingPreview.isGstRateValid && (
                          <p className="wash-billing-preview__warning">
                            Enter a GST rate between 0 and 100%.
                          </p>
                        )}
                        {selectedBillMode === "gst" && billingPreview.isGstRateValid && billingPreview.taxLabel === "GSTIN setup required" && (
                          <p className="wash-billing-preview__warning">
                            Add valid customer and business GSTINs before registering this GST bill.
                          </p>
                        )}
                      </section>
                    </div>

                    {form.customerId &&
                      form.paymentType === "immediate" &&
                      selectedCreditStatus &&
                      Math.abs(selectedCreditStatus.outstanding) >= 0.005 && (
                        <div
                          className="wash-credit-status wash-credit-status--compact erp-field-group--full"
                          role="status"
                          aria-live="polite"
                        >
                          {selectedCreditStatus.outstanding > 0 ? (
                            <span>
                              Previous amount still due:{" "}
                              <strong>₹{selectedCreditStatus.outstanding.toLocaleString("en-IN")}</strong>.
                              This counter payment is for today&apos;s wash; collect the previous due separately.
                            </span>
                          ) : selectedCreditStatus.outstanding < 0 ? (
                            <span>
                              Customer advance:{" "}
                              <strong>₹{Math.abs(selectedCreditStatus.outstanding).toLocaleString("en-IN")}</strong>.
                            </span>
                          ) : null}
                        </div>
                      )}

                    {form.customerId && form.paymentType === "credit" && (
                      <div
                        className="wash-credit-status wash-credit-status--compact erp-field-group--full"
                        role="status"
                        aria-live="polite"
                      >
                        {isCreditStatusLoading ? (
                          <span className="wash-credit-status__message">Checking customer due and credit limit…</span>
                        ) : selectedCreditStatusError ? (
                          <div className="wash-credit-status__error">
                            <span>{selectedCreditStatusError}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setCreditStatusError(null);
                                setCreditStatusRefreshKey((key) => key + 1);
                              }}
                            >
                              Retry
                            </button>
                          </div>
                        ) : selectedCreditStatus ? (
                          <>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "10px",
                                flexWrap: "wrap",
                                width: "100%",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                <span
                                  className="erp-pill"
                                  style={{
                                    background: isImmediatePaymentTerms ? "#fef2f2" : "#ecfdf5",
                                    color: isImmediatePaymentTerms ? "#b91c1c" : "#065f46",
                                    fontWeight: 700,
                                  }}
                                >
                                  {isImmediatePaymentTerms
                                    ? "Immediate (No Credit)"
                                    : (selectedCreditStatus.effectiveCreditDays || 0) > 0
                                      ? `${selectedCreditStatus.effectiveCreditDays} Days Credit`
                                      : "Credit Enabled"}
                                </span>
                                {!isImmediatePaymentTerms && (selectedCreditStatus.effectiveCreditDays || 0) > 0 && (() => {
                                  const due = new Date();
                                  due.setDate(due.getDate() + (selectedCreditStatus.effectiveCreditDays || 0));
                                  return (
                                    <span style={{ fontSize: "11.5px", color: "#475569" }}>
                                      Due by{" "}
                                      <strong style={{ color: "#0f172a" }}>
                                        {due.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                      </strong>
                                    </span>
                                  );
                                })()}
                              </div>
                              {canUpdateCustomer && !isImmediatePaymentTerms && creditLimitEditCustomerId !== selectedCreditCustomerId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCreditLimitDraft(
                                      selectedCreditStatus.creditLimit > 0
                                        ? String(selectedCreditStatus.creditLimit)
                                        : "",
                                    );
                                    setCreditLimitEditCustomerId(selectedCreditCustomerId);
                                  }}
                                  style={{
                                    padding: "4px 10px",
                                    borderRadius: "6px",
                                    border: "1px solid #cbd5e1",
                                    background: "#ffffff",
                                    color: "#0f172a",
                                    fontSize: "11.5px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  {selectedCreditStatus.creditLimit > 0 ? "Edit limit" : "Set limit"}
                                </button>
                              )}
                            </div>

                            {!isImmediatePaymentTerms && (
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
                                  gap: "8px",
                                  width: "100%",
                                  marginTop: "4px",
                                }}
                              >
                                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px", padding: "7px 9px" }}>
                                  <div style={{ fontSize: "10.5px", color: "#64748b", fontWeight: 600 }}>CREDIT LIMIT</div>
                                  <strong style={{ fontSize: "13px", color: "#0f172a" }}>
                                    {selectedCreditStatus.creditLimit > 0
                                      ? `₹${selectedCreditStatus.creditLimit.toLocaleString("en-IN")}`
                                      : "Not set"}
                                  </strong>
                                </div>
                                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px", padding: "7px 9px" }}>
                                  <div style={{ fontSize: "10.5px", color: "#64748b", fontWeight: 600 }}>
                                    {selectedCreditStatus.outstanding < 0 ? "ADVANCE" : "PREVIOUS DUE"}
                                  </div>
                                  <strong style={{ fontSize: "13px", color: selectedCreditStatus.outstanding < 0 ? "#047857" : "#0f172a" }}>
                                    ₹{Math.abs(selectedCreditStatus.outstanding).toLocaleString("en-IN")}
                                  </strong>
                                </div>
                                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px", padding: "7px 9px" }}>
                                  <div style={{ fontSize: "10.5px", color: "#64748b", fontWeight: 600 }}>CREDIT USED (AFTER)</div>
                                  <strong style={{ fontSize: "13px", color: exceedsCreditLimit ? "#b91c1c" : "#0f172a" }}>
                                    ₹{projectedCreditUsed.toLocaleString("en-IN")}
                                  </strong>
                                </div>
                                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px", padding: "7px 9px" }}>
                                  <div style={{ fontSize: "10.5px", color: "#64748b", fontWeight: 600 }}>AVAILABLE (AFTER)</div>
                                  <strong
                                    style={{
                                      fontSize: "13px",
                                      color: projectedCreditRemaining === null
                                        ? "#64748b"
                                        : exceedsCreditLimit
                                          ? "#b91c1c"
                                          : "#047857",
                                    }}
                                  >
                                    {projectedCreditRemaining === null
                                      ? "Not set"
                                      : `₹${projectedCreditRemaining.toLocaleString("en-IN")}`}
                                  </strong>
                                </div>
                              </div>
                            )}

                            {!isImmediatePaymentTerms && selectedCreditStatus.creditLimit > 0 && (() => {
                              const pct = Math.min(100, Math.round((projectedCreditUsed / selectedCreditStatus.creditLimit) * 100));
                              const barColor = exceedsCreditLimit ? "#dc2626" : pct >= 80 ? "#d97706" : "#059669";
                              return (
                                <div style={{ width: "100%", height: "5px", background: "#e2e8f0", borderRadius: "999px", overflow: "hidden" }}>
                                  <div style={{ width: `${pct}%`, height: "100%", background: barColor, transition: "width 0.2s ease" }} />
                                </div>
                              );
                            })()}

                            {isImmediatePaymentTerms ? (
                              <p className="wash-credit-status__after wash-credit-status__after--over">
                                This customer has Immediate payment terms, so credit is disabled. Choose Immediate payment or update Payment Terms on Customers.
                              </p>
                            ) : (
                              <>
                                {(selectedCreditStatus.overdueAmount || 0) > 0 && (
                                  <p className="wash-credit-status__after wash-credit-status__after--over">
                                    Overdue alert: ₹{(selectedCreditStatus.overdueAmount || 0).toLocaleString("en-IN")} across {selectedCreditStatus.overdueCount || 0} past-due credit bill{(selectedCreditStatus.overdueCount || 0) === 1 ? "" : "s"}.
                                  </p>
                                )}
                                {selectedCreditStatus.remaining === null && (
                                  <p className="wash-credit-status__message">
                                    Set a credit limit before registering this wash on credit.
                                  </p>
                                )}
                              </>
                            )}
                            {canUpdateCustomer && !isImmediatePaymentTerms && creditLimitEditCustomerId === selectedCreditCustomerId && (
                              <form className="wash-credit-status__limit-form" onSubmit={saveCreditLimit}>
                                <label htmlFor="wash-customer-credit-limit">Credit limit for this customer (₹)</label>
                                <input
                                  id="wash-customer-credit-limit"
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  required
                                  autoFocus
                                  value={creditLimitDraft}
                                  onChange={(event) => setCreditLimitDraft(event.target.value)}
                                  className="erp-input"
                                />
                                <span className="erp-field-hint">
                                  Credit usage decreases automatically as customer payments are recorded in Customer Ledger.
                                </span>
                                <div className="wash-credit-status__limit-actions">
                                  <Button
                                    type="submit"
                                    className="erp-btn erp-btn--primary"
                                    disabled={isSavingCreditLimit}
                                  >
                                    {isSavingCreditLimit ? "Saving…" : "Save limit"}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    className="erp-btn erp-btn--secondary"
                                    disabled={isSavingCreditLimit}
                                    onClick={() => setCreditLimitEditCustomerId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </form>
                            )}
                            {!editingEntry && !isImmediatePaymentTerms && billingPreview.totalAmount > 0 && selectedCreditStatus.remaining !== null && (
                              <p
                                className={`wash-credit-status__after ${exceedsCreditLimit
                                  ? "wash-credit-status__after--over"
                                  : ""
                                  }`}
                              >
                                {exceedsCreditLimit
                                  ? `Exceeds credit limit by ₹${projectedCreditOverage.toLocaleString("en-IN")}. Increase the limit or switch to Immediate payment.`
                                  : `Total due after wash: ₹${projectedCreditOutstanding.toLocaleString("en-IN")} · Payments in Customer Ledger automatically restore credit.`}
                              </p>
                            )}
                          </>
                        ) : null}
                      </div>
                    )}

                    <div className="erp-field-group">
                      <label>Driver Name</label>
                      <input
                        className="erp-input"
                        placeholder="e.g. Ramesh Singh"
                        value={String(form.driverName || "")}
                        onChange={(e) => setForm({ ...form, driverName: e.target.value })}
                      />
                    </div>

                    <div className={`erp-field-group ${fieldErrors.driverMobileNumber ? "erp-field-group--error" : ""}`}>
                      <label>Driver Phone Number</label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        pattern="[6-9][0-9]{9}"
                        className={`erp-input ${fieldErrors.driverMobileNumber ? "erp-input--error" : ""}`}
                        placeholder="98765 43210"
                        value={String(form.driverMobileNumber || "")}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
                          setForm({ ...form, driverMobileNumber: digits });
                          if (fieldErrors.driverMobileNumber) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.driverMobileNumber;
                              return next;
                            });
                          }
                        }}
                      />
                      {fieldErrors.driverMobileNumber && (
                        <span className="erp-field-error-msg">{fieldErrors.driverMobileNumber}</span>
                      )}
                    </div>
                  </div>

                  <div className="erp-drawer-footer">
                    <button
                      type="button"
                      className="erp-btn erp-btn--secondary"
                      onClick={closeDrawer}
                      disabled={isSubmitting}
                    >
                      Cancel
                    </button>
                    <Button type="submit" disabled={isSubmitting || creditSubmissionBlocked} className="erp-btn erp-btn--primary">
                      {isSubmitting
                        ? "Saving..."
                        : editingEntry
                          ? "Save Changes"
                          : "Register Wash Entry"}
                    </Button>
                  </div>
                </form>
              </ErpDrawer>

              {/* Quick Master Modals */}
              <QuickCustomerModal
                isOpen={showCustomerModal}
                onClose={() => setShowCustomerModal(false)}
                onSuccess={handleCustomerCreated}
                initialName={customerSearch}
              />


              <QuickVehicleModal
                isOpen={showVehicleModal}
                onClose={() => setShowVehicleModal(false)}
                onSuccess={handleVehicleCreated}
                initialVehicleNumber={vehicleSearch}
                initialCustomerId={String(form.customerId || "")}
                customers={customers}
              />

              <QuickWashTypeModal
                isOpen={showWashTypeModal}
                onClose={() => setShowWashTypeModal(false)}
                onSuccess={handleWashTypeCreated}
                initialName={washTypeSearch}
              />

              <QuickEmployeeModal
                isOpen={showEmployeeModal}
                onClose={() => setShowEmployeeModal(false)}
                onSuccess={handleEmployeeCreated}
                initialName={employeeSearch}
              />

              <QuickBankAccountModal
                isOpen={showBankModal}
                onClose={() => setShowBankModal(false)}
                onSuccess={handleBankAccountCreated}
                initialName={bankSearch}
              />
            </div>
            );
}
