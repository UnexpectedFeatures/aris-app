import { isAxiosError } from "axios";
import mammoth from "mammoth";
import { apiClient } from "@/services/apiClient";

const API = "/faculty-load";

export interface LoadRow {
  key: string;
  subject_code: string;
  description: string;
  units: string;
  year_section: string;
  course: string;
  days: string; // "TH / S" while editing, string[] when saved
  times: string; // "01:30-04:30, 06:00-08:00" while editing
  room: string;
  college: string;
  campus: string;
  mode: "" | "F2f" | "Online";
}
export type Field = Exclude<keyof LoadRow, "key">;

export const emptyRow = (data: Partial<LoadRow> = {}): LoadRow => ({
  subject_code: "",
  description: "",
  units: "",
  year_section: "",
  course: "",
  days: "",
  times: "",
  room: "",
  college: "",
  campus: "",
  mode: "",
  ...data,
  key: crypto.randomUUID(),
});

const HEADERS: Record<string, Field> = {
  subjectcode: "subject_code",
  description: "description",
  units: "units",
  yrsec: "year_section",
  yearsection: "year_section",
  course: "course",
  days: "days",
  day: "days",
  time: "times",
  times: "times",
  room: "room",
  college: "college",
  campus: "campus",
  mode: "mode",
};

const toDays = (v: string) =>
  v
    .split(/[/,\n]+/)
    .map((d) => d.replace(/\./g, "").trim().toUpperCase())
    .filter(Boolean);

const toTimes = (v: string) =>
  (v.match(/\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}/g) ?? []).map((t) =>
    t.replace(/\s/g, "").replace("–", "-"),
  );

const toMode = (v: string): LoadRow["mode"] =>
  /online/i.test(v) ? "Online" : /f2f|face/i.test(v) ? "F2f" : "";

const flat = (v: unknown) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Turns a parsed, PDF or database row (arrays, numbers, nulls) into an editable row. */
function toRow(r: Partial<Record<Field, unknown>>): LoadRow {
  const list = (v: unknown) => [v ?? ""].flat().join(",");
  const units = flat(r.units);
  return emptyRow({
    subject_code: flat(r.subject_code),
    description: flat(r.description),
    units:
      units && Number.isFinite(Number(units)) ? String(Number(units)) : units,
    year_section: flat(r.year_section),
    course: flat(r.course),
    days: toDays(list(r.days)).join(" / "),
    times: toTimes(list(r.times)).join(", "),
    room: flat(r.room),
    college: flat(r.college),
    campus: flat(r.campus),
    mode: toMode(flat(r.mode)),
  });
}

const cellText = (cell: Element) => {
  cell.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  const blocks = Array.from(cell.querySelectorAll("p, li"));
  return (
    blocks.length
      ? blocks.map((b) => b.textContent).join("\n")
      : (cell.textContent ?? "")
  ).trim();
};

async function parseDocx(file: File): Promise<LoadRow[]> {
  const { value } = await mammoth.convertToHtml({
    arrayBuffer: await file.arrayBuffer(),
  });
  const doc = new DOMParser().parseFromString(value, "text/html");
  const rows: LoadRow[] = [];

  doc.querySelectorAll("table").forEach((table) => {
    let columns: (Field | undefined)[] | null = null;
    table.querySelectorAll("tr").forEach((tr) => {
      const cells = Array.from(tr.children).map(cellText);
      if (!columns) {
        const mapped = cells.map(
          (c) => HEADERS[c.toLowerCase().replace(/[^a-z]/g, "")],
        );
        if (mapped.includes("subject_code") && mapped.includes("description"))
          columns = mapped;
        return;
      }
      const data: Partial<Record<Field, string>> = {};
      columns.forEach((field, i) => {
        if (field) data[field] = cells[i] ?? "";
      });
      if (!data.subject_code) return; // skips blank and TOTAL rows
      rows.push(toRow(data));
    });
  });
  return rows;
}

