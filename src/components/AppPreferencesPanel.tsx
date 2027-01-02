import { useEffect, useMemo, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Bell,
  Check,
  Cpu,
  Download,
  FileDown,
  FolderOpen,
  HardDrive,
  Monitor,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Volume2,
} from "lucide-react";
import { useAuth } from "@/app/authContext";
import { Badge, Card, Toggle } from "@/components/ui";
import {
  DownloadManagerUpdatesSection,
  HardwareDriverSection,
} from "@/components/DownloadManagerSection";
import { useUpdater } from "@/providers/UpdateProvider";
import {
  buildDiagnosticsSnapshot,
  clearLocalAppCache,
  exportAppPreferencesJson,
  importAppPreferencesJson,
  useAppPreferences,
  type AiReviewTone,
  type AiSummaryLanguage,
  type AiSummaryLength,
  type DefaultDtrPeriod,
  type ExportFormat,
  type TableExportFormat,
} from "@/services/appPreferences";
import type { Appearance } from "@/services/appearance";
import {
  getWindowsNotificationPermission,
  requestWindowsNotificationPermission,
  sendWindowsNotification,
} from "@/services/windowsNotifications";

const INK = "#111c14";
const MUTED = "#8fa394";

type CategoryId =
  | "appearance"
  | "notifications"
  | "updates"
  | "exports"
  | "meet_hardware"
  | "ai"
  | "diagnostics";

const CATEGORIES: {
  id: CategoryId;
  label: string;
  subtitle: string;
  icon: typeof Palette;
}[] = [
  {
    id: "appearance",
    label: "Appearance",
    subtitle: "Theme, density & badges",
    icon: Palette,
  },
  {
    id: "notifications",
    label: "Notifications",
    subtitle: "Windows alerts & sounds",
    icon: Bell,
  },
  {
    id: "updates",
    label: "Updates & Downloads",
    subtitle: "Releases, installers & launch",
    icon: RefreshCw,
  },
  {
    id: "exports",
    label: "Exports & Files",
    subtitle: "Default format & saving",
    icon: FileDown,
  },
  {
    id: "meet_hardware",
    label: "Meet & Hardware",
    subtitle: "Transcripts & biometrics",
    icon: Cpu,
  },
  {
    id: "ai",
    label: "AI & Assistant",
    subtitle: "AR review & summaries",
    icon: Sparkles,
  },
  {
    id: "diagnostics",
    label: "Cache & Diagnostics",
    subtitle: "Logs, cache & reset",
    icon: HardDrive,
  },
];

const APPEARANCE_SWATCHES: {
  value: Appearance;
  label: string;
  desc: string;
  surface: string;
  bar: string;
  accent: string;
}[] = [
  {
    value: "light",
    label: "Light",
    desc: "Clean daylight UI",
    surface: "#ffffff",
    bar: "#f2f5f3",
    accent: "#3a7d4e",
  },
  {
    value: "dark",
    label: "Dark",
    desc: "Low-glare workspace",
    surface: "#152018",
    bar: "#203025",
    accent: "#53b872",
  },
  {
    value: "system",
    label: "System",
    desc: "Match OS theme",
    surface: "linear-gradient(135deg, #ffffff 50%, #152018 50%)",
    bar: "#d9e3dc",
    accent: "#3a7d4e",
  },
  {
    value: "colorblind",
    label: "Colorblind",
    desc: "High-contrast cues",
    surface: "#ffffff",
    bar: "#eef2f6",
    accent: "#2563eb",
  },
];

const EXPORT_FORMAT_OPTIONS: {
  value: ExportFormat;
  label: string;
  hint: string;
}[] = [
  { value: "ask", label: "Ask anytime", hint: "Prompt each time" },
  { value: "pdf", label: "PDF", hint: "Print-ready" },
  { value: "docx", label: "DOCX", hint: "Editable Word" },
];

const TABLE_EXPORT_FORMAT_OPTIONS: {
  value: TableExportFormat;
  label: string;
  hint: string;
}[] = [
  { value: "ask", label: "Ask anytime", hint: "Show format menu" },
  { value: "csv", label: "CSV", hint: "Comma-separated" },
  { value: "xlsx", label: "XLSX", hint: "Excel workbook" },
  { value: "pdf", label: "PDF", hint: "Printable table" },
];

