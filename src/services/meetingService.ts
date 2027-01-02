import { apiClient } from "@/services/apiClient";
import { loadAppPreferences } from "@/services/appPreferences";
// import { isDemoMode } from "@/services/dataSource";
const MANILA_TZ = "Asia/Manila";

const toDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return v;
  // If there's no Z/offset, treat as UTC so it never falls back to device time
  const s = /([zZ]|[+-]\d{2}:?\d{2})$/.test(v) ? v : v.replace(" ", "T") + "Z";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const fmtManilaTime = (v: string | Date | null | undefined) => {
  const d = toDate(v);
  return d
    ? d.toLocaleTimeString("en-US", {
        timeZone: MANILA_TZ,
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
};

export const fmtManilaDate = (v: string | Date | null | undefined) => {
  const d = toDate(v);
  return d
    ? d.toLocaleDateString("en-US", {
        timeZone: MANILA_TZ,
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";
};
export interface SavedMeetingRecord {
  id: string;
  professor_id?: string;
  name: string;
  course?: string;
  meeting_code: string;
  meeting_url: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  started_at?: string;
  ended_at?: string;
  duration_minutes: number;
  duration_seconds: number;
  status: string;
  info?: string;
  created_at?: string;
  auth_in?: boolean;
  auth_out?: boolean;
  campus?: string;
}

export interface SaveMeetingPayload {
  name?: string;
  title?: string;
  course?: string;
  meeting_code: string;
  meeting_url?: string;
  started_at: number | string | Date;
  ended_at?: number | string | Date;
  duration_seconds?: number;
  duration_minutes?: number;
  meeting_date?: string;
  start_time?: string;
  end_time?: string;
  status?: string;
  info?: string;
  user_email?: string;
  professor_id?: string;
  transcript?: { t: string; who: string; text: string }[];
  transcript_source?: string;
  participants?: string[];
  word_count?: number;
  auth_in?: boolean;
  auth_out?: boolean;
}

interface ApiResponse<T> {
  status?: string;
  ok?: boolean;
  message?: string;
  data?: T;
  error?: string;
}

// const LOCAL_STORAGE_KEY = "aris:meet_sessions";

export async function saveMeetingToDb(
  payload: SaveMeetingPayload,
): Promise<SavedMeetingRecord | null> {
  try {
    const response = await apiClient.post<ApiResponse<SavedMeetingRecord>>(
      "/meetings",
      payload,
    );

    if (response.data && "data" in response.data && response.data.data) {
      return response.data.data;
    }
    return (response.data as unknown as SavedMeetingRecord) ?? null;
  } catch (err) {
    console.warn("Could not save meeting to backend DB directly:", err);
    return null;
  }
}

/** Marks auth_out = true (fingerprint-verified time out). Throws on failure so callers can react. */
export async function updateMeetingAuthOut(
  id: string,
): Promise<SavedMeetingRecord> {
  const response = await apiClient.patch<ApiResponse<SavedMeetingRecord>>(
    `/meetings/${id}/auth-out`,
  );
  const record = response.data?.data;
  if (!record) {
    throw new Error(
      response.data?.message ||
        response.data?.error ||
        "Could not save time out",
    );
  }
  return record;
}

export async function fetchMeetingsFromDb(
  email?: string,
): Promise<SavedMeetingRecord[]> {
  try {
    const url = email
      ? `/meetings?email=${encodeURIComponent(email)}`
      : "/meetings";
    const response =
      await apiClient.get<ApiResponse<SavedMeetingRecord[]>>(url);
    if (
      response.data &&
      "data" in response.data &&
      Array.isArray(response.data.data)
    ) {
      return response.data.data;
    }
    if (Array.isArray(response.data)) {
      return response.data;
    }
    return [];
  } catch (err) {
    console.warn("Could not fetch meetings from backend DB:", err);
    return [];
  }
}

export async function deleteMeetingFromDb(id: string): Promise<boolean> {
  try {
    await apiClient.delete(`/meetings/${id}`);
    return true;
  } catch (err) {
    console.warn("Could not delete meeting from DB:", err);
    return false;
  }
}

export interface MeetingSummaryItem {
  id: string;
  title: string;
  course: string;
  date: string;
  time: string;
  duration: string;
  participants: string[];
  words: string;
  status: "Summarized";
  overview: string;
  keyPoints: string[];
  decisions: string[];
  actions: { owner: string; task: string; due: string }[];
  transcript: { t: string; who: string; text: string }[];
  meeting_code?: string;
  meeting_url?: string;
  auth_in?: boolean;
  auth_out?: boolean;
}

export interface AiSummaryResult {
  question: string;
  response: string;
  model?: string;
}

/**
 * Summarizes a meeting transcript via the aris backend Groq endpoint (`POST /meetings/ai-summary`).
 */
export async function summarizeMeetingWithAI(
  meeting: MeetingSummaryItem,
  timeoutMs = 30_000,
): Promise<AiSummaryResult> {
  const prefs = loadAppPreferences();
  if (!prefs.aiEnabled) {
    throw new Error("AI Assistant is disabled in App Preferences.");
  }
  try {
    const { data } = await apiClient.post<AiSummaryResult>(
      "/meetings/ai-summary",
      {
        course: meeting.course,
        date: meeting.date,
        transcript: meeting.transcript,
        options: {
          length: prefs.aiSummaryLength,
          language: prefs.aiSummaryLanguage,
          includeActionItems: prefs.aiSummaryIncludeActionItems,
          includeDecisions: prefs.aiSummaryIncludeDecisions,
          includeSpeakers: prefs.aiSummaryIncludeSpeakers,
        },
      },
      { timeout: timeoutMs },
    );
    return data;
  } catch (err: unknown) {
    const anyErr = err as {
      response?: { data?: { message?: string | string[] } };
      message?: string;
    };
    const serverMsg = anyErr?.response?.data?.message;
    const msg = Array.isArray(serverMsg)
      ? serverMsg.join(" ")
      : serverMsg || anyErr?.message || "Failed to summarize meeting with AI.";
    throw Object.assign(new Error(msg), { cause: err });
  }
}

export async function fetchMeetingSummariesFromDb(): Promise<
  MeetingSummaryItem[]
> {
  try {
    const response = await apiClient.get<ApiResponse<MeetingSummaryItem[]>>(
      "/meetings/summaries",
    );
    if (
      response.data &&
      "data" in response.data &&
      Array.isArray(response.data.data)
    ) {
      return response.data.data;
    }
    if (Array.isArray(response.data)) {
      return response.data;
    }
    return [];
  } catch (err) {
    console.warn("Could not fetch meeting summaries from backend DB:", err);
    return [];
  }
}
