import { useEffect, useMemo, useState } from "react";
import {
  formatPunch,
  fullName,
} from "../../stores/biometricsTransactionsStore";
import type { BiometricTransaction } from "../../stores/biometricsTransactionsStore";
import type { TransactionFilters } from "../../stores/biometricsTransactionsStore";
import { fetchBiometricsTransactions } from "../../services/biometricsService";
import { alertErr, btn, card } from "../../components/theme";
import { saveFile } from "../../services/arExportServices";
import { loadAppPreferences } from "@/services/appPreferences";
import { useAuth } from "@/app/authContext";
import { BRAND_DARK } from "@/config/navigation";
import {
  fetchAllocatedProfessorCourses,
  type AllocatedCourse,
} from "@/services/professorCourses";
import {
  fetchMeetingsFromDb,
  type SavedMeetingRecord,
} from "@/services/meetingService";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Fingerprint,
  List,
  RefreshCw,
  Search,
  Video,
  X,
} from "lucide-react";

/* ─── Export ───────────────────────────────────────────────────────────────── */

type ExportFormat = "csv" | "xlsx" | "pdf";
type TransactionRecord = BiometricTransaction;

const EXPORT_HEADERS = [
  "Date",
  "Time",
  "Employee",
  "Employee Code",
  "Verify",
  "Area",
  "State",
  "Terminal",
];

const PAGE_SIZE = 100;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_KEYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

type ScheduleMode = "Online" | "F2F" | "Hybrid" | "";

type ScheduledClass = {
  id: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  classType?: string;
  expectedMode: ScheduleMode;
  room?: string | null;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  startMin: number;
  endMin: number;
  termStartDate?: string | null;
  termEndDate?: string | null;
};

function isClassActiveOnDay(cls: ScheduledClass, dayKey: string): boolean {
  if (cls.termStartDate && dayKey < cls.termStartDate) return false;
  if (cls.termEndDate && dayKey > cls.termEndDate) return false;
  return true;
}

type ScheduleStatus = "attended" | "absent" | "upcoming";
type AttendedVia = "online" | "f2f" | "both" | "none";

type EvaluatedClass = {
  cls: ScheduledClass;
  status: ScheduleStatus;
  attendedVia: AttendedVia;
  modeMismatch: boolean;
};

type PunchKind = "in" | "out" | "other";

function classifyPunchState(state?: string | null): PunchKind {
  if (!state) return "other";
  if (/\bout\b|time\s*out/i.test(state)) return "out";
  if (/\bin\b|time\s*in/i.test(state)) return "in";
  return "other";
}

function getDayPunchSummary(
  dayRecords: TransactionRecord[],
  day: string,
  todayKey: string,
) {
  let checkIns = 0;
  let checkOuts = 0;
  for (const r of dayRecords) {
    const kind = classifyPunchState(r.punch_state_display);
    if (kind === "in") checkIns++;
    else if (kind === "out") checkOuts++;
  }
  const hasAnyPunch = dayRecords.length > 0;
  const missingCheckOut =
    hasAnyPunch && checkOuts === 0 && (checkIns > 0 || dayRecords.length === 1);
  const isPastDay = day < todayKey;
  return {
    checkIns,
    checkOuts,
    missingCheckOut,
    isPastMissingCheckOut: missingCheckOut && isPastDay,
  };
}

function toScheduleMode(classType?: string): ScheduleMode {
  if (!classType) return "";
  if (/online/i.test(classType)) return "Online";
  if (/hybrid/i.test(classType)) return "Hybrid";
  if (/f2f|face/i.test(classType)) return "F2F";
  return "";
}

function normalizeCourseCode(v?: string | null): string {
  return (v ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase();
}

const manilaDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
});

function meetingDateKey(m: SavedMeetingRecord): string | null {
  if (m.meeting_date && /^\d{4}-\d{2}-\d{2}/.test(m.meeting_date)) {
    return m.meeting_date.slice(0, 10);
  }
  const iso = m.started_at || m.created_at;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : manilaDateFmt.format(d);
}

function meetingTimeRangeMinutes(
  m: SavedMeetingRecord,
): { start: number; end: number } | null {
  const start = m.start_time ? parseTimeToMinutes(m.start_time) : 0;
  const end = m.end_time ? parseTimeToMinutes(m.end_time) : 0;
  if (start > 0 || end > 0) {
    return { start, end: Math.max(end, start + (m.duration_minutes || 0)) };
  }
  if (m.started_at) {
    const d = new Date(m.started_at);
    if (!Number.isNaN(d.getTime())) {
      const s = d.getHours() * 60 + d.getMinutes();
      return { start: s, end: s + (m.duration_minutes || 30) };
    }
  }
  return null;
}

