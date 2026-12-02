interface ErpStatusBadgeProps {
  status: string | boolean;
  type?: "status" | "pill";
  label?: string;
}

export default function ErpStatusBadge({
  status,
  type = "status",
  label,
}: ErpStatusBadgeProps) {
  if (type === "status") {
    const normalizedStatus = String(status).toLowerCase();
    const isAct =
      status === true ||
      normalizedStatus === "active" ||
      normalizedStatus === "completed";
    const statusClass = ["booked", "washing", "completed", "delivered", "cancelled"].includes(
      normalizedStatus,
    )
      ? `erp-status--${normalizedStatus}`
      : isAct
        ? "erp-status--active"
        : "erp-status--inactive";

    return (
      <span className={`erp-status-pill ${statusClass}`}>
        <span className="erp-status-dot" aria-hidden="true" />
        {label || (isAct ? "Active" : "Inactive")}
      </span>
    );
  }

  // Pill badge for category/type (company, individual, etc.)
  const strStatus = String(status).toLowerCase();
  let pillClass = "erp-pill";
  if (strStatus === "company") pillClass += " erp-pill--company";
  else if (strStatus === "individual") pillClass += " erp-pill--individual";

  return <span className={pillClass}>{label || String(status)}</span>;
}
