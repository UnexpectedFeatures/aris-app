import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { useAuth } from "@/app/authContext";
import { authenticatorApi } from "@/services/rustMiddleware";
import { toBridgeError } from "@/data/types";
import { getMyFingerprintRegistration } from "@/services/biometricsService";
import { matchesFingerprintRegistration } from "@/services/fingerprintValidation";
import {
  saveMeetingToDb,
  updateMeetingAuthOut,
} from "@/services/meetingService";
import {
  queueMeetTeachingLoadAutofill,
  parseCourseString,
  formatTime12,
  getDayAbbrev,
  type MinimalCourseInfo,
} from "@/services/meetAutofillService";
import { loadAppPreferences } from "@/services/appPreferences";
import { playNotificationChime } from "@/services/soundCue";
import { sendWindowsNotification } from "@/services/windowsNotifications";

/* ─── Types ────────────────────────────────────────────────────────────────── */

export type TranscriptChunk = { who: string; text: string; t: string };

export type VerifyPurpose = "in" | "out";
export type VerifyState = {
  open: boolean;
  purpose: VerifyPurpose;
  phase: "idle" | "scanning" | "failed";
  error: string | null;
  retryable: boolean;
};

export type MeetHost = {
  name: string;
  email: string;
  user: ReturnType<typeof useAuth>["user"];
};

export type ActiveCall = {
  id: string;
  title: string;
  course: string;
  code: string;
  url: string;
  startedAt: number;
  authIn: boolean;
  host: MeetHost;
  courses: MinimalCourseInfo[];
};

type MeetState = {
  activeCall: ActiveCall | null;
  verify: VerifyState;
  transcript: TranscriptChunk[];
  notice: { id: number; text: string } | null;
  /** Bumped whenever the meetings table changed; pages reload on change. */
  meetingsVersion: number;
};

const SCAN_TEXT: Record<string, string> = {
  no_match: "Fingerprint not recognised.",
  scan_timeout: "No finger detected in time.",
  sensor_unavailable: "Fingerprint sensor is not connected.",
  busy: "The authenticator is busy with another operation.",
};
const AUTO_RETRY_SCAN_CODES = new Set(Object.keys(SCAN_TEXT));

/* ─── Tauri / URL helpers ──────────────────────────────────────────────────── */

export function buildMeetUrl(codeOrUrl: string, accountEmail?: string): string {
  let target = codeOrUrl.trim();
  if (!target.startsWith("http://") && !target.startsWith("https://")) {
    target = `https://meet.google.com/${target}`;
  }
  try {
    const parsed = new URL(target);
    if (accountEmail && accountEmail.includes("@")) {
      parsed.searchParams.set("authuser", accountEmail.trim());
      parsed.searchParams.set("login_hint", accountEmail.trim());
    }
    return parsed.toString();
  } catch {
    return target;
  }
}

