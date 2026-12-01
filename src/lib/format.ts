/**
 * Shared display formatters so dates and money look the same on every screen.
 * Dates are always dd/mm/yyyy (and dd/mm/yyyy hh:mm for date-time).
 */

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** dd/mm/yyyy, or "-" when the value is missing/invalid. */
export function formatDate(value: unknown): string {
  if (typeof value === "string") {
    const isoDate = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
    if (isoDate) return `${isoDate[3]}/${isoDate[2]}/${isoDate[1]}`;
  }
  const d = toDate(value);
  if (!d) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/** dd/mm/yyyy hh:mm (24h), or "-" when the value is missing/invalid. */
export function formatDateTime(value: unknown): string {
  const d = toDate(value);
  if (!d) return "-";
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${formatDate(d)} ${hh}:${min}`;
}

/** hh:mm (24h), or "-" when the value is missing/invalid. */
export function formatTime(value: unknown): string {
  const d = toDate(value);
  if (!d) return "-";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** ₹ 1,23,456 (Indian grouping). */
export function formatMoney(value: unknown): string {
  return `₹ ${Number(value || 0).toLocaleString("en-IN")}`;
}
