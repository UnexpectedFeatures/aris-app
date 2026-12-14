/* eslint-disable preserve-caught-error */
import { apiClient } from "./apiClient";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { scanTemplateFields as scanAllFields } from "@/services/arExportServices";
import { fetchMainDtrFormat } from "./dtrFormatService";

// Format-agnostic helpers are shared with AR
export {
  bytesToBase64,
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
  periodStart: string;
  facultyName: string;
  facultyNumber: string;
  college: string;
  campus?: string;
  rows: DtrExportRow[];
};

/* ───────────── Template fields ({placeholders} in the DTR format) ───────────── */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Older UCC templates used a placeholder for the printed Form 48 signatory.
const isVerifyingOfficer = (tag: string) => norm(tag) === "verifyingofficer";

const scheduleTags = new Set(["regulardays", "saturdayhours"]);

function editableField(tag: string) {
  return !isVerifyingOfficer(tag) && !scheduleTags.has(norm(tag));
}

export function scanTemplateFields(template: Uint8Array): string[] {
  return scanAllFields(template).filter(editableField);
}

type ScheduleSlot = { day_of_week: string; start_time: string; end_time: string };

function scheduleHours(slots: ScheduleSlot[]) {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const groups = new Map<string, string[]>();
  const clock = (time: string) => {
    const hour = Number(time.slice(0, 2));
    return `${hour % 12 || 12}:${time.slice(3, 5)} ${hour < 12 ? "AM" : "PM"}`;
  };
  let saturday = "";
  for (const day of days) {
    const ranges = slots.filter((slot) => slot.day_of_week === day)
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map((slot) => `${clock(slot.start_time)}–${clock(slot.end_time)}`);
    const hours = [...new Set(ranges)].join(", ");
    if (!hours) continue;
    if (day === "Saturday") saturday = hours;
    else groups.set(hours, [...(groups.get(hours) ?? []), day.slice(0, 3)]);
  }
  return {
    regulardays: [...groups].map(([hours, days]) => `${days.join("/")} ${hours}`).join("\n"),
    saturdayhours: saturday,
  };
}

/** Field names (normalized) that prefill from data already on the page. */
const PREFILL: [string[], (d: DtrExportData) => string][] = [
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
];

/** User-typed overrides win; otherwise prefill from page data; otherwise "". */
export function resolveFieldValues(
  fields: string[],
  overrides: Record<string, string>,
  data: DtrExportData,
): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => {
      const preset = PREFILL.find(([keys]) => keys.includes(norm(field)));
      return [field, overrides[field] ?? preset?.[1](data) ?? ""];
    }),
  );
}

/* ───────────── WordprocessingML helpers (appended page) ───────────── */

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
    return `The DTR format has invalid placeholders: ${details}`;
  }
  return err instanceof Error
    ? err.message
    : "The DTR format is not a valid .docx file";
}

const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function wordChildren(parent: Element, name: string): Element[] {
  return Array.from(parent.childNodes).filter(
    (node): node is Element => node.nodeType === 1 &&
      (node as Element).namespaceURI === WORD_NS && (node as Element).localName === name,
  );
}

function writeTimes(cell: Element, times: string[]) {
  const doc = cell.ownerDocument;
  const paragraph = wordChildren(cell, "p")[0];
  const run = wordChildren(paragraph, "r")[0] ??
    paragraph.appendChild(doc.createElementNS(WORD_NS, "w:r"));
  // Keep the template's paragraph alignment and run formatting.
  for (const old of Array.from(cell.getElementsByTagNameNS(WORD_NS, "t"))) {
    old.parentNode?.removeChild(old);
  }
  times.forEach((time, index) => {
    if (index) run.appendChild(doc.createElementNS(WORD_NS, "w:br"));
    const text = run.appendChild(doc.createElementNS(WORD_NS, "w:t"));
    text.textContent = time;
  });
}

