/**
 * Builds a real .xlsx workbook in the browser without pulling in a spreadsheet
 * library. A worksheet is a handful of small XML parts inside a ZIP, so the
 * whole writer is a CRC32 table, a store-only ZIP, and the sheet XML.
 */

type Cell = string | number | boolean | null | undefined;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Control characters are not legal in XML and Excel rejects the file.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

/** 0 -> "A", 25 -> "Z", 26 -> "AA" */
function columnName(index: number): string {
  let name = "";
  let n = index;
  while (n >= 0) {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  }
  return name;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** Store-only ZIP (no compression) - Excel reads it the same. */
function zip(entries: ZipEntry[]): Blob {
  const now = new Date();
  const dosTime =
    (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate =
    ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  const names = entries.map((entry) => utf8(entry.name));
  const localSize = entries.reduce(
    (total, entry, index) => total + 30 + names[index].length + entry.data.length,
    0,
  );
  const centralSize = entries.reduce((total, _entry, index) => total + 46 + names[index].length, 0);

  // One contiguous buffer: local headers + data, then the central directory.
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  let localAt = 0;
  let centralAt = localSize;

  entries.forEach((entry, index) => {
    const nameBytes = names[index];
    const crc = crc32(entry.data);
    const size = entry.data.length;
    const offset = localAt;

    view.setUint32(localAt, 0x04034b50, true);
    view.setUint16(localAt + 4, 20, true); // version needed
    view.setUint16(localAt + 6, 0, true); // flags
    view.setUint16(localAt + 8, 0, true); // method: store
    view.setUint16(localAt + 10, dosTime, true);
    view.setUint16(localAt + 12, dosDate, true);
    view.setUint32(localAt + 14, crc, true);
    view.setUint32(localAt + 18, size, true);
    view.setUint32(localAt + 22, size, true);
    view.setUint16(localAt + 26, nameBytes.length, true);
    view.setUint16(localAt + 28, 0, true); // extra length
    out.set(nameBytes, localAt + 30);
    out.set(entry.data, localAt + 30 + nameBytes.length);
    localAt += 30 + nameBytes.length + size;

    view.setUint32(centralAt, 0x02014b50, true);
    view.setUint16(centralAt + 4, 20, true); // version made by
    view.setUint16(centralAt + 6, 20, true); // version needed
    view.setUint16(centralAt + 8, 0, true);
    view.setUint16(centralAt + 10, 0, true);
    view.setUint16(centralAt + 12, dosTime, true);
    view.setUint16(centralAt + 14, dosDate, true);
    view.setUint32(centralAt + 16, crc, true);
    view.setUint32(centralAt + 20, size, true);
    view.setUint32(centralAt + 24, size, true);
    view.setUint16(centralAt + 28, nameBytes.length, true);
    view.setUint16(centralAt + 30, 0, true); // extra
    view.setUint16(centralAt + 32, 0, true); // comment
    view.setUint16(centralAt + 34, 0, true); // disk
    view.setUint16(centralAt + 36, 0, true); // internal attrs
    view.setUint32(centralAt + 38, 0, true); // external attrs
    view.setUint32(centralAt + 42, offset, true);
    out.set(nameBytes, centralAt + 46);
    centralAt += 46 + nameBytes.length;
  });

  view.setUint32(centralAt, 0x06054b50, true);
  view.setUint16(centralAt + 8, entries.length, true);
  view.setUint16(centralAt + 10, entries.length, true);
  view.setUint32(centralAt + 12, centralSize, true);
  view.setUint32(centralAt + 16, localSize, true);

  return new Blob([out.buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function sheetXml(headers: string[], rows: Cell[][]): string {
  const headerCells = headers
    .map(
      (header, index) =>
        `<c r="${columnName(index)}1" t="inlineStr" s="1"><is><t>${escapeXml(
          String(header ?? ""),
        )}</t></is></c>`,
    )
    .join("");

  const bodyRows = rows
    .map((row, rowIndex) => {
      const reference = rowIndex + 2;
      const cells = row
        .map((value, columnIndex) => {
          const ref = `${columnName(columnIndex)}${reference}`;
          if (value === null || value === undefined || value === "") {
            return `<c r="${ref}"/>`;
          }
          // Keep real numbers numeric so Excel can total a column.
          if (typeof value === "number" && Number.isFinite(value)) {
            return `<c r="${ref}"><v>${value}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(String(value))}</t></is></c>`;
        })
        .join("");
      return `<row r="${reference}">${cells}</row>`;
    })
    .join("");

  const lastColumn = columnName(Math.max(headers.length - 1, 0));
  const columnWidths = headers
    .map((_, index) => `<col min="${index + 1}" max="${index + 1}" width="22" customWidth="1"/>`)
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastColumn}${rows.length + 1}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columnWidths}</cols><sheetData><row r="1">${headerCells}</row>${bodyRows}</sheetData></worksheet>`;
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

/** Two formats: 0 is the default, 1 is the bold header row. */
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`;

function workbookXml(sheetName: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(
    sheetName,
  )}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
}

/** Excel caps sheet names at 31 characters and forbids : \ / ? * [ ] */
function safeSheetName(name: string): string {
  const cleaned = name.replace(/[:\\/?*[\]]/g, " ").trim();
  return (cleaned || "Sheet1").slice(0, 31);
}

/** Builds the workbook as a Blob, ready to download. */
export function buildXlsxBlob(sheetName: string, headers: string[], rows: Cell[][]): Blob {
  return zip([
    { name: "[Content_Types].xml", data: utf8(CONTENT_TYPES) },
    { name: "_rels/.rels", data: utf8(ROOT_RELS) },
    { name: "xl/workbook.xml", data: utf8(workbookXml(safeSheetName(sheetName))) },
    { name: "xl/_rels/workbook.xml.rels", data: utf8(WORKBOOK_RELS) },
    { name: "xl/styles.xml", data: utf8(STYLES) },
    { name: "xl/worksheets/sheet1.xml", data: utf8(sheetXml(headers, rows)) },
  ]);
}
