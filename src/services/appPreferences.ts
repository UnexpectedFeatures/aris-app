import { useEffect, useState } from "react";
import {
  applyAppearance,
  loadAppearance,
  type Appearance,
} from "@/services/appearance";

export type ExportFormat = "ask" | "pdf" | "docx";
export type TableExportFormat = "ask" | "csv" | "xlsx" | "pdf";
export type DefaultDtrPeriod = "current" | "previous";
export type AiReviewTone = "formal" | "concise" | "detailed";
export type AiSummaryLength = "brief" | "standard" | "detailed";
export type AiSummaryLanguage = "english" | "bilingual";

export interface AppPreferences {
  // Appearance & Display
  appearance: Appearance;
  compactTables: boolean;
  showSidebarBadges: boolean;

  // Updates & Startup
  autoCheckUpdates: boolean;
  autoDownloadUpdates: boolean;
  showUpdateNotification: boolean;
  rememberLastRoute: boolean;
  launchOnStartup: boolean;
  minimizeToTray: boolean;
  startMinimizedToTray: boolean;

  // Notifications & Alerts
  windowsNotifications: boolean;
  onlyNotifyWhenUnfocused: boolean;
  soundEffects: boolean;
  quietDuringMeet: boolean;
  notifyTickets: boolean;
  notifySubmissions: boolean;
  notifyMeetAndHardware: boolean;
  notifyUpdatesAndExports: boolean;

  // Exports & Documents
  defaultExportFormat: ExportFormat;
  defaultTableExportFormat: TableExportFormat;
  defaultExportFolder: string | null;
  alwaysAskSaveLocation: boolean;
  defaultDtrPeriod: DefaultDtrPeriod;
  autoOpenAfterExport: boolean;
  includeTimestampInFilename: boolean;

  // Network & Diagnostics
  showConnectionStatus: boolean;

  // Meet & Hardware
  autoStartTranscript: boolean;
  autoFillArFromMeet: boolean;
  retainLocalTranscripts: boolean;
  autoConnectAuthenticator: boolean;
  autoRetryBiometricScan: boolean;

  // AI & Assistant
  aiEnabled: boolean;
  aiAutoReview: boolean;
  aiReviewIncludeFacultyPlan: boolean;
  aiCheckTypos: boolean;
  aiCheckGrammar: boolean;
  aiCheckConsistency: boolean;
  aiReviewTone: AiReviewTone;
  aiIgnoredWords: string[];
  aiSummaryLength: AiSummaryLength;
  aiSummaryLanguage: AiSummaryLanguage;
  aiSummaryIncludeActionItems: boolean;
  aiSummaryIncludeDecisions: boolean;
  aiSummaryIncludeSpeakers: boolean;
}

export const APP_PREFERENCES_KEY = "aris-app-preferences";
export const LAST_ROUTE_KEY = "aris-last-route";
const PREFERENCES_EVENT = "aris-app-preferences-updated";

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  appearance: "light",
  compactTables: false,
  showSidebarBadges: true,
  autoCheckUpdates: true,
  autoDownloadUpdates: false,
  showUpdateNotification: true,
  rememberLastRoute: true,
  launchOnStartup: false,
  minimizeToTray: false,
  startMinimizedToTray: false,
  windowsNotifications: true,
  onlyNotifyWhenUnfocused: false,
  soundEffects: true,
  quietDuringMeet: true,
  notifyTickets: true,
  notifySubmissions: true,
  notifyMeetAndHardware: true,
  notifyUpdatesAndExports: true,
  defaultExportFormat: "pdf",
  defaultTableExportFormat: "ask",
  defaultExportFolder: null,
  alwaysAskSaveLocation: true,
  defaultDtrPeriod: "current",
  autoOpenAfterExport: false,
  includeTimestampInFilename: true,
  showConnectionStatus: true,
  autoStartTranscript: true,
  autoFillArFromMeet: true,
  retainLocalTranscripts: false,
  autoConnectAuthenticator: true,
  autoRetryBiometricScan: true,
  aiEnabled: true,
  aiAutoReview: true,
  aiReviewIncludeFacultyPlan: true,
  aiCheckTypos: true,
  aiCheckGrammar: true,
  aiCheckConsistency: true,
  aiReviewTone: "formal",
  aiIgnoredWords: [],
  aiSummaryLength: "standard",
  aiSummaryLanguage: "english",
  aiSummaryIncludeActionItems: true,
  aiSummaryIncludeDecisions: true,
  aiSummaryIncludeSpeakers: true,
};

