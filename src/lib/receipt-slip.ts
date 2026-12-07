/**
 * The tanker wash slip, in the two shapes it is ever needed:
 *
 *  - HTML, for the browser's print dialog (72mm thermal roll or A4 sheet);
 *  - PDF, for downloading and for sending over WhatsApp.
 *
 * Both are rendered from the same `ReceiptData`, so the paper slip, the
 * downloaded file and the message a driver receives can never disagree.
 */

export type ReceiptFormat = "thermal" | "a4" | "certificate";
export type CertificateChecklistAnswer = "" | "yes" | "no" | "na";

export interface ReceiptData {
  entryNumber: string;
  entryDate: string;
  customer: string;
  customerGstNumber?: string;
  vehicle: string;
  vehicleMake: string;
  vehicleCompany: string;
  driverName: string;
  driverMobile: string;
  washType: string;
  cargoName: string;
  cleaningStartTime?: string;
  cleaningEndTime?: string;
  certificateAnswers?: CertificateChecklistAnswer[];
  washArea: string;
  areaToken: number;
  queuePosition: number;
  /** When the bay is estimated to take this tanker; blank once it is done. */
  turnText: string;
  employees: string;
  amount: number;
  totalAmount: number;
  billingMode: "gst" | "non_gst";
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  paymentType: string;
  paymentMethod: string;
  status: string;
  /** Only set for credit entries, from the snapshot taken at check-in. */
  credit?: { limit: number; remaining: number };
  business: {
    name: string;
    address: string;
    phone: string;
    gstNumber?: string;
    panNumber?: string;
    email?: string;
  };
}

export const CERTIFICATE_STAGES = [
  "Discharge previous remaining cargo through bottom valve.",
  "Connect steam line from top. Steam for minimum 10 minutes after reaching 85°C.",
  "Manual entry inside tanker to remove previous cargo.",
  "Flush each compartment from top with normal-pressure water for 2 minutes.",
  "Clean all sides inside each compartment with 100 BAR pressure gun for 15–20 minutes.",
  "Flush all sides with normal-pressure water for 5 minutes. Take bottom outlet sample; confirm no foreign particles.",
  "Dismantle bottom valve and clean with high-pressure gun to remove dust, foreign particles and previous material.",
  "Clean bottom valve and outlet with pressure gun to remove dust and contamination.",
  "External cleaning of tanker including manhole.",
  "External cleaning of PT tanker including manhole.",
  "Drain cleaning water completely by parking tanker in the designated area.",
];

const MONTSERRAT_LINKS =
  '<link rel="preconnect" href="https://fonts.googleapis.com">' +
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap" rel="stylesheet">';

/** Customer and driver names come from user input and land inside markup. */
function escapeHtml(value: string | number): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inr(amount: number): string {
  return Number(amount || 0).toLocaleString("en-IN");
}

function gstRows(data: ReceiptData): { label: string; amount: number }[] {
  if (data.billingMode !== "gst") return [];
  if (data.igstAmount > 0) {
    return [{ label: `IGST (${data.gstRate}%)`, amount: data.igstAmount }];
  }
  const componentRate = data.gstRate / 2;
  return [
    { label: `CGST (${componentRate}%)`, amount: data.cgstAmount },
    { label: `SGST (${componentRate}%)`, amount: data.sgstAmount },
  ];
}

/**
 * jsPDF's built-in fonts are Latin-1 only, so the rupee sign renders as
 * garbage. Every amount in a PDF is written as "Rs." instead.
 */
function pdfText(value: string | number): string {
  return String(value ?? "").replace(/[₹]\s?/g, "Rs. ");
}

export function receiptFilename(data: ReceiptData, format: ReceiptFormat): string {
  const entry = String(data.entryNumber).replace(/[^\w-]+/g, "");
  const prefix = format === "thermal"
    ? "wash-slip"
    : format === "certificate" ? "cleaning-certificate" : "wash-receipt";
  return `${prefix}-${entry || "entry"}.pdf`;
}

/** The one-line note that rides along with a WhatsApp attachment. */
export function receiptCaption(data: ReceiptData): string {
  const lines = [
    data.business.name || "Tanker Wash",
    `Wash slip #${data.entryNumber} - ${data.vehicle}`,
    `${data.washType} - Rs. ${inr(data.totalAmount)}`,
  ];
  if (data.cargoName) lines.push(`Cargo: ${data.cargoName}`);
  if (data.areaToken) lines.push(`${data.washArea} - Token #${data.areaToken}`);
  if (data.turnText) lines.push(`Your turn: ${data.turnText}`);
  return lines.join("\n");
}

/** Label/value pairs shared by every rendering of the slip. */
function detailRows(data: ReceiptData): { label: string; value: string; strong?: boolean }[] {
  const rows: { label: string; value: string; strong?: boolean }[] = [
    { label: "Customer", value: data.customer, strong: true },
    { label: "Vehicle No", value: data.vehicle, strong: true },
  ];
  if (data.vehicleCompany) rows.push({ label: "Truck Company", value: data.vehicleCompany, strong: true });
  if (data.vehicleMake) rows.push({ label: "Truck Make", value: data.vehicleMake });
  rows.push({
    label: "Driver",
    value: `${data.driverName || "-"} (${data.driverMobile || "-"})`,
  });
  rows.push({ label: "Service", value: data.washType });
  if (data.cargoName) rows.push({ label: "Cargo Details", value: data.cargoName, strong: true });
  rows.push({ label: "Wash Area", value: data.washArea, strong: true });
  if (data.areaToken) rows.push({ label: "Token No", value: `#${data.areaToken}`, strong: true });
  if (data.queuePosition) rows.push({ label: "Queue No", value: `${data.queuePosition} in line` });
  if (data.turnText) rows.push({ label: "Your Turn", value: data.turnText });
  if (data.employees && data.employees !== "-") rows.push({ label: "Washers", value: data.employees });
  return rows;
}

