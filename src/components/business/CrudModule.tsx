import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Button from "@/components/common/Button";
import DataTable from "@/components/common/DataTable";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid, { StatItem } from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpDrawer from "@/components/common/ErpDrawer";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import ErpSelect from "@/components/common/ErpSelect";
import ErpDatePicker from "@/components/common/ErpDatePicker";
import {
  AlertTriangleIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
} from "@/components/common/Icons";
import ErpRowActions from "@/components/common/ErpRowActions";
import {
  exportToCsv,
  exportToExcel,
  printDataDocument,
  printRecordDocument,
  PrintColumn,
} from "@/lib/export-utils";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import {
  ApiError,
  createBusinessResource,
  deleteBusinessResource,
  getBusinessResource,
  updateBusinessResource,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format";
import { toast } from "react-toastify";

export type CrudField = {
  name: string;
  label: string;
  type?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  min?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  inputMode?: "text" | "numeric" | "tel" | "email";
  /** Overrides the generated "Enter <label>..." hint. */
  placeholder?: string;
  helpText?: string;
  /** Render in the form only; do not send to the record API or show in exports. */
  formOnly?: boolean;
  autoGenerateFrom?: string;
  generateValue?: (sourceValue: string) => string;
  getInitialValue?: (record: Record<string, unknown>) => string | number | undefined;
  validationMessage?: string;
  visibleWhen?: (formValues: Record<string, string | number>) => boolean;
  requiredWhen?: (
    formValues: Record<string, string | number>,
    editingId: string | null,
  ) => boolean;
  updateValues?: (
    value: string | number,
    formValues: Record<string, string | number>,
  ) => Record<string, string | number>;
  validate?: (
    value: string | number | undefined,
    formValues: Record<string, string | number>,
    items: Record<string, unknown>[],
    editingId: string | null
  ) => string | null | undefined;
  onAddNew?: (searchQuery?: string) => void;
  addNewLabel?: string;
};

type Props = {
  title: string;
  description: string;
  path: string;
  fields: CrudField[];
  /** Permission module this screen belongs to, e.g. "customers". Defaults to path. */
  module?: string;
  registerSetValue?: (setter: (fieldName: string, value: string | number) => void) => void;
  registerOpenCreate?: (opener: () => void) => void;
  externalValues?: Record<string, string | number>;
  onSaved?: (
    record: Record<string, unknown>,
    formValues: Record<string, string | number>,
  ) => Promise<string | void>;
};

export default function CrudModule({
  title,
  description,
  path,
  fields,
  module: propModule,
  registerSetValue,
  registerOpenCreate,
  externalValues,
  onSaved,
}: Props) {
  const permissionModule = propModule || (path === "expense-categories" ? "expenses" : path);
  const { can, viewScope } = useAuth();
  const canCreate = can(permissionModule, "create");
  const canUpdate = can(permissionModule, "update");
  const canDelete = can(permissionModule, "delete");
  const scope = viewScope(permissionModule);
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [form, setForm] = useState<Record<string, string | number>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState({ from: "", to: "" });
  const [activeTab, setActiveTab] = useState<"all" | "active" | "inactive">("all");
  const [activeTabDraft, setActiveTabDraft] = useState<"all" | "active" | "inactive">("all");
  const [loading, setLoading] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [manuallyEditedFields, setManuallyEditedFields] = useState<Record<string, boolean>>({});
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  const setFieldValue = useCallback((fieldName: string, value: string | number) => {
    setForm((prev) => ({ ...prev, [fieldName]: value }));
  }, []);

  useEffect(() => {
    registerSetValue?.(setFieldValue);
  }, [registerSetValue, setFieldValue]);

  useEffect(() => {
    if (externalValues && Object.keys(externalValues).length > 0) {
      setForm((prev) => ({ ...prev, ...externalValues }));
    }
  }, [externalValues]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getBusinessResource<Record<string, unknown>>(path, {
        search,
        limit: 100,
      });
      setItems("items" in result ? result.items : []);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not load records.");
    } finally {
      setLoading(false);
    }
  }, [path, search]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  // No manual Refresh button: the list re-reads itself when another screen
  // writes data and when this tab regains focus.
  useAutoRefresh(load, { intervalMs: 0 });

  useEffect(() => {
    if (!pendingDeleteId) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setPendingDeleteId(null);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingDeleteId]);

  // Tab Filtering
  const filteredItems = useMemo(() => {
    if (activeTab === "all") return items;
    return items.filter((row) => {
      const status = String(row.status ?? row.active ?? "active").toLowerCase();
      if (activeTab === "active") return status === "active" || status === "true";
      return status === "inactive" || status === "false";
    });
  }, [items, activeTab]);

  // KPI Metrics
  const activeCount = useMemo(() => {
    return items.filter((r) => {
      const s = String(r.status ?? r.active ?? "active").toLowerCase();
      return s === "active" || s === "true";
    }).length;
  }, [items]);

  const inactiveCount = items.length - activeCount;

  // Calculate sum of financial field if any
  const totalValue = useMemo(() => {
    const valField = fields.find((f) => !f.formOnly &&
      ["creditLimit", "openingBalance", "amount", "balance", "rate", "monthlySalary"].includes(f.name)
    );
    if (!valField) return null;
    const sum = items.reduce((acc, row) => {
      const v = Number(row[valField.name] || 0);
      return acc + (isNaN(v) ? 0 : v);
    }, 0);
    return {
      label: `TOTAL ${valField.label.toUpperCase()}`,
      formatted: `₹ ${sum.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`,
    };
  }, [items, fields]);

  const statItems: StatItem[] = useMemo(() => {
    const list: StatItem[] = [
      { label: "LINES SHOWN", value: filteredItems.length },
      { label: "ACTIVE RECORDS", value: activeCount, color: "active" },
      { label: "INACTIVE / ON HOLD", value: inactiveCount, color: "inactive" },
    ];
    if (totalValue) {
      list.push({
        label: totalValue.label,
        value: totalValue.formatted,
        color: "teal",
      });
    }
    return list;
  }, [filteredItems.length, activeCount, inactiveCount, totalValue]);

  const handleOpenCreate = useCallback(() => {
    setEditing(null);
    setForm({});
    setFieldErrors({});
    setManuallyEditedFields({});
    setVisiblePasswords({});
    setIsDrawerOpen(true);
  }, []);

  useEffect(() => {
    registerOpenCreate?.(handleOpenCreate);
  }, [registerOpenCreate, handleOpenCreate]);

  // Global & drawer keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

      // Alt + N: Open new record drawer (when not actively typing inside input)
      if (e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        handleOpenCreate();
      }

      // Ctrl + Enter or Cmd + Enter: Submit open drawer form
      if (isDrawerOpen && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        const formEl = document.querySelector(".erp-drawer-form") as HTMLFormElement | null;
        formEl?.requestSubmit();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDrawerOpen, handleOpenCreate]);

  const handleOpenEdit = useCallback((id: string, row: Record<string, unknown>) => {
    setEditing(id);
    const next: Record<string, string | number> = {};
    const manuallyEdited: Record<string, boolean> = {};
    fields.forEach((f) => {
      const initialValue = f.getInitialValue?.(row);
      if (initialValue !== undefined) {
        next[f.name] = initialValue;
        manuallyEdited[f.name] = true;
        return;
      }
      const v = row[f.name];
      if (typeof v === "string" || typeof v === "number") {
        next[f.name] = v;
      }
    });
    fields.forEach((f) => {
      if (f.autoGenerateFrom && f.generateValue && next[f.name] === undefined) {
        const source = next[f.autoGenerateFrom];
        if (source !== undefined) next[f.name] = f.generateValue(String(source));
      }
    });
    setForm(next);
    setFieldErrors({});
    setManuallyEditedFields(manuallyEdited);
    setVisiblePasswords({});
    setIsDrawerOpen(true);
  }, [fields]);

  function updateFormField(fieldName: string, value: string | number) {
    const field = fields.find((item) => item.name === fieldName);
    const updatedForm = {
      ...form,
      ...(field?.updateValues?.(value, form) ?? {}),
      [fieldName]: value,
    };
    if (field?.autoGenerateFrom) {
      setManuallyEditedFields((current) => ({
        ...current,
        [fieldName]: String(value).trim() !== "",
      }));
    }
    setForm((current) => {
      const next = {
        ...current,
        ...(field?.updateValues?.(value, current) ?? {}),
        [fieldName]: value,
      };
      fields.forEach((dependentField) => {
        if (
          dependentField.autoGenerateFrom === fieldName &&
          dependentField.generateValue &&
          !manuallyEditedFields[dependentField.name]
        ) {
          next[dependentField.name] = dependentField.generateValue(String(value));
        }
      });
      return next;
    });
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[fieldName];
      fields.forEach((dependentField) => {
        if (dependentField.visibleWhen && !dependentField.visibleWhen(updatedForm)) {
          delete next[dependentField.name];
        }
      });
      return next;
    });
  }

  function handleCloseDrawer() {
    setIsDrawerOpen(false);
    setEditing(null);
    setForm({});
    setFieldErrors({});
    setManuallyEditedFields({});
    setVisiblePasswords({});
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Required + format validation (client-side)
    const errors: Record<string, string> = {};
    fields.forEach((f) => {
      if (f.visibleWhen && !f.visibleWhen(form)) return;
      const val = form[f.name];
      const isEmpty = val === undefined || val === null || String(val).trim() === "";
      if ((f.required || f.requiredWhen?.(form, editing)) && isEmpty) {
        errors[f.name] = `${f.label} is required. Please fill this field.`;
        return;
      }
      if (!isEmpty && f.pattern && !new RegExp(`^(?:${f.pattern})$`).test(String(val))) {
        errors[f.name] = f.validationMessage || `Enter a valid ${f.label.toLowerCase()}.`;
        return;
      }
      if (f.validate) {
        const customErr = f.validate(val, form, items, editing);
        if (customErr) {
          errors[f.name] = customErr;
        }
      }
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error("Please correct the errors in the form before saving.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    let recordSaved = false;
    try {
      const body = Object.fromEntries(
        Object.entries(form).filter(
          ([fieldName]) => !fields.some((field) => field.formOnly && field.name === fieldName),
        ),
      );
      let savedRecord: Record<string, unknown>;
      if (editing) {
        const result = await updateBusinessResource<Record<string, unknown>>(path, editing, body);
        savedRecord = result.item;
        recordSaved = true;
      } else {
        const result = await createBusinessResource<Record<string, unknown>>(path, body);
        savedRecord = result.item;
        recordSaved = true;
        if (onSaved && savedRecord?._id) {
          setEditing(String(savedRecord._id));
        }
      }
      const successMessage = onSaved ? await onSaved(savedRecord, form) : undefined;
      toast.success(
        successMessage ?? (editing ? "Record updated successfully." : "Record created successfully."),
      );
      handleCloseDrawer();
      await load();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.field) {
          setFieldErrors((prev) => ({ ...prev, [err.field!]: err.message }));
        } else if (err.message.toLowerCase().includes("plate") || err.message.toLowerCase().includes("vehicle")) {
          setFieldErrors((prev) => ({ ...prev, vehicleNumber: err.message }));
        }
        toast.error(
          recordSaved
            ? `Record saved, but linked account setup failed: ${err.message}`
            : err.message,
        );
      } else {
        toast.error(
          recordSaved
            ? `Record saved, but linked account setup failed: ${err instanceof Error ? err.message : "Could not create the account."}`
            : "Could not save record.",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const deleteRecord = useCallback(async (id: string) => {
    try {
      await deleteBusinessResource(path, id);
      toast.success("Record deleted permanently.");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete record.");
    }
  }, [load, path]);

  // Columns for the modern table
  /** Prints one record as a field/value sheet - the row menu's Print. */
  const printRecord = useCallback(
    (row: Record<string, unknown>) => {
      const printable = fields.filter((field) => !field.formOnly);
      printRecordDocument({
        title: `${title.replace(/s$/, "")} Details`,
        subtitle: String(row.name ?? row.vehicleNumber ?? row.entryNumber ?? "") || undefined,
        fields: printable.map((field) => {
          const value = row[field.name];
          if (value === null || value === undefined || value === "") {
            return { label: field.label, value: "-" };
          }
          if (field.type === "date" || field.type === "month") {
            return { label: field.label, value: formatDate(String(value)) };
          }
          if (value && typeof value === "object") {
            const named = value as { name?: string };
            return { label: field.label, value: named.name ?? "-" };
          }
          return { label: field.label, value: String(value) };
        }),
      });
    },
    [fields, title],
  );

  const columns = useMemo(() => {
    // A dedicated STATUS column is appended below, so a "status"/"active"
    // field must not also become a column of its own.
    const visibleFields = fields
      .filter((field) => !field.formOnly)
      .filter((field) => field.name !== "status" && field.name !== "active")
      .slice(0, 6);
    return [
      ...visibleFields.map((field) => ({
        id: field.name,
        header: field.label,
        cell: (row: Record<string, unknown>) => {
          const value = row[field.name];

          if (field.type === "date") {
            return formatDate(value);
          }

          if (typeof value === "boolean") {
            return <ErpStatusBadge status={value} />;
          }

          if (typeof value === "object" && value !== null) {
            const obj = value as { name?: string; accountName?: string; code?: string };
            return obj.name || obj.accountName || obj.code || "-";
          }

          if (
            field.type === "number" &&
            typeof value === "number" &&
            ["creditLimit", "openingBalance", "amount", "balance", "rate", "monthlySalary"].includes(field.name)
          ) {
            return (
              <span className="erp-cell-number">
                ₹ {value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
              </span>
            );
          }

          if (field.options && typeof value === "string") {
            const opt = field.options.find((o) => o.value === value);
            const label = opt ? opt.label : value;
            return <ErpStatusBadge status={value} type="pill" label={label} />;
          }

          return String(value ?? "-");
        },
      })),
      {
        id: "status",
        header: "Status",
        cell: (row: Record<string, unknown>) => {
          const st = String(row.status ?? (row.active === false ? "inactive" : "active")).toLowerCase();
          return <ErpStatusBadge status={st} />;
        },
      },
      {
        id: "actions",
        header: "Actions",
        align: "right" as const,
        cell: (row: Record<string, unknown>) => {
          const id = String(row._id);
          return (
            <ErpRowActions
              onEdit={canUpdate ? () => handleOpenEdit(id, row) : undefined}
              onPrint={() => printRecord(row)}
              onDelete={canDelete ? () => setPendingDeleteId(id) : undefined}
            />
          );
        },
      },
    ];
  }, [fields, handleOpenEdit, canUpdate, canDelete, printRecord]);

  const exportData = useMemo(() => {
    const exportCols: PrintColumn[] = [
      ...fields.filter((field) => !field.formOnly).map((f) => ({
        id: f.name,
        header: f.label,
        align: f.type === "number" ? ("right" as const) : ("left" as const),
      })),
      { id: "status", header: "Status", align: "center" as const },
    ];

    const exportRows = filteredItems.map((item) => {
      const rowValues = fields.filter((field) => !field.formOnly).map((f) => {
        const val = item[f.name];
        if (val === null || val === undefined) return "-";
        if (f.type === "date") return formatDate(val);
        if (f.options && typeof val === "string") {
          const match = f.options.find((o) => o.value === val);
          return match ? match.label : val;
        }
        if (f.type === "number" && typeof val === "number") {
          const lowName = f.name.toLowerCase();
          return lowName.includes("rate") ||
            lowName.includes("balance") ||
            lowName.includes("amount") ||
            lowName.includes("price") ||
            lowName.includes("salary")
            ? `₹ ${val.toLocaleString("en-IN")}`
            : val;
        }
        if (val instanceof Date) return val.toLocaleDateString("en-IN");
        return String(val);
      });

      const st = String(item.status ?? (item.active === false ? "Inactive" : "Active"));
      rowValues.push(st.charAt(0).toUpperCase() + st.slice(1).toLowerCase());
      return rowValues;
    });

    return { cols: exportCols, rows: exportRows };
  }, [fields, filteredItems]);

  const handleExportCsv = useCallback((format: "csv" | "excel" = "csv") => {
    if (filteredItems.length === 0) return;
    const headers = exportData.cols.map((c) => c.header);
    (format === "excel" ? exportToExcel : exportToCsv)(`${title.toLowerCase().replace(/\s+/g, "_")}_export`, headers, exportData.rows);
  }, [filteredItems.length, exportData, title]);

  const handleExportPdf = useCallback(() => {
    if (filteredItems.length === 0) return;
    printDataDocument({
      title: `${title} Register`,
      subtitle: "Tanker Wash Operations Management ERP",
      metadata: {
        "Total Records": filteredItems.length,
        "Tab Filter": activeTab === "all" ? "All Records" : activeTab === "active" ? "Active Only" : "Inactive Only",
        "Search Query": search || undefined,
      },
      columns: exportData.cols,
      rows: exportData.rows,
      action: "pdf",
    });
  }, [filteredItems.length, title, activeTab, search, exportData]);

  return (
    <div className="erp-module">
      {/* Top Header with Back Button and Actions */}
      <ErpPageHeader
        title={title}
        description={description}
        backHref="/"
        backLabel="Dashboard"
      />

      {scope === "own" && (
        <div className="erp-alert erp-alert--info" role="status">
          You are seeing only the records you created.
        </div>
      )}

      {/* KPI Summary Cards */}
      <ErpStatsGrid stats={statItems} />

      {/* Main Table Card */}
      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={`Search ${title.toLowerCase()}...`}
        onExportCsv={filteredItems.length > 0 ? handleExportCsv : undefined}
        onExportPdf={filteredItems.length > 0 ? handleExportPdf : undefined}
        onExportExcel={filteredItems.length > 0 ? () => handleExportCsv("excel") : undefined}
        activeFilterCount={activeTab === "all" ? 0 : 1}
        onFilterOpen={() => setActiveTabDraft(activeTab)}
        onClearFilters={() => setActiveTabDraft("all")}
        onApplyFilters={() => setActiveTab(activeTabDraft)}
        extraFilters={
          <div className="erp-toolbar-filter-control">
            <label htmlFor="crud-status-filter">Record status</label>
            <ErpSelect
              id="crud-status-filter"
              value={activeTabDraft}
              onChange={(value) => setActiveTabDraft(value as "all" | "active" | "inactive")}
              options={[
                { value: "all", label: `All ${title.toLowerCase()}` },
                { value: "active", label: `Active (${activeCount})` },
                { value: "inactive", label: `Inactive / on hold (${inactiveCount})` },
              ]}
            />
          </div>
        }
        primaryAction={
          canCreate ? (
            <button
              type="button"
              className="erp-btn erp-btn--primary"
              onClick={handleOpenCreate}
            >
              <PlusIcon size={14} /> Add {title.replace(/s\b|&.*/g, "").trim()}
            </button>
          ) : undefined
        }
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
      />

      <div className="erp-card">
        <div className="erp-table-container">
          <DataTable
            caption={title}
            columns={columns}
            emptyMessage={loading ? "Loading data from server..." : `No ${title.toLowerCase()} found.`}
            getRowKey={(row) => String(row._id || Math.random())}
            rows={filteredItems}
            loading={loading}
            dateRange={dateRange}
            emptyAction={
              canCreate && items.length === 0 && activeTab === "all" && !search
                ? {
                    label: `Add ${title.replace(/s\b|&.*/g, "").trim()}`,
                    onClick: handleOpenCreate,
                  }
                : undefined
            }
          />
        </div>

        <div className="erp-table-footer">
          {loading && <span className="erp-loading-indicator">Updating...</span>}
        </div>
      </div>

      {/* Slide-over Drawer with Modern Custom Select & Date Pickers */}
      <ErpDrawer
        isOpen={isDrawerOpen}
        onClose={handleCloseDrawer}
        title={editing ? `Edit ${title}` : `Add New ${title.replace(/s\b|&.*/g, "").trim()}`}
        subtitle="Fill out the details below to save the record in the system."
      >
          <form className="erp-drawer-form" onSubmit={submit} noValidate>
            <div className="erp-form-grid">
              {fields.map((field) => {
                if (field.visibleWhen && !field.visibleWhen(form)) return null;
                const hasErr = Boolean(fieldErrors[field.name]);
                const isRequired =
                  field.required || field.requiredWhen?.(form, editing) || false;
                return (
                  <div
                    key={field.name}
                    className={`erp-field-group ${hasErr ? "erp-field-group--error" : ""} ${field.name === "address" || field.name === "notes" ? "erp-field-group--full" : ""
                      }`}
                  >
                    <label htmlFor={`erp-input-${field.name}`}>
                      {field.label}
                      {isRequired && <span className="erp-required-star">*</span>}
                    </label>

                    {/* Custom ErpSelect Component */}
                    {field.options ? (
                      <ErpSelect
                        id={`erp-input-${field.name}`}
                        required={isRequired}
                        hasError={hasErr}
                        value={String(form[field.name] ?? "")}
                        options={field.options}
                        placeholder={field.placeholder ?? `Select ${field.label}...`}
                        onAddNew={field.onAddNew}
                        addNewLabel={field.addNewLabel}
                        onChange={(val) => updateFormField(field.name, val)}
                      />
                    ) : field.type === "date" || field.type === "month" ? (
                      /* Custom ErpDatePicker Component */
                      <ErpDatePicker
                        id={`erp-input-${field.name}`}
                        required={isRequired}
                        hasError={hasErr}
                        type={field.type}
                        value={String(form[field.name] ?? "")}
                        onChange={(val) => updateFormField(field.name, val)}
                      />
                    ) : (
                      <div style={field.type === "password" ? { position: "relative" } : undefined}>
                        <input
                          id={`erp-input-${field.name}`}
                          required={isRequired}
                          min={field.min}
                          minLength={field.minLength}
                          maxLength={field.maxLength}
                          pattern={field.pattern}
                          inputMode={field.inputMode}
                          type={
                            field.type === "password" && visiblePasswords[field.name]
                              ? "text"
                              : field.type || "text"
                          }
                          placeholder={field.placeholder ?? `Enter ${field.label.toLowerCase()}...`}
                          value={String(form[field.name] ?? "")}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const next =
                              field.inputMode === "numeric" ? raw.replace(/\D/g, "").slice(0, field.maxLength) : raw;
                            updateFormField(
                              field.name,
                              field.type === "number" ? Number(next) : next,
                            );
                          }}
                          className={`erp-input ${hasErr ? "erp-input--error" : ""}`}
                          style={field.type === "password" ? { paddingRight: "42px" } : undefined}
                        />
                        {field.type === "password" && (
                          <button
                            type="button"
                            onClick={() =>
                              setVisiblePasswords((current) => ({
                                ...current,
                                [field.name]: !current[field.name],
                              }))
                            }
                            aria-label={
                              visiblePasswords[field.name] ? "Hide password" : "Show password"
                            }
                            title={visiblePasswords[field.name] ? "Hide password" : "Show password"}
                            style={{
                              position: "absolute",
                              top: "50%",
                              right: "8px",
                              transform: "translateY(-50%)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              padding: "4px",
                              border: "none",
                              background: "transparent",
                              color: "#475569",
                              cursor: "pointer",
                            }}
                          >
                            {visiblePasswords[field.name] ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                          </button>
                        )}
                      </div>
                    )}

                    {hasErr && (
                      <span className="erp-field-error-msg">{fieldErrors[field.name]}</span>
                    )}
                    {field.helpText && (
                      <span style={{ color: "#475569", fontSize: "11.5px", lineHeight: 1.4 }}>
                        {field.helpText}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="erp-drawer-footer">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={handleCloseDrawer}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <Button type="submit" disabled={isSubmitting} className="erp-btn erp-btn--primary">
                {isSubmitting ? "Saving..." : editing ? "Update Record" : "Save Record"}
              </Button>
            </div>
          </form>
      </ErpDrawer>

      {pendingDeleteId ? (
        <div
          className="modal-overlay"
          onClick={() => setPendingDeleteId(null)}
        >
          <div
            aria-describedby="delete-confirm-description"
            aria-labelledby="delete-confirm-title"
            aria-modal="true"
            className="modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="modal-header">
              <h2
                className="modal-title"
                id="delete-confirm-title"
                style={{ display: "flex", alignItems: "center", gap: "8px" }}
              >
                <AlertTriangleIcon size={20} color="#dc2626" />
                Confirm permanent delete
              </h2>
            </div>
            <div className="modal-body">
              <p id="delete-confirm-description">
                This will permanently delete the record. Deletion is blocked while other records still reference it.
              </p>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-secondary"
                onClick={() => setPendingDeleteId(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  const id = pendingDeleteId;
                  setPendingDeleteId(null);
                  void deleteRecord(id);
                }}
                type="button"
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
