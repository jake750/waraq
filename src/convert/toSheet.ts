// PDF → spreadsheet (.xlsx, .csv). A PDF keeps no tables, only words placed on the page: a line with
// wide gaps inside is a table row, split at the gaps into cells; other lines join into paragraphs and
// take one cell each. Numbers become numbers (Arabic-Indic digits too), so sums work at once.
import JSZip from "jszip";
import { escapeHtml as esc } from "./sanitize";
import { detectRtl } from "../text/arabic";
import { paragraphsOf, type Line } from "./fromPdf";

export type Cell = string | number;
export type Sheet = { rows: Cell[][]; rtl: boolean };

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
const toWestern = (s: string) => s.replace(ARABIC_DIGITS, (d) => String((d.charCodeAt(0) - (d >= "۰" ? 0x6f0 : 0x660)) % 10));

/** "1,250.5" / "١٢٥" / "-3" / "12%" → a number; anything else stays text. Leading zeros (codes, phones) stay text. */
export function cellValue(s: string): Cell {
  const t = toWestern(s.trim()).replace(/[٬،](?=\d{3}\b)/g, ",").replace(/٫/g, ".");
  if (!/^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?%?$/.test(t) || /^[-+]?0\d/.test(t)) return s.trim();
  const n = Number(t.replace(/[,%]/g, ""));
  if (!Number.isFinite(n)) return s.trim();
  return t.endsWith("%") ? n / 100 : n;
}

/** The rows of a document: table lines as their cells, other text one paragraph a row, a blank row between pages. */
export function sheetOf(pages: Line[][], body: number): Sheet {
  const rows: Cell[][] = [];
  let rtl = 0;
  let ltr = 0;
  pages.forEach((lines, i) => {
    if (i > 0 && rows.length) rows.push([]);
    let run: Line[] = [];
    const flush = () => {
      for (const p of paragraphsOf(run, body)) rows.push([p.text]);
      run = [];
    };
    for (const l of lines) {
      if (detectRtl(l.text)) rtl++;
      else ltr++;
      if (l.cells && l.parts && l.parts.length > 1) {
        flush();
        rows.push(l.parts.map(cellValue));
      } else run.push(l);
    }
    flush();
  });
  while (rows.length && !rows[rows.length - 1].length) rows.pop();
  return { rows, rtl: rtl > ltr };
}

/** RFC 4180 CSV with a byte-order mark, so Excel reads Arabic as UTF-8. */
export function toCsv(s: Sheet): string {
  const q = (c: Cell) => {
    const t = String(c);
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return "﻿" + s.rows.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}

/** A1-style column name: 0 → A, 26 → AA. */
export function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** A minimal Office Open XML workbook: one sheet, strings inline, right-to-left when the text is. */
export async function toXlsx(s: Sheet, name = "Sheet1"): Promise<Uint8Array> {
  const cols = Math.max(1, ...s.rows.map((r) => r.length));
  // Table columns get a width from their longest cell; a lone paragraph cell stays one column wide.
  const widths = Array.from({ length: cols }, (_, c) =>
    Math.min(60, Math.max(10, ...s.rows.filter((r) => r.length > 1).map((r) => String(r[c] ?? "").length + 2))),
  );
  const xmlRows = s.rows
    .map((r, i) => {
      const cells = r
        .map((c, j) => {
          const ref = `${colName(j)}${i + 1}`;
          return typeof c === "number" ? `<c r="${ref}"><v>${c}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(c)}</t></is></c>`;
        })
        .join("");
      return `<row r="${i + 1}">${cells}</row>`;
    })
    .join("");
  const sheet =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"${s.rtl ? ' rightToLeft="1"' : ""}/></sheetViews>` +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${xmlRows}</sheetData></worksheet>`;
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets><sheet name="${esc(sheetName(name))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file("xl/worksheets/sheet1.xml", sheet);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Excel's sheet names: 31 characters at most, none of : \ / ? * [ ]. */
export function sheetName(s: string): string {
  return s.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || "Sheet1";
}
