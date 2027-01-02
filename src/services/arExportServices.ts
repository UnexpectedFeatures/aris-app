/* eslint-disable preserve-caught-error */
import JSZip from "jszip";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { fetchMainArFormat } from "./arFormatService";
import { loadAppPreferences } from "./appPreferences";
import { sendWindowsNotification } from "./windowsNotifications";

export type ArExportRow = {
  code: string;
  section: string;
  units: number | string;
  days: string;
  time: string;
  campus: string;
};

export type ArExportCourse = {
  code: string;
  title: string;
  units: number | string;
  datesHeld: string;
  topics: string;
  tasks: string;
  rows: ArExportRow[];
};

export type ArExportData = {
  period: string;
  facultyName: string;
  facultyNumber: string;
  college: string;
  campus?: string;
  notes?: string;
  courses: ArExportCourse[];
};

/* ───────────── Template fields ({placeholders} in the AR format) ───────────── */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Field names (normalized) that prefill from data already on the page. */
const PREFILL: [string[], (d: ArExportData) => string][] = [
  [["universitybranch", "universitycampus", "campus", "branch"], (d) => d.campus ?? ""],
  [["period", "reportingperiod"], (d) => d.period],
  [["name", "facultyname", "submittedby"], (d) => d.facultyName],
  [
    ["facultynumber", "facultyno", "facultyid", "employeeid"],
    (d) => d.facultyNumber,
  ],
  [
    [
      "college",
      "department",
      "office",
      "officedepartment",
      "collegedepartment",
      "school",
    ],
    (d) => d.college,
  ],
  [["notes", "remarks", "remarksnotes"], (d) => d.notes ?? ""],
];

const TEMPLATE_PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;

/** Returns the unique simple {tags} in the template, in order of appearance. */
export function scanTemplateFields(template: Uint8Array): string[] {
  const zip = new PizZip(template);
  const found = new Set<string>();
  for (const name of Object.keys(zip.files)) {
    if (!TEMPLATE_PARTS.test(name)) continue;
    // Strip XML so tags split across runs are rejoined; keep paragraph breaks.
    const text = (zip.file(name)?.asText() ?? "")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "");
    for (const m of text.matchAll(/\{([^{}\n]+)\}/g)) {
      const tag = m[1].trim();
      if (tag && !"#/^@&!".includes(tag[0])) found.add(tag);
    }
  }
  return [...found];
}

/** User-typed overrides win; otherwise prefill from page data; otherwise "". */
export function resolveFieldValues(
  fields: string[],
  overrides: Record<string, string>,
  data: ArExportData,
): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => {
      const preset = PREFILL.find(([keys]) => keys.includes(norm(field)));
      return [field, overrides[field] ?? preset?.[1](data) ?? ""];
    }),
  );
}

/* ───────────── WordprocessingML helpers (appended page) ───────────── */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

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

type CellOpts = {
  w: number;
  bold?: boolean;
  span?: number;
  fill?: string;
  align?: "left" | "center";
  size?: number;
};

const CELL_PAD_V = 100; // top/bottom padding (dxa, 20 dxa = 1pt)
const CELL_PAD_H = 160; // left/right padding (dxa)

const cellMar = `<w:tcMar><w:top w:w="${CELL_PAD_V}" w:type="dxa"/><w:left w:w="${CELL_PAD_H}" w:type="dxa"/><w:bottom w:w="${CELL_PAD_V}" w:type="dxa"/><w:right w:w="${CELL_PAD_H}" w:type="dxa"/></w:tcMar>`;

const cell = (text: string, o: CellOpts) =>
  `<w:tc><w:tcPr><w:tcW w:w="${o.w}" w:type="dxa"/>${
    o.span ? `<w:gridSpan w:val="${o.span}"/>` : ""
  }${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ""}${cellMar}<w:vAlign w:val="center"/></w:tcPr>${para(
    text,
    {
      bold: o.bold,
      size: o.size ?? 10,
      align: o.align,
      after: 0,
    },
  )}</w:tc>`;

