import { isTauri } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { loadAppPreferences } from "@/services/appPreferences";

export type NotificationCategory =
  | "tickets"
  | "submissions"
  | "meetHardware"
  | "updatesExports";

export const SYSTEM_NOTIF_LOG_STORAGE_KEY = "aris_app_system_notifications_log";
export const SYSTEM_NOTIF_LOG_EVENT = "aris:system-notification-logged";
const MAX_SYSTEM_NOTIF_LOGS = 100;

export interface SystemNotificationLogEntry {
  id: string;
  title: string;
  body: string;
  category?: NotificationCategory;
  created_at: string;
}

export function loadSystemNotificationLogs(): SystemNotificationLogEntry[] {
  try {
    const raw = localStorage.getItem(SYSTEM_NOTIF_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendSystemNotificationLog(entry: {
  title: string;
  body: string;
  category?: NotificationCategory;
}): void {
  try {
    const existing = loadSystemNotificationLogs();
    const record: SystemNotificationLogEntry = {
      id: `sys:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: entry.title,
      body: entry.body,
      category: entry.category,
      created_at: new Date().toISOString(),
    };
    const next = [record, ...existing].slice(0, MAX_SYSTEM_NOTIF_LOGS);
    localStorage.setItem(SYSTEM_NOTIF_LOG_STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(SYSTEM_NOTIF_LOG_EVENT));
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export interface WindowsNotificationOptions {
  title: string;
  body: string;
  category?: NotificationCategory;
  /** Bypass unfocused/quiet/toggle checks (used by the Settings test button). */
  force?: boolean;
  /** Pass true when an active Meet session is running. */
  activeMeet?: boolean;
  /** Skip logging to the local System Notifications feed (e.g. when mirrored from /notifications). */
  skipLog?: boolean;
}

function isCategoryEnabled(
  category: NotificationCategory | undefined,
  prefs: ReturnType<typeof loadAppPreferences>,
): boolean {
  if (!category) return true;
  switch (category) {
    case "tickets":
      return prefs.notifyTickets;
    case "submissions":
      return prefs.notifySubmissions;
    case "meetHardware":
      return prefs.notifyMeetAndHardware;
    case "updatesExports":
      return prefs.notifyUpdatesAndExports;
  }
}

export async function getWindowsNotificationPermission(): Promise<
  "granted" | "denied" | "prompt" | "unsupported"
> {
  if (!isTauri()) return "unsupported";
  try {
    const granted = await isPermissionGranted();
    return granted ? "granted" : "prompt";
  } catch {
    return "unsupported";
  }
}

export async function requestWindowsNotificationPermission(): Promise<
  "granted" | "denied" | "unsupported"
> {
  if (!isTauri()) return "unsupported";
  try {
    if (await isPermissionGranted()) return "granted";
    const result = await requestPermission();
    return result === "granted" ? "granted" : "denied";
  } catch {
    return "unsupported";
  }
}

export async function sendWindowsNotification({
  title,
  body,
  category,
  force = false,
  activeMeet = false,
  skipLog = false,
}: WindowsNotificationOptions): Promise<boolean> {
  const prefs = loadAppPreferences();
  if (!skipLog && (force || isCategoryEnabled(category, prefs))) {
    appendSystemNotificationLog({ title, body, category });
  }

  if (!isTauri()) return false;

  if (!force) {
    if (!prefs.windowsNotifications) return false;
    if (!isCategoryEnabled(category, prefs)) return false;
    if (prefs.quietDuringMeet && activeMeet) return false;
    if (
      prefs.onlyNotifyWhenUnfocused &&
      typeof document !== "undefined" &&
      document.hasFocus()
    ) {
      return false;
    }
  }

  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      const permission = await requestPermission();
      granted = permission === "granted";
    }
    if (!granted) return false;

    sendNotification({ title, body });
    return true;
  } catch {
    return false;
  }
}