const THERMAL_CSS = `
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

const A4_CSS = `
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

const CERTIFICATE_CSS = `
  @page { size: A4 portrait; margin: 8mm; }
  * { box-sizing: border-box; }
  body { margin: 0 auto; width: 194mm; color: #17243b; font-family: Arial, sans-serif; font-size: 9px; }
  .cert { border: 1.5px solid #008acb; padding: 5mm; position: relative; }
  .cert-header { min-height: 24mm; display: flex; justify-content: space-between; gap: 8mm; border-bottom: 2px solid #920364; padding-bottom: 3mm; }
  .cert-company { max-width: 125mm; }
  .cert-company h1 { margin: 0 0 3mm; color: #920364; font-size: 17px; }
  .cert-company p { margin: 1mm 0; font-size: 9px; }
  .cert-logo { width: 50mm; height: 17mm; object-fit: contain; }
  .cert-title { text-align: center; color: #173a72; font-weight: 700; font-size: 13px; line-height: 1.3; margin: 4mm 0; text-transform: uppercase; }
  .cert-title small { display: block; font-size: 10px; margin-top: 1mm; }
  .cert-fields { width: 100%; border-collapse: collapse; margin: 2mm 0 3mm; }
  .cert-fields td { border: 1px solid #8a9bb0; padding: 2mm; height: 8mm; }
  .cert-fields .label { font-weight: 700; white-space: nowrap; }
  .cert-blank { display: inline-block; border-bottom: 1px solid #55657a; min-width: 30mm; height: 4mm; vertical-align: bottom; }
  .cert-steps { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .cert-steps th, .cert-steps td { border: 1px solid #668596; padding: 1.4mm; }
  .cert-steps th { background: #d7eff2; color: #153c50; font-size: 9px; }
  .cert-steps td:first-child { text-align: center; width: 12mm; font-weight: 700; }
  .cert-steps th:nth-child(2) { width: auto; }
  .cert-steps th:nth-child(n+3), .cert-steps td:nth-child(n+3) { width: 12mm; text-align: center; }
  .cert-box { border: 1px solid #34495e; width: 3mm; height: 3mm; display: inline-block; text-align: center; line-height: 3mm; font-size: 8pt; font-weight: 700; }
  .cert-bottom { margin-top: 2.5mm; }
  .cert-bottom p { margin: 2mm 0; }
  .cert-remarks { border-bottom: 1px solid #55657a; min-height: 8mm; }
  .cert-sign { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8mm; }
  .cert-sign div { border-top: 1px solid #34495e; min-width: 48mm; padding-top: 1.5mm; text-align: center; font-weight: 700; }
  .cert-footer { border-top: 1px solid #008acb; text-align: center; padding-top: 2mm; margin-top: 4mm; font-weight: 700; }
  @media print { body { width: auto; } .cert { break-inside: avoid; } }
`;

