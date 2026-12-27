import { isAxiosError } from "axios";
import mammoth from "mammoth";
import { apiClient } from "@/services/apiClient";

const API = "/professor-allocations/me";

export interface LoadRow {
  key: string;
  id?: string;
  subject_code: string;
  description: string;
  units: string;
  year_section: string;
  course: string; // Program code (e.g. BSIT, BSCS)
  days: string; // "TH / S" while editing
  times: string; // "01:30-04:30, 06:00-08:00" while editing
  room: string;
  college: string;
  campus: string;
  mode: "" | "F2F" | "Hybrid" | "Online";
}
export type Field = Exclude<keyof LoadRow, "key" | "id">;

export interface AllocationScheduleDto {
  day_of_week: string;
  start_time: string;
  end_time: string;
  hours?: number;
  sequence_number?: number;
}

export interface MyAllocationItem {
  id: string;
  professor_id: string;
  program_id: string;
  course_id: string;
  program_code: string;
  program_name?: string;
  course_code: string;
  course_title: string;
  course_units: number;
  year_level: number;
  section: string;
  academic_year: string;
  semester: "1st" | "2nd" | "Summer";
  class_type: "F2F" | "Hybrid" | "Online";
  room?: string | null;
  schedules: AllocationScheduleDto[];
}

export interface MyAllocationsResponse {
  academic_year: string;
  semester: "1st" | "2nd" | "Summer";
  items: MyAllocationItem[];
}

export interface AllocationOptionsResponse {
  programs: { id: string; code: string; name: string }[];
  courses: { id: string; code: string; title: string; units: number }[];
  rooms: string[];
  current_term: { academic_year: string; semester: "1st" | "2nd" | "Summer" };
}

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
  coursecode: "subject_code",
  description: "description",
  coursetitle: "description",
  units: "units",
  yrsec: "year_section",
  yearsection: "year_section",
  program: "course",
  course: "course",
  days: "days",
  day: "days",
  time: "times",
  times: "times",
  room: "room",
  college: "college",
  campus: "campus",
  mode: "mode",
  classtype: "mode",
};

const SHORT_TO_FULL_DAY: Record<string, string> = {
  M: "Monday",
  MON: "Monday",
  MONDAY: "Monday",
  T: "Tuesday",
  TU: "Tuesday",
  TUE: "Tuesday",
  TUES: "Tuesday",
  TUESDAY: "Tuesday",
  W: "Wednesday",
  WED: "Wednesday",
  WEDNESDAY: "Wednesday",
  TH: "Thursday",
  THU: "Thursday",
  THUR: "Thursday",
  THURS: "Thursday",
  THURSDAY: "Thursday",
  F: "Friday",
  FRI: "Friday",
  FRIDAY: "Friday",
  S: "Saturday",
  SA: "Saturday",
  SAT: "Saturday",
  SATURDAY: "Saturday",
  SU: "Sunday",
  SUN: "Sunday",
  SUNDAY: "Sunday",
};