function isAppearance(value: unknown): value is Appearance {
  return (
    value === "light" ||
    value === "dark" ||
    value === "colorblind" ||
    value === "system"
  );
}

function isExportFormat(value: unknown): value is ExportFormat {
  return value === "ask" || value === "pdf" || value === "docx";
}

function isTableExportFormat(value: unknown): value is TableExportFormat {
  return (
    value === "ask" ||
    value === "csv" ||
    value === "xlsx" ||
    value === "pdf"
  );
}

function isDefaultDtrPeriod(value: unknown): value is DefaultDtrPeriod {
  return value === "current" || value === "previous";
}

function isAiReviewTone(value: unknown): value is AiReviewTone {
  return value === "formal" || value === "concise" || value === "detailed";
}

function isAiSummaryLength(value: unknown): value is AiSummaryLength {
  return value === "brief" || value === "standard" || value === "detailed";
}

function isAiSummaryLanguage(value: unknown): value is AiSummaryLanguage {
  return value === "english" || value === "bilingual";
}

function sanitizePreferences(raw: unknown): AppPreferences {
  const baseAppearance =
    typeof localStorage !== "undefined" ? loadAppearance() : "light";
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_APP_PREFERENCES, appearance: baseAppearance };
  }

  const record = raw as Record<string, unknown>;
  const bool = (key: keyof AppPreferences, fallback: boolean) =>
    typeof record[key] === "boolean" ? (record[key] as boolean) : fallback;

  return {
    appearance: isAppearance(record.appearance)
      ? record.appearance
      : baseAppearance,
    compactTables: bool("compactTables", DEFAULT_APP_PREFERENCES.compactTables),
    showSidebarBadges: bool(
      "showSidebarBadges",
      DEFAULT_APP_PREFERENCES.showSidebarBadges,
    ),
    autoCheckUpdates: bool(
      "autoCheckUpdates",
      DEFAULT_APP_PREFERENCES.autoCheckUpdates,
    ),
    autoDownloadUpdates: bool(
      "autoDownloadUpdates",
      DEFAULT_APP_PREFERENCES.autoDownloadUpdates,
    ),
    showUpdateNotification: bool(
      "showUpdateNotification",
      DEFAULT_APP_PREFERENCES.showUpdateNotification,
    ),
    rememberLastRoute: bool(
      "rememberLastRoute",
      DEFAULT_APP_PREFERENCES.rememberLastRoute,
    ),
    launchOnStartup: bool(
      "launchOnStartup",
      DEFAULT_APP_PREFERENCES.launchOnStartup,
    ),
    minimizeToTray: bool(
      "minimizeToTray",
      DEFAULT_APP_PREFERENCES.minimizeToTray,
    ),
    startMinimizedToTray: bool(
      "startMinimizedToTray",
      DEFAULT_APP_PREFERENCES.startMinimizedToTray,
    ),
    windowsNotifications: bool(
      "windowsNotifications",
      DEFAULT_APP_PREFERENCES.windowsNotifications,
    ),
    onlyNotifyWhenUnfocused: bool(
      "onlyNotifyWhenUnfocused",
      DEFAULT_APP_PREFERENCES.onlyNotifyWhenUnfocused,
    ),
    soundEffects: bool("soundEffects", DEFAULT_APP_PREFERENCES.soundEffects),
    quietDuringMeet: bool(
      "quietDuringMeet",
      DEFAULT_APP_PREFERENCES.quietDuringMeet,
    ),
    notifyTickets: bool("notifyTickets", DEFAULT_APP_PREFERENCES.notifyTickets),
    notifySubmissions: bool(
      "notifySubmissions",
      DEFAULT_APP_PREFERENCES.notifySubmissions,
    ),
    notifyMeetAndHardware: bool(
      "notifyMeetAndHardware",
      DEFAULT_APP_PREFERENCES.notifyMeetAndHardware,
    ),
    notifyUpdatesAndExports: bool(
      "notifyUpdatesAndExports",
      DEFAULT_APP_PREFERENCES.notifyUpdatesAndExports,
    ),
    defaultExportFormat: isExportFormat(record.defaultExportFormat)
      ? record.defaultExportFormat
      : DEFAULT_APP_PREFERENCES.defaultExportFormat,
    defaultTableExportFormat: isTableExportFormat(
      record.defaultTableExportFormat,
    )
      ? record.defaultTableExportFormat
      : DEFAULT_APP_PREFERENCES.defaultTableExportFormat,
    defaultExportFolder:
      typeof record.defaultExportFolder === "string" &&
      record.defaultExportFolder.trim().length > 0
        ? record.defaultExportFolder.trim()
        : null,
    alwaysAskSaveLocation: bool(
      "alwaysAskSaveLocation",
      DEFAULT_APP_PREFERENCES.alwaysAskSaveLocation,
    ),
    defaultDtrPeriod: isDefaultDtrPeriod(record.defaultDtrPeriod)
      ? record.defaultDtrPeriod
      : DEFAULT_APP_PREFERENCES.defaultDtrPeriod,
    autoOpenAfterExport: bool(
      "autoOpenAfterExport",
      DEFAULT_APP_PREFERENCES.autoOpenAfterExport,
    ),
    includeTimestampInFilename: bool(
      "includeTimestampInFilename",
      DEFAULT_APP_PREFERENCES.includeTimestampInFilename,
    ),
    showConnectionStatus: bool(
      "showConnectionStatus",
      DEFAULT_APP_PREFERENCES.showConnectionStatus,
    ),
    autoStartTranscript: bool(
      "autoStartTranscript",
      DEFAULT_APP_PREFERENCES.autoStartTranscript,
    ),
    autoFillArFromMeet: bool(
      "autoFillArFromMeet",
      DEFAULT_APP_PREFERENCES.autoFillArFromMeet,
    ),
    retainLocalTranscripts: bool(
      "retainLocalTranscripts",
      DEFAULT_APP_PREFERENCES.retainLocalTranscripts,
    ),
    autoConnectAuthenticator: bool(
      "autoConnectAuthenticator",
      DEFAULT_APP_PREFERENCES.autoConnectAuthenticator,
    ),
    autoRetryBiometricScan: bool(
      "autoRetryBiometricScan",
      DEFAULT_APP_PREFERENCES.autoRetryBiometricScan,
    ),
    aiEnabled: bool("aiEnabled", DEFAULT_APP_PREFERENCES.aiEnabled),
    aiAutoReview: bool("aiAutoReview", DEFAULT_APP_PREFERENCES.aiAutoReview),
    aiReviewIncludeFacultyPlan: bool(
      "aiReviewIncludeFacultyPlan",
      DEFAULT_APP_PREFERENCES.aiReviewIncludeFacultyPlan,
    ),
    aiCheckTypos: bool("aiCheckTypos", DEFAULT_APP_PREFERENCES.aiCheckTypos),
    aiCheckGrammar: bool(
      "aiCheckGrammar",
      DEFAULT_APP_PREFERENCES.aiCheckGrammar,
    ),
    aiCheckConsistency: bool(
      "aiCheckConsistency",
      DEFAULT_APP_PREFERENCES.aiCheckConsistency,
    ),
    aiReviewTone: isAiReviewTone(record.aiReviewTone)
      ? record.aiReviewTone
      : DEFAULT_APP_PREFERENCES.aiReviewTone,
    aiIgnoredWords: Array.isArray(record.aiIgnoredWords)
      ? record.aiIgnoredWords
          .map((w) => (typeof w === "string" ? w.trim() : ""))
          .filter(Boolean)
          .slice(0, 50)
      : DEFAULT_APP_PREFERENCES.aiIgnoredWords,
    aiSummaryLength: isAiSummaryLength(record.aiSummaryLength)
      ? record.aiSummaryLength
      : DEFAULT_APP_PREFERENCES.aiSummaryLength,
    aiSummaryLanguage: isAiSummaryLanguage(record.aiSummaryLanguage)
      ? record.aiSummaryLanguage
      : DEFAULT_APP_PREFERENCES.aiSummaryLanguage,
    aiSummaryIncludeActionItems: bool(
      "aiSummaryIncludeActionItems",
      DEFAULT_APP_PREFERENCES.aiSummaryIncludeActionItems,
    ),
    aiSummaryIncludeDecisions: bool(
      "aiSummaryIncludeDecisions",
      DEFAULT_APP_PREFERENCES.aiSummaryIncludeDecisions,
    ),
    aiSummaryIncludeSpeakers: bool(
      "aiSummaryIncludeSpeakers",
      DEFAULT_APP_PREFERENCES.aiSummaryIncludeSpeakers,
    ),
  };
}

