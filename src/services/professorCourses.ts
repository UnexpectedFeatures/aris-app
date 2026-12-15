import { loadResource } from "./dataSource";
import { supabase } from "./supabase";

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

/**
 * Fetch the professor's allocated courses from `/professor/courses`,
 * falling back to Supabase `professor_allocations` only if the API call fails.
 */
export async function fetchAllocatedProfessorCourses(
  email: string,
): Promise<AllocatedCourse[]> {
  try {
    const res = await loadResource<AllocatedCourse[]>(
      `/professor/courses?email=${encodeURIComponent(email)}`,
      [],
    );
    if (Array.isArray(res)) {
      return res;
    }
  } catch (err) {
    console.warn("Could not load from /professor/courses:", err);
  }

  if (!supabase || !email) return [];

  try {
    const { data: profRow, error: profError } = await supabase
      .from("user_professors")
      .select("id")
      .ilike("email", email)
      .maybeSingle();

    if (profError || !profRow?.id) return [];

    const { data, error } = await supabase
      .from("professor_allocations")
      .select(
        "curriculum_courses!inner(id, code, title, units, department_name, description, is_active)",
      )
      .eq("professor_id", profRow.id);

    if (error || !Array.isArray(data)) return [];

    const seen = new Map<string, AllocatedCourse>();
    for (const row of data as Array<{ curriculum_courses?: AllocatedCourse | AllocatedCourse[] }>) {
      const course = Array.isArray(row.curriculum_courses)
        ? row.curriculum_courses[0]
        : row.curriculum_courses;
      if (!course || course.is_active === false) continue;
      if (!seen.has(course.id)) {
        seen.set(course.id, course);
      }
    }

    return Array.from(seen.values()).sort((a, b) =>
      a.code.localeCompare(b.code),
    );
  } catch (sbErr) {
    console.warn("Supabase professor_allocations fallback error:", sbErr);
    return [];
  }
}
