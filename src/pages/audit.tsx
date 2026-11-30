import { useEffect, useMemo, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import DataTable from "@/components/common/DataTable";
import { apiRequest } from "@/lib/api";
import { exportToCsv, printDataDocument, PrintColumn } from "@/lib/export-utils";

export default function AuditPage() {
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setLoading(true);
    apiRequest<{ items: Record<string, unknown>[] }>("audit-logs")
      .then((r) => setItems(r.items || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  const filteredItems = useMemo(() => {
    if (!search) return items;
    const q = search.toLowerCase();
    return items.filter((r) => {
      const act = String(r.action || "").toLowerCase();
      const ent = String(r.entityType || "").toLowerCase();
      const user = String((r.userId as { displayName?: string })?.displayName || "").toLowerCase();
      return act.includes(q) || ent.includes(q) || user.includes(q);
    });
  }, [items, search]);

  const stats = [
    { label: "TOTAL LOGS", value: items.length },
    { label: "ACTIONS AUDITED", value: filteredItems.length, color: "teal" as const },
    {
      label: "ACTION TYPES",
      value: new Set(items.map((item) => String(item.action || "").trim()).filter(Boolean)).size,
    },
  ];

  const columns = [
    {
      id: "at",
      header: "TIMESTAMP",
      cell: (r: Record<string, unknown>) => {
        const d = String(r.createdAt || "");
        return d ? new Date(d).toLocaleString("en-IN") : "-";
      },
    },
    {
      id: "action",
      header: "ACTION",
      cell: (r: Record<string, unknown>) => (
        <span className="erp-pill erp-pill--company">{String(r.action || "-")}</span>
      ),
    },
    {
      id: "entity",
      header: "ENTITY",
      cell: (r: Record<string, unknown>) => String(r.entityType || "-"),
    },
    {
      id: "user",
      header: "PERFORMED BY",
      cell: (r: Record<string, unknown>) => {
        const u = r.userId as { displayName?: string } | undefined;
        return (
          <span style={{ fontWeight: 600, color: "#0f172a" }}>
            {u?.displayName || "—"}
          </span>
        );
      },
    },
  ];

  const handleExportCsv = () => {
    if (filteredItems.length === 0) return;
    const headers = ["Timestamp", "User / Actor", "Action", "Entity Type", "Entity ID", "IP Address"];
    const rows = filteredItems.map((r) => {
      const u = r.userId as { displayName?: string; email?: string } | undefined;
      return [
        r.createdAt ? new Date(String(r.createdAt)).toLocaleString("en-IN") : "-",
        u?.displayName || u?.email || String(r.userId || "-"),
        String(r.action || "-").toUpperCase(),
        String(r.entityType || "-"),
        String(r.entityId || "-"),
        String(r.ipAddress || "-"),
      ];
    });
    exportToCsv(`audit_trail_${new Date().toISOString().slice(0, 10)}`, headers, rows);
  };

  const handleExportPdf = () => {
    if (filteredItems.length === 0) return;
    const printCols: PrintColumn[] = [
      { id: "time", header: "Timestamp", align: "left" },
      { id: "user", header: "User / Actor", align: "left" },
      { id: "action", header: "Action", align: "left" },
      { id: "entity", header: "Entity Type", align: "left" },
      { id: "entityId", header: "Entity ID", align: "left" },
      { id: "ip", header: "IP Address", align: "left" },
    ];
    const printRows = filteredItems.map((r) => {
      const u = r.userId as { displayName?: string; email?: string } | undefined;
      return [
        r.createdAt ? new Date(String(r.createdAt)).toLocaleString("en-IN") : "-",
        u?.displayName || u?.email || String(r.userId || "-"),
        String(r.action || "-").toUpperCase(),
        String(r.entityType || "-"),
        String(r.entityId || "-"),
        String(r.ipAddress || "-"),
      ];
    });
    printDataDocument({
      title: "System Audit Trail",
      subtitle: "Immutable Security & Activity Log",
      metadata: {
        "Total Log Records": filteredItems.length,
        "Search Query": search || undefined,
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [{ label: "Total Logged Events", value: filteredItems.length }],
      action: "pdf",
    });
  };

  const handlePrint = () => {
    if (filteredItems.length === 0) return;
    const printCols: PrintColumn[] = [
      { id: "time", header: "Timestamp", align: "left" },
      { id: "user", header: "User / Actor", align: "left" },
      { id: "action", header: "Action", align: "left" },
      { id: "entity", header: "Entity Type", align: "left" },
      { id: "entityId", header: "Entity ID", align: "left" },
      { id: "ip", header: "IP Address", align: "left" },
    ];
    const printRows = filteredItems.map((r) => {
      const u = r.userId as { displayName?: string; email?: string } | undefined;
      return [
        r.createdAt ? new Date(String(r.createdAt)).toLocaleString("en-IN") : "-",
        u?.displayName || u?.email || String(r.userId || "-"),
        String(r.action || "-").toUpperCase(),
        String(r.entityType || "-"),
        String(r.entityId || "-"),
        String(r.ipAddress || "-"),
      ];
    });
    printDataDocument({
      title: "System Audit Trail",
      subtitle: "Immutable Security & Activity Log",
      metadata: {
        "Total Log Records": filteredItems.length,
        "Search Query": search || undefined,
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [{ label: "Total Logged Events", value: filteredItems.length }],
      action: "print",
    });
  };

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Audit Logs & Activity History"
        description="Immutable system-wide security trail of user actions, updates, logins, and permission changes."
      />

      <ErpStatsGrid stats={stats} />

      <div className="erp-card">
        <ErpToolbar
          title="Audit Trail"
          count={filteredItems.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search action, entity or user..."
          onExportCsv={filteredItems.length > 0 ? handleExportCsv : undefined}
          onExportPdf={filteredItems.length > 0 ? handleExportPdf : undefined}
          onPrint={filteredItems.length > 0 ? handlePrint : undefined}
        />

        <div className="erp-table-container">
          <DataTable
            caption="Audit History"
            columns={columns}
            emptyMessage={loading ? "Loading audit logs..." : "No activity logs recorded."}
            getRowKey={(r) => String(r._id)}
            rows={filteredItems}
          />
        </div>

      </div>
    </div>
  );
}