function SettingRow({
  title,
  desc,
  children,
}: {
  title: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="user-settings-preference-row flex min-h-[60px] items-center justify-between gap-4 border-t py-3 first:border-t-0"
      style={{ borderColor: "#f0f3f1" }}
    >
      <div className="min-w-0 pr-2">
        <p className="text-[13.5px] font-medium" style={{ color: INK }}>
          {title}
        </p>
        <p className="mt-0.5 text-[12px] leading-snug" style={{ color: MUTED }}>
          {desc}
        </p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function AppPreferencesPanel() {
  const { user } = useAuth();
  const { preferences, updatePreferences, resetPreferences } =
    useAppPreferences();
  const {
    currentVersion,
    lastCheckedAt,
  } = useUpdater();

  const [activeCategory, setActiveCategory] =
    useState<CategoryId>("appearance");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<
    "granted" | "denied" | "prompt" | "unsupported"
  >("prompt");
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void getWindowsNotificationPermission().then(setNotifPermission);
  }, []);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CATEGORIES;
    return CATEGORIES.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const showStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const handleClearCache = () => {
    const removed = clearLocalAppCache();
    showStatus(
      removed > 0
        ? `Cleared ${removed} cached local ${removed === 1 ? "entry" : "entries"}.`
        : "Local cache is already clean.",
    );
  };

  const handleResetPreferences = () => {
    resetPreferences();
    if (isTauri()) {
      void invoke("set_minimize_to_tray", { enabled: false }).catch(() => {});
    }
    showStatus("App preferences restored to defaults.");
  };

  const handleToggleStartup = async () => {
    const next = !preferences.launchOnStartup;
    if (isTauri()) {
      try {
        const { enable, disable } = await import("@tauri-apps/plugin-autostart");
        if (next) await enable();
        else await disable();
      } catch {
        showStatus("Could not update Windows startup registration.");
        return;
      }
    }
    updatePreferences({ launchOnStartup: next });
  };

  const handleToggleMinimizeToTray = async () => {
    const next = !preferences.minimizeToTray;
    if (isTauri()) {
      await invoke("set_minimize_to_tray", { enabled: next }).catch(() => {});
    }
    updatePreferences({ minimizeToTray: next });
  };

  const handleChooseExportFolder = async () => {
    if (!isTauri()) {
      showStatus("Folder selection is available in the desktop app.");
      return;
    }
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Choose Default Export Folder",
      });
      if (typeof selected === "string" && selected) {
        updatePreferences({ defaultExportFolder: selected });
        showStatus("Default export folder updated.");
      }
    } catch {
      showStatus("Unable to open folder picker.");
    }
  };

  const handleOpenLogsFolder = async () => {
    if (!isTauri()) {
      showStatus("Logs folder is available in the desktop app.");
      return;
    }
    try {
      await invoke("open_logs_folder");
    } catch {
      showStatus("Unable to open logs folder.");
    }
  };

  const handleExportPreferences = () => {
    const blob = new Blob([exportAppPreferencesJson()], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aris-preferences-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showStatus("Preferences exported.");
  };

  const handleImportPreferencesFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importAppPreferencesJson(text);
      if (isTauri()) {
        await invoke("set_minimize_to_tray", {
          enabled: imported.minimizeToTray,
        }).catch(() => {});
      }
      showStatus("Preferences imported and applied.");
    } catch {
      showStatus("Invalid preferences JSON file.");
    }
  };

  const handleTestWindowsNotification = async () => {
    const perm = await requestWindowsNotificationPermission();
    setNotifPermission(perm === "unsupported" ? "unsupported" : perm);
    const sent = await sendWindowsNotification({
      title: "ARIS Desktop",
      body: "Windows notifications are active for ARIS.",
      force: true,
    });
    showStatus(
      sent
        ? "Test notification sent to Windows Action Center."
        : "Windows notifications require the Tauri desktop app with permission granted.",
    );
  };

  const handleExportDiagnostics = () => {
    const snapshot = buildDiagnosticsSnapshot({
      appVersion: currentVersion,
      lastUpdateCheckAt: lastCheckedAt,
      userRole: user?.role ?? null,
    });
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aris-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showStatus("Diagnostic snapshot downloaded.");
  };

  const activeMeta =
    CATEGORIES.find((c) => c.id === activeCategory) ?? CATEGORIES[0];
  const ActiveIcon = activeMeta.icon;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* Left Navigation Rail */}
      <Card className="user-settings-content-card flex h-fit flex-col gap-3 p-4 lg:sticky lg:top-0 lg:self-start">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8fa394]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter settings…"
            className="h-9 w-full rounded-xl border border-[#e7ece9] bg-[#f8faf9] pl-8 pr-3 text-[12.5px] text-[#111c14] placeholder:text-[#8fa394] focus:border-[#3a7d4e] focus:bg-white focus:outline-none"
          />
        </div>

        <nav className="flex flex-col gap-1" aria-label="App settings sections">
          {filteredCategories.map((category) => {
            const Icon = category.icon;
            const active = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setActiveCategory(category.id)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-all"
                style={{
                  background: active ? "#eaf4ee" : "transparent",
                  color: active ? "#1b4328" : "#425247",
                }}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors"
                  style={{
                    background: active ? "#2f7043" : "#f3f6f4",
                    color: active ? "#ffffff" : "#5a6b5e",
                  }}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">
                    {category.label}
                  </span>
                  <span
                    className="block truncate text-[11px]"
                    style={{ color: active ? "#3a7d4e" : "#8fa394" }}
                  >
                    {category.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
          {filteredCategories.length === 0 && (
            <p className="px-3 py-4 text-center text-[12px] text-[#8fa394]">
              No matching settings sections.
            </p>
          )}
        </nav>

        <div
          className="mt-1 flex items-center justify-between rounded-2xl border px-3 py-2.5"
          style={{ borderColor: "#edf1ee", background: "#f9fbfa" }}
        >
          <span className="text-[11.5px] font-medium text-[#5a6b5e]">
            Client Build
          </span>
          <Badge tone="green">
            {currentVersion ? `v${currentVersion}` : "Desktop"}
          </Badge>
        </div>
      </Card>

      {/* Right Settings Canvas */}
      <div className="flex min-w-0 flex-col gap-4">
        {statusMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-[12.5px] font-medium"
            style={{
              background: "#eaf4ee",
              borderColor: "#c8e3d1",
              color: "#2f7043",
            }}
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        <Card className="user-settings-content-card p-6">
          <div
            className="flex items-center gap-3 border-b pb-4"
            style={{ borderColor: "#eef1ef" }}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eaf4ee] text-[#2f7043]">
              <ActiveIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold" style={{ color: INK }}>
                {activeMeta.label}
              </h2>
              <p className="text-[12.5px]" style={{ color: MUTED }}>
                {activeMeta.subtitle}
              </p>
            </div>
          </div>

          {activeCategory === "appearance" && (
            <div className="mt-4 flex flex-col gap-5">
              <div>
                <p className="text-[13.5px] font-medium" style={{ color: INK }}>
                  Theme appearance
                </p>
                <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
                  Choose how ARIS looks on this computer.
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {APPEARANCE_SWATCHES.map((swatch) => {
                    const selected = preferences.appearance === swatch.value;
                    return (
                      <button
                        key={swatch.value}
                        type="button"
                        onClick={() =>
                          updatePreferences({ appearance: swatch.value })
                        }
                        className="group flex cursor-pointer flex-col rounded-2xl border p-2.5 text-left transition-all"
                        style={{
                          borderColor: selected ? "#2f7043" : "#e7ece9",
                          background: selected ? "#f4faf6" : "#ffffff",
                          boxShadow: selected
                            ? "0 0 0 1px #2f7043"
                            : "none",
                        }}
                      >
                        <div
                          className="relative mb-2 h-12 w-full overflow-hidden rounded-xl border border-black/10 p-1.5"
                          style={{ background: swatch.surface }}
                        >
                          <div
                            className="h-2 w-8 rounded-full"
                            style={{ background: swatch.accent }}
                          />
                          <div
                            className="mt-1.5 h-2 w-14 rounded-full"
                            style={{ background: swatch.bar }}
                          />
                          {selected && (
                            <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2f7043] text-white">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </div>
                        <span
                          className="text-[12.5px] font-semibold"
                          style={{ color: INK }}
                        >
                          {swatch.label}
                        </span>
                        <span className="text-[11px]" style={{ color: MUTED }}>
                          {swatch.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Compact data tables"
                  desc="Reduce row padding in DTR logs, approvals, and history tables."
                >
                  <Toggle
                    on={preferences.compactTables}
                    onChange={() =>
                      updatePreferences({
                        compactTables: !preferences.compactTables,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Sidebar notification badges"
                  desc="Show unread and pending counters on navigation items."
                >
                  <Toggle
                    on={preferences.showSidebarBadges}
                    onChange={() =>
                      updatePreferences({
                        showSidebarBadges: !preferences.showSidebarBadges,
                      })
                    }
                  />
                </SettingRow>
              </div>
            </div>
          )}

          {activeCategory === "notifications" && (
            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#dcebe1] bg-[#f4faf6] p-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#2f7043] shadow-xs">
                    <Bell className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-[13.5px] font-semibold text-[#111c14]">
                        Windows Action Center Notifications
                      </p>
                      <Badge
                        tone={
                          notifPermission === "granted"
                            ? "green"
                            : notifPermission === "denied"
                              ? "red"
                              : "gray"
                        }
                      >
                        {notifPermission === "granted"
                          ? "Allowed"
                          : notifPermission === "denied"
                            ? "Blocked"
                            : notifPermission === "unsupported"
                              ? "Desktop only"
                              : "Prompt on first alert"}
                      </Badge>
                    </div>
                    <p className="text-[12px] text-[#5a6b5e]">
                      Send native Windows toast alerts for tickets, approvals,
                      Meet, and updates.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleTestWindowsNotification()}
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#2f7043] px-3.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#255b36]"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send test
                </button>
              </div>

              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Enable Windows notifications"
                  desc="Show native Windows notifications for enabled ARIS events."
                >
                  <Toggle
                    on={preferences.windowsNotifications}
                    onChange={() =>
                      updatePreferences({
                        windowsNotifications:
                          !preferences.windowsNotifications,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Only notify when app is unfocused"
                  desc="Avoid Windows toasts while you are actively looking at ARIS."
                >
                  <Toggle
                    on={preferences.onlyNotifyWhenUnfocused}
                    onChange={() =>
                      updatePreferences({
                        onlyNotifyWhenUnfocused:
                          !preferences.onlyNotifyWhenUnfocused,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Alert sound effects"
                  desc="Play a subtle chime for biometric scans and new alerts."
                >
                  <div className="flex items-center gap-2">
                    <Volume2 className="h-4 w-4 text-[#8fa394]" />
                    <Toggle
                      on={preferences.soundEffects}
                      onChange={() =>
                        updatePreferences({
                          soundEffects: !preferences.soundEffects,
                        })
                      }
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  title="Quiet mode during Meet"
                  desc="Suppress non-critical alerts while a Meet session is active."
                >
                  <Toggle
                    on={preferences.quietDuringMeet}
                    onChange={() =>
                      updatePreferences({
                        quietDuringMeet: !preferences.quietDuringMeet,
                      })
                    }
                  />
                </SettingRow>
              </div>

              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Support tickets & live replies"
                  desc="Notify when a support ticket is created, updated, or replied to."
                >
                  <Toggle
                    on={preferences.notifyTickets}
                    onChange={() =>
                      updatePreferences({
                        notifyTickets: !preferences.notifyTickets,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Submissions & announcements"
                  desc="Notify on new unread AR/DTR status alerts and announcements."
                >
                  <Toggle
                    on={preferences.notifySubmissions}
                    onChange={() =>
                      updatePreferences({
                        notifySubmissions: !preferences.notifySubmissions,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Meet & biometric hardware"
                  desc="Notify when Meet ends, time-out verification is due, or scanner connects."
                >
                  <Toggle
                    on={preferences.notifyMeetAndHardware}
                    onChange={() =>
                      updatePreferences({
                        notifyMeetAndHardware:
                          !preferences.notifyMeetAndHardware,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="App updates & file exports"
                  desc="Notify when a desktop update is available or an export finishes."
                >
                  <Toggle
                    on={preferences.notifyUpdatesAndExports}
                    onChange={() =>
                      updatePreferences({
                        notifyUpdatesAndExports:
                          !preferences.notifyUpdatesAndExports,
                      })
                    }
                  />
                </SettingRow>
              </div>
            </div>
          )}

          {activeCategory === "updates" && (
            <div className="mt-4 flex flex-col gap-5">
              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Auto-check for updates on launch"
                  desc="Check GitHub Releases automatically when ARIS Desktop starts."
                >
                  <Toggle
                    on={preferences.autoCheckUpdates}
                    onChange={() =>
                      updatePreferences({
                        autoCheckUpdates: !preferences.autoCheckUpdates,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Auto-download available updates"
                  desc="Download new installers in the background and prompt to restart."
                >
                  <Toggle
                    on={preferences.autoDownloadUpdates}
                    onChange={() =>
                      updatePreferences({
                        autoDownloadUpdates: !preferences.autoDownloadUpdates,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Show update notification banner"
                  desc="Display an in-app notification when a new ARIS Desktop update is available, including on the sign-in screen."
                >
                  <Toggle
                    on={preferences.showUpdateNotification}
                    onChange={() =>
                      updatePreferences({
                        showUpdateNotification:
                          !preferences.showUpdateNotification,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Remember last opened section"
                  desc="Return to your previous page after signing back in."
                >
                  <Toggle
                    on={preferences.rememberLastRoute}
                    onChange={() =>
                      updatePreferences({
                        rememberLastRoute: !preferences.rememberLastRoute,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Launch ARIS on Windows startup"
                  desc="Automatically start ARIS Desktop when you sign into Windows."
                >
                  <Toggle
                    on={preferences.launchOnStartup}
                    onChange={() => void handleToggleStartup()}
                  />
                </SettingRow>

                <SettingRow
                  title="Minimize to system tray on close"
                  desc="Keep ARIS running in the tray for notifications instead of quitting."
                >
                  <Toggle
                    on={preferences.minimizeToTray}
                    onChange={() => void handleToggleMinimizeToTray()}
                  />
                </SettingRow>

                <SettingRow
                  title="Start minimized to tray"
                  desc="Hide the main window into the tray when ARIS Desktop launches."
                >
                  <Toggle
                    on={preferences.startMinimizedToTray}
                    onChange={() =>
                      updatePreferences({
                        startMinimizedToTray: !preferences.startMinimizedToTray,
                      })
                    }
                  />
                </SettingRow>
              </div>

              <DownloadManagerUpdatesSection />
            </div>
          )}

          {activeCategory === "exports" && (
            <div className="mt-4 flex flex-col gap-4">
              <div>
                <p className="text-[13.5px] font-medium" style={{ color: INK }}>
                  Default document export format
                </p>
                <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
                  Preferred file format when exporting AR and DTR documents.
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2.5">
                  {EXPORT_FORMAT_OPTIONS.map((opt) => {
                    const selected =
                      preferences.defaultExportFormat === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          updatePreferences({ defaultExportFormat: opt.value })
                        }
                        className="flex cursor-pointer flex-col rounded-2xl border px-3.5 py-2.5 text-left transition-all"
                        style={{
                          borderColor: selected ? "#2f7043" : "#e7ece9",
                          background: selected ? "#f4faf6" : "#ffffff",
                          boxShadow: selected
                            ? "0 0 0 1px #2f7043"
                            : "none",
                        }}
                      >
                        <span
                          className="text-[13px] font-bold"
                          style={{ color: selected ? "#2f7043" : INK }}
                        >
                          {opt.label}
                        </span>
                        <span className="text-[11px]" style={{ color: MUTED }}>
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[13.5px] font-medium" style={{ color: INK }}>
                  Default datasheet / table export format
                </p>
                <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
                  Preferred format when exporting DTR logs, history, and
                  meeting tables.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {TABLE_EXPORT_FORMAT_OPTIONS.map((opt) => {
                    const selected =
                      preferences.defaultTableExportFormat === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          updatePreferences({
                            defaultTableExportFormat: opt.value,
                          })
                        }
                        className="flex cursor-pointer flex-col rounded-2xl border px-3.5 py-2.5 text-left transition-all"
                        style={{
                          borderColor: selected ? "#2f7043" : "#e7ece9",
                          background: selected ? "#f4faf6" : "#ffffff",
                          boxShadow: selected
                            ? "0 0 0 1px #2f7043"
                            : "none",
                        }}
                      >
                        <span
                          className="text-[13px] font-bold"
                          style={{ color: selected ? "#2f7043" : INK }}
                        >
                          {opt.label}
                        </span>
                        <span className="text-[11px]" style={{ color: MUTED }}>
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Default export folder"
                  desc={
                    preferences.defaultExportFolder ||
                    "No default folder selected."
                  }
                >
                  <div className="flex items-center gap-1.5">
                    {preferences.defaultExportFolder && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePreferences({ defaultExportFolder: null })
                        }
                        className="inline-flex h-8 cursor-pointer items-center rounded-xl border border-[#e2e8e4] bg-white px-2.5 text-[11.5px] font-medium text-[#5a6b5e] hover:bg-[#f7f9f8]"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleChooseExportFolder()}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#e2e8e4] bg-white px-3 text-[12px] font-medium text-[#3d4a41] hover:bg-[#f7f9f8]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Choose folder
                    </button>
                  </div>
                </SettingRow>

                <SettingRow
                  title="Always ask where to save"
                  desc="Show the Save As dialog even when a default export folder is set."
                >
                  <Toggle
                    on={preferences.alwaysAskSaveLocation}
                    onChange={() =>
                      updatePreferences({
                        alwaysAskSaveLocation:
                          !preferences.alwaysAskSaveLocation,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Default DTR cut-off period"
                  desc="Which semi-monthly period is selected when opening Submit DTR."
                >
                  <div className="inline-flex rounded-xl border border-[#e7ece9] bg-white p-0.5">
                    {(
                      [
                        { value: "current", label: "Current" },
                        { value: "previous", label: "Previous" },
                      ] as { value: DefaultDtrPeriod; label: string }[]
                    ).map((opt) => {
                      const selected =
                        preferences.defaultDtrPeriod === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            updatePreferences({ defaultDtrPeriod: opt.value })
                          }
                          className="cursor-pointer rounded-lg px-3 py-1 text-[12px] font-semibold transition-colors"
                          style={{
                            background: selected ? "#2f7043" : "transparent",
                            color: selected ? "#ffffff" : "#5a6b5e",
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>

                <SettingRow
                  title="Auto-open exported file"
                  desc="Open generated PDF or DOCX reports immediately after saving."
                >
                  <Toggle
                    on={preferences.autoOpenAfterExport}
                    onChange={() =>
                      updatePreferences({
                        autoOpenAfterExport: !preferences.autoOpenAfterExport,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Include timestamp in filenames"
                  desc="Append date and time to exported reports to avoid overwriting."
                >
                  <Toggle
                    on={preferences.includeTimestampInFilename}
                    onChange={() =>
                      updatePreferences({
                        includeTimestampInFilename:
                          !preferences.includeTimestampInFilename,
                      })
                    }
                  />
                </SettingRow>
              </div>
            </div>
          )}

          {activeCategory === "meet_hardware" && (
            <div className="mt-4 flex flex-col gap-4">
              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Auto-start Meet transcript"
                  desc="Begin capturing live meeting captions when joining a Meet session."
                >
                  <div className="flex items-center gap-2">
                    <Video className="h-4 w-4 text-[#8fa394]" />
                    <Toggle
                      on={preferences.autoStartTranscript}
                      onChange={() =>
                        updatePreferences({
                          autoStartTranscript: !preferences.autoStartTranscript,
                        })
                      }
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  title="Auto-fill AR from Meet"
                  desc="Pre-populate Accomplishment Report drafts from Meet summaries."
                >
                  <Toggle
                    on={preferences.autoFillArFromMeet}
                    onChange={() =>
                      updatePreferences({
                        autoFillArFromMeet: !preferences.autoFillArFromMeet,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Retain local Meet transcripts"
                  desc="Keep transcript history locally after closing the session."
                >
                  <Toggle
                    on={preferences.retainLocalTranscripts}
                    onChange={() =>
                      updatePreferences({
                        retainLocalTranscripts:
                          !preferences.retainLocalTranscripts,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Auto-connect biometric authenticator"
                  desc="Automatically connect to the USB serial scanner when detected."
                >
                  <div className="flex items-center gap-2">
                    <Monitor className="h-4 w-4 text-[#8fa394]" />
                    <Toggle
                      on={preferences.autoConnectAuthenticator}
                      onChange={() =>
                        updatePreferences({
                          autoConnectAuthenticator:
                            !preferences.autoConnectAuthenticator,
                        })
                      }
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  title="Auto-retry failed biometric scan"
                  desc="Automatically retry fingerprint verification when a scan times out or misses."
                >
                  <Toggle
                    on={preferences.autoRetryBiometricScan}
                    onChange={() =>
                      updatePreferences({
                        autoRetryBiometricScan:
                          !preferences.autoRetryBiometricScan,
                      })
                    }
                  />
                </SettingRow>
              </div>

              <HardwareDriverSection />
            </div>
          )}

          {activeCategory === "ai" && (
            <div className="mt-4 flex flex-col gap-4">
              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Enable AI Assistant"
                  desc="Allow ARIS to use Groq AI for Accomplishment Report proofreading and meeting summaries."
                >
                  <Toggle
                    on={preferences.aiEnabled}
                    onChange={() =>
                      updatePreferences({ aiEnabled: !preferences.aiEnabled })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Include Faculty Plan in AR review"
                  desc="Send your official allocated schedule so AI can flag section, day, or time mismatches."
                >
                  <Toggle
                    on={preferences.aiReviewIncludeFacultyPlan}
                    onChange={() =>
                      updatePreferences({
                        aiReviewIncludeFacultyPlan:
                          !preferences.aiReviewIncludeFacultyPlan,
                      })
                    }
                  />
                </SettingRow>
              </div>

              <div>
                <p className="text-[13px] font-semibold" style={{ color: INK }}>
                  Accomplishment Report Review
                </p>
                <div className="mt-2 rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                  <SettingRow
                    title="Auto-review while typing"
                    desc="Automatically run AI proofreading after you pause editing your AR."
                  >
                    <Toggle
                      on={preferences.aiAutoReview}
                      onChange={() =>
                        updatePreferences({
                          aiAutoReview: !preferences.aiAutoReview,
                        })
                      }
                    />
                  </SettingRow>

                  <SettingRow
                    title="Check spelling & typos"
                    desc="Flag obvious typographical and spelling errors in topics, tasks, and notes."
                  >
                    <Toggle
                      on={preferences.aiCheckTypos}
                      onChange={() =>
                        updatePreferences({
                          aiCheckTypos: !preferences.aiCheckTypos,
                        })
                      }
                    />
                  </SettingRow>

                  <SettingRow
                    title="Check grammar & past tense"
                    desc="Flag phrasing issues and future tense in completed AR entries."
                  >
                    <Toggle
                      on={preferences.aiCheckGrammar}
                      onChange={() =>
                        updatePreferences({
                          aiCheckGrammar: !preferences.aiCheckGrammar,
                        })
                      }
                    />
                  </SettingRow>

                  <SettingRow
                    title="Check schedule & date consistency"
                    desc="Verify dates match the selected period and your allocated teaching load."
                  >
                    <Toggle
                      on={preferences.aiCheckConsistency}
                      onChange={() =>
                        updatePreferences({
                          aiCheckConsistency: !preferences.aiCheckConsistency,
                        })
                      }
                    />
                  </SettingRow>

                  <SettingRow
                    title="Suggestion style"
                    desc="Tone used when AI suggests rewrites and explanations."
                  >
                    <div className="inline-flex rounded-xl border border-[#e2e8e4] bg-white p-0.5">
                      {(
                        [
                          { value: "formal", label: "Formal" },
                          { value: "concise", label: "Concise" },
                          { value: "detailed", label: "Detailed" },
                        ] as { value: AiReviewTone; label: string }[]
                      ).map((opt) => {
                        const selected = preferences.aiReviewTone === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              updatePreferences({ aiReviewTone: opt.value })
                            }
                            className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors"
                            style={{
                              background: selected ? "#2f7043" : "transparent",
                              color: selected ? "#ffffff" : "#5a6b5e",
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </SettingRow>

                  <div className="py-3.5 border-t border-[#f2f4f2]">
                    <p
                      className="text-[13.5px] font-medium"
                      style={{ color: INK }}
                    >
                      Custom ignored words &amp; acronyms
                    </p>
                    <p
                      className="mt-0.5 text-[12px]"
                      style={{ color: MUTED }}
                    >
                      Comma-separated terms (e.g. lab codes, local terms) that
                      AI should never flag as typos.
                    </p>
                    <input
                      type="text"
                      value={preferences.aiIgnoredWords.join(", ")}
                      onChange={(e) => {
                        const words = e.target.value
                          .split(",")
                          .map((w) => w.trim())
                          .filter(Boolean)
                          .slice(0, 50);
                        updatePreferences({ aiIgnoredWords: words });
                      }}
                      placeholder="e.g. OJT, Capstone, Cisco, LabView"
                      className="mt-2 h-9 w-full rounded-xl border border-[#e2e8e4] bg-white px-3 text-[12.5px] text-[#111c14] placeholder-[#8fa394] outline-none focus:border-[#2f7043]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <p className="text-[13px] font-semibold" style={{ color: INK }}>
                  Meeting Summaries
                </p>
                <div className="mt-2 rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                  <SettingRow
                    title="Summary length"
                    desc="Choose how detailed AI-generated class and meeting summaries should be."
                  >
                    <div className="inline-flex rounded-xl border border-[#e2e8e4] bg-white p-0.5">
                      {(
                        [
                          { value: "brief", label: "Brief" },
                          { value: "standard", label: "Standard" },
                          { value: "detailed", label: "Detailed" },
                        ] as { value: AiSummaryLength; label: string }[]
                      ).map((opt) => {
                        const selected =
                          preferences.aiSummaryLength === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              updatePreferences({ aiSummaryLength: opt.value })
                            }
                            className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors"
                            style={{
                              background: selected ? "#2f7043" : "transparent",
                              color: selected ? "#ffffff" : "#5a6b5e",
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </SettingRow>

                  <SettingRow
                    title="Summary language"
                    desc="Write summaries strictly in English or preserve natural English/Taglish."
                  >
                    <div className="inline-flex rounded-xl border border-[#e2e8e4] bg-white p-0.5">
                      {(
                        [
                          { value: "english", label: "English" },
                          { value: "bilingual", label: "Bilingual" },
                        ] as { value: AiSummaryLanguage; label: string }[]
                      ).map((opt) => {
                        const selected =
                          preferences.aiSummaryLanguage === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              updatePreferences({ aiSummaryLanguage: opt.value })
                            }
                            className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors"
                            style={{
                              background: selected ? "#2f7043" : "transparent",
                              color: selected ? "#ffffff" : "#5a6b5e",
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </SettingRow>

                  <SettingRow
                    title="Include decisions made"
                    desc="Add a dedicated section listing key decisions from the transcript."
                  >
                    <Toggle
                      on={preferences.aiSummaryIncludeDecisions}
                      onChange={() =>
                        updatePreferences({
                          aiSummaryIncludeDecisions:
                            !preferences.aiSummaryIncludeDecisions,
                        })
                      }
                    />
                  </SettingRow>

                  <SettingRow
                    title="Include action items"
                    desc="Extract follow-up tasks, owners, and due dates when mentioned."
                  >
                    <Toggle
                      on={preferences.aiSummaryIncludeActionItems}
                      onChange={() =>
                        updatePreferences({
                          aiSummaryIncludeActionItems:
                            !preferences.aiSummaryIncludeActionItems,
                        })
                      }
                    />
                  </SettingRow>

                  <SettingRow
                    title="Include speaker attribution"
                    desc="Reference speaker names in the summary instead of keeping it anonymous."
                  >
                    <Toggle
                      on={preferences.aiSummaryIncludeSpeakers}
                      onChange={() =>
                        updatePreferences({
                          aiSummaryIncludeSpeakers:
                            !preferences.aiSummaryIncludeSpeakers,
                        })
                      }
                    />
                  </SettingRow>
                </div>
              </div>
            </div>
          )}

          {activeCategory === "diagnostics" && (
            <div className="mt-4 flex flex-col gap-4">
              <div className="rounded-2xl border border-[#eef1ef] bg-[#fbfcfb] px-4">
                <SettingRow
                  title="Show offline connection banner"
                  desc="Display a status banner whenever your computer loses network connectivity."
                >
                  <Toggle
                    on={preferences.showConnectionStatus}
                    onChange={() =>
                      updatePreferences({
                        showConnectionStatus: !preferences.showConnectionStatus,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title="Open logs folder"
                  desc="Open the ARIS desktop log directory in Windows Explorer for troubleshooting."
                >
                  <button
                    type="button"
                    onClick={() => void handleOpenLogsFolder()}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border bg-white px-3.5 text-[12.5px] font-medium transition-colors hover:bg-[#f7f9f8]"
                    style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Open folder
                  </button>
                </SettingRow>

                <SettingRow
                  title="Export or import preferences"
                  desc="Back up your App Settings to JSON or restore them on another PC."
                >
                  <div className="flex items-center gap-2">
                    <input
                      ref={importInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => void handleImportPreferencesFile(e)}
                    />
                    <button
                      type="button"
                      onClick={handleExportPreferences}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border bg-white px-3 text-[12px] font-medium transition-colors hover:bg-[#f7f9f8]"
                      style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border bg-white px-3 text-[12px] font-medium transition-colors hover:bg-[#f7f9f8]"
                      style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Import
                    </button>
                  </div>
                </SettingRow>

                <SettingRow
                  title="Export diagnostic report"
                  desc="Download a safe JSON snapshot (version, OS, preferences) for support tickets."
                >
                  <button
                    type="button"
                    onClick={handleExportDiagnostics}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border bg-white px-3.5 text-[12.5px] font-medium transition-colors hover:bg-[#f7f9f8]"
                    style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export JSON
                  </button>
                </SettingRow>

                <SettingRow
                  title="Clear local app cache"
                  desc="Remove cached offline/demo records and OTA status without signing out."
                >
                  <button
                    type="button"
                    onClick={handleClearCache}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border bg-white px-3.5 text-[12.5px] font-medium transition-colors hover:bg-[#f7f9f8]"
                    style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear cache
                  </button>
                </SettingRow>
              </div>

              <div className="rounded-2xl border border-[#f2d6d6] bg-[#fffafa] px-4">
                <SettingRow
                  title="Reset preferences to defaults"
                  desc="Restore all desktop app preferences to their initial settings."
                >
                  <button
                    type="button"
                    onClick={handleResetPreferences}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-[12.5px] font-medium transition-colors hover:bg-[#fbecec]"
                    style={{
                      borderColor: "#f2caca",
                      background: "#ffffff",
                      color: "#c0392b",
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset defaults
                  </button>
                </SettingRow>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
