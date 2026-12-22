import { getActiveLoad } from "@/services/facultyLoadService";

export type AllocatedCourse = {
  id: string;
  code: string;
  title: string;
  units: number;
  department_name?: string;
  description?: string;
  is_active?: boolean;
  allocations?: AllocatedCourseAllocation[];
};

export type AllocatedCourseAllocation = {
  id: string;
  program_code: string;
  program_name?: string;
  year_level: number;
  section: string;
  course_units: number;
  class_type?: string;
  room?: string | null;
  academic_year?: string;
  semester?: string;
  schedules: {
    day_of_week: string;
    start_time: string;
    end_time: string;
    hours?: number;
    sequence_number?: number;
  }[];
};

// The load document writes days as M, T, TH, S; the AR form expects MON, TUE, ...
const DAYS: Record<string, string> = {
  M: "MON",
  MON: "MON",
  MONDAY: "MON",
  T: "TUE",
  TU: "TUE",
  TUE: "TUE",
  TUES: "TUE",
  TUESDAY: "TUE",
  W: "WED",
  WED: "WED",
  WEDNESDAY: "WED",
  TH: "THU",
  THU: "THU",
  THUR: "THU",
  THURS: "THU",
  THURSDAY: "THU",
  F: "FRI",
  FRI: "FRI",
  FRIDAY: "FRI",
  S: "SAT",
  SA: "SAT",
  SAT: "SAT",
  SATURDAY: "SAT",
  SU: "SUN",
  SUN: "SUN",
  SUNDAY: "SUN",
};

// The load has no AM/PM. Hours before 7 are read as PM (01:30 is 13:30).
function toMinutes(time: string) {
  const [hour, minute] = time.trim().split(":").map(Number);
  return (hour < 7 ? hour + 12 : hour) * 60 + minute;
}

const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

function toSchedules(days: string, times: string) {
  const ranges = times.split(",").filter((range) => range.includes("-"));
  return days
    .split("/")
    .map((day) => day.trim().toUpperCase())
    .filter(Boolean)
    .flatMap((day, index) => {
      const range = ranges[index] ?? ranges[0];
      if (!range) return [];
      const [from, to] = range.split("-");
      const start = toMinutes(from);
      let end = toMinutes(to);
      if (end <= start) end += 12 * 60;
      return {
        day_of_week: DAYS[day] ?? day,
        start_time: toClock(start),
        end_time: toClock(end),
        sequence_number: index,
      };
    });
}

/** The logged-in professor's courses, built from their active faculty load. */
export async function fetchAllocatedProfessorCourses(): Promise<
  AllocatedCourse[]
> {
  try {
    const courses = new Map<string, AllocatedCourse>();

    for (const row of await getActiveLoad()) {
      const code = row.subject_code.toUpperCase();
      const course: AllocatedCourse = courses.get(code) ?? {
        id: code,
        code,
        title: row.description,
        units: Number(row.units),
        department_name: row.college,
        allocations: [],
      };
      const [, year = "", section = ""] =
        row.year_section.match(/(\d+)\s*-?\s*([A-Z0-9]*)$/i) ?? [];

      course.allocations!.push({
        id: row.key,
        program_code: row.course.toUpperCase(),
        year_level: Number(year),
        section: (section || row.year_section).toUpperCase(),
        course_units: Number(row.units),
        schedules: toSchedules(row.days, row.times),
      });
      courses.set(code, course);
    }

    return [...courses.values()].sort((a, b) => a.code.localeCompare(b.code));
  } catch (err) {
    console.warn("Could not load faculty load courses:", err);
    return [];
  }
}
