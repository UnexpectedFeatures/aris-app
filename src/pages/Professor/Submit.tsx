/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useLocation } from "react-router";
import { Loader2, Pencil, Send, Sparkles } from "lucide-react";
import { InlineFieldAiHints } from "@/components/AiReviewPanel";
import {
  reviewAccomplishmentReport,
  type AiIssueField,
  type AiReviewIssue,
} from "@/services/aiReviewService";
import { useAppPreferences } from "@/services/appPreferences";
import {
  FieldLabel,
  SectionCard,
  SectionHeader,
  SubmitPageHeader,
  StickyActionBar,
  actionBtn,
  inputCls,
  inputStyle,
} from "@/components/SubmitUi";
import { useAuth } from "@/app/authContext";
import { useResource } from "@/hooks/useResource";
import { isDemoMode, loadResource, saveResource } from "@/services/dataSource";
import { supabase } from "@/services/supabase";
import { fetchProgramCodes } from "@/services/programService";
import {
  fetchAllocatedProfessorCourses,
  type AllocatedCourseAllocation,
} from "@/services/professorCourses";
import {
  getPendingMeetTeachingLoadAutofills,
  clearPendingMeetTeachingLoadAutofills,
  recordAppliedMeetAutofills,
  parseCourseString,
  getDayAbbrev,
  formatTime12,
  type MeetTeachingLoadAutofill,
} from "@/services/meetAutofillService";
import { fetchMeetingsFromDb } from "@/services/meetingService";
import DocxViewer from "@/components/DocxViewer";
import PdfViewer from "@/components/PdfViewer";
import ExportFormatModal from "@/components/ExportFormatModal";
import { fetchMainArFormat } from "@/services/arFormatService";
import { convertDocxPreview } from "@/services/documentPreviewService";
import { loadAppPreferences } from "@/services/appPreferences";
import {
  buildArExport,
  bytesToBase64,
  exportDocx,
  exportPdf,
  resolveFieldValues,
  safeFileName,
  scanTemplateFields,
  type ArExportData,
} from "@/services/arExportServices";

const MANILA_TIME_ZONE = "Asia/Manila";
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type PeriodCycle = "I" | "II";
type ManilaDateParts = { year: number; month: number; day: number };
type PeriodParts = { month: number; year: number; half?: PeriodCycle };

