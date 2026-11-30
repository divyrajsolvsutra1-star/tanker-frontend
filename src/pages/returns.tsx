import { useEffect, useMemo, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import DataTable from "@/components/common/DataTable";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import { ApiError, apiRequest } from "@/lib/api";
import { exportToCsv, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { toast } from "react-toastify";

type Entry = Record<string, unknown>;

/** Reads a populated ref (e.g. customerId) or falls back to the raw id. */
function refField(value: unknown, key: string): string {
  if (value && typeof value === "object") {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === "string") return v;
  }
  return "-";
}

/** The note recorded on the status-history row that set "cancelled". */
function cancelReason(entry: Entry): string {
  const history = Array.isArray(entry.statusHistory)
    ? (entry.statusHistory as { status?: string; note?: string; changedAt?: string }[])
    : [];
  const cancelled = [...history].reverse().find((h) => h.status === "cancelled");
  return cancelled?.note || "—";
}

function cancelledAt(entry: Entry): string {
  const history = Array.isArray(entry.statusHistory)
    ? (entry.statusHistory as { status?: string; changedAt?: string }[])
    : [];
  const cancelled = [...history].reverse().find((h) => h.status === "cancelled");
  const raw = cancelled?.changedAt || entry.updatedAt;
  return raw ? new Date(String(raw)).toLocaleDateString("en-IN") : "-";
}

export default function ReturnsPage() {
  const [items, setItems] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    async function loadCancelledEntries() {
      setLoading(true);
      try {
        // Filter server-side so a page of 100 is 100 cancellations, not 100
        // entries of which a handful happen to be cancelled.
        const res = await apiRequest<{ items: Entry[] }>(
          "wash-entries?status=cancelled&limit=100",
        );
        setItems(res.items || []);
      } catch (e) {
        toast.error(e instanceof ApiError ? e.message : "Could not load cancelled wash entries.");
        setItems([]);
      } finally {
        setLoading(false);
      }
    }
    void loadCancelledEntries();
  }, []);

  const filteredItems = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.toLowerCase().trim();
    return items.filter((item) => {
      const vehicle = refField(item.vehicleId, "vehicleNumber").toLowerCase();
      const customer = refField(item.customerId, "name").toLowerCase();
      const entryNumber = String(item.entryNumber || "").toLowerCase();
      return vehicle.includes(q) || customer.includes(q) || entryNumber.includes(q);
    });
  }, [items, search]);

  const totalValue = useMemo(
    () => filteredItems.reduce((sum, r) => sum + Number(r.savedRate || 0), 0),
    [filteredItems],
  );

  const stats = [
    { label: "CANCELLED WASHES", value: items.length, color: "inactive" as const },
    {
      label: "CANCELLED VALUE",
      value: `₹ ${totalValue.toLocaleString("en-IN")}`,
      color: "teal" as const,
    },
    {
      label: "CREDIT ENTRIES REVERSED",
      value: items.filter((r) => String(r.paymentType) === "credit").length,
    },
  ];

  const columns = [
    {
      id: "cancelledAt",
      header: "CANCELLED ON",
      cell: (row: Entry) => cancelledAt(row),
    },
    {
      id: "entryNumber",
      header: "SLIP NO",
      cell: (row: Entry) => <strong>#{String(row.entryNumber || "-")}</strong>,
    },
    {
      id: "customer",
      header: "CUSTOMER",
      cell: (row: Entry) => refField(row.customerId, "name"),
    },
    {
      id: "vehicle",
      header: "VEHICLE NUMBER",
      cell: (row: Entry) => refField(row.vehicleId, "vehicleNumber"),
    },
    {
      id: "washType",
      header: "SERVICE",
      cell: (row: Entry) => refField(row.washTypeId, "name"),
    },
    {
      id: "reason",
      header: "REASON / REMARK",
      cell: (row: Entry) => cancelReason(row),
    },
    {
      id: "amount",
      header: "AMOUNT",
      align: "right" as const,
      cell: (row: Entry) => (
        <span className="erp-cell-number">
          ₹ {Number(row.savedRate || 0).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      id: "status",
      header: "STATUS",
      cell: (row: Entry) => <ErpStatusBadge status={String(row.status || "—")} />,
    },
  ];

  function buildRows() {
    return filteredItems.map((r) => [
      cancelledAt(r),
      `#${String(r.entryNumber || "-")}`,
      refField(r.customerId, "name"),
      refField(r.vehicleId, "vehicleNumber"),
      refField(r.washTypeId, "name"),
      cancelReason(r),
      `₹ ${Number(r.savedRate || 0).toLocaleString("en-IN")}`,
    ]);
  }

  const printColumns: PrintColumn[] = [
    { id: "cancelledAt", header: "Cancelled On", align: "left" },
    { id: "entryNumber", header: "Slip No", align: "left" },
    { id: "customer", header: "Customer", align: "left" },
    { id: "vehicle", header: "Vehicle No", align: "left" },
    { id: "washType", header: "Service", align: "left" },
    { id: "reason", header: "Reason / Remark", align: "left" },
    { id: "amount", header: "Amount (₹)", align: "right" },
  ];

  function handleExportCsv() {
    if (!filteredItems.length) return;
    exportToCsv(
      `cancelled_washes_${new Date().toISOString().slice(0, 10)}`,
      printColumns.map((c) => c.header),
      buildRows(),
    );
  }

  function printRegister(action: "pdf" | "print") {
    if (!filteredItems.length) return;
    printDataDocument({
      title: "Wash Cancellation Register",
      subtitle: "Audit log of cancelled wash jobs and their reversed accounting entries",
      metadata: {
        "Total Records": filteredItems.length,
        "Search Query": search || undefined,
      },
      columns: printColumns,
      rows: buildRows(),
      summaryRows: [
        { label: "Total Cancelled", value: filteredItems.length },
        { label: "Total Cancelled Value", value: `₹ ${totalValue.toLocaleString("en-IN")}` },
      ],
      action,
    });
  }

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Wash Cancellations"
        description="Cancelled wash jobs with their reason, and the accounting entries that were reversed."
        backHref="/"
        backLabel="Dashboard"
      />

      <ErpStatsGrid stats={stats} />

      <div className="erp-card">
        <ErpToolbar
          title="Cancellation Register"
          count={filteredItems.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search slip no, customer or vehicle..."
          onExportCsv={filteredItems.length > 0 ? handleExportCsv : undefined}
          onExportPdf={filteredItems.length > 0 ? () => printRegister("pdf") : undefined}
          onPrint={filteredItems.length > 0 ? () => printRegister("print") : undefined}
        />

        <div className="erp-table-container">
          <DataTable
            caption="Cancellation Register"
            columns={columns}
            emptyMessage={loading ? "Loading records..." : "No cancelled wash entries."}
            getRowKey={(row) => String(row._id)}
            rows={filteredItems}
          />
        </div>

      </div>
    </div>
  );
}