const FULL_TO_SHORT_DAY: Record<string, string> = {
  Monday: "M",
  Tuesday: "T",
  Wednesday: "W",
  Thursday: "TH",
  Friday: "F",
  Saturday: "S",
  Sunday: "SU",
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
  /online/i.test(v)
    ? "Online"
    : /hybrid/i.test(v)
      ? "Hybrid"
      : /f2f|face/i.test(v)
        ? "F2F"
        : "";

const flat = (v: unknown) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();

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

function allocationToRow(item: MyAllocationItem): LoadRow {
  const schedules = Array.isArray(item.schedules) ? item.schedules : [];
  return emptyRow({
    id: item.id,
    subject_code: item.course_code,
    description: item.course_title,
    units: String(item.course_units),
    year_section: `${item.year_level}-${item.section}`,
    course: item.program_code,
    days: schedules
      .map((s) => FULL_TO_SHORT_DAY[s.day_of_week] ?? s.day_of_week)
      .join(" / "),
    times: schedules.map((s) => `${s.start_time}-${s.end_time}`).join(", "),
    room: item.room ?? "",
    mode: item.class_type,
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

export async function extractLoad(file: File): Promise<LoadRow[]> {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".docx")) {
    throw new Error("Choose a DOCX (.docx) file.");
  }
  const rows = await parseDocx(file);
  if (!rows.length) {
    throw new Error(
      'No schedule table found. It needs "Subject code" and "Description" headers.',
    );
  }
  return rows;
}

function parseYearSection(value: string): { year: number; section: string } | null {
  const match = value.trim().match(/([1-4])\s*[-– ]?\s*([A-Da-d])\b/);
  if (!match) return null;
  return { year: Number(match[1]), section: match[2].toUpperCase() };
}

/** Converts "01:30" (load doc without AM/PM, hours < 7 treated as PM) to "13:30". */
function to24HourTime(clock: string): string {
  const [hStr, mStr] = clock.trim().split(":");
  let h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return clock.trim();
  if (h < 7) h += 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function rowErrors(r: LoadRow): Field[] {
  const bad: Field[] = (
    ["subject_code", "description", "course", "mode"] as const
  ).filter((f) => !r[f].trim());
  const units = Number(r.units);
  if (!Number.isInteger(units) || units <= 0) bad.push("units");
  if (!parseYearSection(r.year_section)) bad.push("year_section");
  if ((r.mode === "F2F" || r.mode === "Hybrid") && !r.room.trim()) {
    bad.push("room");
  }
  const days = toDays(r.days);
  const times = toTimes(r.times);
  if (!days.length || days.some((d) => !SHORT_TO_FULL_DAY[d])) bad.push("days");
  if (!times.length || times.length !== days.length) bad.push("times");
  return bad;
}

function comparable(field: Field, value: string) {
  if (field === "days") return toDays(value).join("/");
  if (field === "times")
    return toTimes(value)
      .map((t) => t.replace(/\b\d:/g, "0$&"))
      .join(",");
  if (field === "units") return String(Number(value));
  if (field === "year_section") {
    const parsed = parseYearSection(value);
    return parsed ? `${parsed.year}-${parsed.section}` : value.trim().toUpperCase();
  }
  return value.replace(/\s+/g, "").toUpperCase();
}

const courseId = (r: LoadRow) =>
  `${comparable("subject_code", r.subject_code)}|${comparable("year_section", r.year_section)}`;

export interface RowComparison {
  previous?: LoadRow;
  changed: Field[];
}

export function compareLoads(current: LoadRow[], next: LoadRow[]) {
  const unmatched = [...current];
  const matches: RowComparison[] = next.map((row) => {
    const diff = (old: LoadRow) =>
      (["subject_code", "description", "units", "year_section", "course", "days", "times", "room", "mode"] as Field[])
        .filter((f) => comparable(f, row[f]) !== comparable(f, old[f]));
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

function toAllocationPayload(
  r: LoadRow,
  academicYear: string,
  semester: string,
) {
  const ys = parseYearSection(r.year_section);
  const days = toDays(r.days);
  const times = toTimes(r.times);
  return {
    program: r.course.trim(),
    course: r.subject_code.trim(),
    course_title: r.description.trim(),
    course_units: Number(r.units),
    year_level: ys?.year ?? r.year_section,
    section: ys?.section ?? r.year_section,
    academic_year: academicYear,
    semester,
    class_type: r.mode || "F2F",
    room: r.room.trim() || null,
    schedules: days.map((d, i) => {
      const range = times[i] ?? times[0] ?? "";
      const [start = ""] = range.split("-");
      return {
        day_of_week: SHORT_TO_FULL_DAY[d] ?? d,
        start_time: to24HourTime(start),
      };
    }),
  };
}

function formatAxiosError(error: unknown): never {
  if (!isAxiosError(error)) throw error;
  const data = error.response?.data as
    | {
        message?: string | string[];
        errors?: {
          index: number;
          errors: Record<string, string[]>;
          schedule_conflicts?: { message: string }[];
          room_conflicts?: { message: string }[];
        }[];
      }
    | undefined;

  if (Array.isArray(data?.errors) && data.errors.length) {
    const firstIssues = data.errors
      .map((row) => {
        const fieldMsgs = Object.values(row.errors ?? {}).flat();
        const conflictMsgs = [
          ...(row.schedule_conflicts ?? []),
          ...(row.room_conflicts ?? []),
        ].map((c) => c.message);
        const all = [...fieldMsgs, ...conflictMsgs];
        return all.length ? `Row ${row.index}: ${all.join("; ")}` : "";
      })
      .filter(Boolean);
    if (firstIssues.length) {
      throw new Error(firstIssues.slice(0, 3).join(" | "));
    }
  }

  const detail = [data?.message].flat().filter(Boolean).join(", ");
  throw new Error(detail || error.message);
}

export async function getAllocationOptions(): Promise<AllocationOptionsResponse> {
  try {
    const { data } = await apiClient.get<AllocationOptionsResponse>(`${API}/options`);
    return data;
  } catch (error) {
    formatAxiosError(error);
  }
}

export async function getMyAllocations(
  academicYear?: string,
  semester?: string,
): Promise<{ academic_year: string; semester: "1st" | "2nd" | "Summer"; rows: LoadRow[] }> {
  try {
    const { data } = await apiClient.get<MyAllocationsResponse>(API, {
      params: {
        ...(academicYear ? { academic_year: academicYear } : {}),
        ...(semester ? { semester } : {}),
      },
    });
    return {
      academic_year: data.academic_year,
      semester: data.semester,
      rows: (data.items ?? []).map(allocationToRow),
    };
  } catch (error) {
    formatAxiosError(error);
  }
}

export async function saveAllocations(
  rows: LoadRow[],
  academicYear: string,
  semester: string,
): Promise<{ inserted: number; updated: number }> {
  try {
    const { data } = await apiClient.post<{ inserted: number; updated: number }>(
      `${API}/import`,
      {
        rows: rows.map((r) => toAllocationPayload(r, academicYear, semester)),
        import_only_valid: false,
      },
    );
    return data;
  } catch (error) {
    formatAxiosError(error);
  }
}

export async function deleteAllocation(id: string): Promise<void> {
  try {
    await apiClient.delete(`${API}/${id}`);
  } catch (error) {
    formatAxiosError(error);
  }
}
