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
  term_start_date?: string | null;
  term_end_date?: string | null;
  schedules: AllocationScheduleDto[];
}

export interface MyAllocationsResponse {
  academic_year: string;
  semester: "1st" | "2nd" | "Summer";
  term_start_date?: string | null;
  term_end_date?: string | null;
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

function parseYearSection(
  value: string,
): { year: number; section: string } | null {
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

function parseMinutes(hhmm: string): number | null {
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function rowSlots(r: LoadRow) {
  const days = toDays(r.days);
  const times = toTimes(r.times);
  const units = Number(r.units);
  return days.flatMap((d, i) => {
    const day = SHORT_TO_FULL_DAY[d];
    const range = times[i] ?? times[0];
    if (!day || !range) return [];
    const norm = normalize24Range(range);
    const [s, e] = norm.split("-");
    const start = parseMinutes(s);
    let end = parseMinutes(e);
    if (start === null || end === null) return [];
    // If single-day or multi-day, use parsed end or start+units if needed
    if (end <= start && Number.isFinite(units) && units > 0) {
      end = start + units * 60;
    }
    return [{ day, start, end, range: norm }];
  });
}

export interface RowIssue {
  fields: Field[];
  messages: string[];
}

export function validateRowsLive(
  rows: LoadRow[],
  current: LoadRow[],
): Record<string, RowIssue> {
  const result: Record<string, RowIssue> = {};
  const add = (key: string, fields: Field[], message: string) => {
    const cur = result[key] ?? { fields: [], messages: [] };
    for (const f of fields) {
      if (!cur.fields.includes(f)) cur.fields.push(f);
    }
    if (!cur.messages.includes(message)) cur.messages.push(message);
    result[key] = cur;
  };

  for (const r of rows) {
    const bad = rowErrors(r);
    if (bad.includes("subject_code")) add(r.key, ["subject_code"], "Enter subject code.");
    if (bad.includes("description")) add(r.key, ["description"], "Enter description.");
    if (bad.includes("course")) add(r.key, ["course"], "Enter program.");
    if (bad.includes("mode")) add(r.key, ["mode"], "Select mode.");
    if (bad.includes("units")) add(r.key, ["units"], "Units must be 1–6.");
    else if (Number(r.units) > 6) add(r.key, ["units"], "Units must be 1–6.");
    if (bad.includes("year_section")) add(r.key, ["year_section"], "Use Yr / section like 1-A.");
    if (bad.includes("room")) add(r.key, ["room"], "Room is required for F2F/Hybrid.");
    if (bad.includes("days")) add(r.key, ["days"], "Enter valid day(s) (e.g. M, T, W, TH, F, S).");
    if (bad.includes("times")) add(r.key, ["times"], "Provide one time range per day.");
  }

  // Check overlaps between staged rows
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    const aSlots = rowSlots(a);
    for (let j = i + 1; j < rows.length; j++) {
      const b = rows[j];
      const bSlots = rowSlots(b);
      for (const sa of aSlots) {
        for (const sb of bSlots) {
          if (sa.day !== sb.day) continue;
          if (sa.start < sb.end && sa.end > sb.start) {
            add(
              a.key,
              ["days", "times"],
              `Time overlaps with Row ${j + 1} (${b.subject_code || "row"}, ${sa.day}).`,
            );
            add(
              b.key,
              ["days", "times"],
              `Time overlaps with Row ${i + 1} (${a.subject_code || "row"}, ${sa.day}).`,
            );
          }
        }
      }
    }
  }

  // Check overlaps against saved allocations (excluding same course+section that will update)
  for (const r of rows) {
    const rId = courseId(r);
    const rSlots = rowSlots(r);
    for (const saved of current) {
      if (courseId(saved) === rId) continue;
      for (const sr of rSlots) {
        for (const ss of rowSlots(saved)) {
          if (sr.day === ss.day && sr.start < ss.end && sr.end > ss.start) {
            add(
              r.key,
              ["days", "times"],
              `Time overlaps with saved ${saved.subject_code} ${saved.year_section} (${sr.day} ${ss.range}).`,
            );
          }
        }
      }
    }
  }

  return result;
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

function normalize24Range(range: string): string {
  const [rawStart = "", rawEnd = ""] = range.split("-");
  const start = to24HourTime(rawStart);
  let end = to24HourTime(rawEnd);
  if (end <= start) {
    const [hStr, mStr] = end.split(":");
    const h = Number(hStr);
    if (Number.isFinite(h)) {
      end = `${String(h + 12).padStart(2, "0")}:${mStr ?? "00"}`;
    }
  }
  return `${start}-${end}`;
}

function comparable(field: Field, value: string, mode?: LoadRow["mode"]) {
  if (field === "days") {
    return toDays(value)
      .map((d) => SHORT_TO_FULL_DAY[d] ?? d)
      .join("/");
  }
  if (field === "times") {
    return toTimes(value).map(normalize24Range).join(",");
  }
  if (field === "room" && mode === "Online") return "";
  if (field === "units") return String(Number(value));
  if (field === "year_section") {
    const parsed = parseYearSection(value);
    return parsed
      ? `${parsed.year}-${parsed.section}`
      : value.trim().toUpperCase();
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
      (
        [
          "subject_code",
          "description",
          "units",
          "year_section",
          "course",
          "days",
          "times",
          "room",
          "mode",
        ] as Field[]
      ).filter(
        (f) =>
          comparable(f, row[f], row.mode) !== comparable(f, old[f], old.mode),
      );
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

function simplifyErrorMessage(msg: string): string {
  const m = msg.trim();
  const overlapRow = m.match(
    /^Professor .+ has an overlapping class (.+?) on (\w+) in submitted row (\d+)\.?$/i,
  );
  if (overlapRow) {
    return `Time overlaps with Row ${overlapRow[3]} (${overlapRow[1]}, ${overlapRow[2]}).`;
  }
  const alreadyTeaches = m.match(
    /^Professor .+ already teaches (.+?) on (\w+) (.+?)\.?$/i,
  );
  if (alreadyTeaches) {
    return `Time overlaps with saved schedule (${alreadyTeaches[1]}, ${alreadyTeaches[2]} ${alreadyTeaches[3]}).`;
  }
  const roomDb = m.match(
    /^Room (.+?) is already booked for (.+?) on (\w+) (.+?)\.?$/i,
  );
  if (roomDb) {
    return `Room ${roomDb[1]} is already used by ${roomDb[2]} (${roomDb[3]} ${roomDb[4]}).`;
  }
  const roomRow = m.match(
    /^Room (.+?) conflicts with (.+?) in submitted row (\d+) on (\w+) (.+?)\.?$/i,
  );
  if (roomRow) {
    return `Room ${roomRow[1]} conflicts with Row ${roomRow[3]} (${roomRow[2]}, ${roomRow[4]} ${roomRow[5]}).`;
  }
  return m;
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
    const issues = data.errors
      .map((row) => {
        const fieldMsgs = Object.values(row.errors ?? {}).flat();
        const conflictMsgs = [
          ...(row.schedule_conflicts ?? []),
          ...(row.room_conflicts ?? []),
        ].map((c) => c.message);
        const unique = Array.from(
          new Set(
            [...fieldMsgs, ...conflictMsgs]
              .map(simplifyErrorMessage)
              .filter(Boolean),
          ),
        );
        return unique.length ? `Row ${row.index}: ${unique.join(" ")}` : "";
      })
      .filter(Boolean);
    if (issues.length) {
      throw new Error(issues.join("\n"));
    }
  }

  const detail = [data?.message].flat().filter(Boolean).join(", ");
  throw new Error(detail || error.message);
}

export async function getAllocationOptions(): Promise<AllocationOptionsResponse> {
  try {
    const { data } = await apiClient.get<AllocationOptionsResponse>(
      `${API}/options`,
    );
    return data;
  } catch (error) {
    formatAxiosError(error);
  }
}

export async function getMyAllocations(
  academicYear?: string,
  semester?: string,
): Promise<{
  academic_year: string;
  semester: "1st" | "2nd" | "Summer";
  rows: LoadRow[];
}> {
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
    const { data } = await apiClient.post<{
      inserted: number;
      updated: number;
    }>(`${API}/import`, {
      rows: rows.map((r) => toAllocationPayload(r, academicYear, semester)),
      import_only_valid: false,
    });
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
