import JSZip from "jszip";

// Save/export helpers are format-agnostic, so they're shared with AR
export {
  exportDocx,
  exportImages,
  exportPdf,
  safeFileName,
} from "@/services/arExportServices";

/** One punch as shown in the DTR table: [date, time, state, area] */
export type DtrExportRow = [
  date: string,
  time: string,
  state: string,
  area: string,
];

export type DtrExportData = {
  period: string;
  facultyName: string;
  facultyNumber: string;
  college: string;
  rows: DtrExportRow[];
};

/* ───────────── WordprocessingML helpers ───────────── */

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

type RunOpts = { bold?: boolean; size?: number };

const run = (text: string, o: RunOpts = {}) => {
  const sz = o.size
    ? `<w:sz w:val="${o.size * 2}"/><w:szCs w:val="${o.size * 2}"/>`
    : "";
  return `<w:r><w:rPr>${o.bold ? "<w:b/>" : ""}${sz}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
};

type ParaOpts = RunOpts & {
  align?: "left" | "center" | "right";
  pageBreakBefore?: boolean;
  after?: number;
  runs?: string;
};

const para = (text: string, o: ParaOpts = {}) =>
  `<w:p><w:pPr>${o.pageBreakBefore ? "<w:pageBreakBefore/>" : ""}<w:spacing w:before="0" w:after="${o.after ?? 120}" w:line="276" w:lineRule="auto"/><w:ind w:left="0" w:right="0" w:firstLine="0"/>${
    o.align ? `<w:jc w:val="${o.align}"/>` : ""
  }</w:pPr>${o.runs ?? run(text, o)}</w:p>`;

const labelPara = (label: string, value: string) =>
  para("", {
    after: 60,
    runs:
      run(`${label}: `, { bold: true, size: 11 }) +
      run(value || "—", { size: 11 }),
  });

// Tighter padding than AR: a DTR table can run to hundreds of rows
const PAD_V = 50;
const PAD_H = 120;

type CellOpts = {
  w: number;
  bold?: boolean;
  span?: number;
  fill?: string;
  align?: "left" | "center";
  size?: number;
};

const cell = (text: string, o: CellOpts) =>
  `<w:tc><w:tcPr><w:tcW w:w="${o.w}" w:type="dxa"/>${
    o.span ? `<w:gridSpan w:val="${o.span}"/>` : ""
  }${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ""}<w:tcMar><w:top w:w="${PAD_V}" w:type="dxa"/><w:left w:w="${PAD_H}" w:type="dxa"/><w:bottom w:w="${PAD_V}" w:type="dxa"/><w:right w:w="${PAD_H}" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr>${para(
    text,
    { bold: o.bold, size: o.size ?? 9, align: o.align, after: 0 },
  )}</w:tc>`;

// header rows repeat at the top of every page the table spans
const row = (cells: string[], header = false) =>
  `<w:tr><w:trPr><w:cantSplit/>${header ? "<w:tblHeader/>" : ""}</w:trPr>${cells.join("")}</w:tr>`;

const border = (side: string) =>
  `<w:${side} w:val="single" w:sz="8" w:space="0" w:color="000000"/>`;

const table = (grid: number[], rows: string[]) =>
  `<w:tbl><w:tblPr><w:tblW w:w="${grid.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${[
    "top",
    "left",
    "bottom",
    "right",
    "insideH",
    "insideV",
  ]
    .map(border)
    .join(
      "",
    )}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid
    .map((w) => `<w:gridCol w:w="${w}"/>`)
    .join("")}</w:tblGrid>${rows.join("")}</w:tbl>`;

const splitGrid = (total: number, ratios: number[]) => {
  const widths = ratios.map((r) => Math.floor(total * r));
  widths[widths.length - 1] += total - widths.reduce((a, b) => a + b, 0);
  return widths;
};

/** Reads the printable width (dxa) of the template's last section. */
function readContentWidth(xml: string): number {
  const idx = xml.lastIndexOf("<w:sectPr");
  if (idx === -1) return 9360;
  const sect = xml.slice(idx);
  const pageW = Number(/<w:pgSz[^>]*w:w="(\d+)"/.exec(sect)?.[1]);
  const left = Number(/<w:pgMar[^>]*w:left="(\d+)"/.exec(sect)?.[1]);
  const right = Number(/<w:pgMar[^>]*w:right="(\d+)"/.exec(sect)?.[1]);
  if (!pageW || Number.isNaN(left) || Number.isNaN(right)) return 9360;
  const width = pageW - left - right;
  return width > 3000 ? width : 9360;
}

/* ───────────── The appended page ───────────── */

const HEADERS = ["Date", "Time", "State", "Area"];

function buildDtrPage(data: DtrExportData, width: number): string {
  const grid = splitGrid(width, [0.22, 0.18, 0.28, 0.32]);

  const body = data.rows.length
    ? data.rows.map((r) =>
        row(r.map((v, i) => cell(v, { w: grid[i], align: "center" }))),
      )
    : [
        row([
          cell("No punch records for this period.", {
            w: width,
            span: 4,
            align: "center",
          }),
        ]),
      ];

  return [
    para("DAILY TIME RECORD", {
      bold: true,
      size: 14,
      align: "center",
      pageBreakBefore: true,
      after: 60,
    }),
    para(data.period, { bold: true, size: 11, align: "center", after: 200 }),
    labelPara("Faculty Name", data.facultyName),
    labelPara("Faculty #", data.facultyNumber),
    labelPara("College / Department", data.college),
    labelPara("Total Punch Records", String(data.rows.length)),
    para("", { after: 120 }),
    table(grid, [
      row(
        HEADERS.map((h, i) =>
          cell(h, { w: grid[i], bold: true, align: "center", fill: "F2F4F3" }),
        ),
        true,
      ),
      ...body,
    ]),
    para("", { after: 0 }),
  ].join("");
}

/**
 * Returns the template docx with the DTR records appended as a NEW page
 * (page-break + generated content before the body-level <w:sectPr>).
 * The template's own content is not touched.
 */
export async function buildDtrDocx(
  template: Uint8Array,
  data: DtrExportData,
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(template);
  const entry = zip.file("word/document.xml");
  if (!entry) throw new Error("The DTR format is not a valid .docx file");

  const xml = await entry.async("string");
  const page = buildDtrPage(data, readContentWidth(xml));

  const bodyEnd = xml.lastIndexOf("</w:body>");
  if (bodyEnd === -1) throw new Error("The DTR format has no document body");

  let at = xml.lastIndexOf("<w:sectPr");
  // A sectPr nested inside a paragraph is not the body-level one.
  if (at === -1 || xml.slice(at, bodyEnd).includes("</w:p>")) at = bodyEnd;

  zip.file("word/document.xml", xml.slice(0, at) + page + xml.slice(at));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