function certificateHtml(data: ReceiptData, autoPrint: boolean): string {
  const stages = CERTIFICATE_STAGES.map((stage, index) => {
    const answer = data.certificateAnswers?.[index];
    return `<tr><td>Step ${index + 1}</td><td>${escapeHtml(stage)}</td><td><span class="cert-box">${answer === "yes" ? "&#10003;" : ""}</span></td><td><span class="cert-box">${answer === "no" ? "&#10003;" : ""}</span></td><td><span class="cert-box">${answer === "na" ? "&#10003;" : ""}</span></td></tr>`;
  }).join("");
  const blank = (width = 30) => `<span class="cert-blank" style="min-width:${width}mm"></span>`;
  const fields = [
    `<tr><td class="label">SR / Certificate No.</td><td>${escapeHtml(data.entryNumber)}</td><td class="label">Date</td><td>${escapeHtml(data.entryDate.split(",")[0])}</td></tr>`,
    `<tr><td class="label">Tank Reg. No.</td><td>${blank(38)}</td><td class="label">Vehicle No.</td><td>${escapeHtml(data.vehicle)}</td></tr>`,
    `<tr><td class="label">Transport Company</td><td>${escapeHtml(data.customer)}</td><td class="label">Driver Details</td><td>${escapeHtml(`${data.driverName || ""} ${data.driverMobile ? `/ ${data.driverMobile}` : ""}`.trim() || "-")}</td></tr>`,
    `<tr><td class="label">Cleaning Type</td><td>${escapeHtml(data.washType)}</td><td class="label">Immediate Cargo Carried</td><td>${data.cargoName ? escapeHtml(data.cargoName) : blank(35)}</td></tr>`,
    `<tr><td class="label">Cleaning Start Time</td><td>${data.cleaningStartTime ? escapeHtml(data.cleaningStartTime) : blank(22)}</td><td class="label">Cleaning End Time</td><td>${data.cleaningEndTime ? escapeHtml(data.cleaningEndTime) : blank(22)}</td></tr>`,
    `<tr><td class="label">Tanker Valve Type</td><td>${blank(22)}</td><td class="label">Single / Multiple</td><td>${blank(22)}</td></tr>`,
    `<tr><td class="label">Previous Cargo</td><td>${escapeHtml(data.cargoName || "-")}</td><td class="label"></td><td></td></tr>`,
  ].join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cleaning Certificate #${escapeHtml(data.entryNumber)}</title><style>${CERTIFICATE_CSS}</style></head>
  <body><main class="cert">
    <header class="cert-header"><div class="cert-company">
      <h1>${escapeHtml(data.business.name || "Croma Quality Service")}</h1>
      ${data.business.gstNumber ? `<p><b>GSTIN / UIN:</b> ${escapeHtml(data.business.gstNumber)}</p>` : ""}
      ${data.business.panNumber ? `<p><b>PAN No.:</b> ${escapeHtml(data.business.panNumber)}</p>` : ""}
      ${data.business.email ? `<p><b>Email:</b> ${escapeHtml(data.business.email)}</p>` : ""}
      ${data.business.address ? `<p>${escapeHtml(data.business.address)}</p>` : ""}
      ${data.business.phone ? `<p><b>Mobile:</b> ${escapeHtml(data.business.phone)}</p>` : ""}
    </div><img class="cert-logo" src="/logo/croma-logo.png" alt="Company logo"></header>
    <div class="cert-title">Tanker Cleaning Certificate for Surfactants<small>(Care Chemical)</small></div>
    <table class="cert-fields">${fields}</table>
    <table class="cert-steps"><thead><tr><th>Stages</th><th>Process Description</th><th>Yes</th><th>No</th><th>N/A</th></tr></thead><tbody>${stages}</tbody></table>
    <section class="cert-bottom">
      <p><b>pH of Outlet Water:</b> ${blank(20)} &nbsp; <b>Test (if applicable):</b> ${blank(34)} &nbsp; <b>RLU:</b> ${blank(12)}</p>
      <p><b>Remarks:</b></p><div class="cert-remarks"></div>
      <p>A thorough visual examination has been carried out. The interior of the tank, valves and fittings are free of contamination from previous cargo and are clean and free from contamination.</p>
      <div class="cert-sign"><div>Cleaning Verified By</div><div>On Behalf of ${escapeHtml(data.business.name || "CROMA QUALITY SERVICE")}</div></div>
    </section>
    <footer class="cert-footer">${escapeHtml(data.business.address || "")}${data.business.phone ? ` &nbsp; | &nbsp; Mobile: ${escapeHtml(data.business.phone)}` : ""}</footer>
  </main>${autoPrint ? "<script>window.onload=()=>window.print();<\\/script>" : ""}</body></html>`;
}

function thermalHtml(data: ReceiptData, autoPrint: boolean): string {
  const rows = detailRows(data)
    .map(
      (row) =>
        `<div class="row"><span>${escapeHtml(row.label)}:</span>${
          row.strong
            ? `<strong>${escapeHtml(row.value)}</strong>`
            : `<span>${escapeHtml(row.value)}</span>`
        }</div>`,
    )
    .join("");

  const credit = data.credit
    ? `<div class="row"><span>Credit Limit:</span><span>&#8377; ${inr(data.credit.limit)}</span></div>` +
      `<div class="row"><span>Credit Remaining:</span><strong>&#8377; ${inr(data.credit.remaining)}</strong></div>`
    : "";

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Slip #${escapeHtml(data.entryNumber)}</title>${MONTSERRAT_LINKS}<style>${THERMAL_CSS}</style></head>
    <body>
      <div class="header">
        ${data.business.name ? `<h2>${escapeHtml(data.business.name)}</h2>` : ""}
        ${data.business.address ? `<p>${escapeHtml(data.business.address)}</p>` : ""}
        ${data.business.phone ? `<p>Ph: ${escapeHtml(data.business.phone)}</p>` : ""}
        ${data.business.gstNumber ? `<p>GSTIN: ${escapeHtml(data.business.gstNumber)}</p>` : ""}
      </div>
      <div class="row"><span>Slip No:</span><strong>#${escapeHtml(data.entryNumber)}</strong></div>
      <div class="row"><span>Date/Time:</span><span>${escapeHtml(data.entryDate)}</span></div>
      <div class="divider"></div>
      ${rows}
      <div class="divider"></div>
      <div class="row"><span>Wash Charge:</span><span>&#8377; ${inr(data.amount)}</span></div>
      ${gstRows(data).map((row) => `<div class="row"><span>${escapeHtml(row.label)}:</span><span>&#8377; ${inr(row.amount)}</span></div>`).join("")}
      <div class="row total-row"><span>Total Payable:</span><span>&#8377; ${inr(data.totalAmount)}</span></div>
      <div class="row"><span>Payment:</span><span>${escapeHtml(data.paymentType.toUpperCase())} ${
        data.paymentMethod ? `(${escapeHtml(data.paymentMethod.toUpperCase())})` : ""
      }</span></div>
      ${credit}
      <div class="row"><span>Status:</span><span>${escapeHtml(data.status.toUpperCase())}</span></div>
      <div class="notice">
        *** Normal Service / Wash Slip ***<br/>
        (Not a GST tax invoice)
      </div>
      ${autoPrint ? "<script>window.onload=()=>window.print();<\/script>" : ""}
    </body></html>`;
}

function a4Html(data: ReceiptData, autoPrint: boolean): string {
  const credit = data.credit
    ? `<div class="row" style="display:flex;justify-content:space-between;margin-top:6px;"><span>Credit Limit:</span><span>&#8377; ${inr(data.credit.limit)}</span></div>` +
      `<div class="row" style="display:flex;justify-content:space-between;"><span>Credit Remaining After This Wash:</span><strong>&#8377; ${inr(data.credit.remaining)}</strong></div>`
    : "";

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${data.billingMode === "gst" ? "GST Invoice" : "Non-GST Bill"} #${escapeHtml(data.entryNumber)}</title>${MONTSERRAT_LINKS}<style>${A4_CSS}</style></head>
    <body>
      <div class="header">
        <div>
          ${data.business.name ? `<h1>${escapeHtml(data.business.name)}</h1>` : ""}
          ${data.business.address ? `<p>${escapeHtml(data.business.address)}</p>` : ""}
          ${data.business.phone ? `<p>Phone: ${escapeHtml(data.business.phone)}</p>` : ""}
          ${data.business.gstNumber ? `<p>GSTIN: ${escapeHtml(data.business.gstNumber)}</p>` : ""}
        </div>
        <div style="text-align: right;">
          <span class="badge">${data.billingMode === "gst" ? "GST TAX INVOICE" : "NON-GST BILL"}</span>
          <h3 style="margin: 6px 0 0; color: #0f172a;">#${escapeHtml(data.entryNumber)}</h3>
          <p style="margin: 2px 0;">${escapeHtml(data.entryDate)}</p>
        </div>
      </div>

      <div class="grid">
        <div class="box">
          <strong>Customer / Company</strong>
          <div style="font-size: 15px; font-weight: bold; color: #0f172a;">${escapeHtml(data.customer)}</div>
          ${data.customerGstNumber ? `<div style="color: #64748b; font-size: 12px; margin-top: 4px;">GSTIN: ${escapeHtml(data.customerGstNumber)}</div>` : ""}
          <div style="color: #64748b; font-size: 12px; margin-top: 4px;">Terms: ${escapeHtml(data.paymentType.toUpperCase())}</div>
        </div>
        <div class="box">
          <strong>Wash Area &amp; Queue</strong>
          <div style="font-size: 15px; font-weight: bold; color: #0f172a;">${escapeHtml(data.washArea)}</div>
          <div style="color: #475569; font-size: 12.5px; margin-top: 4px;">${
            data.areaToken ? `Token #${data.areaToken}` : "Token not assigned"
          }${data.queuePosition ? ` | ${data.queuePosition} in line` : ""}</div>
          ${data.turnText ? `<div style="color: #475569; font-size: 12.5px; margin-top: 4px;">Your turn: ${escapeHtml(data.turnText)}</div>` : ""}
        </div>
        <div class="box">
          <strong>Tanker &amp; Driver Details</strong>
          <div style="font-size: 15px; font-weight: bold; color: #0f172a;">Vehicle: ${escapeHtml(data.vehicle)}${
            data.vehicleMake ? ` (${escapeHtml(data.vehicleMake)})` : ""
          }</div>
          ${data.vehicleCompany ? `<div style="color: #475569; font-size: 12.5px; margin-top: 4px;">Truck Company: ${escapeHtml(data.vehicleCompany)}</div>` : ""}
          <div style="color: #475569; font-size: 12.5px; margin-top: 4px;">Driver: ${escapeHtml(data.driverName || "-")} | Mob: ${escapeHtml(data.driverMobile || "-")}</div>
        </div>
        <div class="box">
          <strong>Cargo Details</strong>
          <div style="font-size: 15px; font-weight: bold; color: #0f172a;">${escapeHtml(data.cargoName || "-")}</div>
        </div>
      </div>

      <table class="table">
        <thead>
          <tr>
            <th>Description / Wash Service</th>
            <th>Assigned Washers</th>
            <th>Payment Mode</th>
            <th style="text-align: right;">Amount (&#8377;)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>${escapeHtml(data.washType)}</strong></td>
            <td>${escapeHtml(data.employees)}</td>
            <td>${escapeHtml(data.paymentType.toUpperCase())} ${
              data.paymentMethod ? `(${escapeHtml(data.paymentMethod.toUpperCase())})` : ""
            }</td>
            <td style="text-align: right; font-weight: bold; color: #920364;">&#8377; ${inr(data.amount)}</td>
          </tr>
        </tbody>
      </table>

      <div class="total-box">
        <div class="total-row">
          <span>Taxable Amount:</span>
          <span>&#8377; ${inr(data.amount)}</span>
        </div>
        ${gstRows(data).map((row) => `<div class="row" style="display:flex;justify-content:space-between;margin-top:6px;"><span>${escapeHtml(row.label)}:</span><span>&#8377; ${inr(row.amount)}</span></div>`).join("")}
        <div class="total-row" style="margin-top: 8px;">
          <span>Total Payable:</span>
          <span>&#8377; ${inr(data.totalAmount)}</span>
        </div>
        ${credit}
        <div style="font-size: 12px; color: #64748b; margin-top: 6px; text-align: right;">
          Wash Status: <strong style="color: #0f172a; text-transform: uppercase;">${escapeHtml(data.status)}</strong>
        </div>
      </div>

      <div class="notice">
        ${data.billingMode === "gst"
          ? "GST tax invoice generated for this wash entry."
          : "Non-GST bill generated for this wash entry; no GST breakup is applied."}<br/>
        Thank you for choosing Tanker Wash Services!
      </div>
      ${autoPrint ? "<script>window.onload=()=>window.print();<\/script>" : ""}
    </body></html>`;
}

/** @param autoPrint opens the print dialog as soon as the document loads. */
export function buildReceiptHtml(
  data: ReceiptData,
  format: ReceiptFormat,
  autoPrint = true,
): string {
  if (format === "certificate") return certificateHtml(data, autoPrint);
  return format === "thermal" ? thermalHtml(data, autoPrint) : a4Html(data, autoPrint);
}

/** A 72mm roll, laid out line by line and cut to the height it actually needs. */
async function buildThermalPdf(data: ReceiptData) {
  const { jsPDF } = await import("jspdf");

  const width = 72;
  const margin = 4;
  const inner = width - margin * 2;
  const lineHeight = 4.2;

  type Line =
    | { kind: "center"; text: string; size: number; bold: boolean }
    | { kind: "row"; label: string; value: string; size: number; bold: boolean }
    | { kind: "divider" }
    | { kind: "gap" };

  const lines: Line[] = [];
  if (data.business.name) lines.push({ kind: "center", text: data.business.name.toUpperCase(), size: 10, bold: true });
  if (data.business.address) lines.push({ kind: "center", text: data.business.address, size: 7.5, bold: false });
  if (data.business.phone) lines.push({ kind: "center", text: `Ph: ${data.business.phone}`, size: 7.5, bold: false });
  if (data.business.gstNumber) lines.push({ kind: "center", text: `GSTIN: ${data.business.gstNumber}`, size: 7.5, bold: false });
  lines.push({ kind: "divider" });
  lines.push({ kind: "row", label: "Slip No", value: `#${data.entryNumber}`, size: 8, bold: true });
  lines.push({ kind: "row", label: "Date/Time", value: data.entryDate, size: 8, bold: false });
  lines.push({ kind: "divider" });
  for (const row of detailRows(data)) {
    lines.push({ kind: "row", label: row.label, value: row.value, size: 8, bold: Boolean(row.strong) });
  }
  lines.push({ kind: "divider" });
  lines.push({ kind: "row", label: "Wash Charge", value: `Rs. ${inr(data.amount)}`, size: 8, bold: false });
  for (const row of gstRows(data)) {
    lines.push({ kind: "row", label: row.label, value: `Rs. ${inr(row.amount)}`, size: 8, bold: false });
  }
  lines.push({ kind: "row", label: "Total Payable", value: `Rs. ${inr(data.totalAmount)}`, size: 9.5, bold: true });
  lines.push({
    kind: "row",
    label: "Payment",
    value: `${data.paymentType.toUpperCase()}${data.paymentMethod ? ` (${data.paymentMethod.toUpperCase()})` : ""}`,
    size: 8,
    bold: false,
  });
  if (data.credit) {
    lines.push({ kind: "row", label: "Credit Limit", value: `Rs. ${inr(data.credit.limit)}`, size: 8, bold: false });
    lines.push({ kind: "row", label: "Credit Remaining", value: `Rs. ${inr(data.credit.remaining)}`, size: 8, bold: true });
  }
  lines.push({ kind: "row", label: "Status", value: data.status.toUpperCase(), size: 8, bold: false });
  lines.push({ kind: "gap" });
  lines.push({ kind: "center", text: "*** Normal Service / Wash Slip ***", size: 7, bold: false });
  lines.push({ kind: "center", text: "(Not a GST tax invoice)", size: 7, bold: false });

  // A roll has no page height, so the document is measured before it is made:
  // a long customer name wraps, and the paper grows to fit it.
  const probe = new jsPDF({ unit: "mm", format: [width, 200] });
  const labelWidth = inner * 0.42;
  const valueWidth = inner - labelWidth;

  function wrapped(line: Line): string[][] {
    if (line.kind === "center") {
      probe.setFontSize(line.size);
      probe.setFont("helvetica", line.bold ? "bold" : "normal");
      return [probe.splitTextToSize(pdfText(line.text), inner) as string[]];
    }
    if (line.kind === "row") {
      probe.setFontSize(line.size);
      probe.setFont("helvetica", "normal");
      const label = probe.splitTextToSize(`${pdfText(line.label)}:`, labelWidth) as string[];
      probe.setFont("helvetica", line.bold ? "bold" : "normal");
      const value = probe.splitTextToSize(pdfText(line.value), valueWidth) as string[];
      return [label, value];
    }
    return [[""]];
  }

  const measured = lines.map((line) => ({ line, parts: wrapped(line) }));
  const height =
    margin * 2 +
    measured.reduce((total, { line, parts }) => {
      if (line.kind === "divider") return total + 3;
      if (line.kind === "gap") return total + 2.5;
      return total + Math.max(...parts.map((p) => p.length)) * lineHeight;
    }, 0);

  const doc = new jsPDF({ unit: "mm", format: [width, Math.max(height, 40)] });
  let y = margin + 3;

  for (const { line, parts } of measured) {
    if (line.kind === "divider") {
      doc.setLineWidth(0.15);
      doc.setLineDashPattern([0.8, 0.8], 0);
      doc.line(margin, y - 1.5, width - margin, y - 1.5);
      doc.setLineDashPattern([], 0);
      y += 3;
      continue;
    }
    if (line.kind === "gap") {
      y += 2.5;
      continue;
    }
    if (line.kind === "center") {
      doc.setFontSize(line.size);
      doc.setFont("helvetica", line.bold ? "bold" : "normal");
      parts[0].forEach((text, index) => {
        doc.text(text, width / 2, y + index * lineHeight, { align: "center" });
      });
      y += parts[0].length * lineHeight;
      continue;
    }
    const [label, value] = parts;
    doc.setFontSize(line.size);
    doc.setFont("helvetica", "normal");
    label.forEach((text, index) => doc.text(text, margin, y + index * lineHeight));
    doc.setFont("helvetica", line.bold ? "bold" : "normal");
    value.forEach((text, index) =>
      doc.text(text, width - margin, y + index * lineHeight, { align: "right" }),
    );
    y += Math.max(label.length, value.length) * lineHeight;
  }

  return doc;
}

/** The A4 sheet: letterhead, detail boxes, a one-line charge table and total. */
async function buildA4Pdf(data: ReceiptData) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const autoTable = autoTableModule.default;

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = margin + 8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfText(data.business.name || "Tanker Wash Services"), margin, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  let headerY = y + 14;
  if (data.business.address) {
    for (const line of doc.splitTextToSize(pdfText(data.business.address), 300) as string[]) {
      doc.text(line, margin, headerY);
      headerY += 11;
    }
  }
  if (data.business.phone) {
    doc.text(pdfText(`Phone: ${data.business.phone}`), margin, headerY);
    headerY += 11;
  }
  if (data.business.gstNumber) {
    doc.text(pdfText(`GSTIN: ${data.business.gstNumber}`), margin, headerY);
    headerY += 11;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(data.billingMode === "gst" ? "GST TAX INVOICE" : "NON-GST BILL", pageWidth - margin, y, { align: "right" });
  doc.setFontSize(13);
  doc.text(`#${pdfText(data.entryNumber)}`, pageWidth - margin, y + 16, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(pdfText(data.entryDate), pageWidth - margin, y + 30, { align: "right" });

  y = Math.max(headerY, y + 38) + 6;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.2);
  doc.line(margin, y, pageWidth - margin, y);
  y += 20;

  // Two columns of label/value detail, filled top-to-bottom then left-to-right.
  const details: [string, string][] = [
    ["Customer / Company", data.customer],
    ["Payment Terms", `${data.paymentType.toUpperCase()}${data.paymentMethod ? ` (${data.paymentMethod.toUpperCase()})` : ""}`],
    ["Vehicle", `${data.vehicle}${data.vehicleMake ? ` (${data.vehicleMake})` : ""}`],
    ["Driver", `${data.driverName || "-"} | ${data.driverMobile || "-"}`],
    ["Wash Area", data.washArea],
    [
      "Token / Queue",
      `${data.areaToken ? `Token #${data.areaToken}` : "Token not assigned"}${
        data.queuePosition ? ` | ${data.queuePosition} in line` : ""
      }`,
    ],
  ];
  if (data.billingMode === "gst") {
    details.splice(1, 0, ["Customer GSTIN", data.customerGstNumber || "-"]);
  }
  if (data.vehicleCompany) details.push(["Truck Company", data.vehicleCompany]);
  details.push(["Cargo Details", data.cargoName || "-"]);
  if (data.turnText) details.push(["Your Turn", data.turnText]);

  const columnWidth = (pageWidth - margin * 2 - 20) / 2;
  // Two wrapped lines per value is what fits between one row's label and the
  // next; anything longer is ellipsised rather than silently cut in half.
  const maxValueLines = 2;
  const rowHeight = 34;
  const rowsPerColumn = Math.ceil(details.length / 2);
  details.forEach(([label, value], index) => {
    const column = Math.floor(index / rowsPerColumn);
    const x = margin + column * (columnWidth + 20);
    const rowY = y + (index % rowsPerColumn) * rowHeight;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), x, rowY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const valueLines = doc.splitTextToSize(pdfText(value || "-"), columnWidth) as string[];
    valueLines.slice(0, maxValueLines).forEach((line, lineIndex) => {
      const overflows = lineIndex === maxValueLines - 1 && valueLines.length > maxValueLines;
      doc.text(overflows ? `${line.replace(/\s+\S*$/, "")}...` : line, x, rowY + 12 + lineIndex * 11);
    });
  });
  y += rowsPerColumn * rowHeight + 6;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Description / Wash Service", "Assigned Washers", "Payment Mode", "Amount (Rs.)"]],
    body: [
      [
        pdfText(data.washType),
        pdfText(data.employees),
        pdfText(`${data.paymentType.toUpperCase()}${data.paymentMethod ? ` (${data.paymentMethod.toUpperCase()})` : ""}`),
        pdfText(`Rs. ${inr(data.amount)}`),
      ],
    ],
    styles: { font: "helvetica", fontSize: 9.5, cellPadding: 8, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
    columnStyles: { 3: { halign: "right", fontStyle: "bold" } },
  });

  const table = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  y = (table?.finalY ?? y) + 18;

  const boxWidth = 240;
  const boxX = pageWidth - margin - boxWidth;
  const invoiceTaxRows = gstRows(data);
  const boxHeight =
    18 + 14 * (1 + invoiceTaxRows.length) + 18 + (data.credit ? 28 : 0) + 16;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.8);
  doc.roundedRect(boxX, y, boxWidth, boxHeight, 4, 4, "FD");

  let boxY = y + 19;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text("Taxable Amount:", boxX + 12, boxY);
  doc.text(pdfText(`Rs. ${inr(data.amount)}`), boxX + boxWidth - 12, boxY, { align: "right" });
  boxY += 14;
  for (const row of invoiceTaxRows) {
    doc.text(row.label, boxX + 12, boxY);
    doc.text(pdfText(`Rs. ${inr(row.amount)}`), boxX + boxWidth - 12, boxY, { align: "right" });
    boxY += 14;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("Total Payable:", boxX + 12, boxY);
  doc.text(pdfText(`Rs. ${inr(data.totalAmount)}`), boxX + boxWidth - 12, boxY, { align: "right" });
  boxY += 18;

  if (data.credit) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text("Credit Limit:", boxX + 12, boxY);
    doc.text(pdfText(`Rs. ${inr(data.credit.limit)}`), boxX + boxWidth - 12, boxY, { align: "right" });
    boxY += 14;
    doc.setFont("helvetica", "bold");
    doc.text("Credit Remaining:", boxX + 12, boxY);
    doc.text(pdfText(`Rs. ${inr(data.credit.remaining)}`), boxX + boxWidth - 12, boxY, { align: "right" });
    boxY += 14;
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Wash Status: ${data.status.toUpperCase()}`, boxX + boxWidth - 12, boxY, { align: "right" });

  y += boxHeight + 30;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.6);
  doc.line(margin, y, pageWidth - margin, y);
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    data.billingMode === "gst"
      ? "GST tax invoice generated for this wash entry."
      : "Non-GST bill generated for this wash entry; no GST breakup is applied.",
    pageWidth / 2,
    y + 14,
    { align: "center" },
  );
  doc.text("Thank you for choosing Tanker Wash Services!", pageWidth / 2, y + 26, {
    align: "center",
  });

  return doc;
}

