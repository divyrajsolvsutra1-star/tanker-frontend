import { useCallback, useEffect, useMemo, useState } from "react";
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
import { ApiError, apiRequest, deleteBusinessResource, getBusinessResource } from "@/lib/api";
import {
  QuickCustomerModal,
  QuickVehicleModal,
  QuickWashTypeModal,
  QuickWashAreaModal,
  QuickEmployeeModal,
  QuickBankAccountModal,
} from "@/components/quick-masters";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { useAuth } from "@/lib/auth-context";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { toast } from "react-toastify";

type Item = Record<string, unknown>;
type WashStatus = "all" | "booked" | "washing" | "completed" | "delivered" | "cancelled";

const PAYMENT_FILTER_OPTIONS = [
  { value: "all", label: "All payment methods" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI / Online" },
  { value: "bank", label: "Bank Card / Transfer" },
  { value: "credit", label: "Credit / Ledger" },
];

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
  const [draftWashStatusFilter, setDraftWashStatusFilter] = useState<WashStatus>("all");
  const [draftWashTypeFilter, setDraftWashTypeFilter] = useState("all");
  const [draftPaymentFilter, setDraftPaymentFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [tableDateRange, setTableDateRange] = useState({ from: "", to: "" });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  // Set when the drawer is editing an existing entry rather than creating one.
  const [editingEntry, setEditingEntry] = useState<Item | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);

  // Quick Master Modals State
  const router = useRouter();
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [showWashTypeModal, setShowWashTypeModal] = useState(false);
  const [showWashAreaModal, setShowWashAreaModal] = useState(false);
  const [washTypeSearch, setWashTypeSearch] = useState("");
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankSearch, setBankSearch] = useState("");

  const [form, setForm] = useState<Record<string, string | number | boolean | undefined>>({
    paymentType: "immediate",
    paymentMethod: "cash",
    status: "booked",
  });
  const [loading, setLoading] = useState(true);
  // Business profile printed on receipts, configured under Settings.
  const [business, setBusiness] = useState<{ businessName?: string; address?: string; phone?: string }>({});
  // Live credit position for the customer chosen in the form.
  const [creditStatus, setCreditStatus] = useState<{
    customerId: string;
    creditLimit: number;
    outstanding: number;
    remaining: number | null;
  } | null>(null);
  const [creditStatusError, setCreditStatusError] = useState<{
    customerId: string;
    message: string;
  } | null>(null);
  const [creditStatusRefreshKey, setCreditStatusRefreshKey] = useState(0);

  useEffect(() => {
    const id = form.customerId ? String(form.customerId) : "";
    if (!id) return;
    let active = true;
    apiRequest<{ creditLimit: number; outstanding: number; remaining: number | null }>(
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
    setLoading(true);
    try {
      const r = await apiRequest<{ items: Item[] }>("wash-entries?limit=100");
      setItems(r.items || []);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not load wash entries.");
    } finally {
      setLoading(false);
    }
  }, []);

  // The queue changes constantly, so keep this list in sync with the server.
  useAutoRefresh(load, { intervalMs: 45_000 });

  useEffect(() => {
    void Promise.resolve().then(load);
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

  function handleCustomerCreated(newCust: Item) {
    const cid = String(newCust._id || newCust.id || "");
    if (!cid) return;
    setCustomers((prev) => [newCust, ...prev.filter((c) => String(c._id || c.id) !== cid)]);
    setForm((prev) => ({ ...prev, customerId: cid }));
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
    if (!form.paymentType) {
      errors.paymentType = "Payment terms is required.";
    }
    if (form.paymentType === "immediate" && !form.paymentMethod) {
      errors.paymentMethod = "Payment method is required for immediate counter payment.";
    }
    if (
      form.paymentType === "immediate" &&
      (form.paymentMethod === "bank" || form.paymentMethod === "upi") &&
      !form.bankAccountId
    ) {
      errors.bankAccountId = "Deposit bank account is required for bank or UPI payments.";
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
    setIsSubmitting(true);
    try {
      const employeeIds = form.employeeId ? [String(form.employeeId)] : [];

      if (editingEntry) {
        // Only the operational fields are editable; the server rejects changes
        // to charge, payment or customer once the entry is posted.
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
      setForm({ paymentType: "immediate", paymentMethod: "cash", status: "booked" });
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
      setIsSubmitting(false);
    }
  }

  function refId(value: unknown): string {
    if (value && typeof value === "object") return String((value as { _id?: string })._id ?? "");
    return String(value ?? "");
  }

  function openCreateDrawer() {
    setEditingEntry(null);
    setForm({ paymentType: "immediate", paymentMethod: "cash", status: "booked" });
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

  /** Opens the slip window synchronously, inside the click that asked for it. */
  function openSlipWindow(format: "thermal" | "a4") {
    return window.open(
      "",
      "",
      format === "thermal" ? "width=420,height=600" : "width=850,height=800",
    );
  }

  async function updateStatus(id: string, newStatus: string, note?: string) {
    try {
      const res = await apiRequest<{ item: Item }>(`wash-entries/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus, note }),
      });
      toast.success(`Entry status updated to ${newStatus}.`);
      await load();
      return res.item;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not update status.");
      return null;
    }
  }

  /**
   * Handing the vehicle over is the point the driver gets their slip, so the
   * thermal receipt is printed automatically on delivery. The row already in
   * the table carries the populated customer/vehicle/wash-type refs that the
   * PATCH response does not, so the slip is built from it.
   */
  async function deliverAndPrint(row: Item) {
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
   * Browsers only allow window.open from inside a click. When the slip is
   * printed after an await (delivery), the caller opens the window first and
   * passes it in here - otherwise the popup is blocked and nothing prints.
   */
  function printReceipt(
    r: Item,
    format: "thermal" | "a4" = "thermal",
    targetWindow?: Window | null,
  ) {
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
      vehicleOwner && typeof vehicleOwner === "object"
        ? String(vehicleOwner.name || "")
        : "";
    const washType =
      typeof r.washTypeId === "object" && r.washTypeId
        ? (r.washTypeId as { name: string }).name
        : "-";
    // Which bay runs this wash, the token it was given there, and when its
    // turn is estimated to start. Printed so the driver knows where to wait.
    const washArea = washAreaNameOf(r);
    const areaToken = Number(r.areaTokenNumber) || 0;
    const slipEta = queueEta.map[String(r._id)];
    const slipStatus = String(r.status || "");
    const isWaiting = slipStatus === "booked" || slipStatus === "washing";
    const turnText =
      isWaiting && slipEta
        ? slipStatus === "washing"
          ? `In the bay now (ready approx. ${hhmm(slipEta.ready)})`
          : `Approx. ${hhmm(slipEta.start)} (ready approx. ${hhmm(slipEta.ready)})`
        : "";
    const queuePosition = isWaiting && slipEta ? slipEta.position : 0;
    const employeesList = Array.isArray(r.employeeIds)
      ? r.employeeIds.map((e) => (typeof e === "object" && e ? (e as { name: string }).name : String(e))).join(", ")
      : "-";
    const entryDate = r.entryDate ? new Date(String(r.entryDate)).toLocaleString("en-IN") : new Date().toLocaleString("en-IN");
    const amount = Number(r.savedRate || 0).toLocaleString("en-IN");
    const bizName = business.businessName || "";
    const bizAddress = business.address || "";
    const bizPhone = business.phone || "";

    // Credit limit / remaining, from the snapshot taken when the entry was made.
    const snap = r.creditSnapshot as { limit?: number; remainingAfter?: number | null } | undefined;
    const showCredit = String(r.paymentType) === "credit" && snap && Number(snap.limit) > 0;
    const creditThermal = showCredit
      ? `<div class="row"><span>Credit Limit:</span><span>₹ ${Number(snap!.limit).toLocaleString("en-IN")}</span></div>` +
        `<div class="row"><span>Credit Remaining:</span><strong>₹ ${Number(snap!.remainingAfter ?? 0).toLocaleString("en-IN")}</strong></div>`
      : "";
    const creditA4 = showCredit
      ? `<div class="row" style="display:flex;justify-content:space-between;margin-top:6px;"><span>Credit Limit:</span><span>₹ ${Number(snap!.limit).toLocaleString("en-IN")}</span></div>` +
        `<div class="row" style="display:flex;justify-content:space-between;"><span>Credit Remaining After This Wash:</span><strong>₹ ${Number(snap!.remainingAfter ?? 0).toLocaleString("en-IN")}</strong></div>`
      : "";

    const thermalCss = `
      body { font-family: 'Montserrat', sans-serif; width: 72mm; margin: 0 auto; padding: 12px; font-size: 12px; line-height: 1.3; color: #000; }
      .header { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 8px; margin-bottom: 8px; }
      .header h2 { margin: 0 0 4px; font-size: 15px; text-transform: uppercase; }
      .header p { margin: 2px 0; font-size: 11px; }
      .row { display: flex; justify-content: space-between; margin: 4px 0; }
      .divider { border-top: 1px dashed #000; margin: 8px 0; }
      .total-row { font-size: 14px; font-weight: bold; }
      .notice { text-align: center; font-size: 10px; margin-top: 10px; font-style: italic; }
      @media print { body { width: 72mm; margin: 0; padding: 4px; } }
    `;

    const a4Css = `
      body { font-family: 'Montserrat', sans-serif; max-width: 750px; margin: 20px auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 13.5px; color: #1e293b; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px; }
      .header h1 { margin: 0; font-size: 22px; color: #0f172a; }
      .header p { margin: 4px 0; color: #64748b; font-size: 12.5px; }
      .badge { display: inline-block; padding: 4px 10px; background: #e2e8f0; border-radius: 4px; font-weight: bold; font-size: 12px; }
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
      .box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 14px; border-radius: 6px; }
      .box strong { display: block; font-size: 11px; color: #64748b; text-transform: uppercase; margin-bottom: 4px; }
      .table { width: 100%; border-collapse: collapse; margin: 20px 0; }
      .table th { background: #f1f5f9; padding: 10px; text-align: left; border-bottom: 2px solid #cbd5e1; font-size: 12px; }
      .table td { padding: 12px 10px; border-bottom: 1px solid #e2e8f0; }
      .total-box { margin-left: auto; width: 280px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 14px; margin-top: 10px; }
      .total-row { display: flex; justify-content: space-between; font-size: 16px; font-weight: bold; color: #0f172a; }
      .notice { margin-top: 30px; text-align: center; color: #64748b; font-size: 11.5px; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
      @media print { body { border: none; padding: 0; margin: 0; max-width: 100%; } }
    `;

    const html = format === "thermal" ? `
      <!DOCTYPE html><html><head><meta charset="utf-8"><title>Slip #${String(r.entryNumber)}</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap" rel="stylesheet"><style>${thermalCss}</style></head>
      <body>
        <div class="header">
          ${bizName ? `<h2>${bizName}</h2>` : ""}
          ${bizAddress ? `<p>${bizAddress}</p>` : ""}
          ${bizPhone ? `<p>Ph: ${bizPhone}</p>` : ""}
        </div>
        <div class="row"><span>Slip No:</span><strong>#${String(r.entryNumber)}</strong></div>
        <div class="row"><span>Date/Time:</span><span>${entryDate}</span></div>
        <div class="divider"></div>
        <div class="row"><span>Customer:</span><strong>${customer}</strong></div>
        <div class="row"><span>Vehicle No:</span><strong>${vehicle}</strong></div>
        ${vehicleCompany ? `<div class="row"><span>Truck Company:</span><strong>${vehicleCompany}</strong></div>` : ""}
        ${vehicleMake ? `<div class="row"><span>Truck Make:</span><span>${vehicleMake}</span></div>` : ""}
        <div class="row"><span>Driver:</span><span>${String(r.driverName || "-")} (${String(r.driverMobileNumber || "-")})</span></div>
        <div class="row"><span>Service:</span><span>${washType}</span></div>
        <div class="row"><span>Wash Area:</span><strong>${washArea}</strong></div>
        ${areaToken ? `<div class="row"><span>Token No:</span><strong>#${areaToken}</strong></div>` : ""}
        ${queuePosition ? `<div class="row"><span>Queue No:</span><span>${queuePosition} in line</span></div>` : ""}
        ${turnText ? `<div class="row"><span>Your Turn:</span><span>${turnText}</span></div>` : ""}
        ${employeesList !== "-" ? `<div class="row"><span>Washers:</span><span>${employeesList}</span></div>` : ""}
        <div class="divider"></div>
        <div class="row total-row"><span>Wash Charge:</span><span>₹ ${amount}</span></div>
        <div class="row"><span>Payment:</span><span>${String(r.paymentType).toUpperCase()} ${r.paymentMethod ? `(${String(r.paymentMethod).toUpperCase()})` : ""}</span></div>
        ${creditThermal}
        <div class="row"><span>Status:</span><span>${String(r.status).toUpperCase()}</span></div>
        <div class="notice">
          *** Normal Service / Wash Slip ***<br/>
          (Not a GST tax invoice)
        </div>
        <script>window.onload=()=>window.print();<\/script>
      </body></html>
    ` : `
      <!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt #${String(r.entryNumber)}</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap" rel="stylesheet"><style>${a4Css}</style></head>
      <body>
        <div class="header">
          <div>
            ${bizName ? `<h1>${bizName}</h1>` : ""}
            ${bizAddress ? `<p>${bizAddress}</p>` : ""}
            ${bizPhone ? `<p>Phone: ${bizPhone}</p>` : ""}
          </div>
          <div style="text-align: right;">
            <span class="badge">WASH RECEIPT</span>
            <h3 style="margin: 6px 0 0; color: #0f172a;">#${String(r.entryNumber)}</h3>
            <p style="margin: 2px 0;">${entryDate}</p>
          </div>
        </div>

        <div class="grid">
          <div class="box">
            <strong>Customer / Company</strong>
            <div style="font-size: 15px; font-weight: bold; color: #0f172a;">${customer}</div>
            <div style="color: #64748b; font-size: 12px; margin-top: 4px;">Terms: ${String(r.paymentType).toUpperCase()}</div>
          </div>
          <div class="box">
            <strong>Wash Area &amp; Queue</strong>
            <div style="font-size: 15px; font-weight: bold; color: #0f172a;">${washArea}</div>
            <div style="color: #475569; font-size: 12.5px; margin-top: 4px;">${areaToken ? `Token #${areaToken}` : "Token not assigned"}${queuePosition ? ` | ${queuePosition} in line` : ""}</div>
            ${turnText ? `<div style="color: #475569; font-size: 12.5px; margin-top: 4px;">Your turn: ${turnText}</div>` : ""}
          </div>
          <div class="box">
            <strong>Tanker & Driver Details</strong>
            <div style="font-size: 15px; font-weight: bold; color: #0f172a;">Vehicle: ${vehicle}${vehicleMake ? ` (${vehicleMake})` : ""}</div>
            ${vehicleCompany ? `<div style="color: #475569; font-size: 12.5px; margin-top: 4px;">Truck Company: ${vehicleCompany}</div>` : ""}
            <div style="color: #475569; font-size: 12.5px; margin-top: 4px;">Driver: ${String(r.driverName || "-")} | Mob: ${String(r.driverMobileNumber || "-")}</div>
          </div>
        </div>

        <table class="table">
          <thead>
            <tr>
              <th>Description / Wash Service</th>
              <th>Assigned Washers</th>
              <th>Payment Mode</th>
              <th style="text-align: right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>${washType}</strong></td>
              <td>${employeesList}</td>
              <td>${String(r.paymentType).toUpperCase()} ${r.paymentMethod ? `(${String(r.paymentMethod).toUpperCase()})` : ""}</td>
              <td style="text-align: right; font-weight: bold; color: #0f766e;">₹ ${amount}</td>
            </tr>
          </tbody>
        </table>

        <div class="total-box">
          <div class="total-row">
            <span>Total Payable:</span>
            <span>₹ ${amount}</span>
          </div>
          ${creditA4}
          <div style="font-size: 12px; color: #64748b; margin-top: 6px; text-align: right;">
            Wash Status: <strong style="color: #0f172a; text-transform: uppercase;">${String(r.status)}</strong>
          </div>
        </div>

        <div class="notice">
          This receipt is an operational tanker wash service receipt. As per proposal, this is not a GST tax invoice.<br/>
          Thank you for choosing Tanker Wash Services!
        </div>
        <script>window.onload=()=>window.print();<\/script>
      </body></html>
    `;

    const win = targetWindow ?? openSlipWindow(format);
    if (win) {
      win.document.write(html);
      win.document.close();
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
  ];

  const filteredItems = useMemo(() => {
    return items.filter((row) => {
      const st = String(row.status || "").toLowerCase();
      if (activeTab !== "all" && st !== activeTab) return false;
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
      if (!search) return true;
      const q = search.toLowerCase();
      const num = String(row.entryNumber || "");
      const cust = String((row.customerId as { name?: string })?.name || row.customerId || "").toLowerCase();
      const veh = String((row.vehicleId as { vehicleNumber?: string })?.vehicleNumber || row.vehicleId || "").toLowerCase();
      return num.includes(q) || cust.includes(q) || veh.includes(q);
    });
  }, [items, activeTab, washTypeFilter, paymentFilter, search]);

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
  const cancelledCount = useMemo(
    () => items.filter((r) => String(r.status).toLowerCase() === "cancelled").length,
    [items]
  );
  const washStatusTabs: { id: WashStatus; label: string; count: number }[] = [
    { id: "all", label: "All Washes", count: items.length },
    { id: "booked", label: "Booked Queue", count: bookedCount },
    { id: "washing", label: "Washing Bay", count: activeWashCount },
    { id: "completed", label: "Ready", count: completedCount },
    { id: "delivered", label: "Delivered", count: deliveredCount },
    { id: "cancelled", label: "Cancelled", count: cancelledCount },
  ];
  const totalRevenue = useMemo(
    () => items.reduce((acc, r) => acc + Number(r.savedRate || 0), 0),
    [items]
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
        label: `${area.name} — free ${hhmm(area.freeAt)}${
          area.waiting > 0 ? ` · ${area.waiting} waiting` : " · empty"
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



 const stats = [
    { label: user?.employeeId ? "MY ASSIGNED JOBS" : "TOTAL ENTRIES", value: items.length },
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
          label: "TOTAL BILLED AMOUNT",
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
      header: "Wash Service",
      cell: (r: Item) => {
        const w = r.washTypeId as { name?: string } | undefined;
        const washers = Array.isArray(r.employeeIds)
          ? (r.employeeIds as { name?: string }[])
              .map((e) => (e && typeof e === "object" ? e.name : undefined))
              .filter(Boolean)
          : [];
        return (
          <div>
            <span style={{ display: "block", color: "#0f172a" }}>{w?.name || "-"}</span>
            {washers.length > 0 && (
              <span style={{ fontSize: "11px", color: "#64748b" }}>
                {washers.length === 1 ? washers[0] : `${washers.length} washers`}
              </span>
            )}
          </div>
        );
      },
    },
    ...(canSeePrices ? [
    {
      id: "charge",
      header: "Charge",
      align: "right" as const,
      cell: (r: Item) => {
        const rate = Number(r.savedRate || 0);
        // A zero charge means no rate is configured for this customer + wash
        // type, so flag it rather than showing a bare "₹ 0".
        if (rate === 0) {
          return (
            <span
              title="No rate is configured for this customer and wash type. Set it under Wash Types."
              style={{ color: "#b45309", fontWeight: 600, fontSize: "12px", whiteSpace: "nowrap" }}
            >
              ₹ 0 · rate not set
            </span>
          );
        }
        return (
          <span className="erp-cell-number" style={{ color: "#0f766e", fontWeight: 600 }}>
            ₹ {rate.toLocaleString("en-IN")}
            {r.rateModified ? (
              <span
                title="This rate was overridden at entry time."
                style={{ color: "#b45309", fontSize: "11px", marginLeft: "4px" }}
              >
                ●
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: "payment",
      header: "Payment",
      cell: (r: Item) => {
        const isCredit = String(r.paymentType).toLowerCase() === "credit";
        return (
          <span className={`erp-pill ${isCredit ? "erp-pill--individual" : "erp-pill--company"}`}>
            {isCredit ? "Credit / Ledger" : `Immediate (${String(r.paymentMethod || "—")})`}
          </span>
        );
      },
    },
    ] : []),
    {
      id: "eta",
      header: "Bay & Queue ETA",
      cell: (r: Item) => {
        const eta = queueEta.map[String(r._id)];
        const st = String(r.status || "");
        const areaName = washAreaNameOf(r);
        const token = Number(r.areaTokenNumber) || 0;
        if (!eta || (st !== "booked" && st !== "washing")) {
          return (
            <div>
              <span style={{ display: "block", fontSize: "11.5px", color: "#475569" }}>
                {areaName}
              </span>
              <span style={{ color: "#cbd5e1" }}>—</span>
            </div>
          );
        }
        return (
          <div
            className={`wash-queue-eta wash-queue-eta--${st}`}
            title={`${areaName}: ${st === "washing" ? "washing now" : `estimated start ${hhmm(eta.start)}`}; ready around ${hhmm(eta.ready)}`}
          >
            <span className="wash-queue-eta__label">
              {areaName} · {st === "washing" ? "IN BAY" : `NO. ${eta.position} IN LINE`}
            </span>
            <strong>{st === "washing" ? "Washing now" : hhmm(eta.start)}</strong>
            <span className="wash-queue-eta__ready">
              Ready {hhmm(eta.ready)}{token ? ` · Token ${token}` : ""}
            </span>
          </div>
        );
      },
    },
    {
      id: "status",
      header: "Wash Status",
      cell: (r: Item) => {
        const st = String(r.status || "booked");
        const reason = st === "cancelled" ? cancellationReason(r) : "";
        return (
          <div className="wash-status-cell">
            <ErpStatusBadge status={st} label={st.toUpperCase()} />
            {st === "cancelled" && (
              <span className="wash-cancel-reason" title={reason || undefined}>
                <strong>Reason:</strong> {reason || "Not recorded"}
              </span>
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
        const actionItems: RowActionItem[] = [];
        if (canUpdateStatus && st === "washing") {
          actionItems.push({
            label: "Mark Completed",
            title: "Mark the wash finished and ready for handover",
            onClick: () => {
              void updateStatus(id, "completed");
            },
          });
        }
        if (canUpdateStatus && !user?.employeeId && st === "completed") {
          actionItems.push({
            label: "Deliver & Print",
            title: "Hand over the vehicle and print the thermal slip",
            onClick: () => {
              void deliverAndPrint(r);
            },
          });
        }
        if (canPrintReceipt) {
          actionItems.push({
            label: "A4 print",
            title: "Print A4 receipt",
            onClick: () => printReceipt(r, "a4"),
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
                title="Print thermal slip (72mm)"
                aria-label="Print thermal slip"
                onClick={() => printReceipt(r, "thermal")}
              >
                <PrintIcon size={16} />
              </button>
            )}
            {canUpdateStatus && st === "booked" && (
              <button
                type="button"
                className="erp-action-btn erp-action-btn--edit"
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
      ...(canSeePrices ? ["Rate (₹)", "Payment Type", "Payment Method"] : []),
      "Status",
      "Date",
    ];
    const rows = filteredItems.map((r) => {
      const c = r.customerId as { name?: string } | undefined;
      const v = r.vehicleId as { vehicleNumber?: string } | undefined;
      const w = r.washTypeId as { name?: string } | undefined;
      return [
        `#${String(r.entryNumber || "")}`,
        c?.name || String(r.customerId || "-"),
        v?.vehicleNumber || String(r.vehicleId || "-"),
        w?.name || String(r.washTypeId || "-"),
        ...(canSeePrices
          ? [
              Number(r.savedRate || 0),
              String(r.paymentType || "").toUpperCase(),
              String(r.paymentMethod || "-"),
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
      { id: "number", header: "Entry No", align: "left" },
      { id: "customer", header: "Customer", align: "left" },
      { id: "vehicle", header: "Vehicle No", align: "left" },
      { id: "service", header: "Wash Service", align: "left" },
      ...(canSeePrices
        ? [
            { id: "payment", header: "Payment", align: "left" as const },
            { id: "charge", header: "Amount (₹)", align: "right" as const },
          ]
        : []),
      { id: "status", header: "Status", align: "center" },
    ];
    const printRows = filteredItems.map((r) => {
      const c = r.customerId as { name?: string } | undefined;
      const v = r.vehicleId as { vehicleNumber?: string } | undefined;
      const w = r.washTypeId as { name?: string } | undefined;
      return [
        `#${String(r.entryNumber || "")}`,
        c?.name || String(r.customerId || "-"),
        v?.vehicleNumber || String(r.vehicleId || "-"),
        w?.name || "-",
        ...(canSeePrices
          ? [
              String(r.paymentType || "").toUpperCase(),
              `₹ ${Number(r.savedRate || 0).toLocaleString("en-IN")}`,
            ]
          : []),
        String(r.status || "").toUpperCase(),
      ];
    });
    const totalAmount = filteredItems.reduce((acc, r) => acc + Number(r.savedRate || 0), 0);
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
        { label: "Total Washes", value: filteredItems.length },
        ...(canSeePrices
          ? [{ label: "Total Revenue Value", value: `₹ ${totalAmount.toLocaleString("en-IN")}` }]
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

      <ErpStatsGrid stats={stats} />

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
          (paymentFilter === "all" ? 0 : 1)
        }
        onFilterOpen={() => {
          setDraftWashStatusFilter(activeTab);
          setDraftWashTypeFilter(washTypeFilter);
          setDraftPaymentFilter(paymentFilter);
        }}
        onClearFilters={() => {
          setDraftWashStatusFilter("all");
          setDraftWashTypeFilter("all");
          setDraftPaymentFilter("all");
        }}
        onApplyFilters={() => {
          setActiveTab(draftWashStatusFilter);
          setWashTypeFilter(draftWashTypeFilter);
          setPaymentFilter(draftPaymentFilter);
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

      {/* Wash Entry Slide-over Drawer with Custom Selects */}
      <ErpDrawer
        isOpen={isDrawerOpen}
        onClose={closeDrawer}
        title={editingEntry ? `Edit Wash Entry #${String(editingEntry.entryNumber)}` : "New Tanker Wash Check-In"}
        subtitle={
          editingEntry
            ? "Correct the vehicle, driver or assigned washers. Charge and payment are fixed once posted."
            : "Record entry details, select vehicle, choose wash service and payment method."
        }
      >
        <form className="erp-drawer-form" onSubmit={submit} noValidate>
          {editingEntry && (
            <div className="erp-alert erp-alert--info" role="status" style={{ marginBottom: "14px" }}>
              Charge, payment method and customer cannot change after posting, because the accounting
              entries are already in the books. To change those, cancel this entry and create a new one.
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
                  setForm((prev) => ({ ...prev, customerId: val, vehicleId: "" }));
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

            {/* Which bay this tanker goes to. Defaults to the bay that frees up
                soonest; any other bay running the same service is allowed. */}
            {!editingEntry && selectedAreaPreview && (
              <div className="erp-field-group">
                <label>Wash Area</label>
                <ErpSelect
                  value={effectiveWashAreaId}
                  options={washAreaOptions}
                  placeholder={
                    washAreaOptions.length === 0
                      ? "No bay runs this service — add one"
                      : "Select wash area..."
                  }
                  onChange={(val) => setForm((prev) => ({ ...prev, washAreaId: val }))}
                  onAddNew={() => setShowWashAreaModal(true)}
                  addNewLabel="Add Wash Area"
                />
                <span className="erp-field-hint">
                  {selectedAreaPreview.mapped
                    ? `Choose a bay for this wash. Defaults to the one that frees up first${
                        selectedAreaPreview.alternatives > 1
                          ? ` of ${selectedAreaPreview.alternatives} running this service`
                          : ""
                      }.`
                    : "This service is not mapped to a bay yet — it shares the common queue."}
                </span>
              </div>
            )}

            {/* One compact strip: the queue this tanker joins and when. */}
            {selectedAreaPreview && !editingEntry && (
              <div className="erp-field-group erp-field-group--full">
                <div
                  className={`wash-area-strip ${
                    selectedAreaPreview.mapped ? "" : "wash-area-strip--unmapped"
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
                        if ((val === "bank" || val === "upi") && !next.bankAccountId && bankOptions.length > 0) {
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

                {["bank", "upi"].includes(String(form.paymentMethod)) ? (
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
            ) : (
              <div
                className="erp-field-group"
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "flex-start",
                  marginTop: "24px",
                }}
              >
                <label style={{ display: "flex", gap: "8px", alignItems: "center", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={Boolean(form.creditApproved)}
                    onChange={(e) => setForm({ ...form, creditApproved: e.target.checked })}
                  />
                  <span>Authorize Credit Outstanding</span>
                </label>
              </div>
            )}

            {form.paymentType === "credit" && form.customerId && (
              <div
                className="wash-credit-status erp-field-group--full"
                role="status"
                aria-live="polite"
              >
                <div className="wash-credit-status__heading">Customer credit position</div>
                {isCreditStatusLoading ? (
                  <p className="wash-credit-status__message">Loading current credit balance…</p>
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
                    <div className="wash-credit-status__grid">
                      <div className="wash-credit-status__metric">
                        <span>Credit limit</span>
                        <strong>
                          {selectedCreditStatus.creditLimit > 0
                            ? `₹${selectedCreditStatus.creditLimit.toLocaleString("en-IN")}`
                            : "Not set"}
                        </strong>
                      </div>
                      <div className="wash-credit-status__metric">
                        <span>Outstanding</span>
                        <strong>₹{selectedCreditStatus.outstanding.toLocaleString("en-IN")}</strong>
                      </div>
                      <div
                        className={`wash-credit-status__metric ${
                          selectedCreditStatus.remaining !== null && selectedCreditStatus.remaining < 0
                            ? "wash-credit-status__metric--over"
                            : "wash-credit-status__metric--available"
                        }`}
                      >
                        <span>Credit remaining</span>
                        <strong>
                          {selectedCreditStatus.remaining === null
                            ? "Not configured"
                            : `₹${selectedCreditStatus.remaining.toLocaleString("en-IN")}`}
                        </strong>
                      </div>
                    </div>
                    {selectedCreditStatus.remaining === null ? (
                      <p className="wash-credit-status__message">
                        No credit limit is configured for this customer.
                      </p>
                    ) : !editingEntry && Number(form.savedRate) > 0 ? (
                      <p
                        className={`wash-credit-status__after ${
                          selectedCreditStatus.remaining - Number(form.savedRate) < 0
                            ? "wash-credit-status__after--over"
                            : ""
                        }`}
                      >
                        After this wash: ₹
                        {(selectedCreditStatus.remaining - Number(form.savedRate)).toLocaleString("en-IN")} remaining
                        {selectedCreditStatus.remaining - Number(form.savedRate) < 0 &&
                          " — credit limit exceeded; manager authorization required."}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="wash-credit-status__message">
                    Select a customer to see their available credit.
                  </p>
                )}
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
            <Button type="submit" disabled={isSubmitting} className="erp-btn erp-btn--primary">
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

      <QuickWashAreaModal
        isOpen={showWashAreaModal}
        onClose={() => setShowWashAreaModal(false)}
        initialWashTypeIds={form.washTypeId ? [String(form.washTypeId)] : []}
        onSuccess={(created) => {
          const newId = String(created._id || "");
          setWashAreas((prev) => [created, ...prev.filter((a) => String(a._id) !== newId)]);
          if (newId) setForm((prev) => ({ ...prev, washAreaId: newId }));
        }}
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