/** DOCX is read in the browser. PDFs go to the server. */
export async function extractLoad(file: File): Promise<LoadRow[]> {
  const name = file.name.toLowerCase();
  let rows: LoadRow[];
  if (name.endsWith(".docx")) {
    rows = await parseDocx(file);
  } else if (name.endsWith(".pdf")) {
    const body = new FormData();
    body.append("file", file);
    // Expected response: { rows: [{ subject_code, description, ... }] }
    const data = await request<{ rows: Partial<LoadRow>[] }>(
      "/extract",
      body,
      60_000,
    );
    rows = data.rows.map(toRow);
  } else {
    throw new Error("Choose a DOCX or PDF file.");
  }
  if (!rows.length)
    throw new Error(
      'No schedule table found. It needs "Subject code" and "Description" headers.',
    );
  return rows;
}

export function rowErrors(r: LoadRow): Field[] {
  const bad: Field[] = (
    ["subject_code", "description", "year_section", "course", "mode"] as const
  ).filter((f) => !r[f].trim());
  const units = Number(r.units);
  if (!Number.isInteger(units) || units <= 0) bad.push("units");
  const days = toDays(r.days),
    times = toTimes(r.times);
  if (!days.length) bad.push("days");
  if (!times.length || times.length !== days.length) bad.push("times");
  return bad;
}

/** Ignores differences in case, spacing and leading zeros. */
function comparable(field: Field, value: string) {
  if (field === "days") return toDays(value).join("/");
  if (field === "times")
    return toTimes(value)
      .map((t) => t.replace(/\b\d:/g, "0$&"))
      .join(",");
  if (field === "units") return String(Number(value));
  return value.replace(/\s+/g, "").toUpperCase();
}

const courseId = (r: LoadRow) =>
  `${comparable("subject_code", r.subject_code)}|${comparable("year_section", r.year_section)}`;

export interface RowComparison {
  previous?: LoadRow; // undefined means the course is new
  changed: Field[];
}

/** Matches courses by subject code and year/section. */
export function compareLoads(current: LoadRow[], next: LoadRow[]) {
  const unmatched = [...current];
  const matches: RowComparison[] = next.map((row) => {
    const diff = (old: LoadRow) =>
      (Object.keys(row) as (keyof LoadRow)[])
        .filter((f): f is Field => f !== "key")
        .filter((f) => comparable(f, row[f]) !== comparable(f, old[f]));
    // The same subject can appear twice, so take the closest one.
    const [best] = unmatched
      .filter((old) => courseId(old) === courseId(row))
      .map((previous) => ({ previous, changed: diff(previous) }))
      .sort((a, b) => a.changed.length - b.changed.length);
    if (!best) return { changed: [] };
    unmatched.splice(unmatched.indexOf(best.previous), 1);
    return best;
  });
  return { matches, removed: unmatched };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const toPayload = ({ key: _key, ...r }: LoadRow) => ({
  ...r,
  units: Number(r.units),
  days: toDays(r.days),
  times: toTimes(r.times),
});

/** GET without a body, POST with one. Turns NestJS error bodies into readable messages. */
async function request<T>(
  path: string,
  body?: unknown,
  timeout?: number,
): Promise<T> {
  try {
    const { data } = await apiClient.request<T>({
      url: `${API}${path}`,
      method: body === undefined ? "GET" : "POST",
      data: body,
      ...(timeout && { timeout }),
    });
    return data;
  } catch (error) {
    if (!isAxiosError(error)) throw error;
    const detail = [error.response?.data?.message]
      .flat()
      .filter(Boolean)
      .join(", ");
    // eslint-disable-next-line preserve-caught-error
    throw new Error(detail || error.message);
  }
}

/** Guards against an error object returned with a success status. */
function expectRows(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  throw new Error(
    (data as { message?: string } | null)?.message ??
      "Unexpected response from the server.",
  );
}

export async function getActiveLoad(): Promise<LoadRow[]> {
  const data = expectRows(await request(""));
  return (data as Partial<Record<Field, unknown>>[]).map(toRow);
}

export async function saveLoad(
  rows: LoadRow[],
  deactivatePrevious: boolean,
): Promise<void> {
  expectRows(
    await request("", { rows: rows.map(toPayload), deactivatePrevious }),
  );
}

/** Adds one course without touching the existing schedule. */
export async function addCourse(row: LoadRow): Promise<void> {
  const data = await request<{ id?: string } | null>("/entry", toPayload(row));
  if (!data?.id) throw new Error("Couldn't add the course.");
}