async function loadCompanyLogoDataUrl(): Promise<string> {
  const response = await fetch("/logo/croma-logo.png");
  if (!response.ok) throw new Error("Could not load the company logo for the certificate.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function buildCertificatePdf(data: ReceiptData) {
  const [{ jsPDF }, autoTableModule, logoDataUrl] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadCompanyLogoDataUrl(),
  ]);
  const autoTable = autoTableModule.default;
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 10;

  doc.setDrawColor(0, 138, 203);
  doc.setLineWidth(0.7);
  doc.rect(6, 6, pageWidth - 12, 285);
  doc.addImage(logoDataUrl, "PNG", pageWidth - margin - 50, 8, 50, 17, undefined, "FAST");

  let headerY = 13;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(146, 3, 100);
  doc.text(pdfText(data.business.name || "Croma Quality Service"), margin, headerY);
  headerY += 7;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(31, 41, 55);
  for (const [label, value] of [
    ["GSTIN / UIN", data.business.gstNumber],
    ["PAN No.", data.business.panNumber],
    ["Email", data.business.email],
    ["Address", data.business.address],
    ["Mobile", data.business.phone],
  ] as const) {
    if (!value) continue;
    const lines = doc.splitTextToSize(pdfText(`${label}: ${value}`), 128) as string[];
    lines.forEach((line) => {
      doc.text(line, margin, headerY);
      headerY += 4;
    });
  }

  doc.setDrawColor(146, 3, 100);
  doc.setLineWidth(0.8);
  doc.line(margin, 43, pageWidth - margin, 43);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(23, 58, 114);
  doc.text("TANKER CLEANING CERTIFICATE FOR SURFACTANTS", pageWidth / 2, 49, { align: "center" });
  doc.setFontSize(9);
  doc.text("(Steaming / Without Steaming) - CARE CHEMICAL", pageWidth / 2, 54, { align: "center" });

  const dateOnly = data.entryDate.split(",")[0];
  autoTable(doc, {
    startY: 58,
    margin: { left: margin, right: margin },
    body: [
      ["SR / CERTIFICATE NO.", pdfText(data.entryNumber), "DATE", pdfText(dateOnly)],
      ["TANK REG. NO.", "", "VEHICLE NO.", pdfText(data.vehicle)],
      ["TRANSPORT COMPANY", pdfText(data.customer), "DRIVER DETAILS", pdfText(`${data.driverName || ""} ${data.driverMobile ? `/ ${data.driverMobile}` : ""}`.trim() || "-")],
      ["CLEANING TYPE", pdfText(data.washType), "IMMEDIATE CARGO CARRIED", data.cargoName ? pdfText(data.cargoName) : ""],
      ["CLEANING START TIME", pdfText(data.cleaningStartTime || ""), "CLEANING END TIME", pdfText(data.cleaningEndTime || "")],
      ["TANKER VALVE TYPE", "", "SINGLE / MULTIPLE", ""],
      ["PREVIOUS CARGO", pdfText(data.cargoName || "-"), "", ""],
    ],
    columnStyles: {
      0: { cellWidth: 35, fontStyle: "bold" },
      1: { cellWidth: 57 },
      2: { cellWidth: 39, fontStyle: "bold" },
      3: { cellWidth: "auto" },
    },
    styles: { font: "helvetica", fontSize: 7.4, cellPadding: 2.1, minCellHeight: 7, textColor: [23, 36, 59], lineColor: [138, 155, 176], lineWidth: 0.2 },
    didParseCell: (hook) => {
      if (hook.section === "body" && hook.column.index % 2 === 0) {
        hook.cell.styles.fillColor = [239, 247, 249];
      }
    },
  });
  const fieldsTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;

  autoTable(doc, {
    startY: (fieldsTable?.finalY ?? 100) + 3,
    margin: { left: margin, right: margin },
    head: [["Stages", "Process Description", "Yes", "No", "N/A"]],
    body: CERTIFICATE_STAGES.map((stage, index) => {
      const answer = data.certificateAnswers?.[index];
      return [
        `Step ${index + 1}`,
        pdfText(stage),
        answer === "yes" ? "X" : "",
        answer === "no" ? "X" : "",
        answer === "na" ? "X" : "",
      ];
    }),
    columnStyles: {
      0: { cellWidth: 18, halign: "center", fontStyle: "bold" },
      1: { cellWidth: "auto" },
      2: { cellWidth: 13, halign: "center" },
      3: { cellWidth: 13, halign: "center" },
      4: { cellWidth: 13, halign: "center" },
    },
    styles: { font: "helvetica", fontSize: 7.1, cellPadding: 1.5, textColor: [23, 36, 59], lineColor: [102, 133, 150], lineWidth: 0.2, valign: "middle" },
    headStyles: { fillColor: [215, 239, 242], textColor: [21, 60, 80], fontSize: 7.5, fontStyle: "bold" },
    bodyStyles: { minCellHeight: 6 },
  });
  const stagesTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  let y = (stagesTable?.finalY ?? 220) + 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(31, 41, 55);
  doc.text("pH of Outlet Water:", margin, y);
  doc.setDrawColor(85, 101, 122);
  doc.line(40, y + 0.5, 65, y + 0.5);
  doc.text("Test (if applicable):", 72, y);
  doc.line(103, y + 0.5, 144, y + 0.5);
  doc.text("RLU:", 151, y);
  doc.line(161, y + 0.5, 183, y + 0.5);
  y += 7;

  doc.text("Remarks:", margin, y);
  doc.line(margin, y + 8, pageWidth - margin, y + 8);
  doc.line(margin, y + 15, pageWidth - margin, y + 15);
  y += 22;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const declaration = "A thorough visual examination has been carried out. The interior of the tank, valves and fittings are free of contamination from previous cargo and are clean and free from contamination.";
  const declarationLines = doc.splitTextToSize(declaration, pageWidth - margin * 2) as string[];
  declarationLines.forEach((line, index) => doc.text(line, margin, y + index * 4));
  y += declarationLines.length * 4 + 16;

  doc.setDrawColor(52, 73, 94);
  doc.line(margin, y, margin + 55, y);
  doc.line(pageWidth - margin - 65, y, pageWidth - margin, y);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("Cleaning Verified By", margin + 27.5, y + 4, { align: "center" });
  doc.text(`On Behalf of ${pdfText(data.business.name || "CROMA QUALITY SERVICE")}`, pageWidth - margin - 32.5, y + 4, { align: "center" });

  doc.setDrawColor(0, 138, 203);
  doc.line(margin, 284, pageWidth - margin, 284);
  doc.setFontSize(7);
  doc.setTextColor(31, 41, 55);
  const footer = [data.business.address, data.business.phone ? `Mobile: ${data.business.phone}` : ""].filter(Boolean).join(" | ");
  if (footer) doc.text(pdfText(footer), pageWidth / 2, 288, { align: "center" });

  return doc;
}