function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatTime12h(timeStr: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return timeStr;
  const h24 = Number(match[1]);
  const m = match[2];
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m} ${suffix}`;
}

function punchMinutesUtc(iso: string): number {
  const d = new Date(iso);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function hasBiometricAttendance(
  cls: ScheduledClass,
  dayRecords: TransactionRecord[],
): boolean {
  const mins = dayRecords.map((r) => punchMinutesUtc(r.punch_time));

  if (mins.length === 1) {
    const p = mins[0];
    return p <= cls.endMin + 30 && p + 240 >= cls.startMin;
  }
  if (mins.length >= 2) {
    const first = Math.min(...mins);
    const last = Math.max(...mins);
    return first <= cls.endMin + 30 && last >= cls.startMin - 30;
  }
  return false;
}

function hasOnlineMeetAttendance(
  cls: ScheduledClass,
  dayMeetings: SavedMeetingRecord[],
): boolean {
  const targetCode = normalizeCourseCode(cls.courseCode);
  return dayMeetings.some((m) => {
    const meetCode = normalizeCourseCode(m.course);
    if (meetCode && targetCode) {
      return meetCode.includes(targetCode) || targetCode.includes(meetCode);
    }
    const range = meetingTimeRangeMinutes(m);
    if (!range) return false;
    return range.start <= cls.endMin + 30 && range.end >= cls.startMin - 30;
  });
}

function evaluateScheduledClass(
  cls: ScheduledClass,
  day: string,
  dayRecords: TransactionRecord[],
  dayMeetings: SavedMeetingRecord[],
  todayKey: string,
  nowMinutes: number,
): EvaluatedClass {
  const f2f = hasBiometricAttendance(cls, dayRecords);
  const online = hasOnlineMeetAttendance(cls, dayMeetings);
  const attendedVia: AttendedVia =
    f2f && online ? "both" : online ? "online" : f2f ? "f2f" : "none";

  let status: ScheduleStatus;
  if (attendedVia !== "none") {
    status = "attended";
  } else if (day > todayKey || (day === todayKey && nowMinutes < cls.endMin)) {
    status = "upcoming";
  } else {
    status = "absent";
  }

  const modeMismatch =
    status === "attended" &&
    ((cls.expectedMode === "Online" && attendedVia === "f2f") ||
      (cls.expectedMode === "F2F" && attendedVia === "online"));

  return { cls, status, attendedVia, modeMismatch };
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthRange(date: Date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  return {
    start_date: dateKey(new Date(year, month, 1)),
    end_date: dateKey(new Date(year, month + 1, 0)),
  };
}

const toExportRow = (r: TransactionRecord): string[] => {
  const { date, time } = formatPunch(r.punch_time);
  return [
    date,
    time,
    fullName(r),
    String(r.emp_code ?? ""),
    r.verify_type_display ?? "",
    r.area_alias ?? "",
    r.punch_state_display ?? "",
    r.terminal_sn ?? "",
  ];
};

async function exportTransactions(
  format: ExportFormat,
  records: TransactionRecord[],
  filters: TransactionFilters,
  pageInfo: { page: number; totalPages: number },
) {
  const body = records.map(toExportRow);
  const stamp = new Date().toISOString().slice(0, 10);
  const range =
    filters.start_date && filters.end_date
      ? `_${filters.start_date}_to_${filters.end_date}`
      : "";
  const base = `biometric-transactions${range}-${stamp}`;

  if (format === "csv") {
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [EXPORT_HEADERS, ...body]
      .map((row) => row.map(esc).join(","))
      .join("\r\n");
    // BOM so Excel reads UTF-8 correctly
    await saveFile(
      new TextEncoder().encode("\uFEFF" + csv),
      `${base}.csv`,
      "CSV",
      "text/csv;charset=utf-8",
    );
    return;
  }

  if (format === "xlsx") {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([EXPORT_HEADERS, ...body]);
    ws["!cols"] = EXPORT_HEADERS.map((h, i) => ({
      wch: Math.max(h.length, ...body.map((r) => String(r[i]).length)) + 2,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Transactions");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    await saveFile(
      new Uint8Array(out),
      `${base}.xlsx`,
      "Excel Workbook",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    return;
  }

  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.text("Biometric Transactions", 40, 40);
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(
    [
      filters.start_date && filters.end_date
        ? `${filters.start_date} to ${filters.end_date}`
        : "All dates",
      `Generated ${stamp} · ${records.length} record${records.length === 1 ? "" : "s"} · Page ${pageInfo.page} of ${pageInfo.totalPages}`,
    ].join(" · "),
    40,
    58,
  );
  autoTable(doc, {
    startY: 72,
    head: [EXPORT_HEADERS],
    body,
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [47, 112, 67] },
    alternateRowStyles: { fillColor: [250, 251, 250] },
    margin: { left: 40, right: 40 },
  });
  await saveFile(
    new Uint8Array(doc.output("arraybuffer")),
    `${base}.pdf`,
    "PDF",
    "application/pdf",
  );
}

/* ─── Page ─────────────────────────────────────────────────────────────────── */

export default function DtrLogsPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [selectedDay, setSelectedDay] = useState(() => dateKey(new Date()));
  const [records, setRecords] = useState<TransactionRecord[]>([]);
  const [allocatedCourses, setAllocatedCourses] = useState<AllocatedCourse[]>(
    [],
  );
  const [meetings, setMeetings] = useState<SavedMeetingRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (user?.role !== "professor") {
      setAllocatedCourses([]);
      setMeetings([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      fetchAllocatedProfessorCourses(),
      fetchMeetingsFromDb(user.email),
    ]).then(([courses, dbMeetings]) => {
      if (!cancelled) {
        setAllocatedCourses(courses);
        setMeetings(dbMeetings);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user?.role, user?.email, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    const range = monthRange(month);

    async function loadMonth() {
      setLoading(true);
      setError(null);
      setRecords([]);
      try {
        const all: TransactionRecord[] = [];
        let totalPages = 1;

        for (let page = 1; page <= totalPages; page++) {
          if (cancelled) return;
          const body = await fetchBiometricsTransactions({
            page,
            limit: PAGE_SIZE,
            emp_code: "",
            ...range,
          });
          const batch = Array.isArray(body?.data)
            ? (body.data as TransactionRecord[])
            : [];
          all.push(...batch);

          const reportedTotalPages = Number(body?.pagination?.totalPages);
          if (Number.isInteger(reportedTotalPages) && reportedTotalPages >= 0) {
            totalPages = reportedTotalPages;
          } else if (batch.length >= PAGE_SIZE) {
            totalPages = page + 1;
          } else {
            break;
          }
        }

        if (!cancelled) setRecords(all);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load transactions.",
          );
          setRecords([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadMonth();
    return () => {
      cancelled = true;
    };
  }, [month, refreshKey]);

  const recordsByDay = useMemo(() => {
    const grouped = new Map<string, TransactionRecord[]>();
    for (const record of records) {
      const key = formatPunch(record.punch_time).date;
      const dayRecords = grouped.get(key) ?? [];
      dayRecords.push(record);
      grouped.set(key, dayRecords);
    }
    return grouped;
  }, [records]);

  const meetingsByDay = useMemo(() => {
    const grouped = new Map<string, SavedMeetingRecord[]>();
    for (const m of meetings) {
      const key = meetingDateKey(m);
      if (!key) continue;
      const list = grouped.get(key) ?? [];
      list.push(m);
      grouped.set(key, list);
    }
    return grouped;
  }, [meetings]);

  const scheduleByWeekday = useMemo(() => {
    const byDay = new Map<string, ScheduledClass[]>();
    for (const course of allocatedCourses) {
      for (const alloc of course.allocations ?? []) {
        const section =
          `${alloc.program_code} ${alloc.year_level}-${alloc.section}`.trim();
        const expectedMode = toScheduleMode(alloc.class_type);
        for (const sched of alloc.schedules ?? []) {
          const dayKey = sched.day_of_week.slice(0, 3).toUpperCase();
          const list = byDay.get(dayKey) ?? [];
          list.push({
            id: `${course.code}-${alloc.id}-${dayKey}-${sched.start_time}`,
            courseCode: course.code,
            courseTitle: course.title,
            section,
            classType: alloc.class_type,
            expectedMode,
            room: alloc.room,
            dayOfWeek: dayKey,
            startTime: sched.start_time,
            endTime: sched.end_time,
            startMin: parseTimeToMinutes(sched.start_time),
            endMin: parseTimeToMinutes(sched.end_time),
            termStartDate: alloc.term_start_date ?? null,
            termEndDate: alloc.term_end_date ?? null,
          });
          byDay.set(dayKey, list);
        }
      }
    }
    for (const [, list] of byDay) {
      list.sort((a, b) => a.startMin - b.startMin);
    }
    return byDay;
  }, [allocatedCourses]);

  const hasSchedule = scheduleByWeekday.size > 0;
  const now = new Date();
  const todayKey = dateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const monthDays = useMemo(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const leadingDays = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const cellCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;

    return Array.from({ length: cellCount }, (_, index) => {
      const day = index - leadingDays + 1;
      return day > 0 && day <= daysInMonth
        ? dateKey(new Date(year, monthIndex, day))
        : null;
    });
  }, [month]);

  const selectedDayRecords = recordsByDay.get(selectedDay) ?? [];
  const selectedDayMeetings = meetingsByDay.get(selectedDay) ?? [];
  const range = monthRange(month);
  const monthMeetings = useMemo(
    () =>
      meetings.filter((m) => {
        const key = meetingDateKey(m);
        return key !== null && key >= range.start_date && key <= range.end_date;
      }),
    [meetings, range.start_date, range.end_date],
  );
  const selectedDayWeekday =
    WEEKDAY_KEYS[new Date(`${selectedDay}T00:00:00`).getDay()];
  const selectedDaySchedule = useMemo<EvaluatedClass[]>(() => {
    const list = (scheduleByWeekday.get(selectedDayWeekday) ?? []).filter(
      (cls) => isClassActiveOnDay(cls, selectedDay),
    );
    return list.map((cls) =>
      evaluateScheduledClass(
        cls,
        selectedDay,
        selectedDayRecords,
        selectedDayMeetings,
        todayKey,
        nowMinutes,
      ),
    );
  }, [
    scheduleByWeekday,
    selectedDayWeekday,
    selectedDay,
    selectedDayRecords,
    selectedDayMeetings,
    todayKey,
    nowMinutes,
  ]);
  const monthTitle = new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
  }).format(month);
  const selectedDayTitle = new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${selectedDay}T00:00:00`));

  // Export all transactions shown in the selected calendar month.
  const handleExport = async (format: ExportFormat) => {
    setExportOpen(false);
    if (!records.length || exporting) return;
    setExporting(true);
    try {
      await exportTransactions(
        format,
        records,
        {
          emp_code: "",
          ...range,
        },
        { page: 1, totalPages: 1 },
      );
    } catch (err) {
      console.error(`Export (${format}) failed`, err);
      window.alert(
        `Could not export ${format.toUpperCase()}. Please try again.`,
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex min-h-full w-full flex-col gap-4">
      <section
        className="relative rounded-3xl p-5 sm:p-6"
        style={{
          backgroundColor: BRAND_DARK,
          backgroundImage: [
            "radial-gradient(circle at 88% 0%, rgba(58,125,78,0.40), transparent 46%)",
            "radial-gradient(circle at 0% 115%, rgba(58,125,78,0.20), transparent 42%)",
          ].join(", "),
        }}
      >
        <div className="relative grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: "#4a9d62" }}
            >
              Class
            </p>
            <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
              Attendance
            </h1>
            <p
              className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              Track your faculty load schedule, F2F punch logs, and Google Meet
              attendance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                className={btn}
                disabled={loading || exporting || !records.length}
                onClick={() => {
                  const tableFmt =
                    loadAppPreferences().defaultTableExportFormat;
                  if (tableFmt === "ask") {
                    setExportOpen((o) => !o);
                  } else {
                    void handleExport(tableFmt);
                  }
                }}
              >
                {exporting ? "Exporting…" : "Export"}
              </button>
              {exportOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setExportOpen(false)}
                  />
                  <div
                    className="absolute right-0 z-30 mt-1.5 w-44 overflow-hidden rounded-xl border bg-white shadow-lg"
                    style={{ borderColor: "#eef1ef" }}
                  >
                    <p
                      className="px-3 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-wide"
                      style={{ color: "#b6c3ba" }}
                    >
                      {records.length} record
                      {records.length === 1 ? "" : "s"}
                    </p>
                    {(
                      [
                        ["csv", "CSV (.csv)"],
                        ["xlsx", "Excel (.xlsx)"],
                        ["pdf", "PDF (.pdf)"],
                      ] as [ExportFormat, string][]
                    ).map(([fmt, label]) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => void handleExport(fmt)}
                        className="w-full cursor-pointer px-3 py-2 text-left text-[12.5px] hover:bg-[#fafbfa]"
                        style={{ color: "#3d4a41" }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              className={`${btn} dtr-logs-action-button group inline-flex items-center justify-center gap-2`}
              disabled={loading}
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loading ? "animate-spin" : "group-active:animate-spin"
                }`}
                aria-hidden="true"
              />
              {loading ? "Loading…" : "Refresh"}
            </button>
          </div>
        </div>
      </section>

      <section className={`${card} flex flex-1 flex-col`}>
        {error && <div className={alertErr}>{error}</div>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold text-[#111c14]">
              {monthTitle}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[12px] text-[#8fa394]">
              <span>
                {records.length} transaction{records.length === 1 ? "" : "s"}
              </span>
              {hasSchedule && viewMode === "calendar" && (
                <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-[#2f7043]">
                    <span className="h-2 w-2 rounded-full bg-[#3a7d4e]" />
                    Attended
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#b42318]">
                    <span className="h-2 w-2 rounded-full bg-[#d92d20]" />
                    Absent
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#475467]">
                    <span className="h-2 w-2 rounded-full bg-[#98a2b3]" />
                    Scheduled
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center rounded-xl bg-[#f3f6f3] p-1"
              role="group"
              aria-label="Transaction view"
            >
              <button
                type="button"
                aria-pressed={viewMode === "calendar"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  viewMode === "calendar"
                    ? "bg-white text-[#2f7043] shadow-sm"
                    : "text-[#718076] hover:text-[#2f7043]"
                }`}
                onClick={() => setViewMode("calendar")}
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Calendar
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  viewMode === "list"
                    ? "bg-white text-[#2f7043] shadow-sm"
                    : "text-[#718076] hover:text-[#2f7043]"
                }`}
                onClick={() => setViewMode("list")}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                List
              </button>
            </div>
            <button
              type="button"
              className={btn}
              aria-label="Previous month"
              disabled={loading}
              onClick={() => {
                const previous = new Date(
                  month.getFullYear(),
                  month.getMonth() - 1,
                  1,
                );
                setMonth(previous);
                setSelectedDay(dateKey(previous));
              }}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={btn}
              aria-label="Next month"
              disabled={loading}
              onClick={() => {
                const next = new Date(
                  month.getFullYear(),
                  month.getMonth() + 1,
                  1,
                );
                setMonth(next);
                setSelectedDay(dateKey(next));
              }}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {viewMode === "calendar" ? (
          <div className="mt-3 grid flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] lg:items-stretch">
            <div className="min-w-0 grid grid-rows-[auto_1fr] gap-1">
              <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="py-1 text-center text-[9px] font-semibold uppercase tracking-wide text-[#8fa394] sm:text-[10px]"
                  >
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid auto-rows-fr grid-cols-7 gap-0.5 sm:gap-1">
                {monthDays.map((day, index) => {
                  if (!day) {
                    return <div key={`empty-${index}`} aria-hidden="true" />;
                  }

                  const dayRecords = recordsByDay.get(day) ?? [];
                  const dayMeetings = meetingsByDay.get(day) ?? [];
                  const count = dayRecords.length;
                  const meetCount = dayMeetings.length;
                  const punchSummary = getDayPunchSummary(
                    dayRecords,
                    day,
                    todayKey,
                  );
                  const weekdayKey =
                    WEEKDAY_KEYS[new Date(`${day}T00:00:00`).getDay()];
                  const daySched = (scheduleByWeekday.get(weekdayKey) ?? []).filter(
                    (cls) => isClassActiveOnDay(cls, day),
                  );
                  const evaluated = daySched.map((cls) =>
                    evaluateScheduledClass(
                      cls,
                      day,
                      dayRecords,
                      dayMeetings,
                      todayKey,
                      nowMinutes,
                    ),
                  );
                  const attendedCount = evaluated.filter(
                    (e) => e.status === "attended",
                  ).length;
                  const absentCount = evaluated.filter(
                    (e) => e.status === "absent",
                  ).length;
                  const hasMismatch = evaluated.some((e) => e.modeMismatch);
                  const selected = day === selectedDay;

                  return (
                    <button
                      key={day}
                      type="button"
                      aria-label={`${day}, ${count} F2F log${count === 1 ? "" : "s"}, ${meetCount} online meet${meetCount === 1 ? "" : "s"}${
                        daySched.length > 0
                          ? `, ${daySched.length} scheduled class${daySched.length === 1 ? "" : "es"}`
                          : ""
                      }`}
                      aria-pressed={selected}
                      onClick={() => setSelectedDay(day)}
                      className={`flex min-h-[68px] flex-col justify-between rounded-lg border p-1.5 text-left transition-colors sm:min-h-[84px] sm:p-2 ${
                        selected
                          ? "border-[#2f7043] bg-[#f0f7f2]"
                          : "border-[#eef1ef] bg-white hover:bg-[#fafbfa]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-[#243129] sm:text-[12px]">
                          {Number(day.slice(-2))}
                        </span>
                        {day === todayKey && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#3a7d4e]" />
                        )}
                      </div>

                      <div className="mt-1 flex flex-col gap-0.5">
                        {daySched.length > 0 && (
                          <span
                            className={`block truncate rounded-md px-1 py-0.5 text-center text-[8px] font-semibold sm:text-[9px] ${
                              absentCount > 0 && attendedCount === 0
                                ? "bg-[#fef3f2] text-[#b42318]"
                                : attendedCount > 0
                                  ? absentCount > 0 || hasMismatch
                                    ? "bg-[#fef0c7] text-[#b54708]"
                                    : "bg-[#e8f3eb] text-[#2f7043]"
                                  : "bg-[#f2f4f7] text-[#475467]"
                            }`}
                          >
                            {absentCount > 0 && attendedCount === 0
                              ? `Absent (${daySched.length})`
                              : attendedCount > 0
                                ? `${attendedCount}/${daySched.length} Attended${hasMismatch ? " !" : ""}`
                                : `${daySched.length} class${daySched.length === 1 ? "" : "es"}`}
                          </span>
                        )}
                        {count > 0 && (
                          <span
                            className={`block truncate rounded-md px-1 py-0.5 text-center text-[8px] font-medium sm:text-[9px] ${
                              punchSummary.isPastMissingCheckOut
                                ? "bg-[#fef0c7] text-[#b54708]"
                                : "bg-[#eef4f0] text-[#2f7043]"
                            }`}
                          >
                            {punchSummary.isPastMissingCheckOut
                              ? `F2F: ${count} · No Out`
                              : `F2F: ${count}`}
                          </span>
                        )}
                        {meetCount > 0 && (
                          <span className="block truncate rounded-md bg-[#eff4ff] px-1 py-0.5 text-center text-[8px] font-medium text-[#1d4ed8] sm:text-[9px]">
                            Online: {meetCount}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0 flex h-full flex-col border-t border-[#eef1ef] pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
              <h3 className="mb-3 text-[14px] font-semibold text-[#243129]">
                {selectedDayTitle}
              </h3>

              {selectedDaySchedule.length > 0 && (
                <div className="mb-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#8fa394]">
                    Faculty Load Schedule
                  </p>
                  <div className="flex flex-col gap-2">
                    {selectedDaySchedule.map(
                      ({ cls, status, attendedVia, modeMismatch }) => {
                        const viaLabel =
                          attendedVia === "both"
                            ? "Online & F2F"
                            : attendedVia === "online"
                              ? "Online"
                              : attendedVia === "f2f"
                                ? "F2F"
                                : "";
                        return (
                          <div
                            key={cls.id}
                            className="rounded-xl border border-[#eef1ef] bg-[#FAFBFA] p-2.5 text-[12px]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#111C14]">
                                  {cls.courseCode}
                                  <span className="ml-1.5 text-[11px] font-medium text-[#5A6B5E]">
                                    {cls.section}
                                  </span>
                                </span>
                                {cls.expectedMode && (
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                      cls.expectedMode === "Online"
                                        ? "bg-[#eff4ff] text-[#1d4ed8]"
                                        : cls.expectedMode === "Hybrid"
                                          ? "bg-[#f3e8ff] text-[#6b21a8]"
                                          : "bg-[#f0f2f0] text-[#425247]"
                                    }`}
                                  >
                                    {cls.expectedMode}
                                  </span>
                                )}
                              </div>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                                  status === "attended"
                                    ? modeMismatch
                                      ? "bg-[#fef0c7] text-[#b54708]"
                                      : "bg-[#e8f3eb] text-[#2f7043]"
                                    : status === "absent"
                                      ? "bg-[#fef3f2] text-[#b42318]"
                                      : "bg-[#f2f4f7] text-[#475467]"
                                }`}
                              >
                                {status === "attended"
                                  ? `Attended (${viaLabel})`
                                  : status === "absent"
                                    ? "Absent"
                                    : "Upcoming"}
                              </span>
                            </div>

                            {modeMismatch && (
                              <p className="mt-1 rounded-md bg-[#fef0c7]/70 px-2 py-0.5 text-[10.5px] font-medium text-[#b54708]">
                                Mode mismatch: scheduled {cls.expectedMode},
                                attended {viaLabel}
                              </p>
                            )}

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#6d7f71]">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatTime12h(cls.startTime)} –{" "}
                                {formatTime12h(cls.endTime)}
                              </span>
                              {cls.room && <span>• {cls.room}</span>}
                            </div>
                          </div>
                        );
                      },
                    )}
                  </div>
                </div>
              )}

              {selectedDayMeetings.length > 0 && (
                <div className="mb-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#8fa394]">
                    Google Meet Attendance
                  </p>
                  <div className="flex flex-col gap-2">
                    {selectedDayMeetings.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl border border-[#dbeafe] bg-[#f8fbff] p-2.5 text-[12px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#111C14]">
                            <Video className="h-3.5 w-3.5 text-[#1d4ed8]" />
                            {m.course || m.name || "Google Meet"}
                          </span>
                          <span className="rounded-full bg-[#eff4ff] px-2 py-0.5 text-[10.5px] font-semibold text-[#1d4ed8]">
                            Online
                          </span>
                        </div>
                        {m.name && m.course && (
                          <p className="mt-0.5 truncate text-[11px] text-[#5A6B5E]">
                            {m.name}
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#6d7f71]">
                          <span>
                            {m.start_time
                              ? `${formatTime12h(m.start_time)}${m.end_time ? ` – ${formatTime12h(m.end_time)}` : ""}`
                              : `${m.duration_minutes || 0} min`}
                          </span>
                          {m.auth_in && (
                            <span className="rounded bg-[#e8f3eb] px-1.5 py-0.2 text-[10px] font-medium text-[#2f7043]">
                              Auth In
                            </span>
                          )}
                          {m.auth_out && (
                            <span className="rounded bg-[#e8f3eb] px-1.5 py-0.2 text-[10px] font-medium text-[#2f7043]">
                              Auth Out
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(selectedDaySchedule.length > 0 ||
                selectedDayMeetings.length > 0) && (
                <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8fa394]">
                  <Fingerprint className="h-3.5 w-3.5" />
                  F2F Punch Logs
                </p>
              )}

              {loading ? (
                <p className="py-6 text-center text-[13px] text-[#8fa394]">
                  Loading transactions…
                </p>
              ) : selectedDayRecords.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-[#8fa394]">
                  No transactions for this day.
                </p>
              ) : (
                <CalendarDayTransactions
                  records={selectedDayRecords}
                  punchSummary={getDayPunchSummary(
                    selectedDayRecords,
                    selectedDay,
                    todayKey,
                  )}
                />
              )}
            </div>
          </div>
        ) : (
          <TransactionTable
            records={records}
            meetings={monthMeetings}
            todayKey={todayKey}
            monthKey={range.start_date.slice(0, 7)}
          />
        )}
      </section>
    </div>
  );
}

function formatVerifyDisplay(value?: string | null) {
  if (!value) return "";
  return value.trim().toLowerCase() === "manual copy" ? "Verified" : value;
}

type PairedPunch = {
  key: string;
  checkIn: TransactionRecord | null;
  checkOut: TransactionRecord | null;
};

function pairDayPunches(records: TransactionRecord[]): PairedPunch[] {
  const sorted = [...records].sort(
    (a, b) =>
      new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime(),
  );
  const pairs: PairedPunch[] = [];
  const openByEmp = new Map<string, PairedPunch>();

  for (const record of sorted) {
    const empKey = String(record.emp_code ?? fullName(record));
    const kind = classifyPunchState(record.punch_state_display);

    if (kind === "out") {
      const open = openByEmp.get(empKey);
      if (open && !open.checkOut) {
        open.checkOut = record;
        openByEmp.delete(empKey);
      } else {
        pairs.push({
          key: `out-${record.id}`,
          checkIn: null,
          checkOut: record,
        });
      }
    } else {
      const pair: PairedPunch = {
        key: `in-${record.id}`,
        checkIn: record,
        checkOut: null,
      };
      pairs.push(pair);
      openByEmp.set(empKey, pair);
    }
  }

  return pairs.reverse();
}

function CalendarDayTransactions({
  records,
  punchSummary,
}: {
  records: TransactionRecord[];
  punchSummary: ReturnType<typeof getDayPunchSummary>;
}) {
  const pairs = useMemo(() => pairDayPunches(records), [records]);

  return (
    <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
      {pairs.map(({ key, checkIn, checkOut }) => {
        const primary = checkIn ?? checkOut!;
        const inTime = checkIn ? formatPunch(checkIn.punch_time).time : null;
        const outTime = checkOut ? formatPunch(checkOut.punch_time).time : null;
        const verifyLabel = formatVerifyDisplay(
          primary.verify_type_display ?? checkOut?.verify_type_display,
        );
        const area = primary.area_alias ?? checkOut?.area_alias ?? "—";
        const terminal = primary.terminal_sn || checkOut?.terminal_sn || "—";

        return (
          <article
            key={key}
            className="rounded-xl border border-[#eef1ef] bg-[#FAFBFA] p-3 text-[12px] transition-colors hover:border-[#d5e3d8] hover:bg-white"
          >
            {/* Time In (left) and Time Out (right) */}
            <div className="grid grid-cols-2 gap-3 border-b border-[#eef1ef] pb-2.5">
              <div className="min-w-0">
                <span className="inline-flex rounded-full bg-[#e8f3eb] px-2 py-0.5 text-[10px] font-semibold text-[#2f7043]">
                  {checkIn?.punch_state_display || "Check In"}
                </span>
                <p className="mt-1 text-[13px] font-bold text-[#111C14]">
                  {inTime ?? "—"}
                </p>
              </div>

              <div className="min-w-0 text-right">
                {checkOut ? (
                  <>
                    <span className="inline-flex rounded-full bg-[#eef2ff] px-2 py-0.5 text-[10px] font-semibold text-[#3730a3]">
                      {checkOut.punch_state_display || "Check Out"}
                    </span>
                    <p className="mt-1 text-[13px] font-bold text-[#111C14]">
                      {outTime}
                    </p>
                  </>
                ) : (
                  <>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        punchSummary.isPastMissingCheckOut
                          ? "bg-[#fef0c7] text-[#b54708]"
                          : "bg-[#f2f4f7] text-[#475467]"
                      }`}
                    >
                      {punchSummary.isPastMissingCheckOut
                        ? "No Check Out"
                        : "No Check Out yet"}
                    </span>
                    <p className="mt-1 text-[13px] font-medium text-[#8FA394]">
                      —
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#243129]">
                {fullName(primary)}
                <span className="ml-1.5 text-[11px] font-normal text-[#8FA394]">
                  #{primary.emp_code}
                </span>
              </p>
              {verifyLabel && (
                <span className="rounded-full bg-[#F0F2F0] px-2 py-0.5 text-[10.5px] font-medium text-[#5A6B5E]">
                  {verifyLabel}
                </span>
              )}
            </div>

            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[#eef1ef] pt-2 text-[11px]">
              <div>
                <dt className="text-[#8FA394]">Area</dt>
                <dd className="truncate font-medium text-[#5A6B5E]">{area}</dd>
              </div>
              <div>
                <dt className="text-[#8FA394]">Terminal</dt>
                <dd className="truncate font-medium text-[#5A6B5E]">
                  {terminal}
                </dd>
              </div>
            </dl>
          </article>
        );
      })}
    </div>
  );
}

const LIST_PAGE_SIZE = 10;

type ListModeFilter = "all" | "f2f" | "online";

type UnifiedAttendanceRow = {
  id: string;
  mode: "f2f" | "online";
  date: string;
  timeIn: string;
  timeOut: string;
  missingCheckOut: boolean;
  isPastMissingCheckOut: boolean;
  title: string;
  subtitle: string;
  verifyLabel: string;
  location: string;
  statusBadges: { label: string; tone: "green" | "blue" | "amber" | "gray" }[];
  sortMs: number;
};

function TransactionTable({
  records,
  meetings,
  todayKey,
  monthKey,
}: {
  records: TransactionRecord[];
  meetings: SavedMeetingRecord[];
  todayKey: string;
  monthKey: string;
}) {
  const [modeFilter, setModeFilter] = useState<ListModeFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [monthKey, modeFilter, search]);

  const rows = useMemo<UnifiedAttendanceRow[]>(() => {
    const list: UnifiedAttendanceRow[] = [];

    // Group F2F punches by day, then pair Check In & Check Out
    const byDay = new Map<string, TransactionRecord[]>();
    for (const r of records) {
      const d = formatPunch(r.punch_time).date;
      const arr = byDay.get(d) ?? [];
      arr.push(r);
      byDay.set(d, arr);
    }

    for (const [day, dayRecs] of byDay) {
      const summary = getDayPunchSummary(dayRecs, day, todayKey);
      const pairs = pairDayPunches(dayRecs);
      for (const { key, checkIn, checkOut } of pairs) {
        const primary = checkIn ?? checkOut!;
        const inTime = checkIn ? formatPunch(checkIn.punch_time).time : "—";
        const outTime = checkOut ? formatPunch(checkOut.punch_time).time : "—";
        const missingOut = !checkOut && summary.missingCheckOut;
        const isPastMissing = missingOut && summary.isPastMissingCheckOut;

        const badges: UnifiedAttendanceRow["statusBadges"] = [];
        if (checkIn) {
          badges.push({
            label: checkIn.punch_state_display || "Check In",
            tone: "green",
          });
        }
        if (checkOut) {
          badges.push({
            label: checkOut.punch_state_display || "Check Out",
            tone: "blue",
          });
        } else if (missingOut) {
          badges.push({
            label: isPastMissing ? "No Check Out" : "No Check Out yet",
            tone: isPastMissing ? "amber" : "gray",
          });
        }

        list.push({
          id: `f2f-${day}-${key}`,
          mode: "f2f",
          date: day,
          timeIn: inTime,
          timeOut: outTime,
          missingCheckOut: missingOut,
          isPastMissingCheckOut: isPastMissing,
          title: fullName(primary),
          subtitle: `#${primary.emp_code}`,
          verifyLabel:
            formatVerifyDisplay(
              primary.verify_type_display ?? checkOut?.verify_type_display,
            ) || "—",
          location: primary.area_alias ?? checkOut?.area_alias ?? "—",
          statusBadges: badges,
          sortMs: new Date(
            (checkOut ?? checkIn)!.punch_time,
          ).getTime(),
        });
      }
    }

    // Add Online Google Meet attendance rows
    for (const m of meetings) {
      const day = meetingDateKey(m);
      if (!day) continue;
      const inTime = m.start_time ? formatTime12h(m.start_time) : "—";
      const outTime = m.end_time
        ? formatTime12h(m.end_time)
        : m.duration_minutes
          ? `${m.duration_minutes}m`
          : "—";

      const badges: UnifiedAttendanceRow["statusBadges"] = [];
      if (m.auth_in) badges.push({ label: "Auth In", tone: "green" });
      if (m.auth_out) badges.push({ label: "Auth Out", tone: "blue" });
      if (badges.length === 0) {
        badges.push({ label: m.status || "Attended", tone: "gray" });
      }

      const sortIso =
        m.started_at ||
        (m.start_time ? `${day}T${m.start_time}` : `${day}T00:00:00`);
      const parsedMs = new Date(sortIso).getTime();

      list.push({
        id: `meet-${m.id}`,
        mode: "online",
        date: day,
        timeIn: inTime,
        timeOut: outTime,
        missingCheckOut: false,
        isPastMissingCheckOut: false,
        title: m.course || m.name || "Google Meet",
        subtitle: m.course && m.name ? m.name : m.meeting_code || "",
        verifyLabel: m.meeting_code || "Google Meet",
        location: "Google Meet",
        statusBadges: badges,
        sortMs: Number.isNaN(parsedMs) ? new Date(`${day}T00:00:00`).getTime() : parsedMs,
      });
    }

    return list.sort((a, b) => b.sortMs - a.sortMs);
  }, [records, meetings, todayKey]);

  const f2fCount = useMemo(
    () => rows.filter((r) => r.mode === "f2f").length,
    [rows],
  );
  const onlineCount = rows.length - f2fCount;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (modeFilter !== "all" && r.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        r.date.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.verifyLabel.toLowerCase().includes(q) ||
        r.timeIn.toLowerCase().includes(q) ||
        r.timeOut.toLowerCase().includes(q) ||
        r.statusBadges.some((b) => b.label.toLowerCase().includes(q))
      );
    });
  }, [rows, modeFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / LIST_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * LIST_PAGE_SIZE;
  const pageRows = filtered.slice(startIdx, startIdx + LIST_PAGE_SIZE);

  return (
    <div className="mt-4 flex flex-col gap-3">
      {/* Filter + Search Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex items-center gap-1 rounded-xl bg-[#f3f6f3] p-1">
          {(
            [
              { id: "all", label: "All", count: rows.length },
              { id: "f2f", label: "F2F", count: f2fCount },
              { id: "online", label: "Online", count: onlineCount },
            ] as { id: ListModeFilter; label: string; count: number }[]
          ).map((opt) => {
            const active = modeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setModeFilter(opt.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  active
                    ? "bg-white text-[#2f7043] shadow-xs"
                    : "text-[#5a6b5e] hover:text-[#111c14]"
                }`}
              >
                <span>{opt.label}</span>
                <span className="rounded bg-[#eef2ef] px-1.5 py-0.2 text-[10.5px] font-semibold text-[#526356]">
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8fa394]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search course, name, state..."
            className="h-9 w-full rounded-xl border border-[#e2e8e4] bg-white pl-8 pr-8 text-[12.5px] text-[#111c14] placeholder-[#8fa394] outline-none focus:border-[#3a7d4e]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8fa394] hover:text-[#3d4a41]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-[#8fa394]">
          {rows.length === 0
            ? "No attendance logs for this month."
            : "No matching attendance records found."}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-[#eef1ef]">
            <table className="w-full min-w-190 text-left text-[13px]">
              <thead className="bg-[#FAFBFA] text-[11px] uppercase tracking-wide text-[#8FA394]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Mode</th>
                  <th className="px-4 py-2.5 font-semibold">Time In</th>
                  <th className="px-4 py-2.5 font-semibold">Time Out</th>
                  <th className="px-4 py-2.5 font-semibold">
                    Course / Employee
                  </th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">
                    Location / Source
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-t border-[#F2F4F2] text-[12.5px] text-[#111C14] transition-colors hover:bg-[#FAFBFA]"
                  >
                    <td className="px-4 py-3 font-medium">{row.date}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          row.mode === "online"
                            ? "bg-[#eff4ff] text-[#1d4ed8]"
                            : "bg-[#e8f3eb] text-[#2f7043]"
                        }`}
                      >
                        {row.mode === "online" ? "Online" : "F2F"}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium">{row.timeIn}</td>
                    <td className="px-4 py-3 font-medium text-[#3b4b40]">
                      {row.timeOut}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-[#111C14]">
                        {row.title}
                      </span>
                      {row.subtitle && (
                        <span className="ml-1.5 text-[11.5px] text-[#8FA394]">
                          {row.subtitle}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {row.statusBadges.map((b, idx) => (
                          <span
                            key={`${row.id}-b-${idx}`}
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              b.tone === "green"
                                ? "bg-[#e8f3eb] text-[#2f7043]"
                                : b.tone === "blue"
                                  ? "bg-[#eef2ff] text-[#3730a3]"
                                  : b.tone === "amber"
                                    ? "bg-[#fef0c7] text-[#b54708]"
                                    : "bg-[#f0f2f0] text-[#5a6b5e]"
                            }`}
                          >
                            {b.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#5A6B5E]">
                      {row.location}
                      {row.verifyLabel !== "—" && (
                        <span className="ml-1.5 text-[11px] text-[#8FA394]">
                          • {row.verifyLabel}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px] text-[#5a6b5e]">
            <span>
              Showing {startIdx + 1}–
              {Math.min(startIdx + LIST_PAGE_SIZE, filtered.length)} of{" "}
              {filtered.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={btn}
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="px-2 text-[12px] font-medium text-[#243129]">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                className={btn}
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
