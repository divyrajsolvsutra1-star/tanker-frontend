import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import { ErpTableSkeleton } from "@/components/common/ErpSkeleton";
import ErpDrawer from "@/components/common/ErpDrawer";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import ErpSelect from "@/components/common/ErpSelect";
import ErpMultiSelect from "@/components/common/ErpMultiSelect";
import ErpRowActions from "@/components/common/ErpRowActions";
import DataTable from "@/components/common/DataTable";
import { PlusIcon, XIcon } from "@/components/common/Icons";
import {
  ApiError,
  createBusinessResource,
  deleteBusinessResource,
  getBusinessResource,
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

interface WashTypeRef {
  _id: string;
  name: string;
  durationMinutes?: number;
  active?: boolean;
}

interface WashArea {
  _id: string;
  name: string;
  code?: string;
  description?: string;
  washTypeIds?: WashTypeRef[];
  status?: string;
}

type Entry = Record<string, unknown>;

const emptyForm = { name: "", code: "", description: "", status: "active" };

const statusOptions = [
  { value: "active", label: "Active — accepts new washes" },
  { value: "inactive", label: "Inactive — hidden from new bookings" },
];

/** Minutes a bay needs to clear everything currently booked or washing in it. */
function minutesToClear(entries: Entry[], areaId: string) {
  return entries
    .filter((entry) => {
      const status = String(entry.status || "");
      if (status !== "booked" && status !== "washing") return false;
      const area = entry.washAreaId as { _id?: string } | string | undefined;
      const entryAreaId = area && typeof area === "object" ? String(area._id) : String(area ?? "");
      return entryAreaId === areaId;
    })
    .reduce((total, entry) => {
      const washType = entry.washTypeId as { durationMinutes?: number } | undefined;
      const duration = Number(washType?.durationMinutes);
      return total + (Number.isFinite(duration) && duration > 0 ? duration : 30);
    }, 0);
}

function trucksWaiting(entries: Entry[], areaId: string) {
  return entries.filter((entry) => {
    const status = String(entry.status || "");
    if (status !== "booked" && status !== "washing") return false;
    const area = entry.washAreaId as { _id?: string } | string | undefined;
    const entryAreaId = area && typeof area === "object" ? String(area._id) : String(area ?? "");
    return entryAreaId === areaId;
  }).length;
}

function formatDuration(totalMinutes: number) {
  if (totalMinutes <= 0) return "Free now";
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${minutes} min`;
  return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`;
}

export default function WashAreasPage() {
  const { can } = useAuth();
  const canCreate = can("washTypesRates", "create");
  const canUpdate = can("washTypesRates", "update");
  const canDelete = can("washTypesRates", "delete");

  const [areas, setAreas] = useState<WashArea[]>([]);
  const [washTypes, setWashTypes] = useState<WashTypeRef[]>([]);
  const [pendingEntries, setPendingEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<WashArea | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [selectedWashTypeIds, setSelectedWashTypeIds] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [servicesDialog, setServicesDialog] = useState<WashArea | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [areaRes, typeRes, entryRes] = await Promise.all([
        getBusinessResource<WashArea>("wash-areas", { limit: 100 }),
        getBusinessResource<WashTypeRef>("wash-types", { limit: 100 }),
        getBusinessResource<Entry>("wash-entries", { limit: 100 }),
      ]);
      setAreas("items" in areaRes ? areaRes.items : []);
      setWashTypes("items" in typeRes ? typeRes.items : []);
      setPendingEntries("items" in entryRes ? entryRes.items : []);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not load wash areas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useAutoRefresh(load, { intervalMs: 0 });

  /** Service id -> the other bay that already runs it. */
  const claimedElsewhere = useMemo(() => {
    const map: Record<string, string> = {};
    areas.forEach((area) => {
      if (editing && area._id === editing._id) return;
      (area.washTypeIds || []).forEach((type) => {
        map[String(type._id)] = area.name;
      });
    });
    return map;
  }, [areas, editing]);

  const filteredAreas = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return areas;
    return areas.filter((area) =>
      [area.name, area.code, area.description]
        .concat((area.washTypeIds || []).map((type) => type.name))
        .some((value) => String(value || "").toLowerCase().includes(query)),
    );
  }, [areas, search]);

  const stats = [
    { label: "WASH AREAS", value: areas.length, color: "teal" as const },
    {
      label: "ACTIVE AREAS",
      value: areas.filter((area) => (area.status ?? "active") === "active").length,
      color: "active" as const,
    },
    {
      label: "SERVICES MAPPED",
      value: areas.reduce((total, area) => total + (area.washTypeIds?.length || 0), 0),
    },
    {
      label: "TANKERS IN QUEUE",
      value: areas.reduce((total, area) => total + trucksWaiting(pendingEntries, area._id), 0),
      color: "teal" as const,
    },
  ];

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
    setSelectedWashTypeIds([]);
    setFieldErrors({});
    setIsDrawerOpen(true);
  }

  function openEdit(area: WashArea) {
    setEditing(area);
    setForm({
      name: area.name ?? "",
      code: area.code ?? "",
      description: area.description ?? "",
      status: area.status ?? "active",
    });
    setSelectedWashTypeIds((area.washTypeIds || []).map((type) => String(type._id)));
    setFieldErrors({});
    setIsDrawerOpen(true);
  }

  function closeDrawer() {
    setIsDrawerOpen(false);
    setEditing(null);
    setFieldErrors({});
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!form.name.trim()) errors.name = "Wash area name is required.";
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        description: form.description.trim(),
        washTypeIds: selectedWashTypeIds,
        status: form.status,
      };
      if (editing) {
        await updateBusinessResource("wash-areas", editing._id, body);
        toast.success(`${body.name} updated.`);
      } else {
        await createBusinessResource("wash-areas", body);
        toast.success(`${body.name} added.`);
      }
      closeDrawer();
      await load();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.field) setFieldErrors({ [error.field]: error.message });
        toast.error(error.message);
      } else {
        toast.error("Could not save the wash area.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDeleteId) return;
    try {
      await deleteBusinessResource("wash-areas", pendingDeleteId);
      toast.success("Wash area deleted.");
      setPendingDeleteId(null);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not delete the wash area.");
    }
  }

  /** Row menu Print: this one bay, its services and what is waiting in it. */
  function printArea(area: WashArea) {
    printRecordDocument({
      title: area.name,
      subtitle: "Wash area / bay details",
      fields: [
        { label: "Wash Area", value: area.name },
        { label: "Bay Code", value: area.code || "-" },
        { label: "Description", value: area.description || "-" },
        {
          label: "Wash Services Handled",
          value: (area.washTypeIds || []).map((type) => type.name).join(", ") || "None mapped",
        },
        { label: "Tankers In Queue", value: trucksWaiting(pendingEntries, area._id) },
        {
          label: "Time To Clear",
          value: formatDuration(minutesToClear(pendingEntries, area._id)),
        },
        { label: "Status", value: (area.status ?? "active").toUpperCase() },
      ],
    });
  }

  const printColumns: PrintColumn[] = [
    { id: "area", header: "Wash Area", align: "left" },
    { id: "code", header: "Bay Code", align: "left" },
    { id: "services", header: "Wash Services", align: "left" },
    { id: "queue", header: "Tankers In Queue", align: "right" },
    { id: "clear", header: "Time To Clear", align: "right" },
  ];

  function exportRows() {
    return filteredAreas.map((area) => [
      area.name,
      area.code || "-",
      (area.washTypeIds || []).map((type) => type.name).join(", ") || "No service mapped",
      String(trucksWaiting(pendingEntries, area._id)),
      formatDuration(minutesToClear(pendingEntries, area._id)),
    ]);
  }

  function exportDocument(action: "pdf" | "print") {
    printDataDocument({
      title: "Wash Areas & Bay Queues",
      subtitle: "Which bay runs which service, and what is waiting in each bay right now.",
      columns: printColumns,
      rows: exportRows(),
      action,
    });
  }

  const columns = [
    {
      id: "area",
      header: "Wash Area",
      cell: (area: WashArea) => (
        <div>
          <strong style={{ color: "#0f172a", display: "block" }}>{area.name}</strong>
          <span style={{ fontSize: "11px", color: "#64748b" }}>
            {area.code ? `Bay ${area.code}` : "No bay code"}
            {area.description ? ` · ${area.description}` : ""}
          </span>
        </div>
      ),
    },
    {
      id: "services",
      header: "Wash Services Handled",
      cell: (area: WashArea) => {
        const types = area.washTypeIds || [];
        if (types.length === 0) {
          return (
            <span style={{ color: "#b45309", fontSize: "12px" }}>
              No service mapped — nothing queues here yet
            </span>
          );
        }
        // Only the first two fit comfortably; the rest open in a dialog.
        const shown = types.slice(0, 2);
        const hidden = types.length - shown.length;
        return (
          <div className="erp-chip-row">
            {shown.map((type) => (
              <span key={type._id} className="erp-pill erp-pill--company">
                {type.name}
                {type.durationMinutes ? ` · ${type.durationMinutes}m` : ""}
              </span>
            ))}
            {hidden > 0 && (
              <button
                type="button"
                className="erp-chip-more"
                onClick={() => setServicesDialog(area)}
              >
                +{hidden} more · View
              </button>
            )}
          </div>
        );
      },
    },
    {
      id: "queue",
      header: "Tankers in Queue",
      align: "right" as const,
      cell: (area: WashArea) => {
        const waiting = trucksWaiting(pendingEntries, area._id);
        return (
          <strong style={{ color: waiting > 0 ? "#0f766e" : "#94a3b8" }}>
            {waiting > 0 ? `${waiting} tanker${waiting > 1 ? "s" : ""}` : "Empty"}
          </strong>
        );
      },
    },
    {
      id: "clear",
      header: "Time to Clear",
      align: "right" as const,
      cell: (area: WashArea) => (
        <span style={{ color: "#475569" }}>
          {formatDuration(minutesToClear(pendingEntries, area._id))}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (area: WashArea) => {
        const status = area.status ?? "active";
        return <ErpStatusBadge status={status} label={status.toUpperCase()} />;
      },
    },
    {
      id: "actions",
      header: "Actions",
      align: "right" as const,
      cell: (area: WashArea) => (
        <ErpRowActions
          onEdit={canUpdate ? () => openEdit(area) : undefined}
          onPrint={() => printArea(area)}
          onDelete={canDelete ? () => setPendingDeleteId(area._id) : undefined}
        />
      ),
    },
  ];

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Wash Areas & Bay Queues"
        description="Set up each washing bay, map the services it runs, and see what is waiting in it right now."
        backHref="/"
        backLabel="Dashboard"
      />

      <ErpStatsGrid stats={stats} />

      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search area, bay code or service..."
        onExportCsv={
          filteredAreas.length > 0
            ? () => exportToCsv("wash_areas", printColumns.map((c) => c.header), exportRows())
            : undefined
        }
        onExportPdf={filteredAreas.length > 0 ? () => exportDocument("pdf") : undefined}
        onExportExcel={
          filteredAreas.length > 0
            ? () => exportToExcel("wash_areas", printColumns.map((c) => c.header), exportRows())
            : undefined
        }
        primaryAction={
          canCreate ? (
            <button type="button" className="erp-btn erp-btn--primary" onClick={openCreate}>
              <PlusIcon size={14} /> Add Wash Area
            </button>
          ) : undefined
        }
      />

      <div className="erp-card">
        {loading ? (
          <ErpTableSkeleton columns={6} rows={5} caption="Loading wash areas" />
        ) : (
          <DataTable
            caption="Wash areas and their live bay queues"
            columns={columns}
            rows={filteredAreas}
            getRowKey={(area) => area._id}
            emptyMessage="No wash area set up yet. Add one so each service queues in its own bay."
            emptyAction={canCreate ? { label: "Add Wash Area", onClick: openCreate } : undefined}
          />
        )}
      </div>

      <ErpDrawer
        isOpen={isDrawerOpen}
        onClose={closeDrawer}
        title={editing ? `Edit ${editing.name}` : "Add Wash Area"}
        subtitle="Each area runs its own queue, and a wash service belongs to one area."
      >
        <form className="erp-drawer-form" onSubmit={save} noValidate>
          <div className="erp-form-grid">
            <div className={`erp-field-group ${fieldErrors.name ? "erp-field-group--error" : ""}`}>
              <label htmlFor="wash-area-name">
                Wash Area Name <span className="erp-required-star">*</span>
              </label>
              <input
                id="wash-area-name"
                type="text"
                maxLength={100}
                className={`erp-input ${fieldErrors.name ? "erp-input--error" : ""}`}
                placeholder="e.g. Urea Bay / Normal Wash Bay"
                value={form.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value });
                  setFieldErrors((current) => ({ ...current, name: "" }));
                }}
                autoFocus
              />
              {fieldErrors.name && <span className="erp-field-error-msg">{fieldErrors.name}</span>}
            </div>

            <div className="erp-field-group">
              <label htmlFor="wash-area-code">Bay Code (printed on the slip)</label>
              <input
                id="wash-area-code"
                type="text"
                maxLength={10}
                className="erp-input"
                placeholder="e.g. A1"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                style={{ textTransform: "uppercase" }}
              />
            </div>

            <div className="erp-field-group erp-field-group--full">
              <label htmlFor="wash-area-description">Description / Notes</label>
              <input
                id="wash-area-description"
                type="text"
                maxLength={300}
                className="erp-input"
                placeholder="e.g. Rear bay with hot water and chemical dosing"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <div className="erp-field-group">
              <label htmlFor="wash-area-status">Status</label>
              <ErpSelect
                id="wash-area-status"
                value={form.status}
                options={statusOptions}
                onChange={(value) => setForm({ ...form, status: value })}
                showQuickAddButton={false}
              />
            </div>

            <div className="erp-field-group erp-field-group--full">
              <label>Wash Services Run In This Area</label>
              <ErpMultiSelect
                value={selectedWashTypeIds}
                onChange={setSelectedWashTypeIds}
                placeholder="Select the services this bay runs..."
                options={washTypes.map((type) => {
                  const takenBy = claimedElsewhere[String(type._id)];
                  return {
                    value: String(type._id),
                    label: type.durationMinutes
                      ? `${type.name} · ${type.durationMinutes} min`
                      : type.name,
                    disabled: Boolean(takenBy),
                    note: takenBy ? `Already in ${takenBy}` : undefined,
                  };
                })}
              />
              <span className="erp-field-hint">
                A service belongs to one bay only — one already taken by another bay is
                greyed out, so remove it there first.
              </span>
            </div>
          </div>

          <div className="erp-drawer-footer">
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={closeDrawer}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="erp-btn erp-btn--primary" disabled={saving}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Wash Area"}
            </button>
          </div>
        </form>
      </ErpDrawer>

      {servicesDialog && (
        <div className="modal-overlay" onClick={() => setServicesDialog(null)}>
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "460px" }}
          >
            <div className="modal-header">
              <h2 className="modal-title">{servicesDialog.name} — wash services</h2>
              <button
                type="button"
                className="quick-master-close-btn"
                onClick={() => setServicesDialog(null)}
                aria-label="Close"
              >
                <XIcon size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="erp-chip-row erp-chip-row--wrap">
                {(servicesDialog.washTypeIds || []).map((type) => (
                  <span key={type._id} className="erp-pill erp-pill--company">
                    {type.name}
                    {type.durationMinutes ? ` · ${type.durationMinutes}m` : ""}
                  </span>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={() => setServicesDialog(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDeleteId && (
        <div className="modal-overlay" onClick={() => setPendingDeleteId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "440px" }}>
            <div className="modal-header">
              <h2 className="modal-title">Delete this wash area?</h2>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: "13px", color: "#475569", lineHeight: 1.5 }}>
                The services mapped here go back to the common queue until you map them to another
                area. Areas with wash entries against them cannot be deleted.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={() => setPendingDeleteId(null)}
              >
                Keep area
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--danger"
                onClick={() => void confirmDelete()}
              >
                Delete area
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