export interface ReceiptPdf {
  blob: Blob;
  /** Bare base64 (no data: prefix), which is what the share API expects. */
  base64: string;
  filename: string;
}

/** Renders the slip as a real PDF file, ready to download or send. */
export async function buildReceiptPdf(
  data: ReceiptData,
  format: ReceiptFormat,
): Promise<ReceiptPdf> {
  const doc = format === "certificate"
    ? await buildCertificatePdf(data)
    : format === "thermal" ? await buildThermalPdf(data) : await buildA4Pdf(data);
  const blob = doc.output("blob") as Blob;
  const dataUri = doc.output("datauristring") as string;
  return {
    blob,
    base64: dataUri.slice(dataUri.indexOf(",") + 1),
    filename: receiptFilename(data, format),
  };
}

/** Opens the browser print dialog for the slip in the given format. */
export function printReceiptWindow(
  data: ReceiptData,
  format: ReceiptFormat,
  targetWindow?: Window | null,
) {
  const win = targetWindow ?? openSlipWindow(format);
  if (!win) return false;
  win.document.write(buildReceiptHtml(data, format, true));
  win.document.close();
  return true;
}

/**
 * Opens the slip window. Browsers only allow this from inside a click, so a
 * caller that must await something first opens the window itself and passes
 * it to `printReceiptWindow` - otherwise the popup is blocked.
 */
export function openSlipWindow(format: ReceiptFormat) {
  return window.open(
    "",
    "",
    format === "thermal" ? "width=420,height=600" : "width=850,height=1000",
  );
}

/** Saves the slip PDF to the user's downloads folder. */
export function downloadReceiptPdf(pdf: ReceiptPdf) {
  const url = URL.createObjectURL(pdf.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdf.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