function fillTimeGrids(xml: string, rows: DtrExportRow[]): string | undefined {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const days = new Map<number, Element[][]>();
  for (const table of Array.from(doc.getElementsByTagNameNS(WORD_NS, "tbl"))) {
    let starts: number[] = [];
    for (const row of wordChildren(table, "tr")) {
      const cells = wordChildren(row, "tc");
      const labels = cells.map((cell) => norm(cell.textContent ?? ""));
      if (labels.includes("arrival") && labels.includes("departure")) {
        starts = [];
        for (let i = 1; i + 3 < labels.length; i++) {
          if (labels.slice(i, i + 4).join("/") === "arrival/departure/arrival/departure") {
            starts.push(i);
          }
        }
        continue;
      }
      for (const start of starts) {
        const label = cells[start - 1]?.textContent?.trim() ?? "";
        if (!/^(0?[1-9]|[12][0-9]|3[01])$/.test(label) || cells.length < start + 4) continue;
        const day = Number(label);
        const copies = days.get(day) ?? [];
        copies.push(cells.slice(start, start + 4));
        days.set(day, copies);
      }
    }
  }
  if (!days.size) return undefined;

  type Punch = { day: number; column: number; seconds: number; time: string };
  const punches: Punch[] = rows.map(([date, time, state]) => {
    const day = Number(/^\d{4}-\d{2}-(\d{2})$/.exec(date)?.[1]);
    const clock = /^(1[0-2]|0?[1-9]):([0-5]\d)(:[0-5]\d)?\s*(AM|PM)$/i.exec(time.trim());
    const direction = norm(state);
    const arrival = ["checkin", "timein", "in", "breakin", "overtimein"].includes(direction);
    const departure = ["checkout", "timeout", "out", "breakout", "overtimeout"].includes(direction);
    if (!days.has(day) || !clock || (!arrival && !departure)) {
      throw new Error(`Cannot place DTR punch in the template: ${date}, ${time}, ${state}.`);
    }
    const pm = clock[4].toUpperCase() === "PM";
    return {
      day, column: (pm ? 2 : 0) + (departure ? 1 : 0),
      seconds: ((Number(clock[1]) % 12) * 60 + Number(clock[2])) * 60 + Number(clock[3]?.slice(1) ?? 0),
      time: clock[1] + ":" + clock[2] + (clock[3] ?? ""),
    };
  });
  punches.sort((a, b) => a.seconds - b.seconds);
  for (const [day, copies] of days) {
    const slots: Punch[][] = [[], [], [], []];
    for (const punch of punches) {
      if (punch.day === day) slots[punch.column].push(punch);
    }
    for (const start of [0, 2]) {
      const arrivals = slots[start];
      const departures = slots[start + 1];
      // Two distinct check-ins can represent a half-day on check-in-only devices.
      if (!departures.length && arrivals.length === 2 && arrivals[0].seconds < arrivals[1].seconds) {
        departures.push(arrivals[1]);
        arrivals.splice(1, 1);
      }
    }
    for (let col = 0; col < 4; col++) {
      const times = slots[col].map((p) => p.time);
      if (times.length) for (const cells of copies) writeTimes(cells[col], times);
    }
  }
  return new XMLSerializer().serializeToString(doc);
}

function trimTrailingEmptyParagraphs(head: string): string {
  const TRAILING_PARA =
    /<w:p(?:\s[^>]*)?>(?:(?!<w:p[\s>]|<\/w:p>)[\s\S])*<\/w:p>\s*$/;
  const KEEP =
    /<w:(?:drawing|pict|object|fldChar|fldSimple|sectPr)\b|<w:br\b[^>]*w:type="page"/;

  for (let i = 0; i < 200; i++) {
    const match = TRAILING_PARA.exec(head);
    if (!match) break;
    const p = match[0];
    if (KEEP.test(p)) break;
    const text = [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)]
      .map((m) => m[1])
      .join("")
      .trim();
    if (text) break;
    head = head.slice(0, match.index);
  }
  return head;
}

/** Populate the uploaded form, with a punch-list fallback for older templates. */
export function buildDtrDocx(
  template: Uint8Array,
  data: DtrExportData,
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
        get: (scope: Record<string, string>) => isVerifyingOfficer(tag)
          ? "ATTY. JESSAMINE JARED S. NAS"
          : scope[tag.trim()] ?? "",
      }),
    });
    doc.render(fieldValues);
  } catch (err) {
    throw new Error(templateErrorMessage(err));
  }

  const zip = doc.getZip();
  const xml = zip.file("word/document.xml")?.asText();
  if (!xml) throw new Error("The DTR format is not a valid .docx file");

  const filled = fillTimeGrids(xml, data.rows);
  if (filled !== undefined) {
    zip.file("word/document.xml", filled);
    return zip.generate({ type: "uint8array", compression: "DEFLATE" });
  }

  const bodyEnd = xml.lastIndexOf("</w:body>");
  if (bodyEnd === -1) throw new Error("The DTR format has no document body");

  let at = xml.lastIndexOf("<w:sectPr");
  // A sectPr nested inside a paragraph is not the body-level one.
  if (at === -1 || xml.slice(at, bodyEnd).includes("</w:p>")) at = bodyEnd;
  const page = buildDtrPage(data, readContentWidth(xml));
  const head = trimTrailingEmptyParagraphs(xml.slice(0, at));
  zip.file("word/document.xml", head + page + xml.slice(at));
  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Shared by preview, export and submit.
 * Fetches the main DTR format (unless `template` is given), scans it, resolves
 * field values, and builds the final docx. Returns the scanned `fields` so
 * callers can detect that the format changed since the form was built.
 */
export async function buildDtrExport(
  data: DtrExportData,
  overrides: Record<string, string>,
  template?: Uint8Array,
) {
  const src = template ?? (await fetchMainDtrFormat()).bytes;
  const tags = scanAllFields(src);
  const fields = tags.filter(editableField);
  const values = resolveFieldValues(fields, overrides, data);
  const scheduleFields = tags.filter((tag) => scheduleTags.has(norm(tag)));
  if (scheduleFields.length) {
    const response = await apiClient.get<ScheduleSlot[]>("/professor-allocations/me/schedule", {
      params: { date: data.periodStart },
    });
    const hours = scheduleHours(response.data);
    for (const tag of scheduleFields) {
      values[tag] = norm(tag) === "regulardays" ? hours.regulardays : hours.saturdayhours;
    }
  }
  return { bytes: buildDtrDocx(src, data, values), fields, values };
}