function getManilaDateParts(value: string | Date): ManilaDateParts | null {
  if (typeof value === "string") {
    const dateMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
    if (dateMatch) {
      const [, yearText, monthText, dayText, suffix] = dateMatch;
      const hasExplicitTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(suffix);
      if (!suffix || !hasExplicitTimeZone) {
        const parts = {
          year: Number(yearText),
          month: Number(monthText),
          day: Number(dayText),
        };
        const check = new Date(
          Date.UTC(parts.year, parts.month - 1, parts.day),
        );
        if (
          check.getUTCFullYear() === parts.year &&
          check.getUTCMonth() === parts.month - 1 &&
          check.getUTCDate() === parts.day
        ) {
          return parts;
        }
        return null;
      }
      value = new Date(value);
    } else {
      value = new Date(value);
    }
  }

  if (Number.isNaN(value.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MANILA_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}

function getSubmissionYear(submission: any): number | undefined {
  const timestamp =
    submission?.created_at ||
    submission?.record?.created_at ||
    submission?.submitted ||
    submission?.record?.reviewedAt ||
    "";
  const normalizedTimestamp =
    typeof timestamp === "string"
      ? timestamp.replace(/\s*·\s*/, " ")
      : timestamp;
  return getManilaDateParts(normalizedTimestamp)?.year;
}

function parsePeriodLabel(
  value: string,
  defaultYear?: number,
): PeriodParts | null {
  const match = value.match(
    /^([A-Za-z]+)(?:\s+(\d{4}))?(?:\s+(I|II|Cycle\s+[12]))?(?:\s+\([^)]*\))?$/i,
  );
  if (!match) return null;
  const month = MONTH_NAMES.findIndex(
    (name) =>
      name.toLowerCase() === match[1].toLowerCase() ||
      name.slice(0, 3).toLowerCase() === match[1].toLowerCase(),
  );
  if (month < 0) return null;
  const year = match[2]
    ? Number(match[2])
    : (defaultYear ?? getManilaDateParts(new Date())?.year);
  if (!year) return null;

  let half: PeriodCycle | undefined = undefined;
  const rawHalf = (match[3] || "").toLowerCase();
  if (rawHalf === "i" || rawHalf === "cycle 1") {
    half = "I";
  } else if (rawHalf === "ii" || rawHalf === "cycle 2") {
    half = "II";
  }

  return {
    month: month + 1,
    year,
    half,
  };
}

function getPeriodDateRange(periodLabel: string) {
  const period = parsePeriodLabel(periodLabel);
  if (!period) return null;

  const lastDayOfMonth = new Date(
    Date.UTC(period.year, period.month, 0),
  ).getUTCDate();
  const firstDay = period.half === "II" ? 16 : 1;
  const lastDay = period.half === "I" ? 15 : lastDayOfMonth;
  const toDateKey = (day: number) =>
    `${period.year}-${String(period.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return {
    min: toDateKey(firstDay),
    max: toDateKey(lastDay),
  };
}

function formatPeriodDateRange(range: { min: string; max: string }) {
  const formatDate = (date: string, includeYear: boolean) => {
    const [year, month, day] = date.split("-").map(Number);
    return `${MONTH_NAMES[month - 1].slice(0, 3)} ${day}${includeYear ? `, ${year}` : ""}`;
  };
  const sameMonth = range.min.slice(0, 7) === range.max.slice(0, 7);

  return sameMonth
    ? `${formatDate(range.min, false)} - ${formatDate(range.max, true)}`
    : `${formatDate(range.min, true)} - ${formatDate(range.max, true)}`;
}

function toPeriodLabel(parts: PeriodParts, half: PeriodCycle = "I") {
  return `${MONTH_NAMES[parts.month - 1]} ${parts.year} ${half}`;
}

function isDateInPeriod(
  dateParts: ManilaDateParts,
  targetPeriod: PeriodParts,
): boolean {
  if (
    dateParts.year !== targetPeriod.year ||
    dateParts.month !== targetPeriod.month
  ) {
    return false;
  }
  if (!targetPeriod.half) return true;
  return targetPeriod.half === "I" ? dateParts.day <= 15 : dateParts.day >= 16;
}

function currentMonthName() {
  const now = getManilaDateParts(new Date());
  if (!now) return "";
  return toPeriodLabel(now, now.day <= 15 ? "I" : "II");
}

function parseSectionValue(value: string) {
  const match = value.trim().match(/^(.+?)\s+(\d+)\s*-?\s*([A-D])$/i);
  return match
    ? {
        program: match[1].trim().toUpperCase(),
        year: match[2],
        section: match[3].toUpperCase(),
      }
    : { program: "", year: "", section: "" };
}

function getTeachingLoadSectionLabel(index: number) {
  if (index === 0) return "3";

  let suffix = "";
  let value = index - 1;
  while (value >= 0) {
    suffix = String.fromCharCode(97 + (value % 26)) + suffix;
    value = Math.floor(value / 26) - 1;
  }
  return `3${suffix}`;
}

export type DbCourse = {
  id: string;
  code: string;
  title: string;
  units: number;
  department_name?: string;
  description?: string;
  allocations?: AllocatedCourseAllocation[];
};

function findAllocatedCourseSection(
  course: DbCourse | undefined,
  item: MeetTeachingLoadAutofill,
): AllocatedCourseAllocation | undefined {
  const allocationMap = new Map<string, AllocatedCourseAllocation>();
  for (const allocation of course?.allocations ?? []) {
    const key = [
      allocation.program_code,
      allocation.year_level,
      allocation.section,
    ]
      .join("|")
      .toUpperCase();
    if (!allocationMap.has(key)) allocationMap.set(key, allocation);
  }
  const allocations = Array.from(allocationMap.values());
  if (allocations.length === 0) return undefined;

  const requestedSection = item.section.trim().toUpperCase();
  if (requestedSection) {
    const parsedSection = parseSectionValue(requestedSection);
    if (parsedSection.program) {
      const exactMatch = allocations.find(
        (allocation) =>
          allocation.program_code.trim().toUpperCase() ===
            parsedSection.program &&
          String(allocation.year_level) === parsedSection.year &&
          allocation.section.trim().toUpperCase() === parsedSection.section,
      );
      if (exactMatch) return exactMatch;
    }

    const exactMatches = allocations.filter((allocation) => {
      const sectionLabel =
        `${allocation.program_code} ${allocation.year_level}-${allocation.section}`
          .trim()
          .toUpperCase();
      const yearSection =
        `${allocation.year_level}-${allocation.section}`.toUpperCase();
      return (
        sectionLabel === requestedSection ||
        yearSection === requestedSection ||
        allocation.section.trim().toUpperCase() === requestedSection
      );
    });
    if (exactMatches.length === 1) return exactMatches[0];
  }

  const meetingDay = item.meetingDay.trim().slice(0, 3).toUpperCase();
  const dayMatches = allocations.filter((allocation) =>
    allocation.schedules?.some(
      (schedule) =>
        schedule.day_of_week.trim().slice(0, 3).toUpperCase() === meetingDay,
    ),
  );
  const meetingRange = parseTimeRange(item.meetingTime);
  const meetingStart = getClockMinutes(meetingRange.start);
  const meetingEnd = getClockMinutes(meetingRange.end);
  if (meetingStart !== null && meetingEnd !== null) {
    const timeMatches = dayMatches.filter((allocation) =>
      allocation.schedules?.some((schedule) => {
        if (
          schedule.day_of_week.trim().slice(0, 3).toUpperCase() !== meetingDay
        ) {
          return false;
        }
        const start = getClockMinutes(schedule.start_time);
        const end = getClockMinutes(schedule.end_time);
        return (
          start !== null &&
          end !== null &&
          start < meetingEnd &&
          end > meetingStart
        );
      }),
    );
    if (timeMatches.length === 1) return timeMatches[0];
  }
  if (dayMatches.length === 1) return dayMatches[0];
  return allocations.length === 1 ? allocations[0] : undefined;
}

export type ClassScheduleRow = {
  id: string;
  code: string;
  section: string;
  units: number | string;
  days: string;
  time: string;
  campus: string;
};

export type CourseBlock = {
  id: string;
  courseId?: string;
  code: string;
  title: string;
  units: number | string;
  datesHeld: string;
  topics: string;
  tasks: string;
  rows: ClassScheduleRow[];
};

type DayTimeDraft = { start: string; end: string };

type ClassRowDraft = {
  code: string;
  program: string;
  year: string;
  section: string;
  campus: string;
  dayTimes: Record<string, DayTimeDraft>;
  units: string;
  days: string[];
};

const emptyClassRow: ClassRowDraft = {
  code: "",
  program: "",
  year: "",
  section: "",
  campus: "CONGRESS",
  dayTimes: {
    MON: { start: "", end: "" },
    THU: { start: "", end: "" },
  },
  units: "5",
  days: ["MON", "THU"],
};

const DAYS_OPTIONS = [
  { label: "MON", value: "MON" },
  { label: "TUE", value: "TUE" },
  { label: "WED", value: "WED" },
  { label: "THU", value: "THU" },
  { label: "FRI", value: "FRI" },
  { label: "SAT", value: "SAT" },
  { label: "SUN", value: "SUN" },
];

const MAX_HOURS_PER_DAY = 3;
const MIN_HOURS_PER_DAY = 2;
const CLASS_ROW_DEFAULT_HOURS: Record<number, number[]> = {
  2: [2],
  3: [3],
  4: [3, 1],
  5: [3, 2],
  6: [3, 3],
};

function sortScheduleDays(days: string[]) {
  const dayOrder = DAYS_OPTIONS.map((day) => day.value);
  return [...days].sort((a, b) => dayOrder.indexOf(a) - dayOrder.indexOf(b));
}

function getDefaultClassRowHours(units: string): number[] | null {
  const numericUnits = Number(units);
  return Number.isInteger(numericUnits)
    ? (CLASS_ROW_DEFAULT_HOURS[numericUnits] ?? null)
    : null;
}

function formatTime(time: string) {
  if (!time) return "";
  const match = time.match(/^(\d{2}):(\d{2})$/);
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return "";
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${match[2]} ${period}`;
}

function isValidTimeValue(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function getClockMinutes(time: string): number | null {
  if (!isValidTimeValue(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatClockMinutes(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(
    normalized % 60,
  ).padStart(2, "0")}`;
}

function getClassRowDurationMinutes(time?: DayTimeDraft): number | null {
  if (!time) return null;
  const start = getClockMinutes(time.start);
  const end = getClockMinutes(time.end);
  if (start === null || end === null || end <= start) return null;
  return end - start;
}

function recomputeClassRowDefaultEnds(draft: ClassRowDraft): ClassRowDraft {
  const defaultHours = getDefaultClassRowHours(draft.units);
  if (!defaultHours) return draft;

  const orderedDays = sortScheduleDays(draft.days);
  const dayTimes = { ...draft.dayTimes };
  orderedDays.forEach((day, index) => {
    const hours = defaultHours[index];
    const times = dayTimes[day];
    if (hours === undefined || !times || !isValidTimeValue(times.start)) {
      return;
    }

    const startMinutes = getClockMinutes(times.start);
    if (startMinutes === null) return;
    dayTimes[day] = {
      ...times,
      end: formatClockMinutes(startMinutes + hours * 60),
    };
  });

  return { ...draft, dayTimes };
}

function updateClassRowStartTime(
  draft: ClassRowDraft,
  day: string,
  start: string,
): ClassRowDraft {
  const dayTimes = {
    ...draft.dayTimes,
    [day]: { ...(draft.dayTimes[day] ?? { start: "", end: "" }), start },
  };
  const nextDraft = { ...draft, dayTimes };
  const defaultHours = getDefaultClassRowHours(draft.units);
  const dayIndex = sortScheduleDays(draft.days).indexOf(day);
  const hours = defaultHours?.[dayIndex];
  if (hours === undefined) return nextDraft;

  const startMinutes = getClockMinutes(start);
  return {
    ...nextDraft,
    dayTimes: {
      ...dayTimes,
      [day]: {
        ...dayTimes[day],
        end:
          startMinutes === null
            ? ""
            : formatClockMinutes(startMinutes + hours * 60),
      },
    },
  };
}

function updateClassRowEndTime(
  draft: ClassRowDraft,
  day: string,
  end: string,
): ClassRowDraft {
  const dayTimes = {
    ...draft.dayTimes,
    [day]: { ...(draft.dayTimes[day] ?? { start: "", end: "" }), end },
  };
  const nextDraft = { ...draft, dayTimes };
  if (draft.days.length !== 2 || !getDefaultClassRowHours(draft.units)) {
    return nextDraft;
  }

  const editedTime = dayTimes[day];
  const duration = getClassRowDurationMinutes(editedTime);
  const totalMinutes = Number(draft.units) * 60;
  if (duration === null || duration > totalMinutes) return nextDraft;

  const otherDay = draft.days.find((selectedDay) => selectedDay !== day);
  const otherTime = otherDay ? dayTimes[otherDay] : undefined;
  const otherStart = otherTime ? getClockMinutes(otherTime.start) : null;
  if (!otherDay || !otherTime || otherStart === null) return nextDraft;

  const remainingMinutes = totalMinutes - duration;
  return {
    ...nextDraft,
    dayTimes: {
      ...dayTimes,
      [otherDay]: {
        ...otherTime,
        end: formatClockMinutes(otherStart + remainingMinutes),
      },
    },
  };
}

function getClassRowScheduleIssue(draft: ClassRowDraft): string | null {
  const defaultHours = getDefaultClassRowHours(draft.units);
  if (defaultHours && draft.days.length !== defaultHours.length) {
    const requiredDays = defaultHours.length;
    return `${draft.units} units needs ${requiredDays} ${
      requiredDays === 1 ? "day" : "days"
    }.`;
  }

  let totalMinutes = 0;
  for (const day of sortScheduleDays(draft.days)) {
    const time = draft.dayTimes[day];
    if (!time || !isValidTimeValue(time.start) || !isValidTimeValue(time.end)) {
      return "Enter valid start and end times for each selected day.";
    }

    const start = getClockMinutes(time.start);
    const end = getClockMinutes(time.end);
    if (start === null || end === null || end <= start) {
      return `${day}: End Time must be after Start Time; overnight times are not allowed.`;
    }

    const duration = end - start;
    if (defaultHours && duration > MAX_HOURS_PER_DAY * 60) {
      return `${day}: duration cannot exceed ${MAX_HOURS_PER_DAY} hours.`;
    }
    if (defaultHours) totalMinutes += duration;
  }

  if (defaultHours && totalMinutes !== Number(draft.units) * 60) {
    return `Total time must equal ${draft.units} hours.`;
  }
  return null;
}

function getClassRowDurationSummary(draft: ClassRowDraft) {
  const dayDurations = sortScheduleDays(draft.days).map((day) =>
    getClassRowDurationMinutes(draft.dayTimes[day]),
  );
  const totalMinutes = dayDurations.reduce<number>(
    (total, duration) =>
      total + (duration !== null && duration > 0 ? duration : 0),
    0,
  );
  const formatHours = (minutes: number | null) =>
    minutes === null ? "—" : String(Number((minutes / 60).toFixed(2)));
  return {
    total: formatHours(totalMinutes),
    breakdown: dayDurations.map(formatHours).join(" + ") || "—",
  };
}

function getShortDayWarnings(draft: ClassRowDraft): string[] {
  return sortScheduleDays(draft.days).flatMap((day) => {
    const duration = getClassRowDurationMinutes(draft.dayTimes[day]);
    return duration !== null && duration < MIN_HOURS_PER_DAY * 60
      ? [`${day} is shorter than ${MIN_HOURS_PER_DAY} hours.`]
      : [];
  });
}

function formatMeetingClock(value: string) {
  const match = value.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute > 59) return "";
  return formatTime(`${String(hour).padStart(2, "0")}:${match[2]}`);
}

function parseTimeRange(value: string) {
  const firstRange = value.split("|")[0]?.trim() ?? "";
  const match = firstRange.match(
    /^(\d{1,2}):(\d{2})\s*(AM|PM)?\s*[–-]\s*(\d{1,2}):(\d{2})\s*(AM|PM)?$/i,
  );
  if (!match) return { start: "", end: "" };

  const [
    ,
    startHourText,
    startMinute,
    startMeridiem,
    endHourText,
    endMinute,
    endMeridiem,
  ] = match;
  const endHour = Number(endHourText);
  let startPeriod = startMeridiem?.toUpperCase() ?? endMeridiem?.toUpperCase();
  const endPeriod = endMeridiem?.toUpperCase() ?? startMeridiem?.toUpperCase();
  if (!startMeridiem && endPeriod) {
    const isAcrossMeridiem = Number(startHourText) > endHour;
    startPeriod = isAcrossMeridiem
      ? endPeriod === "PM"
        ? "AM"
        : "PM"
      : endPeriod;
  }

  const to24Hour = (
    hourText: string,
    minuteText: string,
    meridiem?: string,
  ) => {
    let hour = Number(hourText);
    if (meridiem) {
      if (hour < 1 || hour > 12) return "";
      hour = (hour % 12) + (meridiem === "PM" ? 12 : 0);
    } else if (hour > 23) {
      return "";
    }
    const minute = Number(minuteText);
    if (minute > 59) return "";
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  };

  return {
    start: to24Hour(startHourText, startMinute, startPeriod),
    end: to24Hour(endHourText, endMinute, endPeriod),
  };
}

function isValidClassRowDraft(draft: ClassRowDraft) {
  return (
    Boolean(draft.program.trim()) &&
    Boolean(draft.year) &&
    Boolean(draft.section) &&
    draft.days.length > 0 &&
    draft.days.every((day) => {
      const time = draft.dayTimes[day];
      if (!time) return false;
      return (
        isValidTimeValue(time.start) &&
        isValidTimeValue(time.end) &&
        time.end > time.start
      );
    }) &&
    getClassRowScheduleIssue(draft) === null
  );
}

function normalizePeriodLabel(value: string, defaultYear?: number) {
  const parts = parsePeriodLabel(value, defaultYear);
  return parts ? toPeriodLabel(parts, parts.half ?? "I") : currentMonthName();
}

function hasActiveSubmissionStatus(record: any): boolean {
  const status = String(
    record?.status ??
      record?.submission_status ??
      record?.record?.status ??
      record?.record?.submission_status ??
      "",
  )
    .trim()
    .toLowerCase();
  return !["rejected", "returned", "disapproved", "declined"].includes(status);
}

function getApiErrorDetails(reason: unknown): {
  status?: number;
  message?: string;
} {
  if (
    typeof reason !== "object" ||
    reason === null ||
    !("response" in reason)
  ) {
    return {};
  }
  const response = reason.response;
  if (typeof response !== "object" || response === null) return {};
  const status =
    "status" in response && typeof response.status === "number"
      ? response.status
      : undefined;
  const data = "data" in response ? response.data : undefined;
  const message =
    typeof data === "object" &&
    data !== null &&
    "message" in data &&
    typeof data.message === "string"
      ? data.message
      : undefined;
  return { status, message };
}

function getHeldDates(value: string) {
  return value
    .split(",")
    .map((date) => date.trim())
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
}

function formatHeldDate(date: string) {
  if (!date || typeof date !== "string" || !date.includes("-")) {
    return date || "";
  }
  const [year, month, day] = date.split("-");
  const monthName = MONTH_NAMES[Number(month) - 1]?.slice(0, 3);
  return monthName ? `${monthName} ${Number(day)}, ${year}` : date;
}

export function parseTablesToCourseBlocks(
  tables?: any[],
  defaultTopics?: string,
  defaultTasks?: string,
  defaultCampus = "CONGRESS",
): CourseBlock[] {
  if (!tables || !Array.isArray(tables) || tables.length === 0) {
    return [];
  }
  return tables.map((tbl, idx) => {
    const fullTitle = tbl.title || `Course ${idx + 1}`;
    let code = "";
    let title = fullTitle;
    if (fullTitle.includes("—")) {
      const parts = fullTitle.split("—");
      code = parts[0].trim();
      title = parts.slice(1).join("—").trim();
    } else if (fullTitle.includes(" - ")) {
      const parts = fullTitle.split(" - ");
      code = parts[0].trim();
      title = parts.slice(1).join(" - ").trim();
    } else if (tbl.rows?.[0]?.[0]) {
      code = String(tbl.rows[0][0]).trim();
    }

    const rows: ClassScheduleRow[] = Array.isArray(tbl.rows)
      ? tbl.rows.map((row: any, rIdx: number) => ({
          id: `row_rev_${idx}_${rIdx}_${Math.random().toString(36).substring(2, 6)}`,
          code: String(row[0] || code || ""),
          section: String(row[1] || ""),
          units: row[2] ?? 3,
          days: String(row[3] || "MON | THU"),
          time: String(row[4] || ""),
          campus: String(row[5] || defaultCampus),
        }))
      : [];

    return {
      id: `course_rev_${idx}_${Date.now()}`,
      code,
      title: title || fullTitle,
      units: rows[0]?.units ?? 3,
      datesHeld: tbl.datesHeld || tbl.meta || "",
      topics: tbl.topics || defaultTopics || "",
      tasks: tbl.tasks || defaultTasks || "",
      rows:
        rows.length > 0
          ? rows
          : [
              {
                id: `row_rev_${idx}_default`,
                code,
                section: "",
                units: 3,
                days: "MON | THU",
                time: "",
                campus: defaultCampus,
              },
            ],
    };
  });
}

export default function ProfSubmit() {
  const { data, loading } = useResource<{ default_campus?: string }>(
    "/users/me/profile",
    {},
  );
  if (loading) return <p className="p-4 text-sm">Loading professor profile?</p>;
  return <SubmissionForm defaultCampus={data?.default_campus || "CONGRESS"} />;
}

function SubmissionForm({ defaultCampus }: { defaultCampus: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { data: curriculumOptions } = useResource<{
    campuses?: string[];
    years?: string[];
    sections?: string[];
  }>("/curriculum/options", {});
  const campusOptions = useMemo(
    () =>
      curriculumOptions?.campuses?.length
        ? curriculumOptions.campuses
        : ["CONGRESS", "SOUTH", "CAMARIN", "BAGONG SILANG"],
    [curriculumOptions?.campuses],
  );
  const yearOptions = useMemo(
    () =>
      curriculumOptions?.years?.length
        ? curriculumOptions.years
        : ["1", "2", "3", "4"],
    [curriculumOptions?.years],
  );
  const sectionOptions = useMemo(
    () =>
      curriculumOptions?.sections?.length
        ? curriculumOptions.sections
        : ["A", "B", "C", "D"],
    [curriculumOptions?.sections],
  );
  const { data: rawArStages } = useResource<
    {
      stage_key: string;
      label: string;
      role_name?: string;
      stage_order: number;
      document_type?: string;
      is_active?: boolean;
    }[]
  >("/approvals/stages?document_type=AR", []);
  const initialStage = useMemo(() => {
    const stages = (Array.isArray(rawArStages) ? rawArStages : [])
      .filter(
        (s) =>
          s.is_active !== false &&
          (!s.document_type ||
            s.document_type === "AR" ||
            s.document_type === "ALL"),
      )
      .sort((a, b) => a.stage_order - b.stage_order);
    return (
      stages[0] ?? {
        stage_key: "AR-AP-STG-1",
        label: "Checker",
        role_name: "Checker",
        stage_order: 1,
      }
    );
  }, [rawArStages]);

  const reviseSubmission = (location.state as any)?.reviseSubmission;
  const [isRevision, setIsRevision] = useState<boolean>(
    Boolean(reviseSubmission),
  );
  const [revisionRef, setRevisionRef] = useState<string>(
    reviseSubmission?.record?.reference || reviseSubmission?.id || "",
  );
  const [revisionReason, setRevisionReason] = useState<string>(
    reviseSubmission?.record?.remark || reviseSubmission?.remark || "",
  );
  const [revisionReviewer, setRevisionReviewer] = useState<string>(
    reviseSubmission?.record?.reviewer ||
      reviseSubmission?.stage ||
      "Faculty Checker",
  );

  const [period, setPeriod] = useState(() =>
    normalizePeriodLabel(
      reviseSubmission?.period ||
        reviseSubmission?.record?.period ||
        currentMonthName(),
      getSubmissionYear(reviseSubmission),
    ),
  );
  const revisionPeriod = isRevision
    ? normalizePeriodLabel(
        reviseSubmission?.period || reviseSubmission?.record?.period || period,
        getSubmissionYear(reviseSubmission),
      )
    : null;
  const [availablePeriods, setAvailablePeriods] = useState<string[]>([]);
  const [submittedPeriods, setSubmittedPeriods] = useState<Set<string>>(
    () => new Set(),
  );
  const [monthsLoading, setMonthsLoading] = useState(true);
  const [facultyName, setFacultyName] = useState(
    reviseSubmission?.record?.facultyName || user.name.toUpperCase(),
  );
  const [facultyNumber, setFacultyNumber] = useState(
    reviseSubmission?.record?.facultyNumber || "",
  );
  const [college, setCollege] = useState(
    reviseSubmission?.record?.college || (user as any)?.department || "",
  );

  // Database courses state
  const [availableCourses, setAvailableCourses] = useState<DbCourse[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [isAddCourseModalOpen, setIsAddCourseModalOpen] = useState(false);
  const [programCodes, setProgramCodes] = useState<string[]>([]);

  // Build half-month options from all months represented by AR or MEET data.
  const loadAvailableMonths = async () => {
    try {
      const monthSet = new Set<string>();
      let mostRecentMeetingPeriod: string | null = null;
      let mostRecentMeetingTime = 0;

      // 1. Gather months from meeting data
      try {
        const meetings = await fetchMeetingsFromDb(user?.email);
        meetings.forEach((m) => {
          const rawDate = m.meeting_date || m.started_at || m.created_at;
          if (rawDate) {
            const parts = getManilaDateParts(rawDate);
            if (parts) {
              monthSet.add(`${parts.year}-${parts.month}`);
              const time = new Date(
                Date.UTC(parts.year, parts.month - 1, parts.day),
              ).getTime();
              if (time > mostRecentMeetingTime) {
                mostRecentMeetingTime = time;
                mostRecentMeetingPeriod = toPeriodLabel(
                  parts,
                  parts.day <= 15 ? "I" : "II",
                );
              }
            }
          }
        });
      } catch {
        /* ignore meet fetch errors */
      }

      // 2. Gather months from existing AR submissions
      const submitted = new Set<string>();
      try {
        const arEndpoint = user?.email
          ? `/professor/accomplishment-reports?email=${encodeURIComponent(user.email)}`
          : "/professor/accomplishment-reports";
        const arRecords = await loadResource(arEndpoint, []);
        const records = Array.isArray(arRecords) ? arRecords : [];
        records.forEach((r: any) => {
          const p = r?.period || r?.record?.period;
          if (p && typeof p === "string") {
            const parts = parsePeriodLabel(p, getSubmissionYear(r));
            if (parts) {
              monthSet.add(`${parts.year}-${parts.month}`);
              if (parts.half && hasActiveSubmissionStatus(r)) {
                submitted.add(toPeriodLabel(parts, parts.half));
              }
            }
          }
        });
        setSubmittedPeriods(submitted);
      } catch {
        setSubmittedPeriods(new Set());
      }

      const current = getManilaDateParts(new Date());
      if (current) monthSet.add(`${current.year}-${current.month}`);
      const periods = Array.from(monthSet)
        .map((key) => key.split("-").map(Number))
        .sort(([yearA, monthA], [yearB, monthB]) =>
          yearA === yearB ? monthA - monthB : yearA - yearB,
        )
        .flatMap(([year, month]) => [
          toPeriodLabel({ year, month }, "I"),
          toPeriodLabel({ year, month }, "II"),
        ]);
      setAvailablePeriods(periods);

      const currentPeriod = normalizePeriodLabel(period);
      const defaultPeriod =
        mostRecentMeetingPeriod && periods.includes(mostRecentMeetingPeriod)
          ? mostRecentMeetingPeriod
          : currentMonthName();

      setPeriod((prev) => {
        if (reviseSubmission?.period || reviseSubmission?.record?.period) {
          return currentPeriod;
        }
        if (prev && periods.includes(prev) && prev !== currentMonthName()) {
          return prev;
        }
        return defaultPeriod || periods[0] || "";
      });
    } catch {
      setAvailablePeriods([]);
      setSubmittedPeriods(new Set());
    } finally {
      setMonthsLoading(false);
    }
  };

  useEffect(() => {
    void loadAvailableMonths();
  }, [user?.email]);

  const syncGeneration = useRef(0);

  // Auto-fill courses from Google Meet data when the selected period changes.
  useEffect(() => {
    if (monthsLoading || !period) return;
    const selectedPeriod = parsePeriodLabel(period);
    if (!selectedPeriod) return;

    if (
      isRevision &&
      revisionPeriod &&
      revisionPeriod === normalizePeriodLabel(period)
    ) {
      return;
    }

    let cancelled = false;
    const runAutoFill = async () => {
      try {
        const meetings = await fetchMeetingsFromDb(user?.email);

        if (cancelled) return;
        const filtered = meetings.filter((m) => {
          const rawDate = m.meeting_date || m.started_at || m.created_at;
          if (!rawDate) return false;
          const date = getManilaDateParts(rawDate);
          if (!date) return false;
          return isDateInPeriod(date, selectedPeriod);
        });

        if (filtered.length === 0) {
          return;
        }

        // Convert SavedMeetingRecord[] → MeetTeachingLoadAutofill[]
        const autofillItems: MeetTeachingLoadAutofill[] = filtered.map((m) => {
          const courseRaw = m.course || m.name || "";
          const parsed = parseCourseString(courseRaw, availableCourses);
          const rawDate = m.meeting_date || m.started_at || m.created_at || "";
          const dateParts = getManilaDateParts(rawDate);
          const meetingDate = dateParts
            ? new Date(dateParts.year, dateParts.month - 1, dateParts.day)
            : new Date(Number.NaN);
          const meetDateStr = dateParts
            ? `${dateParts.year}-${String(dateParts.month).padStart(2, "0")}-${String(dateParts.day).padStart(2, "0")}`
            : "";
          let startTime = m.start_time ? formatMeetingClock(m.start_time) : "";
          let endTime = m.end_time ? formatMeetingClock(m.end_time) : "";
          if (!startTime && m.started_at) {
            const sDate = new Date(m.started_at);
            if (!isNaN(sDate.getTime())) startTime = formatTime12(sDate);
          }
          if (!endTime && m.ended_at) {
            const eDate = new Date(m.ended_at);
            if (!isNaN(eDate.getTime())) endTime = formatTime12(eDate);
          }
          let meetingTime = "";
          if (startTime && endTime) {
            meetingTime = `${startTime} – ${endTime}`;
          } else if (startTime) {
            meetingTime = startTime;
          }

          return {
            id: m.id,
            meetingId: m.id,
            userEmail: user?.email,
            userId: user?.id,
            courseCode: parsed.courseCode,
            courseTitle: parsed.courseTitle,
            section: parsed.section,
            units: parsed.units,
            meetingDate: meetDateStr || m.meeting_date,
            meetingDay: getDayAbbrev(meetingDate),
            meetingTime,
            meetingCode: m.meeting_code || `MEET-${m.id}`,
            durationMinutes: m.duration_minutes ?? 0,
            topics:
              m.info ||
              `${parsed.courseCode} ONLINE CLASS LECTURE & DISCUSSION`,
            tasks: "Lecture and Discussion, Activity",
            campus: m.campus || defaultCampus,
            createdAt: m.created_at || new Date().toISOString(),
          };
        });

        applyMeetAutofill(autofillItems);
      } catch (err) {
        console.warn("Auto-fill from Meet failed:", err);
      }
    };

    void runAutoFill();
    return () => {
      cancelled = true;
    };
  }, [period, user?.email, monthsLoading, availableCourses.length]);

  // Course blocks in report
  const initialCourses = useMemo(() => {
    if (reviseSubmission?.record?.tables) {
      const parsed = parseTablesToCourseBlocks(
        reviseSubmission.record.tables,
        reviseSubmission.record.topics,
        reviseSubmission.record.tasks,
        defaultCampus,
      );
      if (parsed.length > 0) return parsed;
    }
    return [];
  }, [reviseSubmission, defaultCampus]);

  const [courses, setCourses] = useState<CourseBlock[]>(initialCourses);
  const [heldDateErrors, setHeldDateErrors] = useState<Record<string, string>>(
    {},
  );

  useEffect(() => {
    if (reviseSubmission) {
      setIsRevision(true);
      setRevisionRef(
        reviseSubmission.record?.reference || reviseSubmission.id || "",
      );
      setRevisionReason(
        reviseSubmission.record?.remark ||
          reviseSubmission.remark ||
          "Returned for faculty correction. Please review entries and resubmit.",
      );
      setRevisionReviewer(
        reviseSubmission.record?.reviewer ||
          reviseSubmission.stage ||
          "Faculty Checker",
      );
      if (reviseSubmission.period || reviseSubmission.record?.period) {
        setPeriod(
          normalizePeriodLabel(
            reviseSubmission.period || reviseSubmission.record?.period,
            getSubmissionYear(reviseSubmission),
          ),
        );
      }
      if (reviseSubmission.record?.facultyName) {
        setFacultyName(reviseSubmission.record.facultyName);
      }
      if (reviseSubmission.record?.facultyNumber) {
        setFacultyNumber(reviseSubmission.record.facultyNumber);
      }
      if (reviseSubmission.record?.college) {
        setCollege(reviseSubmission.record.college);
      }
      const saved = reviseSubmission.record;
      setNotes(saved?.notes ?? "");
      setFieldOverrides(saved?.fieldOverrides ?? saved?.templateFields ?? {});
      if (saved?.attachmentFiles?.length) {
        setAttachments(saved.attachmentFiles);
      } else if (saved?.attachment && saved.attachment !== "None") {
        setAttachments(
          String(saved.attachment)
            .split(", ")
            .map((name) => ({ name })),
        );
      }
      const parsed = parseTablesToCourseBlocks(
        reviseSubmission.record?.tables,
        reviseSubmission.record?.topics,
        reviseSubmission.record?.tasks,
        defaultCampus,
      );
      if (parsed.length > 0) {
        setCourses(parsed);
      }
    }
  }, [reviseSubmission, defaultCampus]);

  useEffect(() => {
    if (monthsLoading) return;

    const activePeriod = isRevision ? (revisionPeriod ?? period) : period;
    const dateRange = getPeriodDateRange(activePeriod);
    if (!dateRange) return;

    setCourses((currentCourses) => {
      let changed = false;
      const filteredCourses = currentCourses.map((course) => {
        const heldDates = getHeldDates(course.datesHeld);
        const datesInPeriod = heldDates.filter(
          (date) => date >= dateRange.min && date <= dateRange.max,
        );
        if (datesInPeriod.length === heldDates.length) return course;

        changed = true;
        return { ...course, datesHeld: datesInPeriod.join(",") };
      });

      return changed ? filteredCourses : currentCourses;
    });
    setHeldDateErrors({});
  }, [isRevision, monthsLoading, period, revisionPeriod]);

  // Class modal state
  const [classModalCourseId, setClassModalCourseId] = useState<string | null>(
    null,
  );
  const [pendingCourse, setPendingCourse] = useState<DbCourse | null>(null);
  const [classRowDraft, setClassRowDraft] =
    useState<ClassRowDraft>(emptyClassRow);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);

  const modalCourseAllocations = useMemo(() => {
    const code = classRowDraft.code.trim().toUpperCase();
    const matched = availableCourses.find((c) => c.code.toUpperCase() === code);
    if (matched?.allocations?.length) return matched.allocations;
    return availableCourses.flatMap((c) => c.allocations ?? []);
  }, [availableCourses, classRowDraft.code]);

  const modalProgramOptions = useMemo(() => {
    const fromAlloc = Array.from(
      new Set(
        modalCourseAllocations
          .map((a) => a.program_code.trim().toUpperCase())
          .filter(Boolean),
      ),
    ).sort();
    const base = fromAlloc.length ? fromAlloc : programCodes;
    const cur = classRowDraft.program.trim().toUpperCase();
    return cur && !base.includes(cur) ? [cur, ...base] : base;
  }, [modalCourseAllocations, programCodes, classRowDraft.program]);

  const modalYearOptions = useMemo(() => {
    const selectedProg = classRowDraft.program.trim().toUpperCase();
    const filtered = selectedProg
      ? modalCourseAllocations.filter(
          (a) => a.program_code.trim().toUpperCase() === selectedProg,
        )
      : modalCourseAllocations;
    const fromAlloc = Array.from(
      new Set(
        filtered
          .map((a) => String(a.year_level))
          .filter((y) => y && y !== "0"),
      ),
    ).sort((a, b) => Number(a) - Number(b));
    const base = fromAlloc.length ? fromAlloc : yearOptions;
    const cur = classRowDraft.year.trim();
    return cur && !base.includes(cur) ? [cur, ...base] : base;
  }, [modalCourseAllocations, yearOptions, classRowDraft.program, classRowDraft.year]);

  const modalSectionOptions = useMemo(() => {
    const selectedProg = classRowDraft.program.trim().toUpperCase();
    const selectedYear = classRowDraft.year.trim();
    const filtered = modalCourseAllocations.filter((a) => {
      if (selectedProg && a.program_code.trim().toUpperCase() !== selectedProg)
        return false;
      if (selectedYear && String(a.year_level) !== selectedYear) return false;
      return true;
    });
    const fromAlloc = Array.from(
      new Set(
        filtered
          .map((a) => a.section.trim().toUpperCase())
          .filter(Boolean),
      ),
    ).sort();
    const base = fromAlloc.length ? fromAlloc : sectionOptions;
    const cur = classRowDraft.section.trim().toUpperCase();
    return cur && !base.includes(cur) ? [cur, ...base] : base;
  }, [
    modalCourseAllocations,
    sectionOptions,
    classRowDraft.program,
    classRowDraft.year,
    classRowDraft.section,
  ]);

  // File & notes
  const [notes, setNotes] = useState("");
  const [attachments, setAttachments] = useState<
    Array<{
      name: string;
      mimetype?: string;
      size?: number;
      content?: string;
    }>
  >([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleAttachmentSelect = async (
    fileList: FileList | File[] | null | undefined,
  ) => {
    if (!fileList || fileList.length === 0) return;
    const maxFiles = 5;
    const maxBytes = 5 * 1024 * 1024;
    const allowedExts = new Set(["pdf", "docx", "xls", "xlsx", "jpg", "png"]);

    const incoming = Array.from(fileList);
    const remainingSlots = maxFiles - attachments.length;
    if (remainingSlots <= 0) {
      setAttachmentError("Maximum of 5 supporting attachments reached.");
      return;
    }

    const errors: string[] = [];
    const added: Array<{
      name: string;
      mimetype: string;
      size: number;
      content: string;
    }> = [];

    for (const file of incoming.slice(0, remainingSlots)) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!allowedExts.has(ext)) {
        errors.push(
          `${file.name}: unsupported type (PDF, DOCX, XLS, XLSX, JPG, PNG only).`,
        );
        continue;
      }
      if (file.size > maxBytes) {
        errors.push(`${file.name}: exceeds 5 MB limit.`);
        continue;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        added.push({
          name: file.name,
          mimetype: file.type || "application/octet-stream",
          size: file.size,
          content: bytesToBase64(bytes),
        });
      } catch {
        errors.push(`${file.name}: unable to read file.`);
      }
    }

    if (incoming.length > remainingSlots) {
      errors.push("Only up to 5 attachments can be added.");
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added].slice(0, maxFiles));
    }
    setAttachmentError(errors.length > 0 ? errors.join(" ") : null);
  };
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [aiReviewLoading, setAiReviewLoading] = useState(false);
  const [aiReviewError, setAiReviewError] = useState<string | null>(null);
  const [aiReviewSummary, setAiReviewSummary] = useState<string | null>(null);
  const [aiReviewIssues, setAiReviewIssues] = useState<AiReviewIssue[]>([]);
  const aiAbortRef = useRef<AbortController | null>(null);
  const lastAiPayloadKeyRef = useRef<string>("");
  const { preferences: appPrefs } = useAppPreferences();

  const aiReviewPayload = useMemo(
    () => ({
      period,
      college,
      notes,
      courses: courses.map((course) => ({
        id: course.id,
        code: course.code,
        title: course.title,
        units: course.units,
        datesHeld: course.datesHeld,
        topics: course.topics,
        tasks: course.tasks,
        rows: course.rows.map((row) => ({
          section: row.section,
          days: row.days,
          time: row.time,
          campus: row.campus,
        })),
      })),
      facultyPlan: appPrefs.aiReviewIncludeFacultyPlan
        ? availableCourses.map((plan) => ({
            code: plan.code,
            title: plan.title,
            units: plan.units,
            allocations: (plan.allocations ?? []).map((alloc) => ({
              section: `${alloc.program_code} ${alloc.year_level}-${alloc.section}`.trim(),
              units: alloc.course_units,
              classType: alloc.class_type,
              room: alloc.room,
              schedules: alloc.schedules.map((s) => ({
                day: s.day_of_week,
                startTime: s.start_time,
                endTime: s.end_time,
              })),
            })),
          }))
        : [],
      options: {
        checkTypos: appPrefs.aiCheckTypos,
        checkGrammar: appPrefs.aiCheckGrammar,
        checkConsistency: appPrefs.aiCheckConsistency,
        tone: appPrefs.aiReviewTone,
        ignoredWords: appPrefs.aiIgnoredWords,
      },
    }),
    [
      period,
      college,
      notes,
      courses,
      availableCourses,
      appPrefs.aiReviewIncludeFacultyPlan,
      appPrefs.aiCheckTypos,
      appPrefs.aiCheckGrammar,
      appPrefs.aiCheckConsistency,
      appPrefs.aiReviewTone,
      appPrefs.aiIgnoredWords,
    ],
  );

  const hasReviewableContent = useMemo(
    () =>
      notes.trim().length > 0 ||
      courses.some(
        (c) =>
          c.topics.trim().length > 0 ||
          c.tasks.trim().length > 0 ||
          c.datesHeld.trim().length > 0,
      ),
    [notes, courses],
  );

  const runAiReview = async (force = false) => {
    if (!appPrefs.aiEnabled) {
      if (force) {
        setAiReviewError("AI Assistant is disabled in App Preferences.");
      }
      return;
    }
    const payloadKey = JSON.stringify(aiReviewPayload);
    if (!force && payloadKey === lastAiPayloadKeyRef.current) return;

    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    setAiReviewLoading(true);
    setAiReviewError(null);
    try {
      const result = await reviewAccomplishmentReport(
        aiReviewPayload,
        controller.signal,
      );
      lastAiPayloadKeyRef.current = payloadKey;
      setAiReviewSummary(result.summary);
      setAiReviewIssues(result.issues);
    } catch (error: any) {
      if (
        error?.name === "CanceledError" ||
        error?.name === "AbortError" ||
        error?.code === "ERR_CANCELED"
      ) {
        return;
      }
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        "AI review is currently unavailable.";
      setAiReviewError(Array.isArray(msg) ? msg.join(" ") : String(msg));
    } finally {
      if (aiAbortRef.current === controller) {
        setAiReviewLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!hasReviewableContent || !appPrefs.aiEnabled || !appPrefs.aiAutoReview) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runAiReview(false);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    aiReviewPayload,
    hasReviewableContent,
    appPrefs.aiEnabled,
    appPrefs.aiAutoReview,
  ]);

  const applyAiFix = (issue: AiReviewIssue, index: number) => {
    if (!issue.suggestion) return;
    if (issue.field === "notes") {
      setNotes((prev) =>
        issue.original && prev.includes(issue.original)
          ? prev.replace(issue.original, issue.suggestion)
          : issue.suggestion,
      );
    } else if (
      issue.courseId &&
      (issue.field === "topics" ||
        issue.field === "tasks" ||
        issue.field === "datesHeld")
    ) {
      const targetField = issue.field;
      setCourses((prev) =>
        prev.map((course) => {
          if (course.id !== issue.courseId) return course;
          const current = course[targetField] ?? "";
          const updated =
            issue.original && current.includes(issue.original)
              ? current.replace(issue.original, issue.suggestion)
              : issue.suggestion;
          return { ...course, [targetField]: updated };
        }),
      );
    }
    setAiReviewIssues((prev) => prev.filter((_, i) => i !== index));
  };

  const dismissAiIssue = (index: number) => {
    setAiReviewIssues((prev) => prev.filter((_, i) => i !== index));
  };

  const getFieldAiIssues = (
    courseId: string | null,
    fields: AiIssueField[],
  ) =>
    aiReviewIssues
      .map((issue, index) => ({ issue, index }))
      .filter(({ issue }) => {
        if (courseId !== null && issue.courseId !== courseId) return false;
        if (courseId === null && issue.courseId !== null) return false;
        return fields.includes(issue.field);
      });
  const [askExportOpen, setAskExportOpen] = useState(false);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const pdfRef = useRef<HTMLDivElement | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewPdfBytes, setPreviewPdfBytes] = useState<Uint8Array | null>(
    null,
  );
  const [previewPdfLoading, setPreviewPdfLoading] = useState(false);
  const [previewPdfError, setPreviewPdfError] = useState<string | null>(null);
  const templateRef = useRef<Uint8Array | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicatePeriod, setDuplicatePeriod] = useState<string | null>(null);
  const [modalAnimate, setModalAnimate] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Animate modal in when it opens
  useEffect(() => {
    if (showDuplicateModal) {
      setModalAnimate(true);
    } else {
      setModalAnimate(false);
    }
  }, [showDuplicateModal]);

  // Google Meet Auto-Fill state
  const [autofillBanner, setAutofillBanner] = useState<{
    message: string;
    courseCode: string;
    details?: string;
  } | null>(null);
  const [isSyncingMeet, setIsSyncingMeet] = useState(false);

  // Core handler to apply autofilled info from Google Meet to Teaching Load courses
  const applyMeetAutofill = (items: MeetTeachingLoadAutofill[]) => {
    const selectedPeriod = parsePeriodLabel(period);

    // Strictly filter items to only those belonging to the selected period / month
    const validItems = selectedPeriod
      ? (items || []).filter((item) => {
          if (!item.meetingDate) return false;
          const parts = getManilaDateParts(item.meetingDate);
          return parts ? isDateInPeriod(parts, selectedPeriod) : false;
        })
      : items || [];

    if (validItems.length === 0) {
      return;
    }

    setCourses((prevCourses) => {
      const updated = [...prevCourses];

      for (const item of validItems) {
        const matchingDbCourse = availableCourses.find(
          (course) =>
            course.code.trim().toUpperCase() ===
            item.courseCode.trim().toUpperCase(),
        );
        const matchingAllocation = findAllocatedCourseSection(
          matchingDbCourse,
          item,
        );
        const courseCode = matchingDbCourse?.code || item.courseCode;
        const courseTitle =
          matchingDbCourse?.title ||
          item.courseTitle ||
          `${courseCode} ONLINE COURSE`;
        const courseUnits =
          matchingAllocation?.course_units ||
          item.units ||
          matchingDbCourse?.units ||
          3;
        const sectionLabel = matchingAllocation
          ? `${matchingAllocation.program_code} ${matchingAllocation.year_level}-${matchingAllocation.section}`
          : item.section;
        const itemTopicUpper = (
          item.topics || `${courseCode} ONLINE CLASS LECTURE & DISCUSSION`
        )
          .trim()
          .toUpperCase();
        const itemTaskFormatted =
          item.tasks && !item.tasks.includes("Room:")
            ? item.tasks
            : "Lecture and Discussion, Activity";

        const existingIdx = updated.findIndex(
          (c) =>
            c.code.trim().toUpperCase() === courseCode.trim().toUpperCase(),
        );

        if (existingIdx >= 0) {
          const ex = updated[existingIdx];
          // Only keep dates belonging to the selected period
          const currentDates = getHeldDates(ex.datesHeld).filter((d) => {
            if (!selectedPeriod) return true;
            const p = getManilaDateParts(d);
            return p ? isDateInPeriod(p, selectedPeriod) : true;
          });
          const newDates = currentDates.includes(item.meetingDate)
            ? currentDates
            : [...currentDates, item.meetingDate].sort();

          // 2. Topics Discussed (Must be uppercase to follow Photo Format)
          let nextTopics = ex.topics;
          if (!nextTopics || nextTopics.trim() === "") {
            nextTopics = itemTopicUpper;
          } else if (!nextTopics.toUpperCase().includes(itemTopicUpper)) {
            nextTopics = `${nextTopics} · ${itemTopicUpper}`;
          }

          // 3. Task/Activity Description (Follows standard "Lecture and Discussion, Activity" format)
          let nextTasks = ex.tasks;
          if (
            !nextTasks ||
            nextTasks.trim() === "" ||
            nextTasks.includes("Google Meet (Room:") ||
            nextTasks.includes("Duration:")
          ) {
            nextTasks = itemTaskFormatted;
          } else if (!nextTasks.includes(itemTaskFormatted)) {
            nextTasks = `${nextTasks} · ${itemTaskFormatted}`;
          }

          // 4. Class Section Row
          const rows = [...ex.rows];
          const isDummyRow =
            rows.length === 1 &&
            !rows[0].section.trim() &&
            Boolean(sectionLabel.trim());

          const rowIdx = rows.findIndex((row) => {
            const sameSection =
              isDummyRow ||
              row.section.trim().toUpperCase() ===
                sectionLabel.trim().toUpperCase();
            return (
              sameSection &&
              (!row.days.trim() ||
                row.days
                  .split("|")
                  .some(
                    (day) =>
                      day.trim().toUpperCase().slice(0, 3) === item.meetingDay,
                  ))
            );
          });

          if (rowIdx >= 0) {
            const targetDays = rows[rowIdx].days || item.meetingDay;
            const existingTimes = rows[rowIdx].time
              .split("|")
              .map((time) => time.trim());
            const formattedTime = targetDays
              .split("|")
              .map((day, index) => {
                if (
                  day.trim().toUpperCase().slice(0, 3) === item.meetingDay &&
                  item.meetingTime
                ) {
                  return item.meetingTime;
                }
                return existingTimes[index] || existingTimes[0];
              })
              .join(" | ");

            rows[rowIdx] = {
              ...rows[rowIdx],
              code: courseCode,
              section: sectionLabel || rows[rowIdx].section,
              units:
                matchingAllocation?.course_units ||
                item.units ||
                rows[rowIdx].units,
              days: targetDays,
              time: formattedTime || rows[rowIdx].time,
              campus: rows[rowIdx].campus || item.campus || defaultCampus,
            };
          } else {
            rows.push({
              id: `row_meet_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              code: courseCode,
              section: sectionLabel || "",
              units: courseUnits,
              days: item.meetingDay || "MON",
              time: item.meetingTime,
              campus: item.campus || defaultCampus,
            });
          }

          const nextTitle = ex.title.endsWith("ONLINE COURSE")
            ? courseTitle
            : ex.title || courseTitle;

          updated[existingIdx] = {
            ...ex,
            title: nextTitle,
            units: matchingAllocation?.course_units || ex.units,
            datesHeld: newDates.join(","),
            topics: nextTopics,
            tasks: nextTasks,
            rows,
          };
        } else {
          // ── Create new CourseBlock for this course ──
          const rowId = `row_meet_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
          const newRow: ClassScheduleRow = {
            id: rowId,
            code: courseCode,
            section: sectionLabel || "",
            units: courseUnits,
            days: item.meetingDay || "MON",
            time: item.meetingTime,
            campus: item.campus || defaultCampus,
          };

          const newCourseBlock: CourseBlock = {
            id: `course_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            courseId: matchingDbCourse?.id,
            code: courseCode,
            title: courseTitle,
            units: courseUnits,
            datesHeld: item.meetingDate || "",
            topics: itemTopicUpper,
            tasks: itemTaskFormatted,
            rows: [newRow],
          };

          updated.push(newCourseBlock);
        }
      }

      return updated;
    });

    const last = validItems[validItems.length - 1];
    setAutofillBanner({
      courseCode: last.courseCode,
      message: `Google Meet data synced (${period})`,
      details: `${validItems.length} session${validItems.length === 1 ? "" : "s"} auto-filled for ${period}.`,
    });

    clearPendingMeetTeachingLoadAutofills(user?.email || user?.id);
    recordAppliedMeetAutofills(validItems, user?.email || user?.id);
  };

  // Real-time listener & initial check for Google Meet autofills (scoped to authenticated professor)
  useEffect(() => {
    if (isRevision) return;
    const userKey = user?.email || user?.id;
    const pending = getPendingMeetTeachingLoadAutofills(userKey);
    if (pending && pending.length > 0) {
      const first = pending[0];
      const rawDate = first.meetingDate || first.createdAt;
      if (rawDate) {
        const parts = getManilaDateParts(rawDate);
        if (parts) {
          const targetPeriod = toPeriodLabel(
            parts,
            parts.day <= 15 ? "I" : "II",
          );
          if (targetPeriod !== period) {
            setCourses([]);
            setPeriod(targetPeriod);
          } else {
            applyMeetAutofill(pending);
          }
        }
      }
    }

    const handler = (e: Event) => {
      const customEvt = e as CustomEvent<MeetTeachingLoadAutofill>;
      if (customEvt.detail) {
        // Only accept if it belongs to this professor or is unscoped
        const evtDetail = customEvt.detail;
        if (
          !evtDetail.userEmail ||
          !user?.email ||
          evtDetail.userEmail.toLowerCase().trim() ===
            user.email.toLowerCase().trim()
        ) {
          const rawDate = evtDetail.meetingDate || evtDetail.createdAt;
          if (rawDate) {
            const parts = getManilaDateParts(rawDate);
            if (parts) {
              const targetPeriod = toPeriodLabel(
                parts,
                parts.day <= 15 ? "I" : "II",
              );
              if (targetPeriod !== period) {
                setCourses([]);
                setPeriod(targetPeriod);
                return;
              }
            }
          }
          applyMeetAutofill([evtDetail]);
        }
      }
    };

    window.addEventListener("aris:meet-autofill-added", handler);
    return () => {
      window.removeEventListener("aris:meet-autofill-added", handler);
    };
  }, [user?.email, user?.id, isRevision, period]);

  // Manual sync button to pull recent completed Google Meet session into teaching load for the selected period
  useEffect(() => {
    syncGeneration.current++;
    setIsSyncingMeet(false);
    return () => {
      syncGeneration.current++;
    };
  }, [period, user?.email]);

  const handleSyncFromGoogleMeet = async () => {
    const generation = ++syncGeneration.current;
    setIsSyncingMeet(true);
    try {
      const selectedPeriod = parsePeriodLabel(period);
      if (!selectedPeriod) {
        setIsSyncingMeet(false);
        return;
      }

      const userKey = user?.email || user?.id;
      // 1. Check pending in localStorage scoped to this professor and filter for selectedPeriod
      const pending = getPendingMeetTeachingLoadAutofills(userKey);
      const pendingForPeriod = pending.filter((item) => {
        const rawDate = item.meetingDate || item.createdAt;
        if (!rawDate) return false;
        const date = getManilaDateParts(rawDate);
        return date ? isDateInPeriod(date, selectedPeriod) : false;
      });

      // 2. Fetch completed meetings from DB scoped to this professor and filter for selectedPeriod
      const dbMeetings = await fetchMeetingsFromDb(user?.email);
      if (generation !== syncGeneration.current) return;
      const userEmailLower = (user?.email || "").toLowerCase().trim();
      const completedForPeriod = (dbMeetings || []).filter((m) => {
        const isFinished =
          m.status === "completed" || m.status === "summarized";
        if (!isFinished) return false;
        // Verify owner if professor_id or email is present on the record
        const matchesOwner =
          (m.professor_id && user?.id && m.professor_id === user.id) ||
          ((m as any).professor_email &&
            (m as any).professor_email.toLowerCase().trim() ===
              userEmailLower) ||
          !m.professor_id;
        if (!matchesOwner) return false;

        const rawDate = m.meeting_date || m.started_at || m.created_at;
        if (!rawDate) return false;
        const date = getManilaDateParts(rawDate);
        return date ? isDateInPeriod(date, selectedPeriod) : false;
      });

      // Convert DB meetings into MeetTeachingLoadAutofill
      const dbAutofillItems: MeetTeachingLoadAutofill[] =
        completedForPeriod.map((m) => {
          const courseRaw = m.course || m.name || "";
          const parsed = parseCourseString(courseRaw, availableCourses);
          const rawDate = m.meeting_date || m.started_at || m.created_at || "";
          const dateParts = getManilaDateParts(rawDate);
          const meetingDate = dateParts
            ? new Date(dateParts.year, dateParts.month - 1, dateParts.day)
            : new Date(Number.NaN);
          const meetDateStr = dateParts
            ? `${dateParts.year}-${String(dateParts.month).padStart(2, "0")}-${String(dateParts.day).padStart(2, "0")}`
            : "";
          let startTime = m.start_time ? formatMeetingClock(m.start_time) : "";
          let endTime = m.end_time ? formatMeetingClock(m.end_time) : "";
          if (!startTime && m.started_at) {
            const sDate = new Date(m.started_at);
            if (!isNaN(sDate.getTime())) startTime = formatTime12(sDate);
          }
          if (!endTime && m.ended_at) {
            const eDate = new Date(m.ended_at);
            if (!isNaN(eDate.getTime())) endTime = formatTime12(eDate);
          }
          let meetingTime = "";
          if (startTime && endTime) {
            meetingTime = `${startTime} – ${endTime}`;
          } else if (startTime) {
            meetingTime = startTime;
          }
          const meetTopic =
            m.name &&
            !m.name.startsWith("Instant Class") &&
            !m.name.startsWith("Meeting (")
              ? m.name.trim().toUpperCase()
              : `${parsed.courseCode} ONLINE CLASS LECTURE & DISCUSSION`;

          return {
            id: m.id,
            meetingId: m.id,
            userEmail: user?.email,
            userId: user?.id,
            courseCode: parsed.courseCode,
            courseTitle: parsed.courseTitle,
            section: parsed.section,
            units: parsed.units,
            meetingDate: meetDateStr || m.meeting_date,
            meetingDay: getDayAbbrev(meetingDate),
            meetingTime,
            meetingCode: m.meeting_code || `MEET-${m.id}`,
            durationMinutes: m.duration_minutes ?? 0,
            topics: m.info || meetTopic,
            tasks: "Lecture and Discussion, Activity",
            campus: m.campus || defaultCampus,
            createdAt: m.created_at || new Date().toISOString(),
          };
        });

      // Deduplicate pending + db items by meetingCode & meetingDate
      const allItemsForPeriod = [...pendingForPeriod];
      for (const item of dbAutofillItems) {
        const exists = allItemsForPeriod.some(
          (x) =>
            x.meetingCode === item.meetingCode &&
            x.meetingDate === item.meetingDate,
        );
        if (!exists) {
          allItemsForPeriod.push(item);
        }
      }

      if (allItemsForPeriod.length === 0) {
        setAutofillBanner({
          courseCode: "INFO",
          message: `No Google Meet Found for ${period}`,
          details: `No completed Google Meet sessions were found for ${period}. Only sessions held within this period can be auto-filled.`,
        });
        setIsSyncingMeet(false);
        return;
      }

      applyMeetAutofill(allItemsForPeriod);
    } catch (err) {
      console.warn("Sync from Google Meet failed:", err);
    } finally {
      if (generation === syncGeneration.current) setIsSyncingMeet(false);
    }
  };

  /* ── 1. Fetch available courses and professor info from DB ── */
  useEffect(() => {
    let isCancelled = false;

    async function loadData() {
      setLoadingCourses(true);

      const fetchedCourses: DbCourse[] = await fetchAllocatedProfessorCourses();

      if (!isCancelled) {
        setAvailableCourses(fetchedCourses);
        setLoadingCourses(false);
      }
    }

    loadData();

    // Also fetch professor profile details
    async function loadProfessorProfile() {
      try {
        if (supabase) {
          const { data } = await supabase
            .from("user_professors")
            .select("employee_id, department, firstname, lastname")
            .or(`email.eq.${user.email},id.eq.${user.id}`)
            .limit(1)
            .maybeSingle();

          if (data && !isCancelled) {
            if (data.employee_id) setFacultyNumber(data.employee_id);
            if (data.department) setCollege(data.department.toUpperCase());
            if (data.firstname && data.lastname) {
              setFacultyName(
                `${data.firstname} ${data.lastname}`.toUpperCase(),
              );
            }
          }
        }
      } catch (err) {
        console.warn("Could not load professor profile:", err);
      }
    }

    loadProfessorProfile();

    return () => {
      isCancelled = true;
    };
  }, [user.email, user.id]);

  useEffect(() => {
    let isCancelled = false;
    fetchProgramCodes()
      .then((codes) => {
        if (!isCancelled) setProgramCodes(codes);
      })
      .catch((err) => {
        console.warn("Could not load program codes:", err);
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  /* ── 2. Filter courses user can add ("you can't add a course if you're not in it") ── */
  const unaddedCourses = useMemo(() => {
    return availableCourses.filter(
      (dbC) =>
        !courses.some(
          (c) => c.code.trim().toUpperCase() === dbC.code.trim().toUpperCase(),
        ),
    );
  }, [availableCourses, courses]);

  /* ── 3. Course actions ── */
  const handleDeleteCourse = (courseId: string) => {
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
  };

  const updateCourseField = (
    courseId: string,
    field: "title" | "datesHeld" | "topics" | "tasks",
    value: string,
  ) => {
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, [field]: value } : c)),
    );
  };

  /* ── 4. Class Schedule Row actions ── */
  const openClassRowModal = (
    courseId: string,
    existingRow?: ClassScheduleRow,
    newCourse?: DbCourse,
  ) => {
    const targetCourse =
      newCourse ?? courses.find((course) => course.id === courseId);
    setPendingCourse(newCourse ?? null);
    if (existingRow) {
      setEditingRowId(existingRow.id);
      const dayArr = existingRow.days
        .split("|")
        .map((d) => d.trim().toUpperCase())
        .filter(Boolean);
      const timeParts = (existingRow.time || "")
        .split("|")
        .map((time) => time.trim());
      const alignedTimeParts =
        timeParts.length < dayArr.length
          ? Array(dayArr.length).fill(timeParts[0] ?? "")
          : timeParts;
      const dayTimes = dayArr.reduce<Record<string, DayTimeDraft>>(
        (times, day, index) => {
          times[day] = parseTimeRange(alignedTimeParts[index] ?? "");
          return times;
        },
        {},
      );
      setClassRowDraft({
        code: existingRow.code || targetCourse?.code || "",
        ...parseSectionValue(existingRow.section || ""),
        campus: existingRow.campus || defaultCampus,
        dayTimes,
        units: String(existingRow.units || targetCourse?.units || 3),
        days: dayArr,
      });
    } else {
      setEditingRowId(null);
      setClassRowDraft({
        ...emptyClassRow,
        code: targetCourse?.code || "",
        units: String(targetCourse?.units || 5),
        campus: defaultCampus,
        dayTimes: Object.fromEntries(
          emptyClassRow.days.map((day) => [day, { start: "", end: "" }]),
        ),
      });
    }
    setClassModalCourseId(courseId);
  };

  const handleAddCourseFromDb = (course: DbCourse) => {
    setIsAddCourseModalOpen(false);
    if (course.allocations?.length) {
      const rows: ClassScheduleRow[] = course.allocations.map(
        (allocation, index) => {
          const schedules = [...(allocation.schedules ?? [])].sort(
            (a, b) => (a.sequence_number ?? 0) - (b.sequence_number ?? 0),
          );
          const section = [
            allocation.program_code,
            `${allocation.year_level}-${allocation.section}`,
          ]
            .filter(Boolean)
            .join(" ");

          return {
            id: `row_${allocation.id || `${Date.now()}_${index}`}`,
            code: course.code,
            section,
            units: allocation.course_units || course.units,
            days: schedules
              .map((schedule) =>
                schedule.day_of_week.trim().slice(0, 3).toUpperCase(),
              )
              .join(" | "),
            time: schedules
              .map(
                (schedule) =>
                  `${formatMeetingClock(schedule.start_time)} – ${formatMeetingClock(schedule.end_time)}`,
              )
              .join(" | "),
            campus: defaultCampus,
          };
        },
      );

      setCourses((prev) => [
        ...prev,
        {
          id: `course_${Date.now()}`,
          courseId: course.id,
          code: course.code,
          title: course.title,
          units: rows[0]?.units ?? course.units,
          datesHeld: "",
          topics: "",
          tasks: "",
          rows,
        },
      ]);
      return;
    }

    openClassRowModal(course.id, undefined, course);
  };

  const closeClassRowModal = () => {
    setClassModalCourseId(null);
    setEditingRowId(null);
    setPendingCourse(null);
  };

  const saveClassRow = () => {
    if (!classModalCourseId) return;
    if (!isValidClassRowDraft(classRowDraft)) return;
    const sectionValue =
      `${classRowDraft.program.trim()} ${classRowDraft.year}-${classRowDraft.section}`
        .trim()
        .toUpperCase();
    const orderedDays = sortScheduleDays(classRowDraft.days);
    const daysStr = orderedDays.join(" | ");
    const timeStr = orderedDays
      .map((day) => {
        const times = classRowDraft.dayTimes[day] ?? {
          start: "",
          end: "",
        };
        return `${formatTime(times.start)} – ${formatTime(times.end)}`;
      })
      .join(" | ");
    const rowCode = classRowDraft.code.trim().toUpperCase();
    const rowUnits = Number(classRowDraft.units) || pendingCourse?.units || 3;
    const newRow: ClassScheduleRow = {
      id: `row_${Date.now()}`,
      code: rowCode,
      section: sectionValue,
      units: rowUnits,
      days: daysStr,
      time: timeStr,
      campus: classRowDraft.campus.trim().toUpperCase(),
    };

    if (pendingCourse) {
      const newBlock: CourseBlock = {
        id: `course_${Date.now()}`,
        courseId: pendingCourse.id,
        code: pendingCourse.code,
        title: pendingCourse.title,
        units: pendingCourse.units,
        datesHeld: "",
        topics: "",
        tasks: "",
        rows: [newRow],
      };
      setCourses((prev) => [...prev, newBlock]);
    } else {
      setCourses((prev) =>
        prev.map((course) => {
          if (course.id !== classModalCourseId) return course;
          if (editingRowId) {
            return {
              ...course,
              rows: course.rows.map((row) =>
                row.id === editingRowId
                  ? {
                      ...row,
                      ...newRow,
                      id: row.id,
                    }
                  : row,
              ),
            };
          }
          return { ...course, rows: [...course.rows, newRow] };
        }),
      );
    }
    closeClassRowModal();
  };

  const handleDeleteRow = (courseId: string, rowId: string) => {
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        return { ...c, rows: c.rows.filter((r) => r.id !== rowId) };
      }),
    );
  };

  /* ── 5. Form submission ── */
  const checkExistingSubmission = async (periodLabel: string) => {
    if (isRevision || !user?.email) return false;
    const selected = parsePeriodLabel(periodLabel);
    if (!selected?.half) return false;

    const records = await loadResource(
      `/professor/accomplishment-reports?email=${encodeURIComponent(user.email)}`,
      [],
    );
    const alreadySubmitted =
      Array.isArray(records) &&
      records.some((record: any) => {
        const label = record?.period || record?.record?.period;
        if (typeof label !== "string" || !hasActiveSubmissionStatus(record)) {
          return false;
        }
        const existing = parsePeriodLabel(label, getSubmissionYear(record));
        return Boolean(
          existing &&
          existing.month === selected.month &&
          existing.year === selected.year &&
          existing.half === selected.half,
        );
      });

    if (alreadySubmitted) {
      const label = toPeriodLabel(selected, selected.half);
      setSubmittedPeriods((previous) => new Set(previous).add(label));
    }
    return alreadySubmitted;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void requestFields("submit");
  };

  const runSubmit = async (reviewedFields: string[]) => {
    setIsSubmitting(true);
    setSubmitError(null);

    const submittedPeriod = revisionPeriod ?? period;

    const stopIfAlreadySubmitted = async () => {
      if (isRevision) return false;
      try {
        if (!(await checkExistingSubmission(submittedPeriod))) return false;
        setDuplicatePeriod(submittedPeriod);
        setShowDuplicateModal(true);
      } catch (reason) {
        setSubmitError(
          reason instanceof Error
            ? reason.message
            : "Unable to verify whether this AR period was already submitted.",
        );
      }
      setIsSubmitting(false);
      return true;
    };

    if (await stopIfAlreadySubmitted()) return;

    const kind = "AR";
    const reference =
      isRevision && revisionRef ? revisionRef : `${kind}-${Date.now()}`;
    const now = new Date().toLocaleString("en-PH", {
      timeZone: MANILA_TIME_ZONE,
    });

    const combinedTopics = courses
      .map((c) => (c.topics ? `${c.code}: ${c.topics}` : ""))
      .filter(Boolean)
      .join(" · ");
    const combinedTasks = courses
      .map((c) => (c.tasks ? `${c.code}: ${c.tasks}` : ""))
      .filter(Boolean)
      .join(" · ");

    const existingId = isRevision
      ? reviseSubmission?.id || reviseSubmission?.record?.id
      : undefined;

    const record = {
      id: existingId || reference,
      report_id: existingId,
      reference,
      is_revision: isRevision,
      type: kind,
      period: submittedPeriod,
      units: `${courses.length} course${courses.length === 1 ? "" : "s"}`,
      submitted: now,
      status: "Pending",
      stage: initialStage.label,
      currentStage: initialStage.label,
      stage_key: initialStage.stage_key,
      approval_stage: initialStage.stage_key,
      stage_order: initialStage.stage_order,
      email: user?.email,
      facultyEmail: user?.email,
      facultyName: facultyName || user?.name || "Faculty",
      facultyNumber: facultyNumber || "—",
      event: isRevision
        ? `${kind} resubmitted with corrections · ${submittedPeriod}`
        : `${kind} submitted · ${submittedPeriod}`,
      record: {
        id: existingId,
        report_id: existingId,
        period: submittedPeriod,
        reference,
        email: user?.email,
        facultyEmail: user?.email,
        facultyName: facultyName || user?.name || "Faculty",
        facultyNumber,
        college,
        tables: courses.map((course) => ({
          title: course.title.toUpperCase().includes(course.code.toUpperCase())
            ? course.title
            : `${course.code} — ${course.title}`,
          meta: course.datesHeld,
          datesHeld: course.datesHeld,
          topics: course.topics,
          tasks: course.tasks,
          columns: [
            "Code",
            "Program, Year & Section",
            "Units",
            "Days",
            "Time",
            "Campus",
          ],
          rows: course.rows.map((row) => [
            row.code,
            row.section,
            row.units,
            row.days,
            row.time,
            row.campus,
          ]),
        })),
        topics:
          combinedTopics || "Course syllabus alignment and lecture execution",
        tasks: combinedTasks || "Lecture and Discussion, Activity",
        notes,
        attachment:
          attachments.length > 0
            ? attachments.map((a) => a.name).join(", ")
            : undefined,
        attachmentFile: attachments.find((a) => a.content) ?? undefined,
        attachmentFiles: attachments,
        attachmentNames: attachments.map((file) => file.name),
        fieldOverrides,
        reviewer: initialStage.role_name || initialStage.label,
        reviewedAt: now,
        remark: isRevision
          ? `Resubmitted with corrections. Queued for ${initialStage.role_name || initialStage.label} review.`
          : "Received and queued for review.",
      },
    };

    // Build the filled AR document and attach it to the submission.
    let payload: Record<string, unknown>;
    try {
      const { bytes, fields, values } = await buildArExport(
        exportData,
        fieldOverrides,
      );
      assertFieldsCurrent(fields, reviewedFields);
      payload = {
        ...record,
        record: {
          ...record.record,
          templateFields: values,
          exportFile: {
            name: `${safeFileName(`AR_${facultyName}_${submittedPeriod}`)}.docx`,
            mimetype:
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            content: bytesToBase64(bytes),
          },
        },
      };
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Unable to build the AR document.",
      );
      setIsSubmitting(false);
      return;
    }

    try {
      // Submit directly to accomplishment_reports (and report_entries)
      await saveResource("/professor/accomplishment-reports", payload);
      if (isDemoMode && isRevision) {
        // Synchronize local storage in demo mode so History immediately displays the revised submission
        try {
          const auditKeys = [
            "aris:demo:/audit",
            `aris:demo:/audit?email=${encodeURIComponent(user?.email || "")}`,
          ];
          for (const k of auditKeys) {
            const stored = localStorage.getItem(k);
            if (stored) {
              const parsed = JSON.parse(stored);
              const isArr = Array.isArray(parsed);
              const logs = isArr ? parsed : parsed?.logs || [];
              const updated = logs.map((log: any) => {
                const match =
                  (log.id && log.id === record.id) ||
                  (log.record?.reference && log.record.reference === reference);
                if (match) {
                  return {
                    ...log,
                    result: "Pending",
                    action:
                      "AR resubmitted · Returned for correction addressed",
                    time: now,
                    stage: initialStage.label,
                    stage_role: initialStage.role_name || initialStage.label,
                    stage_key: initialStage.stage_key,
                    approval_stage: initialStage.stage_key,
                    stage_order: initialStage.stage_order,
                    record: {
                      ...log.record,
                      ...(payload.record as typeof record.record),
                      updatedAt: new Date().toISOString(),
                    },
                  };
                }
                return log;
              });
              localStorage.setItem(
                k,
                JSON.stringify(isArr ? updated : { ...parsed, logs: updated }),
              );
            }
          }
        } catch (syncErr) {
          console.warn("Could not sync local audit store:", syncErr);
        }
      }
      navigate("/prof/history");
    } catch (reason) {
      const errorDetails = getApiErrorDetails(reason);
      if (errorDetails.status === 409) {
        setSubmitError(
          errorDetails.message ||
            (reason instanceof Error
              ? reason.message
              : "An AR for this period was already submitted."),
        );
        setIsSubmitting(false);
        return;
      }

      setSubmitError(
        errorDetails.message ||
          (reason instanceof Error
            ? reason.message
            : "Unable to submit this record."),
      );
      setIsSubmitting(false);
    }
  };

  const selectedPeriodSubmitted = !isRevision && submittedPeriods.has(period);
  const activeHeldDatePeriod = isRevision ? (revisionPeriod ?? period) : period;
  const heldDateRange = getPeriodDateRange(activeHeldDatePeriod);
  const heldDateRangeText = heldDateRange
    ? formatPeriodDateRange(heldDateRange)
    : "";
  /* ── 6. AR format fields + export (DOCX / PDF) ── */
  const [templateFields, setTemplateFields] = useState<string[]>([]);
  const [fieldOverrides, setFieldOverrides] = useState<Record<string, string>>(
    {},
  );
  const [fieldsLoading, setFieldsLoading] = useState(false);

  const exportData = useMemo<ArExportData>(
    () => ({
      period: revisionPeriod ?? period,
      facultyName,
      facultyNumber,
      college,
      campus: defaultCampus,
      notes,
      courses,
    }),
    [
      defaultCampus,
      revisionPeriod,
      period,
      facultyName,
      facultyNumber,
      college,
      notes,
      courses,
    ],
  );

  const fieldValues = useMemo(
    () => resolveFieldValues(templateFields, fieldOverrides, exportData),
    [templateFields, fieldOverrides, exportData],
  );

  const rescanTemplate = async (): Promise<string[]> => {
    setFieldsLoading(true);
    try {
      const { bytes } = await fetchMainArFormat();
      templateRef.current = bytes;
      const fields = scanTemplateFields(bytes);
      setTemplateFields(fields);
      return fields;
    } catch {
      templateRef.current = null;
      setTemplateFields([]);
      return [];
    } finally {
      setFieldsLoading(false);
    }
  };

  useEffect(() => {
    void rescanTemplate();
  }, []);

  // The format may have been re-uploaded since the form was built.
  const assertFieldsCurrent = (fields: string[], reviewedFields: string[]) => {
    if (fields.join("\n") === reviewedFields.join("\n")) return;
    setTemplateFields(fields);
    throw new Error(
      "The AR format changed. Review the updated format fields, then try again.",
    );
  };
  const handleExport = async (
    kind: "docx" | "pdf",
    reviewedFields: string[],
  ) => {
    setIsExporting(true);
    setSubmitError(null);
    try {
      const { bytes: out, fields } = await buildArExport(
        exportData,
        fieldOverrides,
      );
      assertFieldsCurrent(fields, reviewedFields);
      const base = safeFileName(`AR_${facultyName}_${exportData.period}`);

      if (kind === "docx") {
        await exportDocx(out, base);
      } else {
        setPdfBytes(out);
        await new Promise((r) => setTimeout(r, 800)); // wait for DocxViewer to render
        if (!pdfRef.current) throw new Error("Preview not ready");
        await exportPdf(pdfRef.current, base);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setPdfBytes(null);
      setIsExporting(false);
    }
  };

  /* ── 7. Live preview (same build as export) ── */
  useEffect(() => {
    if (!isPreviewOpen) return;
    let cancelled = false;
    setPreviewLoading(true);

    (async () => {
      try {
        const { bytes } = await buildArExport(
          exportData,
          fieldOverrides,
          templateRef.current?.slice(),
        );
        if (!cancelled) setPreviewBytes(bytes);
      } catch (err) {
        if (cancelled) return;
        setSubmitError(
          err instanceof Error ? err.message : "Unable to build preview",
        );
        setIsPreviewOpen(false);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isPreviewOpen, exportData, fieldOverrides]);

  useEffect(() => {
    if (!isPreviewOpen || !previewBytes) {
      setPreviewPdfBytes(null);
      setPreviewPdfError(null);
      setPreviewPdfLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewPdfBytes(null);
    setPreviewPdfError(null);
    setPreviewPdfLoading(true);

    convertDocxPreview("ar", previewBytes)
      .then((bytes) => {
        if (!cancelled) setPreviewPdfBytes(bytes);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setPreviewPdfError(
            reason instanceof Error
              ? reason.message
              : "Unable to convert the AR preview to PDF.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewPdfLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isPreviewOpen, previewBytes]);

  // Prints the preview pages through the browser's own renderer.
  const printPreview = (fileName: string) => {
    const src = previewRef.current;
    const firstPage = src?.querySelector<HTMLElement>("section.docx");
    if (!src || !firstPage) throw new Error("Preview not ready");
    const { width, height } = firstPage.getBoundingClientRect();

    const root = document.createElement("div");
    root.className = "ar-print-root";
    root.innerHTML = src.innerHTML;

    const style = document.createElement("style");
    style.textContent = `
      @page { size: ${width}px ${height}px; margin: 0; }
      @media screen { .ar-print-root { display: none; } }
      @media print {
        body > *:not(.ar-print-root) { display: none !important; }
        .ar-print-root .docx-wrapper { background: none !important; padding: 0 !important; }
        .ar-print-root section.docx { box-shadow: none !important; margin: 0 !important; break-after: page; }
      }`;

    const previousTitle = document.title;
    const cleanup = () => {
      root.remove();
      style.remove();
      document.title = previousTitle;
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    document.title = fileName;
    document.head.appendChild(style);
    document.body.appendChild(root);
    window.print();
  };

  const exportFromPreview = async (kind: "docx" | "pdf") => {
    if (!previewBytes) return;
    setSubmitError(null);
    const base = safeFileName(`AR_${facultyName}_${exportData.period}`);

    if (kind === "pdf") {
      try {
        printPreview(base);
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : "Export failed");
      }
      return;
    }

    setIsExporting(true);
    try {
      await exportDocx(previewBytes, base);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  };
  const closePreview = () => {
    setIsPreviewOpen(false);
    setPreviewBytes(null);
    setPreviewPdfBytes(null);
    setPreviewPdfError(null);
  };

  /* ── Fill-in dialog shown before preview / export / submit ── */
  type FieldsAction = "preview" | "docx" | "pdf" | "submit";
  const [fieldsAction, setFieldsAction] = useState<FieldsAction | null>(null);
  const [fieldsToFill, setFieldsToFill] = useState<string[]>([]);

  const runAction = (action: FieldsAction, reviewedFields: string[]) => {
    if (action === "preview") setIsPreviewOpen(true);
    else if (action === "submit") void runSubmit(reviewedFields);
    else void handleExport(action, reviewedFields);
  };

  const requestFields = async (action: FieldsAction) => {
    const fields = await rescanTemplate();
    const values = resolveFieldValues(fields, fieldOverrides, exportData);
    const missing = fields.filter((field) => !values[field].trim());
    if (missing.length === 0) {
      runAction(action, fields);
      return;
    }
    setFieldsToFill(missing);
    setFieldsAction(action);
  };

  const confirmFields = () => {
    const action = fieldsAction;
    setFieldsAction(null);
    if (action) runAction(action, templateFields);
  };
  return (
    <div className="pb-6 max-w-[1180px] mx-auto">
      <SubmitPageHeader
        kind="AR"
        showSwitcher={!isRevision}
        title={isRevision ? "Revise & Resubmit Record" : "Submit Record"}
        subtitle={
          isRevision
            ? "Make corrections to submission " +
              revisionRef +
              " and resubmit for re-evaluation."
            : "File an Accomplishment Report (AR) for the current cycle."
        }
      />

      {isRevision && (
        <div
          className="mb-6 rounded-2xl border p-5 shadow-sm"
          style={{
            background: "#fffaf5",
            borderColor: "#fcd34d",
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{
                  background: "#fef3c7",
                  color: "#b45309",
                  border: "1px solid #fde68a",
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  className="w-5 h-5"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-[15px] font-bold text-[#92400e]">
                    Editing Rejected Submission ({revisionRef})
                  </h3>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                    style={{
                      background: "#fee2e2",
                      color: "#b91c1c",
                      border: "1px solid #fca5a5",
                    }}
                  >
                    Returned for Revision
                  </span>
                </div>

                <div
                  className="mt-3 p-3.5 rounded-xl border bg-white"
                  style={{ borderColor: "#fde68a" }}
                >
                  <p className="text-[11px] uppercase tracking-wider font-bold text-[#b45309] mb-1">
                    Reviewer Feedback / Reason for Rejection:
                  </p>
                  <p className="text-[13px] font-semibold text-[#78350f] leading-relaxed">
                    {revisionReason ||
                      "Please review and correct the required entries before resubmitting."}
                  </p>
                  {revisionReviewer && (
                    <p className="text-[11.5px] text-[#92400e]/80 mt-1.5">
                      Returned by:{" "}
                      <span className="font-semibold text-[#92400e]">
                        {revisionReviewer}
                      </span>
                    </p>
                  )}
                </div>

                <p className="text-[12px] text-[#92400e] mt-2.5 leading-snug">
                  You can edit teaching loads, class schedules, dates held,
                  topics, tasks, and upload new documents below. Resubmitting
                  will reset the status to <strong>Pending</strong> and return
                  it to the first stage of its approval workflow for review.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsRevision(false);
                setRevisionRef("");
                setRevisionReason("");
              }}
              className="px-3.5 py-1.5 rounded-xl border bg-white text-[12px] font-semibold text-[#b45309] hover:bg-[#fffbeb] transition-colors flex-shrink-0 cursor-pointer shadow-2xs"
              style={{ borderColor: "#fcd34d" }}
            >
              Exit Revision Mode
            </button>
          </div>
        </div>
      )}

      {submitError && (
        <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[13px] flex items-center justify-between">
          <span>{submitError}</span>
          <button
            type="button"
            onClick={() => setSubmitError(null)}
            className="text-red-500 hover:text-red-700 text-sm font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {showDuplicateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm bg-black/40">
          <div
            className={`bg-white rounded-xl p-6 max-w-md w-full shadow-2xl transition-all duration-300 ease-out ${modalAnimate ? "scale-100 opacity-100" : "scale-95 opacity-0"}`}
            style={{}}
          >
            <h3 className="text-xl font-bold text-[#111c14] mb-4">
              AR Already Submitted
            </h3>
            <p className="text-[#5a6b5e] mb-6">
              You already submitted an AR for {duplicatePeriod}. Only one
              submission per cycle is allowed.
            </p>
            <div className="flex">
              <button
                type="button"
                onClick={() => setShowDuplicateModal(false)}
                className="w-full rounded-xl px-5 py-2.5 text-[13px] font-bold text-white transition-all active:scale-[0.98]"
                style={{
                  background: "#3a7d4e",
                }}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      <form
        id="submit-form"
        onSubmit={handleSubmit}
        className="space-y-6"
        style={{ fontFamily: "inherit" }}
      >
        {/* ── SECTION 01: Record Information ── */}
        <SectionCard>
          <SectionHeader
            num="01"
            title="Record Information"
            subtitle="Choose the type of record and the submission month."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel>Period</FieldLabel>
              <div className="relative">
                <select
                  value={period}
                  onChange={(e) => {
                    if (!isRevision) {
                      setCourses([]);
                      setPeriod(e.target.value);
                    }
                  }}
                  className={`${inputCls} appearance-none pr-10`}
                  style={inputStyle}
                  disabled={monthsLoading || isRevision}
                  aria-label="Period"
                >
                  {monthsLoading ? (
                    <option disabled>Loading months…</option>
                  ) : isRevision ? (
                    <option value={revisionPeriod ?? period}>
                      {revisionPeriod ?? period}
                      {submittedPeriods.has(revisionPeriod ?? period)
                        ? " (Submitted)"
                        : ""}
                    </option>
                  ) : availablePeriods.length === 0 ? (
                    <option disabled>No AR or MEET data found</option>
                  ) : (
                    availablePeriods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                        {submittedPeriods.has(m) ? " (Submitted)" : ""}
                      </option>
                    ))
                  )}
                </select>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-4 top-1/2 h-2 w-2 -translate-y-[3px] rotate-45 border-b-2 border-r-2"
                  style={{ borderColor: "#111c14" }}
                />
              </div>
              {selectedPeriodSubmitted && (
                <p className="mt-2 text-xs font-medium text-amber-700">
                  An AR has already been submitted for this period.
                </p>
              )}
            </div>
          </div>
        </SectionCard>

        {/* ── SECTION 02: Faculty Information ── */}
        <SectionCard>
          <SectionHeader
            num="02"
            title="Faculty Information"
            subtitle="Shared instructor information applied to all course entries."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.6fr_0.75fr_2fr]">
            <div>
              <FieldLabel>Faculty Name</FieldLabel>
              <input
                type="text"
                required
                disabled
                value={facultyName}
                onChange={(e) => setFacultyName(e.target.value)}
                className={
                  inputCls +
                  " uppercase disabled:cursor-not-allowed disabled:opacity-70"
                }
                style={inputStyle}
              />
            </div>
            <div>
              <FieldLabel>Faculty #</FieldLabel>
              <input
                type="text"
                placeholder="e.g. P00001"
                disabled
                value={facultyNumber}
                onChange={(e) => setFacultyNumber(e.target.value)}
                className={
                  inputCls + " disabled:cursor-not-allowed disabled:opacity-70"
                }
                style={inputStyle}
              />
            </div>
            <div>
              <FieldLabel>College / Department</FieldLabel>
              <input
                type="text"
                disabled
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                className={
                  inputCls +
                  " uppercase disabled:cursor-not-allowed disabled:opacity-70"
                }
                style={inputStyle}
              />
            </div>
          </div>
        </SectionCard>

        {/* ── SECTION 03+: Course Blocks (Exact match to Photo Format) ── */}
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-[#111c14]">
                  Teaching Load Courses ({courses.length})
                </h3>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#eaf4ee] text-[#3a7d4e] border border-[#cfe3d6]">
                  Database Connected
                </span>
              </div>
              <p className="text-[12px] text-[#8fa394] mt-0.5">
                Each course includes schedule rows, held dates, and discussed
                topics.
              </p>
              <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[#cfe3d6] bg-[#eaf4ee] px-3 py-2 text-[11.5px] font-semibold text-[#2f7043]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-4 w-4 flex-shrink-0"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
                Click the highlighted fields to edit your teaching load details.
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncFromGoogleMeet}
                disabled={isSyncingMeet}
                className="px-3.5 py-2 rounded-xl text-[12.5px] font-bold border border-[#3a7d4e] bg-[#eaf4ee] text-[#3a7d4e] hover:bg-[#dcebe1] transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-50 active:scale-98"
                title="Sync and auto-fill latest Google Meet sessions into Teaching Load"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  className={`w-3.5 h-3.5 ${isSyncingMeet ? "animate-spin" : ""}`}
                >
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                </svg>
                {isSyncingMeet ? "Syncing Meet…" : "Auto-fill from Meet"}
              </button>

              <button
                type="button"
                onClick={() => setIsAddCourseModalOpen(true)}
                className="px-4 py-2 rounded-xl text-[12.5px] font-bold flex items-center gap-2 transition-all shadow-sm hover:shadow active:scale-98"
                style={{
                  background: "#3a7d4e",
                  color: "#ffffff",
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  className="w-4 h-4"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Add Course ({unaddedCourses.length} available)
              </button>
            </div>
          </div>

          {/* ── Google Meet Autofill Notification Banner ── */}
          {autofillBanner && (
            <div className="rounded-2xl border border-[#cfe3d6] bg-[#eaf4ee] p-4 flex items-start justify-between gap-3 shadow-xs animate-in fade-in duration-200">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#3a7d4e] text-white flex items-center justify-center flex-shrink-0 shadow-sm mt-0.5">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    className="w-4 h-4"
                  >
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-[13.5px] font-bold text-[#2f7043]">
                      {autofillBanner.message}
                    </h4>
                    <span className="rounded-full bg-[#3a7d4e] px-2 py-0.5 text-[10.5px] font-bold text-white">
                      Live Synced
                    </span>
                  </div>
                  {autofillBanner.details && (
                    <p className="text-[12px] text-[#5a6b5e] mt-0.5 leading-relaxed">
                      {autofillBanner.details}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAutofillBanner(null)}
                className="text-[#718576] hover:text-[#111c14] text-[13px] font-bold p-1 rounded-lg hover:bg-[#dcebe1]"
                title="Dismiss banner"
              >
                ✕
              </button>
            </div>
          )}

          {courses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#cfe3d6] bg-[#fafbfa] p-8 text-center">
              <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-[#eaf4ee] flex items-center justify-center text-[#3a7d4e]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="w-6 h-6"
                >
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
              </div>
              <h4 className="text-[14px] font-bold text-[#111c14]">
                No Teaching Load Courses Added
              </h4>
              <p className="text-[12.5px] text-[#718576] mt-1 max-w-md mx-auto">
                Add an assigned course subject block below or auto-fill
                completed sessions from Google Meet.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSyncFromGoogleMeet}
                  disabled={isSyncingMeet}
                  className="px-3.5 py-2 rounded-xl text-[12px] font-bold border border-[#3a7d4e] bg-[#eaf4ee] text-[#3a7d4e] hover:bg-[#dcebe1] transition-all flex items-center gap-1.5"
                >
                  Auto-fill from Meet
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddCourseModalOpen(true)}
                  className="px-4 py-2 rounded-xl text-[12px] font-bold text-white transition-all shadow-sm"
                  style={{
                    background: "#3a7d4e",
                  }}
                >
                  Add Course ({unaddedCourses.length} available)
                </button>
              </div>
            </div>
          ) : (
            courses.map((course, idx) => (
              <div
                key={course.id}
                className="bg-white rounded-3xl border p-6 transition-all"
                style={{
                  borderColor: "#cfe3d6",
                  boxShadow: "0 2px 8px 0 rgba(0,30,15,0.06)",
                }}
              >
                {/* Course Top Bar */}
                <div className="flex items-center justify-between pb-4 border-b border-[#eef2ef] mb-5">
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#3a7d4e] text-white text-[12px] font-black flex items-center justify-center">
                      {getTeachingLoadSectionLabel(idx)}
                    </span>
                    <div>
                      <h4 className="text-[14px] font-bold text-[#111c14] tracking-wide">
                        COURSE {idx + 1} · {course.code}
                      </h4>
                      <p className="text-[11.5px] text-[#718576]">
                        {course.units} Units · {course.rows.length} class
                        section
                        {course.rows.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#eaf4ee] px-2.5 py-1.5 text-[11px] font-bold text-[#3a7d4e]">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="h-3.5 w-3.5"
                      >
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                      Editable
                    </span>
                    <button
                      type="button"
                      onClick={() => openClassRowModal(course.id)}
                      className="px-3 py-1.5 rounded-lg text-[12px] font-bold border border-[#3a7d4e] text-[#3a7d4e] hover:bg-[#eaf4ee] transition-colors flex items-center gap-1.5"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        className="w-3.5 h-3.5"
                      >
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                      Add Class Row
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteCourse(course.id)}
                      className="p-1.5 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 hover:border-red-300 transition-colors"
                      title="Remove Course"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="w-4 h-4"
                      >
                        <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* ── Table 1: Official Header & Schedule Grid (Photo Format) ── */}
                <div className="overflow-x-auto">
                  <table
                    className="w-full border-collapse"
                    style={{
                      border: "1px solid #d7e0d9",
                      fontFamily: "inherit",
                    }}
                  >
                    <tbody>
                      {/* Top Row: COURSE [N] | [COURSE TITLE] */}
                      <tr>
                        <td
                          style={{ border: "1px solid #d7e0d9" }}
                          className="w-40 sm:w-44 px-4 py-3.5 text-center font-black text-[13px] tracking-wider uppercase bg-[#fafbfa] text-[#111c14]"
                        >
                          COURSE {idx + 1}
                        </td>
                        <td
                          colSpan={5}
                          style={{ border: "1px solid #d7e0d9" }}
                          className="px-4 py-3.5 font-bold text-[13.5px] sm:text-[14px] tracking-wide uppercase bg-white text-[#111c14]"
                        >
                          {course.title}
                        </td>
                      </tr>

                      {/* Column Headers Row */}
                      <tr className="bg-[#fafbfa]">
                        <th
                          style={{ border: "1px solid #e4eae6" }}
                          className="w-24 px-3 py-2.5 text-center text-[12px] font-bold text-[#111c14]"
                        >
                          Code
                        </th>
                        <th
                          style={{ border: "1px solid #e4eae6" }}
                          className="px-3 py-2.5 text-center text-[12px] font-bold text-[#111c14]"
                        >
                          Program, Year &amp; Section
                        </th>
                        <th
                          style={{ border: "1px solid #e4eae6" }}
                          className="w-20 px-3 py-2.5 text-center text-[12px] font-bold text-[#111c14]"
                        >
                          Units
                        </th>
                        <th
                          style={{ border: "1px solid #e4eae6" }}
                          className="w-32 px-3 py-2.5 text-center text-[12px] font-bold text-[#111c14]"
                        >
                          Days
                        </th>
                        <th
                          style={{ border: "1px solid #e4eae6" }}
                          className="px-3 py-2.5 text-center text-[12px] font-bold text-[#111c14]"
                        >
                          Time
                        </th>
                        <th
                          style={{ border: "1px solid #e4eae6" }}
                          className="w-32 px-3 py-2.5 text-center text-[12px] font-bold text-[#111c14]"
                        >
                          Campus
                        </th>
                      </tr>

                      {/* Data Rows */}
                      {course.rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            style={{ border: "1px solid #e4eae6" }}
                            className="text-center py-6 text-[12.5px] text-gray-500 bg-[#fefefe]"
                          >
                            No class section schedule added yet. Click &quot;Add
                            Class Row&quot; above to add one.
                          </td>
                        </tr>
                      ) : (
                        course.rows.map((row) => (
                          <tr
                            key={row.id}
                            className="group hover:bg-[#fbfcfb] transition-colors"
                          >
                            <td
                              style={{ border: "1px solid #e4eae6" }}
                              className="px-3 py-3 text-center text-[12.5px] font-bold text-[#111c14]"
                            >
                              {row.code}
                            </td>
                            <td
                              style={{ border: "1px solid #e4eae6" }}
                              className="px-3 py-3 text-center text-[12.5px] font-semibold text-[#111c14]"
                            >
                              {row.section}
                            </td>
                            <td
                              style={{ border: "1px solid #e4eae6" }}
                              className="px-3 py-3 text-center text-[12.5px] font-semibold text-[#111c14]"
                            >
                              {row.units}
                            </td>
                            <td
                              style={{ border: "1px solid #e4eae6" }}
                              className="px-3 py-3 text-center text-[12.5px] font-bold text-[#111c14] tracking-wide"
                            >
                              {row.days}
                            </td>
                            <td
                              style={{ border: "1px solid #e4eae6" }}
                              className="px-3 py-3 text-center text-[12px] font-medium text-[#111c14]"
                            >
                              {row.time}
                            </td>
                            <td
                              style={{ border: "1px solid #e4eae6" }}
                              className="px-3 py-3 text-center text-[12.5px] font-bold uppercase text-[#111c14]"
                            >
                              <div className="flex items-center justify-center gap-1.5">
                                <span>{row.campus}</span>
                                <div className="ml-1 flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openClassRowModal(course.id, row)
                                    }
                                    className="rounded p-0.5 text-[#3a7d4e] hover:bg-[#eaf4ee]"
                                    title="Edit row"
                                  >
                                    <svg
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      className="w-3.5 h-3.5"
                                    >
                                      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                                      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                                    </svg>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDeleteRow(course.id, row.id)
                                    }
                                    className="rounded p-0.5 text-gray-400 hover:bg-red-50 hover:text-red-500"
                                    title="Remove row"
                                  >
                                    <svg
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      className="w-3.5 h-3.5"
                                    >
                                      <line x1="18" y1="6" x2="6" y2="18" />
                                      <line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}

                      {/* Classes held Row (Full width span) */}
                      <tr>
                        <td
                          colSpan={6}
                          style={{ border: "1px solid #d7e0d9" }}
                          className="px-4 py-3 bg-[#fafbfa]"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[12.5px] text-[#111c14] whitespace-nowrap">
                              Classes held:
                            </span>
                            <input
                              type="date"
                              value=""
                              min={heldDateRange?.min}
                              max={heldDateRange?.max}
                              aria-label={`Add a class date for ${course.code}`}
                              onChange={(e) => {
                                const selectedDate = e.currentTarget.value;
                                if (!selectedDate) return;
                                if (
                                  !heldDateRange ||
                                  selectedDate < heldDateRange.min ||
                                  selectedDate > heldDateRange.max
                                ) {
                                  setHeldDateErrors((current) => ({
                                    ...current,
                                    [course.id]: heldDateRange
                                      ? `Only dates from ${heldDateRangeText} can be added for this period.`
                                      : "The selected reporting period is invalid.",
                                  }));
                                  return;
                                }

                                setHeldDateErrors((current) => {
                                  const next = { ...current };
                                  delete next[course.id];
                                  return next;
                                });
                                updateCourseField(
                                  course.id,
                                  "datesHeld",
                                  [
                                    ...new Set([
                                      ...getHeldDates(course.datesHeld),
                                      selectedDate,
                                    ]),
                                  ]
                                    .sort()
                                    .join(","),
                                );
                              }}
                              className="h-11 rounded-xl border border-[#e2e8e4] bg-[#fafbfa] px-3.5 text-[12.5px] font-semibold text-[#111c14] outline-none transition-colors focus:border-[#3a7d4e] focus:bg-white"
                            />
                            <span className="text-[11.5px] font-medium text-[#718576]">
                              Select each date from the calendar
                              {heldDateRange && (
                                <span className="block">
                                  Allowed: {heldDateRangeText}
                                </span>
                              )}
                              {heldDateErrors[course.id] && (
                                <span className="block text-red-600">
                                  {heldDateErrors[course.id]}
                                </span>
                              )}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {getHeldDates(course.datesHeld).map((date) => (
                                <span
                                  key={date}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#cfe3d6] bg-[#eaf4ee] px-2 py-1 text-[11.5px] font-semibold text-[#2f7043]"
                                >
                                  {formatHeldDate(date)}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateCourseField(
                                        course.id,
                                        "datesHeld",
                                        getHeldDates(course.datesHeld)
                                          .filter(
                                            (heldDate) => heldDate !== date,
                                          )
                                          .join(","),
                                      )
                                    }
                                    className="rounded text-[#718576] hover:bg-white hover:text-red-500"
                                    aria-label={`Remove ${formatHeldDate(date)}`}
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          </div>
                          <InlineFieldAiHints
                            issues={getFieldAiIssues(course.id, [
                              "datesHeld",
                              "rows",
                            ])}
                            onApplyFix={applyAiFix}
                            onDismissIssue={dismissAiIssue}
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* ── Table 2: Topics Discussed & Task/Activity Description (Photo Format) ── */}
                <div className="mt-4 overflow-x-auto">
                  <table
                    className="w-full border-collapse"
                    style={{
                      border: "1px solid #d7e0d9",
                      fontFamily: "inherit",
                    }}
                  >
                    <tbody>
                      <tr>
                        <td
                          style={{ border: "1px solid #e4eae6" }}
                          className="w-48 sm:w-56 px-4 py-3 text-[12.5px] font-bold text-[#111c14] bg-[#fafbfa] align-top"
                        >
                          Topics Discussed
                        </td>
                        <td
                          style={{ border: "1px solid #e4eae6" }}
                          className="px-4 py-2.5 text-[13px] text-[#111c14] bg-white"
                        >
                          <input
                            type="text"
                            value={course.topics}
                            placeholder="e.g. DESIGNING LOG IN MODAL"
                            onChange={(e) =>
                              updateCourseField(
                                course.id,
                                "topics",
                                e.target.value,
                              )
                            }
                            className={`${inputCls} uppercase tracking-wide placeholder:normal-case placeholder:font-normal placeholder:text-gray-400`}
                            style={{
                              ...inputStyle,
                              ...(getFieldAiIssues(course.id, ["topics"])
                                .length > 0
                                ? { borderColor: "#d97706" }
                                : {}),
                            }}
                          />
                          <InlineFieldAiHints
                            issues={getFieldAiIssues(course.id, ["topics"])}
                            onApplyFix={applyAiFix}
                            onDismissIssue={dismissAiIssue}
                          />
                        </td>
                      </tr>
                      <tr>
                        <td
                          style={{ border: "1px solid #e4eae6" }}
                          className="w-48 sm:w-56 px-4 py-3 text-[12.5px] font-bold text-[#111c14] bg-[#fafbfa] align-top"
                        >
                          Task/Activity Description
                        </td>
                        <td
                          style={{ border: "1px solid #e4eae6" }}
                          className="px-4 py-2.5 text-[13px] text-[#111c14] bg-white"
                        >
                          <input
                            type="text"
                            value={course.tasks}
                            placeholder="e.g. Lecture and Discussion, Activity"
                            onChange={(e) =>
                              updateCourseField(
                                course.id,
                                "tasks",
                                e.target.value,
                              )
                            }
                            className={`${inputCls} placeholder:text-gray-400`}
                            style={{
                              ...inputStyle,
                              ...(getFieldAiIssues(course.id, ["tasks"])
                                .length > 0
                                ? { borderColor: "#d97706" }
                                : {}),
                            }}
                          />
                          <InlineFieldAiHints
                            issues={getFieldAiIssues(course.id, ["tasks"])}
                            onApplyFix={applyAiFix}
                            onDismissIssue={dismissAiIssue}
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}

          {/* Add Course Button */}
          <button
            type="button"
            onClick={() => setIsAddCourseModalOpen(true)}
            className="w-full py-4 rounded-2xl border-2 border-dashed font-bold text-[13px] transition-all flex items-center justify-center gap-2 hover:bg-[#eaf4ee] hover:border-[#3a7d4e] active:scale-[0.995]"
            style={{ borderColor: "#cfe3d6", color: "#3a7d4e" }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              className="w-4 h-4"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add Course Subject Block ({unaddedCourses.length} available from
            your load)
          </button>
        </div>

        {/* ── SECTIONS 04 & 05: Supporting Documents & Notes ── */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <SectionCard>
            <SectionHeader
              num="04"
              title="Supporting Attachment"
              subtitle={`Upload up to 5 files (max 5 MB each). (${attachments.length}/5)`}
            />
            <input
              ref={attachmentInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.xls,.xlsx,.jpg,.png"
              className="hidden"
              onChange={(e) => {
                void handleAttachmentSelect(e.target.files);
                e.target.value = "";
              }}
            />
            <div
              onClick={() => {
                if (attachments.length < 5) {
                  attachmentInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (attachments.length < 5) setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                void handleAttachmentSelect(e.dataTransfer.files);
              }}
              className={`rounded-xl border-2 border-dashed p-5 flex flex-col items-center justify-center transition-all select-none ${
                attachments.length >= 5
                  ? "opacity-60 cursor-not-allowed"
                  : "cursor-pointer"
              }`}
              style={{
                borderColor: isDragOver ? "#3a7d4e" : "#e2e8e4",
                background: isDragOver ? "#eaf4ee" : "#fafbfa",
              }}
            >
              <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-2 bg-[#eaf4ee]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#3a7d4e"
                  strokeWidth="2"
                  className="w-4 h-4"
                >
                  <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
              </div>
              <p className="text-[13px] font-semibold text-[#3d4a41]">
                {attachments.length >= 5
                  ? "Maximum 5 attachments added"
                  : "Browse or drag proof files here"}
              </p>
              <p className="text-[11px] mt-1 text-[#8fa394]">
                PDF · DOCX · XLS · XLSX · JPG · PNG (Max 5 MB each · up to 5
                files)
              </p>
            </div>
            {attachments.length > 0 && (
              <div className="mt-3 space-y-2">
                {attachments.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#d7e5dc] bg-[#eaf4ee]/60 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-[#234d30]">
                        {file.name}
                      </p>
                      {typeof file.size === "number" && (
                        <p className="text-[11px] text-[#5a6b5e]">
                          {file.size >= 1024 * 1024
                            ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                            : `${Math.max(1, Math.round(file.size / 1024))} KB`}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachments((prev) =>
                          prev.filter((_, i) => i !== idx),
                        );
                        setAttachmentError(null);
                      }}
                      className="shrink-0 rounded-md border border-[#cfe0d5] bg-white px-2 py-1 text-[11px] font-semibold text-[#5a6b5e] hover:text-[#991b1b] hover:border-[#fecaca]"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
            {attachmentError && (
              <p className="mt-2 text-[12px] font-medium text-[#991b1b]">
                {attachmentError}
              </p>
            )}
          </SectionCard>
          <SectionCard>
            <SectionHeader
              num="05"
              title="Remarks &amp; Notes"
              subtitle="Optional memo for the department checker &amp; HR officer."
            />
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={5}
              placeholder="Provide any additional clarifications, make-up classes, or notes..."
              className="w-full p-4 rounded-xl border text-[13px] leading-relaxed outline-none transition-colors resize-none placeholder:text-gray-300"
              style={{
                borderColor:
                  getFieldAiIssues(null, ["notes", "general"]).length > 0
                    ? "#d97706"
                    : "#e2e8e4",
                color: "#3d4a41",
                background: "#fafbfa",
              }}
              onFocus={(e) => (e.target.style.borderColor = "#3a7d4e")}
              onBlur={(e) =>
                (e.target.style.borderColor =
                  getFieldAiIssues(null, ["notes", "general"]).length > 0
                    ? "#d97706"
                    : "#e2e8e4")
              }
            />
            <InlineFieldAiHints
              issues={getFieldAiIssues(null, ["notes", "general"])}
              onApplyFix={applyAiFix}
              onDismissIssue={dismissAiIssue}
            />
          </SectionCard>{" "}
        </div>
      </form>

      {/* ── MODAL 1: Add Course from DB ("you can't add a course if you're not in it") ── */}
      {isAddCourseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddCourseModalOpen(false);
          }}
        >
          <div className="w-full max-w-[540px] rounded-2xl bg-white p-6 shadow-2xl border border-[#e2e8e4] animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-[16px] font-bold text-[#111c14]">
                  Add Course from Your Teaching Load
                </h3>
                <p className="text-[12px] text-[#718576] mt-0.5">
                  You can only file records for courses assigned to your
                  department load. Adding a course automatically includes its
                  assigned sections and schedules.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddCourseModalOpen(false)}
                className="text-gray-400 hover:text-gray-700 text-[20px] leading-none"
              >
                ✕
              </button>
            </div>

            {loadingCourses ? (
              <div className="py-8 text-center text-[13px] text-gray-500">
                Fetching your assigned courses from the database...
              </div>
            ) : availableCourses.length === 0 ? (
              <div className="py-6 text-center text-[13px] text-gray-500 bg-gray-50 rounded-xl">
                No courses allocated to your teaching load yet. Ask your
                administrator to assign your courses in Professor Allocation.
              </div>
            ) : unaddedCourses.length === 0 ? (
              <div className="py-6 px-4 text-center rounded-xl bg-[#eaf4ee] border border-[#cfe3d6]">
                <p className="text-[13px] font-bold text-[#3a7d4e]">
                  All Assigned Courses Already Added
                </p>
                <p className="text-[12px] text-[#5a6b5e] mt-1">
                  All {availableCourses.length} courses in your assigned load
                  are currently part of this report. You cannot add courses that
                  are not assigned to you.
                </p>
              </div>
            ) : (
              <div className="max-h-[360px] overflow-y-auto space-y-2.5 pr-1">
                {availableCourses.map((dbC) => {
                  const isAdded = courses.some(
                    (c) =>
                      c.code.trim().toUpperCase() ===
                      dbC.code.trim().toUpperCase(),
                  );
                  return (
                    <div
                      key={dbC.id || dbC.code}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                        isAdded
                          ? "bg-gray-50 border-gray-200 opacity-60"
                          : "bg-white border-[#e2e8e4] hover:border-[#3a7d4e] hover:bg-[#fbfdfc]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#eaf4ee] text-[#3a7d4e] border border-[#cfe3d6]">
                            {dbC.code}
                          </span>
                          <span className="text-[11px] font-semibold text-gray-500">
                            {dbC.units} Units
                          </span>
                        </div>
                        <h4 className="text-[13px] font-bold text-[#111c14] mt-1 truncate">
                          {dbC.title}
                        </h4>
                        {dbC.department_name && (
                          <p className="text-[11px] text-[#718576] truncate">
                            {dbC.department_name}
                          </p>
                        )}
                      </div>

                      {isAdded ? (
                        <span className="text-[11px] font-bold text-gray-400 px-3 py-1.5 rounded-lg bg-gray-100 whitespace-nowrap">
                          Added
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAddCourseFromDb(dbC)}
                          className="px-3 py-1.5 rounded-lg text-[12px] font-bold bg-[#3a7d4e] text-white hover:bg-[#2f7043] transition-colors whitespace-nowrap active:scale-95"
                        >
                          + Add Course
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 pt-3 border-t border-[#eef2ef] flex justify-end">
              <button
                type="button"
                onClick={() => setIsAddCourseModalOpen(false)}
                className="px-4 py-2 rounded-xl text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 2: Add / Edit Class Row ── */}
      {classModalCourseId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeClassRowModal();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-class-title"
            onKeyDown={(e) => e.key === "Escape" && closeClassRowModal()}
            className="w-full max-w-[460px] rounded-2xl bg-white p-6 shadow-2xl border border-[#e2e8e4]"
          >
            <header className="mb-4 flex items-center justify-between">
              <div>
                <h3
                  id="add-class-title"
                  className="text-[15px] font-bold text-[#111c14]"
                >
                  {editingRowId
                    ? "Edit Class Section Row"
                    : "Add Class Section Row"}
                </h3>
                <p className="text-[11.5px] text-[#718576]">
                  Enter section, schedule days, time, and campus.
                </p>
              </div>
              <button
                type="button"
                onClick={closeClassRowModal}
                className="text-gray-400 hover:text-gray-700 text-[20px] leading-none"
              >
                ✕
              </button>
            </header>

            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                  Course Code
                  <input
                    readOnly
                    value={classRowDraft.code}
                    className="mt-1 block h-9 w-full rounded-xl border px-3 text-[12px] font-bold uppercase bg-gray-50 border-[#e2e8e4] text-[#111c14] cursor-not-allowed"
                  />
                </label>

                <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                  Units
                  <input
                    type="number"
                    min="1"
                    value={classRowDraft.units}
                    onChange={(e) =>
                      setClassRowDraft(
                        recomputeClassRowDefaultEnds({
                          ...classRowDraft,
                          units: e.target.value,
                        }),
                      )
                    }
                    className="mt-1 block h-9 w-full rounded-xl border px-3 text-[12px] font-medium border-[#e2e8e4] text-[#111c14] outline-none focus:border-[#3a7d4e]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                  Program
                  <select
                    required
                    autoFocus
                    value={classRowDraft.program}
                    onChange={(e) => {
                      const nextProgram = e.target.value;
                      const matching = modalCourseAllocations.filter(
                        (a) =>
                          a.program_code.trim().toUpperCase() ===
                          nextProgram.trim().toUpperCase(),
                      );
                      const validYears = new Set(
                        matching.map((a) => String(a.year_level)),
                      );
                      const nextYear = validYears.has(classRowDraft.year)
                        ? classRowDraft.year
                        : validYears.size === 1
                          ? [...validYears][0]
                          : "";
                      const validSections = new Set(
                        matching
                          .filter(
                            (a) => !nextYear || String(a.year_level) === nextYear,
                          )
                          .map((a) => a.section.trim().toUpperCase()),
                      );
                      const nextSection = validSections.has(
                        classRowDraft.section,
                      )
                        ? classRowDraft.section
                        : validSections.size === 1
                          ? [...validSections][0]
                          : "";
                      setClassRowDraft({
                        ...classRowDraft,
                        program: nextProgram,
                        year: nextYear,
                        section: nextSection,
                      });
                    }}
                    className="mt-1 block h-9 w-full rounded-xl border px-2 text-[12px] font-medium uppercase border-[#e2e8e4] text-[#111c14] outline-none focus:border-[#3a7d4e] bg-white"
                  >
                    <option value="">Select</option>
                    {modalProgramOptions.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                  Year
                  <select
                    required
                    value={classRowDraft.year}
                    onChange={(e) => {
                      const nextYear = e.target.value;
                      const selectedProg = classRowDraft.program
                        .trim()
                        .toUpperCase();
                      const validSections = new Set(
                        modalCourseAllocations
                          .filter(
                            (a) =>
                              (!selectedProg ||
                                a.program_code.trim().toUpperCase() ===
                                  selectedProg) &&
                              (!nextYear || String(a.year_level) === nextYear),
                          )
                          .map((a) => a.section.trim().toUpperCase()),
                      );
                      const nextSection = validSections.has(
                        classRowDraft.section,
                      )
                        ? classRowDraft.section
                        : validSections.size === 1
                          ? [...validSections][0]
                          : "";
                      setClassRowDraft({
                        ...classRowDraft,
                        year: nextYear,
                        section: nextSection,
                      });
                    }}
                    className="mt-1 block h-9 w-full rounded-xl border px-2 text-[12px] font-medium border-[#e2e8e4] text-[#111c14] outline-none focus:border-[#3a7d4e] bg-white"
                  >
                    <option value="">Select</option>
                    {modalYearOptions.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                  Section
                  <select
                    required
                    value={classRowDraft.section}
                    onChange={(e) =>
                      setClassRowDraft({
                        ...classRowDraft,
                        section: e.target.value,
                      })
                    }
                    className="mt-1 block h-9 w-full rounded-xl border px-2 text-[12px] font-medium border-[#e2e8e4] text-[#111c14] outline-none focus:border-[#3a7d4e] bg-white"
                  >
                    <option value="">Select</option>
                    {modalSectionOptions.map((section) => (
                      <option key={section} value={section}>
                        {section}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                  Campus
                  <select
                    value={classRowDraft.campus}
                    onChange={(e) =>
                      setClassRowDraft({
                        ...classRowDraft,
                        campus: e.target.value,
                      })
                    }
                    className="mt-1 block h-9 w-full rounded-xl border px-3 text-[12px] font-medium uppercase border-[#e2e8e4] text-[#111c14] outline-none focus:border-[#3a7d4e] bg-white"
                  >
                    {campusOptions.map((campus) => (
                      <option key={campus} value={campus}>
                        {campus}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e] mb-1.5">
                  Schedule Days
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS_OPTIONS.map((day) => {
                    const isSelected = classRowDraft.days.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => {
                          const nextDays = isSelected
                            ? classRowDraft.days.filter((d) => d !== day.value)
                            : [...classRowDraft.days, day.value];
                          const nextDayTimes = { ...classRowDraft.dayTimes };
                          if (isSelected) {
                            delete nextDayTimes[day.value];
                          } else {
                            nextDayTimes[day.value] = { start: "", end: "" };
                          }
                          setClassRowDraft(
                            recomputeClassRowDefaultEnds({
                              ...classRowDraft,
                              days: nextDays,
                              dayTimes: nextDayTimes,
                            }),
                          );
                        }}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                          isSelected
                            ? "bg-[#3a7d4e] text-white shadow-xs"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                {sortScheduleDays(classRowDraft.days).map((day) => {
                  const times = classRowDraft.dayTimes[day] ?? {
                    start: "",
                    end: "",
                  };
                  return (
                    <div key={day} className="grid grid-cols-2 gap-3">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                        {day} — Time Start
                        <input
                          required
                          type="time"
                          step="1800"
                          value={times.start}
                          onChange={(e) =>
                            setClassRowDraft(
                              updateClassRowStartTime(
                                classRowDraft,
                                day,
                                e.target.value,
                              ),
                            )
                          }
                          className="mt-1 block h-9 w-full rounded-xl border px-3 text-[12px] font-medium border-[#e2e8e4] text-[#111c14] outline-none focus:border-[#3a7d4e]"
                        />
                      </label>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#5a6b5e]">
                        {day} — Time End
                        <input
                          required
                          type="time"
                          step="1800"
                          value={times.end}
                          onChange={(e) =>
                            setClassRowDraft(
                              updateClassRowEndTime(
                                classRowDraft,
                                day,
                                e.target.value,
                              ),
                            )
                          }
                          className="mt-1 block h-9 w-full rounded-xl border px-3 text-[12px] font-medium border-[#e2e8e4] text-[#111c14] outline-none focus:border-[#3a7d4e]"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
              {getClassRowScheduleIssue(classRowDraft) && (
                <p className="text-[10px] text-red-600">
                  {getClassRowScheduleIssue(classRowDraft)}
                </p>
              )}
              {getShortDayWarnings(classRowDraft).length > 0 && (
                <p className="text-[10px] text-[#9a6b22]">
                  Warning: {getShortDayWarnings(classRowDraft).join(" ")}
                </p>
              )}
              <p className="text-[10px] text-[#718576]">
                Total: {getClassRowDurationSummary(classRowDraft).total} hrs of{" "}
                {classRowDraft.units || "0"} units (
                {getClassRowDurationSummary(classRowDraft).breakdown})
              </p>
            </div>

            <footer className="mt-5 flex justify-end gap-2 border-t border-[#f0f4f1] pt-4">
              <button
                type="button"
                onClick={closeClassRowModal}
                className="px-4 py-2 rounded-xl text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveClassRow}
                disabled={!isValidClassRowDraft(classRowDraft)}
                className="rounded-xl px-5 py-2 text-[12px] font-bold text-white transition-opacity disabled:opacity-50"
                style={{ background: "#3a7d4e" }}
              >
                {editingRowId ? "Save Changes" : "Add Row"}
              </button>
            </footer>
          </section>
        </div>
      )}

      {/* ── ACTION BAR ── */}
      <StickyActionBar
        tone={isRevision ? "danger" : "brand"}
        status={
          aiReviewLoading
            ? "AI checking fields…"
            : aiReviewError
              ? aiReviewError
              : aiReviewIssues.length > 0
                ? `${aiReviewIssues.length} AI suggestion${aiReviewIssues.length > 1 ? "s" : ""} on fields`
                : aiReviewSummary
                  ? "AI check: no issues found"
                  : isRevision
                    ? "Revision mode: " + revisionRef
                    : "Review your report before submitting"
        }
      >
        <button
          type="button"
          disabled={
            aiReviewLoading || (courses.length === 0 && notes.trim().length === 0)
          }
          onClick={() => void runAiReview(true)}
          className={actionBtn.ghost}
        >
          {aiReviewLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Check with AI
            </>
          )}
        </button>
        <button
          type="button"
          disabled={isExporting || fieldsLoading}
          onClick={() => void requestFields("preview")}
          className={actionBtn.ghost}
        >
          Preview and Export
        </button>
        <button
          type="button"
          onClick={() => navigate("/prof")}
          className={actionBtn.ghost}
        >
          Cancel
        </button>
        <button
          type="submit"
          form="submit-form"
          disabled={
            isSubmitting || courses.length === 0 || selectedPeriodSubmitted
          }
          className={isRevision ? actionBtn.danger : actionBtn.primary}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Submitting…
            </>
          ) : isRevision ? (
            <>
              <Pencil className="h-4 w-4" />
              Resubmit with Changes
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              Submit Accomplishment Report
            </>
          )}
        </button>
      </StickyActionBar>
      {fieldsAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFieldsAction(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmFields();
            }}
            onKeyDown={(e) => e.key === "Escape" && setFieldsAction(null)}
            className="flex max-h-[90vh] w-full max-w-[560px] flex-col rounded-2xl border border-[#e2e8e4] bg-white shadow-2xl"
          >
            <header className="border-b border-[#eef2ef] px-6 py-4">
              <h3 className="text-[15px] font-bold text-[#111c14]">
                Fill in AR Format Details
              </h3>
              <p className="text-[11.5px] text-[#718576]">
                These fill the {"{placeholders}"} in the AR format before it is{" "}
                {fieldsAction === "submit"
                  ? "submitted"
                  : fieldsAction === "preview"
                    ? "previewed"
                    : "exported"}
                .
              </p>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {fieldsToFill.map((field, i) => {
                const value = fieldValues[field] ?? "";
                return (
                  <div key={field}>
                    <FieldLabel>
                      {field.replace(/([a-z])([A-Z])/g, "$1 $2")}
                    </FieldLabel>
                    <input
                      type="text"
                      autoFocus={i === 0}
                      value={value}
                      onChange={(e) =>
                        setFieldOverrides((prev) => ({
                          ...prev,
                          [field]: e.target.value,
                        }))
                      }
                      className={inputCls}
                      style={{
                        ...inputStyle,
                        borderColor: value.trim() ? "#e2e8e4" : "#fcd34d",
                      }}
                    />
                    {!value.trim() && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        Empty. This will print blank.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <footer className="flex justify-end gap-2 border-t border-[#eef2ef] px-6 py-4">
              <button
                type="button"
                onClick={() => setFieldsAction(null)}
                className="px-4 py-2 rounded-xl text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl px-5 py-2 text-[12px] font-bold text-white"
                style={{ background: "#3a7d4e" }}
              >
                {fieldsAction === "submit"
                  ? "Continue & Submit"
                  : fieldsAction === "preview"
                    ? "Continue to Preview"
                    : `Continue & Export ${fieldsAction.toUpperCase()}`}
              </button>
            </footer>
          </form>
        </div>
      )}
      {/* ── PREVIEW MODAL: template + appended AR tables ── */}
      {isPreviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePreview();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Export preview"
            onKeyDown={(e) => e.key === "Escape" && closePreview()}
            className="flex max-h-[92vh] w-full max-w-[960px] flex-col rounded-2xl border border-[#e2e8e4] bg-white shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-[#eef2ef] px-5 py-3.5">
              <div>
                <h3 className="text-[15px] font-bold text-[#111c14]">
                  Export Preview
                </h3>
                <p className="text-[11.5px] text-[#718576]">
                  AR format template with your course tables on the last page.
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="text-gray-400 hover:text-gray-700 text-[20px] leading-none"
              >
                ✕
              </button>
            </header>
            <div className="flex-1 overflow-auto bg-[#f0f2f0] p-4">
              {previewLoading && !previewBytes && (
                <p className="py-10 text-center text-[12.5px] text-gray-500">
                  Building preview…
                </p>
              )}
              {previewPdfLoading ? (
                <p className="py-10 text-center text-[12.5px] text-gray-500">
                  Converting preview with LibreOffice…
                </p>
              ) : previewPdfError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700"
                >
                  {previewPdfError}
                </p>
              ) : (
                <PdfViewer bytes={previewPdfBytes} />
              )}
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#eef2ef] px-5 py-3">
              <button
                type="button"
                onClick={closePreview}
                className="px-4 py-2 rounded-xl text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Close
              </button>
              {(() => {
                const defaultFmt = loadAppPreferences().defaultExportFormat;
                if (defaultFmt === "ask") {
                  return (
                    <button
                      type="button"
                      disabled={isExporting || previewLoading || !previewBytes}
                      onClick={() => setAskExportOpen(true)}
                      className="rounded-xl border px-4 py-2 text-[12px] font-bold uppercase disabled:opacity-50"
                      style={{
                        borderColor: "#3a7d4e",
                        backgroundColor: "#3a7d4e",
                        color: "#ffffff",
                      }}
                    >
                      {isExporting ? "Exporting…" : "Export…"}
                    </button>
                  );
                }
                const targetKind: "pdf" | "docx" =
                  defaultFmt === "docx" ? "docx" : "pdf";
                return (
                  <button
                    type="button"
                    disabled={isExporting || previewLoading || !previewBytes}
                    onClick={() => void exportFromPreview(targetKind)}
                    className="rounded-xl border px-4 py-2 text-[12px] font-bold uppercase disabled:opacity-50"
                    style={{
                      borderColor: "#3a7d4e",
                      backgroundColor: "#3a7d4e",
                      color: "#ffffff",
                    }}
                  >
                    {isExporting
                      ? "Exporting…"
                      : `${targetKind === "pdf" ? "Print or " : ""}Export ${targetKind}`}
                  </button>
                );
              })()}
            </footer>
          </section>
        </div>
      )}

      {isPreviewOpen && previewBytes && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: -10000,
            top: 0,
            zIndex: -1,
            pointerEvents: "none",
            width: 960,
          }}
        >
          <DocxViewer
            bytes={previewBytes}
            containerRef={previewRef}
            onError={(e) => setSubmitError(e.message)}
          />
        </div>
      )}

      <ExportFormatModal
        isOpen={askExportOpen}
        onClose={() => setAskExportOpen(false)}
        disabled={isExporting || previewLoading || !previewBytes}
        onSelect={(format) => void exportFromPreview(format)}
      />

      {/* Off-screen render target used to capture the PDF export */}
      {pdfBytes && (
        <div
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            zIndex: -1,
            pointerEvents: "none",
          }}
        >
          <DocxViewer
            bytes={pdfBytes}
            containerRef={pdfRef}
            onError={(e) => setSubmitError(e.message)}
          />
        </div>
      )}
    </div>
  );
}