export function cleanMeetCode(input: string): string {
  if (!input) return "";
  const match = input.match(/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  if (match) return match[1].toLowerCase();

  let clean = input.trim().replace(/^https?:\/\/meet\.google\.com\//i, "");
  clean = clean
    .split("?")[0]
    .replace(/[^a-zA-Z-]/g, "")
    .toLowerCase();
  return clean;
}

export async function openInAppMeet(
  url: string,
  title?: string,
  hostName?: string,
) {
  try {
    await invoke("open_in_app_meet", {
      url,
      title: title ?? "ARIS — Google Meet",
      hostName: hostName || undefined,
    });
  } catch (err) {
    console.warn("Tauri in-app window invoke error:", err);
  }
}

async function closeInAppMeet() {
  try {
    await invoke("close_in_app_meet");
  } catch (err) {
    console.warn("Tauri close in-app window invoke error:", err);
  }
}

/* ─── Store core ───────────────────────────────────────────────────────────── */

let state: MeetState = {
  activeCall: null,
  verify: {
    open: false,
    purpose: "in",
    phase: "idle",
    error: null,
    retryable: false,
  },
  transcript: [],
  notice: null,
  meetingsVersion: 0,
};
const listeners = new Set<() => void>();

function setState(patch: Partial<MeetState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function setVerify(patch: Partial<VerifyState>) {
  setState({ verify: { ...state.verify, ...patch } });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getState() {
  return state;
}

export function useMeetSession(): MeetState {
  return useSyncExternalStore(subscribe, getState, getState);
}

let noticeSeq = 0;
export function notify(text: string) {
  const prefs = loadAppPreferences();
  const isMeetActive = Boolean(state.activeCall);
  if (prefs.quietDuringMeet && isMeetActive) {
    return;
  }
  if (prefs.soundEffects) {
    playNotificationChime();
  }
  setState({ notice: { id: ++noticeSeq, text } });
  void sendWindowsNotification({
    title: "ARIS Meet",
    body: text,
    category: "meetHardware",
    activeMeet: isMeetActive,
  });
}

export function dismissNotice() {
  setState({ notice: null });
}

function bumpMeetings() {
  setState({ meetingsVersion: state.meetingsVersion + 1 });
}

/* ─── Fingerprint verification ─────────────────────────────────────────────── */

let verifyResolve: ((ts: string | null) => void) | null = null;
let scanId = 0;

export async function runScan() {
  const id = ++scanId;
  setVerify({ phase: "scanning", error: null, retryable: false });
  try {
    const connection = await authenticatorApi.connectionStatus();
    if (id !== scanId) return;
    const deviceId = connection.device?.deviceId;
    if (!connection.connected || !deviceId) {
      throw new Error(
        "No fingerprint authenticator is connected. Keep it plugged in while ARIS connects automatically, or use the Authenticator page for manual connection.",
      );
    }

    const registration = await getMyFingerprintRegistration();
    if (id !== scanId) return;
    if (deviceId.trim() !== registration.authenticator_tag.trim()) {
      throw new Error(
        "This fingerprint authenticator is registered to a different ARIS user.",
      );
    }

    const match = await authenticatorApi.send("match", { timeoutMs: 10000 });
    if (id !== scanId) return;
    if (!matchesFingerprintRegistration(match, deviceId, registration)) {
      throw {
        code: "no_match",
        message: "Fingerprint does not match your ARIS account.",
        retryable: true,
      };
    }

    const ts = new Date().toISOString();
    const resolve = verifyResolve;
    verifyResolve = null;
    setVerify({ open: false, phase: "idle", error: null });
    resolve?.(ts);
  } catch (e) {
    if (id !== scanId) return;
    const err =
      e instanceof Error
        ? { code: "verification_failed", message: e.message, retryable: false }
        : toBridgeError(e);
    setVerify({
      phase: "failed",
      error: SCAN_TEXT[err.code] ?? err.message,
      retryable: err.retryable || AUTO_RETRY_SCAN_CODES.has(err.code),
    });
  }
}

/** Opens the verify modal and auto-starts a scan. Resolves with an ISO timestamp, or null if cancelled/skipped. */
function requestVerify(purpose: VerifyPurpose) {
  return new Promise<string | null>((resolve) => {
    verifyResolve = resolve;
    setVerify({
      open: true,
      purpose,
      phase: "idle",
      error: null,
      retryable: false,
    });
    void runScan();
  });
}

export function cancelVerify() {
  scanId++; // invalidate any in-flight scan
  void authenticatorApi.send("cancel").catch(() => {});
  const resolve = verifyResolve;
  verifyResolve = null;
  setVerify({ open: false, phase: "idle", error: null, retryable: false });
  resolve?.(null);
}

/* ─── Meet code poller ─────────────────────────────────────────────────────── */

let poller: ReturnType<typeof setInterval> | null = null;

function stopPoller() {
  if (poller) {
    clearInterval(poller);
    poller = null;
  }
}

function hasRealCode(code: string) {
  return Boolean(code) && code !== "Connecting..." && code.includes("-");
}

function applyDetectedCode(rawCode: string) {
  const call = state.activeCall;
  if (!call) return;
  const clean = cleanMeetCode(rawCode);
  if (!clean || call.code === clean) return;
  setState({
    activeCall: {
      ...call,
      code: clean,
      url: buildMeetUrl(clean, call.host.email),
    },
  });
  notify(`Google Meet room confirmed: ${clean}`);
}

function startPoller() {
  stopPoller();
  poller = setInterval(async () => {
    const call = state.activeCall;
    if (!call) {
      stopPoller();
      return;
    }
    if (hasRealCode(call.code)) return;
    try {
      const detected = await invoke<string | null>("get_in_app_meet_code");
      if (detected && detected.includes("-")) applyDetectedCode(detected);
    } catch {
      // non-blocking
    }
  }, 1000);
}

/* ─── App-lifetime Tauri listeners ─────────────────────────────────────────── */

let listenersReady = false;

/** Idempotent. Called once by <MeetSessionHost /> so these outlive any page. */
export function initMeetListeners() {
  if (listenersReady) return;
  listenersReady = true;

  listen<string>("meet-code-detected", (event) => {
    const realCode = cleanMeetCode(event.payload || "");
    if (realCode) applyDetectedCode(realCode);
  }).catch(() => {});

  listen<TranscriptChunk>("meet-transcript-chunk", (event) => {
    if (!loadAppPreferences().autoStartTranscript) return;
    const chunk = event.payload;
    if (!chunk || !chunk.text) return;
    console.log(
      `%c[ARIS FRONTEND] 🎙️ CAPTION RECEIVED: [${chunk.t}] ${chunk.who}: ${chunk.text}`,
      "color: #16a34a; font-weight: bold;",
    );
    const prev = state.transcript;
    const last = prev[prev.length - 1];
    if (last && last.who === chunk.who && last.text === chunk.text) return;
    setState({ transcript: [...prev, chunk] });
  }).catch(() => {});

  // Google Meet window closed or call ended — works from any page.
  listen("meet-session-ended", () => {
    if (state.activeCall && !isEnding) void endMeet();
  }).catch(() => {});
}

/* ─── Start / end ──────────────────────────────────────────────────────────── */

let isEnding = false;

export async function startMeet(opts: {
  mode: "instant" | "join";
  /** Required for mode "join" (already cleaned). */
  code?: string;
  course: string;
  host: MeetHost;
  courses: MinimalCourseInfo[];
}): Promise<boolean> {
  if (state.activeCall || state.verify.open || isEnding) return false;

  const verifiedAt = await requestVerify("in");
  if (!verifiedAt) return false;

  setState({ transcript: [] });
  void invoke("clear_in_app_meet_transcript").catch(() => {});

  const { host, course, courses } = opts;
  const isJoin = opts.mode === "join";
  const joinCode = opts.code ?? "";
  const url = buildMeetUrl(isJoin ? joinCode : "new", host.email);
  const windowTitle = isJoin
    ? `ARIS Meeting (${joinCode}) — ${host.email}`
    : `ARIS Google Meet — ${host.name} (${host.email})`;

  await openInAppMeet(url, windowTitle, host.name);

  const courseCodeOnly = course.split(/[·\-–]/)[0].trim();

  setState({
    activeCall: {
      id: (isJoin ? "join-" : "instant-") + Date.now(),
      title: isJoin
        ? `Meeting (${joinCode})`
        : `${courseCodeOnly} Online Class Session`,
      course,
      code: isJoin ? joinCode : "Connecting...",
      url,
      startedAt: Date.now(),
      authIn: true,
      host,
      courses,
    },
  });
  startPoller();

  notify(
    isJoin
      ? `Joined meet.google.com/${joinCode} as ${host.email}`
      : `Verified. Google Meet connecting for ${course}...`,
  );
  return true;
}

export async function endMeet() {
  if (isEnding) return;
  const currentCall = state.activeCall;
  if (!currentCall) return;

  // Acquire lock & clear the call immediately so no duplicate trigger can run.
  isEnding = true;
  stopPoller();
  setState({ activeCall: null });

  // Capture the end time now so the verification wait is not counted.
  const endedAtMs = Date.now();
  const { host, courses } = currentCall;
  const hostEmail = host.user?.email || host.email;

  try {
    // Try to capture the final real room code before destroying the window.
    let realCode = currentCall.code;
    if (!hasRealCode(realCode)) {
      try {
        const detected = await invoke<string | null>("get_in_app_meet_code");
        if (detected) {
          const clean = cleanMeetCode(detected);
          if (clean) realCode = clean;
        }
      } catch {
        /* empty */
      }
    }

    await closeInAppMeet();

    // Full captured transcript from the Tauri backend
    let finalTranscript: TranscriptChunk[] = [];
    try {
      finalTranscript = await invoke<TranscriptChunk[]>(
        "get_in_app_meet_transcript",
      );
    } catch {
      finalTranscript = state.transcript;
    }
    if (!finalTranscript || finalTranscript.length === 0) {
      finalTranscript = state.transcript;
    }

    const participants = Array.from(
      new Set(
        [host.name, ...finalTranscript.map((t) => t.who)].filter(Boolean),
      ),
    );
    const transcriptSource = finalTranscript
      .map((t) => `${t.t} - ${t.who}: ${t.text}`)
      .join("\n");
    const wordCount = transcriptSource
      ? transcriptSource.split(/\s+/).filter(Boolean).length
      : 0;

    const startedAtDate = new Date(currentCall.startedAt);
    const endedAtDate = new Date(endedAtMs);
    const durationSeconds = Math.max(
      0,
      Math.floor((endedAtMs - currentCall.startedAt) / 1000),
    );
    const durationMinutes = Math.max(1, Math.ceil(durationSeconds / 60));

    const realUrl = buildMeetUrl(realCode, host.email);

    // Parse course & section info for Teaching Load autofill
    const rawCourse = currentCall.course || (courses[0]?.code ?? "");
    const parsedCourse = parseCourseString(rawCourse, courses);
    const meetingDay = getDayAbbrev(startedAtDate);
    const meetingTime = `${formatTime12(startedAtDate)} – ${formatTime12(endedAtDate)}`;
    const meetingDateStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
    }).format(startedAtDate);
    const autofillTopic =
      currentCall.title &&
      !currentCall.title.startsWith("Instant Class") &&
      !currentCall.title.startsWith("Meeting (")
        ? currentCall.title.trim().toUpperCase()
        : `${parsedCourse.courseCode} ONLINE CLASS LECTURE & DISCUSSION`;
    const autofillTask = "Lecture and Discussion, Activity";

    console.log(
      "\n================== [ARIS FRONTEND] 🏁 SAVING MEETING & QUEUING TEACHING LOAD ==================",
    );
    console.log("Meeting Code:", realCode);
    console.log("Allocated Course:", parsedCourse);
    console.log("Held Date:", meetingDateStr);
    console.log("Meeting Time:", meetingTime);
    console.log("Total Transcript Lines:", finalTranscript.length);
    console.log(
      "============================================================================================\n",
    );

    const meetPrefs = loadAppPreferences();

    if (meetPrefs.retainLocalTranscripts && finalTranscript.length > 0 && typeof localStorage !== "undefined") {
      try {
        const key = "aris-retained-transcripts";
        const existing = JSON.parse(localStorage.getItem(key) || "[]") as unknown[];
        const next = [
          {
            id: currentCall.id,
            code: realCode,
            title: currentCall.title,
            savedAt: new Date().toISOString(),
            transcript: finalTranscript,
          },
          ...(Array.isArray(existing) ? existing : []),
        ].slice(0, 20);
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
    } else if (!meetPrefs.retainLocalTranscripts) {
      setState({ transcript: [] });
    }

    // Auto-queue teaching load autofill for Submit page (scoped to authenticated professor)
    if (meetPrefs.autoFillArFromMeet) {
      queueMeetTeachingLoadAutofill(
        {
          id: `meet_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          meetingId: currentCall.id,
          userEmail: hostEmail,
          userId: host.user?.id,
          courseCode: parsedCourse.courseCode,
          courseTitle: parsedCourse.courseTitle,
          section: parsedCourse.section,
          units: parsedCourse.units,
          meetingDate: meetingDateStr,
          meetingDay,
          meetingTime,
          meetingCode: realCode,
          durationMinutes,
          topics: autofillTopic,
          tasks: autofillTask,
          campus: "",
          createdAt: new Date().toISOString(),
        },
        hostEmail,
      );
    }

    // Save to backend first (auth_out is attached afterwards) so the record
    // exists even if verification is skipped or the app closes mid-scan.
    let savedId: string | undefined;
    try {
      const saved = await saveMeetingToDb({
        title: currentCall.title,
        name: currentCall.title,
        course: `${parsedCourse.courseCode} · ${parsedCourse.section}`,
        meeting_code: realCode,
        meeting_url: realUrl,
        started_at: startedAtDate.toISOString(),
        ended_at: endedAtDate.toISOString(),
        duration_seconds: durationSeconds,
        duration_minutes: durationMinutes,
        start_time: startedAtDate.toTimeString().split(" ")[0],
        end_time: endedAtDate.toTimeString().split(" ")[0],
        meeting_date: meetingDateStr,
        status: finalTranscript.length > 0 ? "summarized" : "completed",
        user_email: host.email,
        professor_id: host.user?.id,
        info: `Google Meet hosted by ${host.name} (${host.email})`,
        transcript: finalTranscript.length > 0 ? finalTranscript : undefined,
        transcript_source: transcriptSource || undefined,
        participants: participants.length > 0 ? participants : undefined,
        word_count: wordCount > 0 ? wordCount : undefined,
        auth_in: currentCall.authIn,
      });
      savedId = saved?.id;
    } catch (err) {
      console.warn("DB save meeting failed:", err);
    }

    bumpMeetings();

    // Time-out verification. Skipping leaves auth_out empty; the history row
    // then shows a "Verify Time Out" fail-safe button.
    let timedOut = false;
    if (savedId && currentCall.authIn) {
      const authOut = await requestVerify("out");
      if (authOut) {
        try {
          await updateMeetingAuthOut(savedId);
          timedOut = true;
        } catch (err) {
          console.warn("auth_out save failed:", err);
        }
        bumpMeetings();
      }
    }

    notify(
      timedOut
        ? `Call ended (${realCode}). Time out verified.`
        : currentCall.authIn
          ? `Call ended (${realCode}). Time out not verified.`
          : `Call ended (${realCode}). Auto-added ${parsedCourse.courseCode} to Teaching Load on Submit page!`,
    );
  } finally {
    isEnding = false;
  }
}
