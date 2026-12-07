/**
 * Export & Clean Print Utilities for Tanker Wash Management ERP
 * Ensures only clean data tables & business letterhead print, never website UI.
 */

import { buildXlsxBlob } from "@/lib/xlsx";

export interface PrintColumn {
  id: string;
  header: string;
  align?: "left" | "center" | "right";
}

export interface PrintDataOptions {
  title: string;
  subtitle?: string;
  metadata?: Record<string, string | number | undefined | null>;
  columns: PrintColumn[];
  rows: (string | number | boolean | null | undefined)[][];
  summaryRows?: { label: string; value: string | number }[];
  action?: "print" | "pdf";
}

function cellText(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-";
  return String(value);
}

function sanitizePdfText(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-";
  return String(value)
    .replace(/[\u20B9₹]\s?/g, "Rs. ")
    .replace(/[\u2212]/g, "-")
    .trim();
}

function slugify(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
}

/**
 * Builds a real PDF file and downloads it, rather than opening the browser's
 * print dialog and leaving the user to pick "Save as PDF" themselves.
 */
export async function exportToPdf(options: PrintDataOptions) {
  const {
    title,
    subtitle = "Tanker Wash Operations Management",
    metadata = {},
    columns,
    rows,
    summaryRows = [],
  } = options;

  // Loaded on demand so the PDF engine is not part of the initial page bundle.
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const autoTable = autoTableModule.default;

  const landscape = columns.length > 6;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  const now = new Date();
  const generatedAt = `${now.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })} at ${now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })}`;

  // Letterhead Top Banner
  doc.setFillColor(146, 3, 100);
  doc.rect(marginX, 32, 20, 20, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold").setFontSize(12);
  doc.text("T", marginX + 10, 46, { align: "center" });

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold").setFontSize(13);
  doc.text("TANKER WASH MANAGEMENT", marginX + 28, 44);
  doc.setFont("helvetica", "normal").setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(sanitizePdfText(subtitle).toUpperCase(), marginX + 28, 55);

  doc.setFontSize(8).setTextColor(71, 85, 105);
  doc.text(`Generated: ${generatedAt}`, pageWidth - marginX, 43, { align: "right" });
  doc.text(`Total Records: ${rows.length}`, pageWidth - marginX, 54, { align: "right" });

  doc.setDrawColor(146, 3, 100).setLineWidth(1.2);
  doc.line(marginX, 64, pageWidth - marginX, 64);
  doc.setDrawColor(0, 138, 203).setLineWidth(1.2);
  doc.line(pageWidth - marginX - 42, 64, pageWidth - marginX, 64);

  // Document Title
  doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(146, 3, 100);
  doc.text(sanitizePdfText(title), marginX, 80);

  let cursorY = 88;
  const metaEntries = Object.entries(metadata).filter(
    ([, v]) => v !== undefined && v !== null && v !== "",
  );

  // Clean structured Metadata Card
  if (metaEntries.length > 0) {
    const metaBoxWidth = pageWidth - marginX * 2;
    const cols = landscape || metaEntries.length >= 4 ? 3 : metaEntries.length >= 2 ? 2 : 1;
    const colWidth = metaBoxWidth / cols;
    const rowHeight = 15;
    const numRows = Math.ceil(metaEntries.length / cols);
    const metaBoxHeight = numRows * rowHeight + 10;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.6);
    doc.roundedRect(marginX, cursorY, metaBoxWidth, metaBoxHeight, 3, 3, "FD");

    metaEntries.forEach(([key, val], idx) => {
      const colIndex = idx % cols;
      const rowIndex = Math.floor(idx / cols);
      const itemX = marginX + 10 + colIndex * colWidth;
      const itemY = cursorY + 11 + rowIndex * rowHeight;

      doc.setFont("helvetica", "bold").setFontSize(7.5).setTextColor(71, 85, 105);
      const keyText = `${key}: `;
      doc.text(keyText, itemX, itemY);

      const keyWidth = doc.getTextWidth(keyText);
      doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(val), itemX + keyWidth, itemY);
    });

    cursorY += metaBoxHeight + 8;
  }

  // Data Table with signature magenta headers & clean borders
  autoTable(doc, {
    startY: cursorY + 4,
    head: [columns.map((c) => sanitizePdfText(c.header))],
    body: rows.map((row) => row.map(sanitizePdfText)),
    margin: { left: marginX, right: marginX },
    styles: {
      fontSize: 8,
      cellPadding: { top: 5, bottom: 5, left: 6, right: 6 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [146, 3, 100],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
      cellPadding: { top: 6, bottom: 6, left: 6, right: 6 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: Object.fromEntries(
      columns.map((c, i) => [i, { halign: c.align ?? "left" }]),
    ),
  });

  // Summary block: clean bordered card aligned to right margin
  if (summaryRows.length > 0) {
    const afterTableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY;
    const summaryWidth = landscape ? 260 : 230;
    const summaryStartX = pageWidth - marginX - summaryWidth;

    autoTable(doc, {
      startY: afterTableY + 12,
      margin: { left: summaryStartX, right: marginX },
      body: summaryRows.map((s) => [
        s.label,
        sanitizePdfText(s.value),
      ]),
      styles: {
        fontSize: 8,
        cellPadding: { top: 4.5, bottom: 4.5, left: 8, right: 8 },
        lineColor: [226, 232, 240],
        lineWidth: 0.5,
      },
      columnStyles: {
        0: { halign: "left", fontStyle: "bold", textColor: [71, 85, 105], cellWidth: summaryWidth * 0.55 },
        1: { halign: "right", fontStyle: "bold", textColor: [15, 23, 42], cellWidth: summaryWidth * 0.45 },
      },
      didParseCell: (data) => {
        // Highlight the final total/closing balance row
        if (data.row.index === summaryRows.length - 1) {
          data.cell.styles.fillColor = [252, 231, 243];
          data.cell.styles.textColor = [146, 3, 100];
          data.cell.styles.fontSize = 8.5;
        }
      },
    });
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(203, 213, 225).setLineWidth(0.5);
    doc.line(marginX, pageHeight - 40, pageWidth - marginX, pageHeight - 40);
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(100, 116, 139);
    doc.text(
      "System-generated record from Tanker Wash ERP. Confidential - for internal & business verification only.",
      marginX,
      pageHeight - 28,
    );
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - marginX, pageHeight - 28, { align: "right" });
  }

  doc.save(`${slugify(title)}_${now.toISOString().slice(0, 10)}.pdf`);
}

/**
 * Clean CSV export with UTF-8 BOM for flawless Excel / Google Sheets compatibility
 */
export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
) {
  const sanitize = (val: unknown): string => {
    if (val === null || val === undefined) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const csvRows: string[] = [
    headers.map(sanitize).join(","),
    ...rows.map((row) => row.map(sanitize).join(",")),
  ];

  const blob = new Blob(["\uFEFF" + csvRows.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Formats and prints ONLY the clean data with an executive business letterhead,
 * completely excluding website sidebar, navigation, search boxes, and UI buttons.
 */
/** Hands the browser a Blob to save under `filename`. */
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads a real .xlsx workbook - numbers stay numbers in Excel. */
export function exportToExcel(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
  sheetName?: string,
) {
  const base = filename.replace(/\.xlsx?$/i, "");
  downloadBlob(
    buildXlsxBlob(sheetName || base.replace(/[_-]+/g, " "), headers, rows),
    `${base}.xlsx`,
  );
}

/**
 * Prints one record as a field/value sheet - what the row action menu's
 * Print opens, as opposed to printing the whole table.
 */
export function printRecordDocument(options: {
  title: string;
  subtitle?: string;
  fields: { label: string; value: string | number | boolean | null | undefined }[];
}) {
  printDataDocument({
    title: options.title,
    subtitle: options.subtitle,
    columns: [
      { id: "field", header: "Field", align: "left" },
      { id: "value", header: "Value", align: "left" },
    ],
    rows: options.fields.map((field) => [field.label, field.value]),
    action: "print",
  });
}

export function printDataDocument(options: PrintDataOptions) {
  // "pdf" downloads a real file; "print" opens the browser print dialog.
  if (options.action === "pdf") {
    void exportToPdf(options);
    return;
  }

  const {
    title,
    subtitle = "Tanker Wash Operations Management",
    metadata = {},
    columns,
    rows,
    summaryRows = [],
  } = options;

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const timeStr = now.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const metaHtml = Object.entries(metadata)
    .filter(([_, v]) => v !== undefined && v !== null && v !== "")
    .map(
      ([k, v]) => `
      <div style="display: flex; gap: 6px; font-size: 11.5px; color: #475569;">
        <strong style="color: #0f172a;">${k}:</strong>
        <span>${v}</span>
      </div>`
    )
    .join("");

  const thHtml = columns
    .map(
      (c) => `
      <th style="
        padding: 9px 10px;
        font-size: 11.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: #0f172a;
        background: #f1f5f9;
        border-bottom: 2px solid #920364;
        border-top: 1px solid #cbd5e1;
        border-left: 1px solid #e2e8f0;
        border-right: 1px solid #e2e8f0;
        text-align: ${c.align || "left"};
      ">${c.header}</th>`
    )
    .join("");

  const trHtml = rows
    .map(
      (row, idx) => `
      <tr style="background: ${idx % 2 === 1 ? "#f8fafc" : "#ffffff"};">
        ${row
          .map((cell, colIdx) => {
            const align = columns[colIdx]?.align || "left";
            const val = cell === null || cell === undefined || cell === "" ? "-" : String(cell);
            return `
            <td style="
              padding: 8px 10px;
              font-size: 12px;
              color: #1e293b;
              border: 1px solid #e2e8f0;
              text-align: ${align};
              vertical-align: middle;
            ">${val}</td>`;
          })
          .join("")}
      </tr>`
    )
    .join("");

  const summaryHtml =
    summaryRows.length > 0
      ? `
      <div style="margin-top: 16px; display: flex; justify-content: flex-end;">
        <table style="border-collapse: collapse; min-width: 270px; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; background: #ffffff;">
          ${summaryRows
            .map(
              (s, idx) => `
            <tr style="${idx === summaryRows.length - 1 ? 'background: #fce7f3;' : idx % 2 === 1 ? 'background: #f8fafc;' : ''}">
              <td style="padding: 7px 14px; font-size: 12px; font-weight: 600; color: #475569; text-align: left; border-bottom: 1px solid #e2e8f0;">${s.label}:</td>
              <td style="padding: 7px 14px; font-size: 13px; font-weight: 700; color: ${idx === summaryRows.length - 1 ? '#920364' : '#0f172a'}; text-align: right; border-bottom: 1px solid #e2e8f0;">${s.value}</td>
            </tr>`
            )
            .join("")}
        </table>
      </div>`
      : "";

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8" />
      <title>${title} - Tanker Wash</title>
      <style>
        @page {
          size: auto;
          margin: 12mm 10mm;
        }
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        body {
          margin: 0;
          padding: 16px 20px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          color: #0f172a;
          background: #ffffff;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          page-break-inside: auto;
        }
        tr {
          page-break-inside: avoid;
          page-break-after: auto;
        }
        thead {
          display: table-header-group;
        }
        tfoot {
          display: table-footer-group;
        }
        @media print {
          body {
            padding: 0;
          }
          .no-print {
            display: none !important;
          }
        }
      </style>
    </head>
    <body>
      <!-- Top Action Bar (Screen view only) -->
      <div class="no-print" style="
        position: sticky;
        top: 0;
        background: #920364;
        color: #ffffff;
        padding: 10px 16px;
        margin: -16px -20px 20px -20px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        box-shadow: 0 2px 8px rgba(0,0,0,0.15);
        z-index: 999;
      ">
        <span style="font-size: 13px; font-weight: 600;">
          Print / PDF Preview: ${title} (${rows.length} records)
        </span>
        <div style="display: flex; gap: 8px;">
          <button onclick="window.print()" style="
            background: #ffffff;
            color: #920364;
            border: none;
            padding: 6px 14px;
            font-size: 12px;
            font-weight: 700;
            border-radius: 6px;
            cursor: pointer;
          ">
            🖨️ Print / Save as PDF
          </button>
          <button onclick="window.close()" style="
            background: rgba(255,255,255,0.2);
            color: #ffffff;
            border: none;
            padding: 6px 12px;
            font-size: 12px;
            border-radius: 6px;
            cursor: pointer;
          ">
            Close
          </button>
        </div>
      </div>

      <!-- Business Letterhead Header -->
      <div style="
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding-bottom: 12px;
        border-bottom: 2px solid #920364;
        margin-bottom: 14px;
      ">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <div style="
              width: 28px;
              height: 28px;
              background: #920364;
              border-radius: 6px;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              color: #ffffff;
              font-weight: 900;
              font-size: 14px;
            ">T</div>
            <span style="font-size: 18px; font-weight: 800; letter-spacing: 0.5px; color: #0f172a;">
              TANKER WASH MANAGEMENT
            </span>
          </div>
          <p style="margin: 3px 0 0; font-size: 11px; font-weight: 600; color: #64748b; letter-spacing: 0.5px; text-transform: uppercase;">
            ${subtitle}
          </p>
        </div>
        <div style="text-align: right; font-size: 11.5px; color: #475569;">
          <div><strong style="color: #0f172a;">Generated:</strong> ${dateStr} at ${timeStr}</div>
          <div style="margin-top: 2px;"><strong style="color: #0f172a;">Total Records:</strong> ${rows.length}</div>
        </div>
      </div>

      <!-- Document Title & Metadata Section -->
      <div style="
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 10px 14px;
        margin-bottom: 16px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
      ">
        <div>
          <h2 style="margin: 0; font-size: 15px; font-weight: 700; color: #0f172a;">
            ${title}
          </h2>
        </div>
        <div style="display: flex; gap: 16px; flex-wrap: wrap;">
          ${metaHtml}
        </div>
      </div>

      <!-- Main Clean Data Table -->
      <table>
        <thead>
          <tr>${thHtml}</tr>
        </thead>
        <tbody>
          ${rows.length === 0 ? `
            <tr>
              <td colspan="${columns.length}" style="padding: 24px; text-align: center; color: #64748b; font-size: 13px;">
                No records to display.
              </td>
            </tr>` : trHtml}
        </tbody>
      </table>

      ${summaryHtml}

      <!-- Clean Footer & Signatory Block -->
      <div style="
        margin-top: 40px;
        padding-top: 14px;
        border-top: 1px solid #cbd5e1;
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        font-size: 11px;
        color: #64748b;
      ">
        <div>
          <span>This is an official system-generated record from Tanker Wash ERP.</span><br />
          <span>Confidential • For internal & business verification only.</span>
        </div>
        <div style="text-align: center; min-width: 160px;">
          <div style="border-bottom: 1px solid #0f172a; width: 140px; margin: 0 auto 6px;"></div>
          <strong style="color: #0f172a; font-size: 11.5px;">Authorized Signatory</strong>
        </div>
      </div>

      <script>
        // Auto trigger print dialog on window load
        window.onload = function() {
          setTimeout(function() {
            window.print();
          }, 300);
        };
      </script>
    </body>
    </html>
  `;

  // Open in an isolated clean window dedicated exclusively to this printable document
  const printWindow = window.open("", "_blank", "width=1000,height=750,menubar=no,toolbar=no,location=no,status=no");
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  } else {
    // Fallback if popup blocked: use hidden iframe
    let iframe = document.getElementById("erp-print-iframe") as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "erp-print-iframe";
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "none";
      document.body.appendChild(iframe);
    }
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
    }
  }
}