export function applyPreferenceDomEffects(prefs: AppPreferences) {
  if (typeof document === "undefined") return;
  applyAppearance(prefs.appearance);
  document.documentElement.dataset.arisCompact = String(prefs.compactTables);
  document.documentElement.dataset.arisBadges = String(prefs.showSidebarBadges);
}

export function loadAppPreferences(): AppPreferences {
  if (typeof localStorage === "undefined") {
    return { ...DEFAULT_APP_PREFERENCES };
  }
  try {
    const raw = localStorage.getItem(APP_PREFERENCES_KEY);
    if (!raw) {
      return sanitizePreferences(null);
    }
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return sanitizePreferences(null);
  }
}

function notifyListeners() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PREFERENCES_EVENT));
  }
}

export function saveAppPreferences(next: AppPreferences): AppPreferences {
  const sanitized = sanitizePreferences(next);
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(APP_PREFERENCES_KEY, JSON.stringify(sanitized));
  }
  applyPreferenceDomEffects(sanitized);
  notifyListeners();
  return sanitized;
}

export function updateAppPreferences(
  patch: Partial<AppPreferences>,
): AppPreferences {
  const current = loadAppPreferences();
  return saveAppPreferences({ ...current, ...patch });
}

export function resetAppPreferences(): AppPreferences {
  return saveAppPreferences({ ...DEFAULT_APP_PREFERENCES });
}

