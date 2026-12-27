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

export interface WindowsNotificationOptions {
  title: string;
  body: string;
  category?: NotificationCategory;
  /** Bypass unfocused/quiet/toggle checks (used by the Settings test button). */
  force?: boolean;
  /** Pass true when an active Meet session is running. */
  activeMeet?: boolean;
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
}: WindowsNotificationOptions): Promise<boolean> {
  if (!isTauri()) return false;

  const prefs = loadAppPreferences();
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