const row = (cells: string[]) =>
  `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.join("")}</w:tr>`;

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
    )}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="${CELL_PAD_V}" w:type="dxa"/><w:left w:w="${CELL_PAD_H}" w:type="dxa"/><w:bottom w:w="${CELL_PAD_V}" w:type="dxa"/><w:right w:w="${CELL_PAD_H}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid
    .map((w) => `<w:gridCol w:w="${w}"/>`)
    .join("")}</w:tblGrid>${rows.join("")}</w:tbl>`;

const spacer = () => para("", { after: 120 });

const splitGrid = (total: number, ratios: number[]) => {
  const widths = ratios.map((r) => Math.floor(total * r));
  widths[widths.length - 1] += total - widths.reduce((a, b) => a + b, 0);
  return widths;
};

function formatHeldDates(value: string) {
  const dates = value
    .split(",")
    .map((d) => d.trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .map((d) => {
      const [y, m, day] = d.split("-").map(Number);
      return `${MONTHS[m - 1]} ${day}, ${y}`;
    });
  return dates.join("; ");
}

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

function buildArPage(data: ArExportData, width: number): string {
  const out: string[] = [];

  out.push(
    para("ACCOMPLISHMENT REPORT", {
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
  );

  const scheduleGrid = splitGrid(width, [0.12, 0.3, 0.08, 0.16, 0.22, 0.12]);
  const headers = [
    "Code",
    "Program, Year & Section",
    "Units",
    "Days",
    "Time",
    "Campus",
  ];
  const labelGrid = splitGrid(width, [0.3, 0.7]);

  data.courses.forEach((course, idx) => {
    out.push(spacer());

    const rows: string[] = [
      row([
        cell(`COURSE ${idx + 1}`, {
          w: scheduleGrid[0] + scheduleGrid[1],
          span: 2,
          bold: true,
          align: "center",
          fill: "F2F4F3",
          size: 11,
        }),
        cell(course.title.toUpperCase(), {
          w: width - scheduleGrid[0] - scheduleGrid[1],
          span: 4,
          bold: true,
          size: 11,
        }),
      ]),
      row(
        headers.map((h, i) =>
          cell(h, {
            w: scheduleGrid[i],
            bold: true,
            align: "center",
            fill: "F2F4F3",
          }),
        ),
      ),
      ...(course.rows.length
        ? course.rows.map((r) =>
            row(
              [
                r.code,
                r.section,
                String(r.units),
                r.days,
                r.time,
                r.campus,
              ].map((v, i) => cell(v, { w: scheduleGrid[i], align: "center" })),
            ),
          )
        : [
            row([
              cell("No class section schedule.", {
                w: width,
                span: 6,
                align: "center",
              }),
            ]),
          ]),
      row([
        cell(`Classes held: ${formatHeldDates(course.datesHeld) || "—"}`, {
          w: width,
          span: 6,
          fill: "F2F4F3",
        }),
      ]),
    ];
    out.push(table(scheduleGrid, rows));

    out.push(spacer());
    out.push(
      table(labelGrid, [
        row([
          cell("Topics Discussed", {
            w: labelGrid[0],
            bold: true,
            fill: "F2F4F3",
          }),
          cell(course.topics, { w: labelGrid[1] }),
        ]),
        row([
          cell("Task/Activity Description", {
            w: labelGrid[0],
            bold: true,
            fill: "F2F4F3",
          }),
          cell(course.tasks, { w: labelGrid[1] }),
        ]),
      ]),
    );
  });

  if (data.notes?.trim()) {
    out.push(spacer(), labelPara("Remarks & Notes", data.notes.trim()));
  }
  out.push(para("", { after: 0 }));

  return out.join("");
}

/* ───────────── Build ───────────── */

function templateErrorMessage(err: unknown) {
  const errors = (
    err as {
      properties?: { errors?: { properties?: { explanation?: string } }[] };
    }
  )?.properties?.errors;
  if (Array.isArray(errors) && errors.length) {
    const details = errors
      .map((e) => e.properties?.explanation)
      .filter(Boolean)
      .join("; ");
    return `The AR format has invalid placeholders: ${details}`;
  }
  return err instanceof Error
    ? err.message
    : "The AR format is not a valid .docx file";
}

function trimTrailingEmptyParagraphs(head: string): string {
  const TRAILING_PARA =
    /<w:p(?:\s[^>]*)?>(?:(?!<w:p[\s>]|<\/w:p>)[\s\S])*<\/w:p>\s*$/;
  const KEEP =
    /<w:(?:drawing|pict|object|fldChar|fldSimple|sectPr)\b|<w:br\b[^>]*w:type="page"/;

  for (let i = 0; i < 200; i++) {
    const match = TRAILING_PARA.exec(head);
    if (!match) break;
    const para = match[0];
    if (KEEP.test(para)) break;
    const text = [...para.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)]
      .map((m) => m[1])
      .join("")
      .trim();
    if (text) break;
    head = head.slice(0, match.index);
  }
  return head;
}
/**
 * 1. Fills the template's {placeholders} with `fieldValues`.
 * 2. Appends the course page before the body-level <w:sectPr>.
 */
export function buildArDocx(
  template: Uint8Array,
  data: ArExportData,
  fieldValues: Record<string, string>,
): Uint8Array {
  let doc: Docxtemplater;
  try {
    doc = new Docxtemplater(new PizZip(template), {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => "",
      // Exact tag text as key, so labels with spaces or "/" work.
      parser: (tag: string) => ({
        get: (scope: Record<string, string>) => scope[tag.trim()] ?? "",
      }),
    });
    doc.render(fieldValues);
  } catch (err) {
    throw new Error(templateErrorMessage(err));
  }

  const zip = doc.getZip();
  const xml = zip.file("word/document.xml")?.asText();
  if (!xml) throw new Error("The AR format is not a valid .docx file");
  console.log(
    "TEMPLATE TAIL:",
    xml.slice(
      Math.max(0, xml.lastIndexOf("<w:sectPr") - 6000),
      xml.lastIndexOf("<w:sectPr") + 1500,
    ),
  );

  const bodyEnd = xml.lastIndexOf("</w:body>");
  if (bodyEnd === -1) throw new Error("The AR format has no document body");

  let at = xml.lastIndexOf("<w:sectPr");
  // A sectPr nested inside a paragraph is not the body-level one.
  if (at === -1 || xml.slice(at, bodyEnd).includes("</w:p>")) at = bodyEnd;
  const page = buildArPage(data, readContentWidth(xml));
  const head = trimTrailingEmptyParagraphs(xml.slice(0, at));
  zip.file("word/document.xml", head + page + xml.slice(at));
  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Shared by preview, export and submit.
 * Fetches the main AR format (unless `template` is given), scans it, resolves
 * field values, and builds the final docx. Returns the scanned `fields` so
 * callers can detect that the format changed since the form was built.
 */
export async function buildArExport(
  data: ArExportData,
  overrides: Record<string, string>,
  template?: Uint8Array,
) {
  const src = template ?? (await fetchMainArFormat()).bytes;
  const fields = scanTemplateFields(src);
  const values = resolveFieldValues(fields, overrides, data);
  return { bytes: buildArDocx(src, data, values), fields, values };
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/* ───────────── Save / export helpers ───────────── */

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
}

/**
 * Tauri's webview ignores <a download>, so use the native "Save as" dialog
 * (Windows Explorer) there and fall back to a normal browser download
 * everywhere else. Resolves without writing if the user cancels.
 */
function applyExportFilenamePreferences(filename: string): string {
  const { includeTimestampInFilename } = loadAppPreferences();
  if (!includeTimestampInFilename) return filename;
  const dotIdx = filename.lastIndexOf(".");
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  if (dotIdx <= 0) return `${filename}_${stamp}`;
  return `${filename.slice(0, dotIdx)}_${stamp}${filename.slice(dotIdx)}`;
}

export const EXPORT_COMPLETE_EVENT = "aris:export-complete";

function notifyExportComplete(filename: string, savedPath?: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(EXPORT_COMPLETE_EVENT, {
        detail: { filename, savedPath },
      }),
    );
  }
}

export async function saveFile(
  bytes: Uint8Array,
  filename: string,
  filterName: string,
  mime: string,
) {
  const finalFilename = applyExportFilenamePreferences(filename);
  const {
    autoOpenAfterExport,
    alwaysAskSaveLocation,
    defaultExportFolder,
  } = loadAppPreferences();
  if ("__TAURI_INTERNALS__" in window) {
    let savedPath: string | null = null;

    if (!alwaysAskSaveLocation && defaultExportFolder) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        savedPath = await invoke<string>("write_export_to_folder", {
          dir: defaultExportFolder,
          filename: finalFilename,
          bytes: Array.from(bytes),
        });
      } catch {
        savedPath = null;
      }
    }

    if (!savedPath) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeFile } = await import("@tauri-apps/plugin-fs");
      const ext = finalFilename.split(".").pop() as string;
      const path = await save({
        defaultPath: defaultExportFolder
          ? `${defaultExportFolder}\\${finalFilename}`
          : finalFilename,
        filters: [{ name: filterName, extensions: [ext] }],
      });
      if (!path) return; // user cancelled
      await writeFile(path, bytes);
      savedPath = path;
    }

    notifyExportComplete(finalFilename, savedPath);
    void sendWindowsNotification({
      title: "Export Complete",
      body: `Saved ${finalFilename}`,
      category: "updatesExports",
    });
    if (autoOpenAfterExport) {
      try {
        const { openPath } = await import("@tauri-apps/plugin-opener");
        await openPath(savedPath);
      } catch {
        // Non-blocking if OS has no associated viewer
      }
    }
    return;
  }
  downloadBlob(new Blob([bytes as BlobPart], { type: mime }), finalFilename);
  notifyExportComplete(finalFilename);
}

export async function exportDocx(bytes: Uint8Array, baseName: string) {
  await saveFile(
    bytes,
    `${baseName}.docx`,
    "Word Document",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
}

function getPages(container: HTMLElement) {
  const pages = Array.from(
    container.querySelectorAll<HTMLElement>("section.docx"),
  );
  if (pages.length === 0) throw new Error("Nothing rendered to export yet");
  return pages;
}

async function renderPage(page: HTMLElement) {
  const { default: html2canvas } = await import("html2canvas");
  const rect = page.getBoundingClientRect();
  const w = Math.ceil(rect.width);
  const h = Math.ceil(rect.height);
  return html2canvas(page, {
    scale: 2,
    backgroundColor: "#ffffff",
    useCORS: true,
    width: w,
    height: h,
    windowWidth: w,
    windowHeight: h,
    scrollX: 0,
    scrollY: 0,
    onclone: (_doc, el) => {
      // Capture the bare page: no gap, shadow or scaling from the viewer.
      el.style.margin = "0";
      el.style.boxShadow = "none";
      el.style.transform = "none";
    },
  });
}

/** Image-based PDF: one PDF page per rendered docx page. */
export async function exportPdf(container: HTMLElement, baseName: string) {
  const pages = getPages(container);
  const { jsPDF } = await import("jspdf");
  await document.fonts.ready; // text metrics must be final before capture
  let pdf: InstanceType<typeof jsPDF> | null = null;

  for (const page of pages) {
    const canvas = await renderPage(page);
    const w = (canvas.width / 2) * 0.75; // css px → pt
    const h = (canvas.height / 2) * 0.75;
    const orientation = w > h ? "l" : "p";
    if (!pdf) pdf = new jsPDF({ orientation, unit: "pt", format: [w, h] });
    else pdf.addPage([w, h], orientation);
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, w, h);
  }
  if (!pdf) return;

  await saveFile(
    new Uint8Array(pdf.output("arraybuffer")),
    `${baseName}.pdf`,
    "PDF",
    "application/pdf",
  );
}

/** PNG export: single page → .png, multiple pages → .zip of PNGs. */
export async function exportImages(container: HTMLElement, baseName: string) {
  const pages = getPages(container);
  const blobs: Blob[] = [];
  for (const page of pages) {
    const canvas = await renderPage(page);
    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, "image/png"),
    );
    if (!blob) throw new Error("Unable to render page image");
    blobs.push(blob);
  }
  if (blobs.length === 1) {
    await saveFile(
      new Uint8Array(await blobs[0].arrayBuffer()),
      `${baseName}.png`,
      "PNG Image",
      "image/png",
    );
    return;
  }
  const zip = new JSZip();
  blobs.forEach((b, i) => zip.file(`${baseName}_page${i + 1}.png`, b));
  await saveFile(
    await zip.generateAsync({ type: "uint8array" }),
    `${baseName}_pages.zip`,
    "ZIP Archive",
    "application/zip",
  );
}
