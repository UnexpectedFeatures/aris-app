import { apiClient } from "@/services/apiClient";
import type { AiReviewTone } from "@/services/appPreferences";

export type AiIssueType = "typo" | "grammar" | "inconsistency";
export type AiIssueSeverity = "error" | "warning";
export type AiIssueField =
  | "topics"
  | "tasks"
  | "datesHeld"
  | "notes"
  | "rows"
  | "general";

export interface AiReviewCourseRowInput {
  section?: string;
  days?: string;
  time?: string;
  campus?: string;
}

export interface AiReviewCourseInput {
  id: string;
  code: string;
  title: string;
  units?: string | number;
  datesHeld?: string;
  topics?: string;
  tasks?: string;
  rows?: AiReviewCourseRowInput[];
}

export interface AiReviewFacultyPlanAllocation {
  section?: string;
  units?: number;
  classType?: string;
  room?: string | null;
  schedules?: Array<{
    day?: string;
    startTime?: string;
    endTime?: string;
  }>;
}

export interface AiReviewFacultyPlanCourse {
  code: string;
  title: string;
  units?: number;
  allocations?: AiReviewFacultyPlanAllocation[];
}

export interface AiReviewOptions {
  checkTypos?: boolean;
  checkGrammar?: boolean;
  checkConsistency?: boolean;
  tone?: AiReviewTone;
  ignoredWords?: string[];
}

export interface AiReviewRequest {
  period?: string;
  college?: string;
  notes?: string;
  courses?: AiReviewCourseInput[];
  facultyPlan?: AiReviewFacultyPlanCourse[];
  options?: AiReviewOptions;
}

export interface AiReviewIssue {
  type: AiIssueType;
  severity: AiIssueSeverity;
  courseId: string | null;
  field: AiIssueField;
  original: string;
  suggestion: string;
  reason: string;
}

export interface AiReviewResponse {
  model: string;
  summary: string;
  issues: AiReviewIssue[];
}

export async function reviewAccomplishmentReport(
  payload: AiReviewRequest,
  signal?: AbortSignal,
): Promise<AiReviewResponse> {
  const { data } = await apiClient.post<AiReviewResponse>(
    "/reports/ai-review",
    payload,
    { timeout: 25_000, signal },
  );
  return data;
}