export function exportAppPreferencesJson(): string {
  return JSON.stringify(loadAppPreferences(), null, 2);
}

export function importAppPreferencesJson(rawJson: string): AppPreferences {
  const parsed: unknown = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid preferences file.");
  }
  return saveAppPreferences(sanitizePreferences(parsed));
}

const PRESERVED_LOCAL_KEYS = new Set([
  APP_PREFERENCES_KEY,
  "aris-appearance",
  "aris-google-access-token",
  "aris-last-oauth-email",
]);

/**
 * Clears cached demo/offline/OTA status entries in localStorage while
 * preserving user preferences and active auth metadata.
 */
export function clearLocalAppCache(): number {
  if (typeof localStorage === "undefined") return 0;
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (key.startsWith("aris") && !PRESERVED_LOCAL_KEYS.has(key)) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    localStorage.removeItem(key);
  }
  return keysToRemove.length;
}

export function buildDiagnosticsSnapshot(extra?: {
  appVersion?: string | null;
  lastUpdateCheckAt?: number | null;
  userRole?: string | null;
}) {
  const preferences = loadAppPreferences();
  const otaStatus =
    typeof localStorage !== "undefined"
      ? localStorage.getItem("aris-ota-status") || "unknown"
      : "unavailable";

  return {
    generatedAt: new Date().toISOString(),
    appVersion: extra?.appVersion ?? "unknown",
    userRole: extra?.userRole ?? "unknown",
    otaStatus,
    lastUpdateCheckAt: extra?.lastUpdateCheckAt
      ? new Date(extra.lastUpdateCheckAt).toISOString()
      : null,
    platform: typeof navigator !== "undefined" ? navigator.platform : "unknown",
    userAgent:
      typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
    preferences,
  };
}

export function useAppPreferences() {
  const [preferences, setPreferences] = useState<AppPreferences>(() =>
    loadAppPreferences(),
  );

  useEffect(() => {
    const sync = () => setPreferences(loadAppPreferences());
    window.addEventListener(PREFERENCES_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PREFERENCES_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return {
    preferences,
    updatePreferences: updateAppPreferences,
    resetPreferences: resetAppPreferences,
  };
}
