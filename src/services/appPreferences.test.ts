import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_PREFERENCES_KEY,
  DEFAULT_APP_PREFERENCES,
  buildDiagnosticsSnapshot,
  clearLocalAppCache,
  exportAppPreferencesJson,
  importAppPreferencesJson,
  loadAppPreferences,
  resetAppPreferences,
  updateAppPreferences,
} from "./appPreferences";

function createStorageMock() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

describe("appPreferences", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", createStorageMock());
  });

  it("returns defaults when localStorage is empty or corrupted", () => {
    expect(loadAppPreferences()).toEqual(DEFAULT_APP_PREFERENCES);

    localStorage.setItem(APP_PREFERENCES_KEY, "{not-valid-json");
    expect(loadAppPreferences()).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it("sanitizes invalid field values and preserves valid overrides", () => {
    localStorage.setItem(
      APP_PREFERENCES_KEY,
      JSON.stringify({
        appearance: "invalid-theme",
        defaultExportFormat: "csv",
        defaultTableExportFormat: "docx",
        autoRetryBiometricScan: "nope",
        compactTables: true,
        autoCheckUpdates: false,
      }),
    );

    const loaded = loadAppPreferences();
    expect(loaded.appearance).toBe(DEFAULT_APP_PREFERENCES.appearance);
    expect(loaded.defaultExportFormat).toBe("pdf");
    expect(loaded.defaultTableExportFormat).toBe("ask");
    expect(loaded.autoRetryBiometricScan).toBe(true);
    expect(loaded.compactTables).toBe(true);
    expect(loaded.autoCheckUpdates).toBe(false);
  });

  it("updates and resets preferences", () => {
    const updated = updateAppPreferences({
      defaultExportFormat: "ask",
      defaultTableExportFormat: "xlsx",
      autoRetryBiometricScan: false,
      quietDuringMeet: false,
      windowsNotifications: false,
      notifyTickets: false,
    });
    expect(updated.defaultExportFormat).toBe("ask");
    expect(updated.defaultTableExportFormat).toBe("xlsx");
    expect(updated.windowsNotifications).toBe(false);
    expect(updated.notifyTickets).toBe(false);
    expect(updated.autoRetryBiometricScan).toBe(false);
    expect(loadAppPreferences().quietDuringMeet).toBe(false);

    const reset = resetAppPreferences();
    expect(reset).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it("clears cached aris keys while keeping preferences and auth metadata", () => {
    updateAppPreferences({ compactTables: true });
    localStorage.setItem("aris:demo:/users", "[]");
    localStorage.setItem("aris-ota-status", "installed");
    localStorage.setItem("aris-last-oauth-email", "prof@example.edu");
    localStorage.setItem("unrelated-key", "keep");

    const removed = clearLocalAppCache();
    expect(removed).toBe(2);
    expect(localStorage.getItem("aris:demo:/users")).toBeNull();
    expect(localStorage.getItem("aris-ota-status")).toBeNull();
    expect(localStorage.getItem(APP_PREFERENCES_KEY)).not.toBeNull();
    expect(localStorage.getItem("aris-last-oauth-email")).toBe("prof@example.edu");
    expect(localStorage.getItem("unrelated-key")).toBe("keep");
  });

  it("builds a diagnostics snapshot without sensitive tokens", () => {
    localStorage.setItem("aris-ota-status", "installed");
    const snapshot = buildDiagnosticsSnapshot({
      appVersion: "1.7.0",
      userRole: "professor",
      lastUpdateCheckAt: 1700000000000,
    });

    expect(snapshot.appVersion).toBe("1.7.0");
    expect(snapshot.userRole).toBe("professor");
    expect(snapshot.otaStatus).toBe("installed");
    expect(snapshot.lastUpdateCheckAt).toBe(new Date(1700000000000).toISOString());
    expect(snapshot.preferences).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it("exports and imports preferences JSON safely", () => {
    updateAppPreferences({
      minimizeToTray: true,
      defaultDtrPeriod: "previous",
      defaultExportFolder: "C:\\ARIS\\Exports",
      alwaysAskSaveLocation: false,
      showConnectionStatus: false,
    });

    const exported = exportAppPreferencesJson();
    resetAppPreferences();
    expect(loadAppPreferences().minimizeToTray).toBe(false);

    const imported = importAppPreferencesJson(exported);
    expect(imported.minimizeToTray).toBe(true);
    expect(imported.defaultDtrPeriod).toBe("previous");
    expect(imported.defaultExportFolder).toBe("C:\\ARIS\\Exports");
    expect(imported.alwaysAskSaveLocation).toBe(false);
    expect(imported.showConnectionStatus).toBe(false);
    expect(() => importAppPreferencesJson("[]")).toThrow();
  });
});
