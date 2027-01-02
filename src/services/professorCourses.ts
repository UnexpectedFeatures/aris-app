import { apiClient } from "@/services/apiClient";
import type { MyAllocationsResponse } from "@/services/facultyLoadService";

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
  term_start_date?: string | null;
  term_end_date?: string | null;
  schedules: {
    day_of_week: string;
    start_time: string;
    end_time: string;
    hours?: number;
    sequence_number?: number;
  }[];
};

const SHORT_DAYS: Record<string, string> = {
  MONDAY: "MON",
  TUESDAY: "TUE",
  WEDNESDAY: "WED",
  THURSDAY: "THU",
  FRIDAY: "FRI",
  SATURDAY: "SAT",
  SUNDAY: "SUN",
};

/** The logged-in professor's courses, built from professor_allocations. */
export async function fetchAllocatedProfessorCourses(): Promise<
  AllocatedCourse[]
> {
  try {
    const { data } = await apiClient.get<MyAllocationsResponse>(
      "/professor-allocations/me",
      { params: { all: "true" } },
    );
    const courses = new Map<string, AllocatedCourse>();

    for (const item of data.items ?? []) {
      const code = item.course_code.toUpperCase();
      const course: AllocatedCourse = courses.get(code) ?? {
        id: item.course_id || code,
        code,
        title: item.course_title,
        units: Number(item.course_units),
        allocations: [],
      };

      course.allocations!.push({
        id: item.id,
        program_code: item.program_code.toUpperCase(),
        program_name: item.program_name,
        year_level: Number(item.year_level),
        section: item.section.toUpperCase(),
        course_units: Number(item.course_units),
        class_type: item.class_type,
        room: item.room,
        academic_year: item.academic_year,
        semester: item.semester,
        term_start_date: item.term_start_date ?? data.term_start_date ?? null,
        term_end_date: item.term_end_date ?? data.term_end_date ?? null,
        schedules: (item.schedules ?? []).map((s) => ({
          ...s,
          day_of_week:
            SHORT_DAYS[s.day_of_week.toUpperCase()] ??
            s.day_of_week.slice(0, 3).toUpperCase(),
        })),
      });
      courses.set(code, course);
    }

    return [...courses.values()].sort((a, b) => a.code.localeCompare(b.code));
  } catch (err) {
    console.warn("Could not load professor allocations:", err);
    return [];
  }
}
