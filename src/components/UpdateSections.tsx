import {
  Sparkles,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Clock,
  FileText,
} from "lucide-react";
import { relaunch } from "@tauri-apps/plugin-process";
import { BRAND } from "@/config/navigation";
import { Card, Badge } from "@/components/ui";
import { useUpdater } from "@/providers/UpdateProvider";

function formatTime(date: Date | null) {
  if (!date) return "Not checked yet";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function parseNotes(body: string | null | undefined) {
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      if (/^#{1,6}\s/.test(line)) {
        return {
          type: "heading" as const,
          text: line.replace(/^#{1,6}\s*/, ""),
        };
      }
      return { type: "item" as const, text: line.replace(/^[-*•]\s*/, "") };
    });
}

export default function UpdateSection() {
  const {
    supported,
    available,
    version,
    currentVersion,
    body,
    checking,
    lastCheckedAt,
    downloading,
    downloadProgress,
    installedPendingRestart,
    error,
    checkForUpdate,
    installUpdate,
    installOnRestart,
  } = useUpdater();

  const lastChecked = lastCheckedAt ? new Date(lastCheckedAt) : null;

  const status = !supported
    ? { tone: "gray" as const, label: "Desktop app required" }
    : checking
    ? { tone: "blue" as const, label: "Checking…" }
    : installedPendingRestart
      ? { tone: "green" as const, label: "Restart Required" }
      : downloading
        ? { tone: "blue" as const, label: `Downloading ${downloadProgress}%` }
        : available
          ? { tone: "amber" as const, label: "Update Available" }
          : error
            ? { tone: "red" as const, label: "Check Failed" }
            : { tone: "green" as const, label: "Up to Date" };

  const notes = parseNotes(body);

  const handleRestart = () => relaunch().catch(() => window.location.reload());

  return (
    <div>
      <div className="mb-3">
        <h2 className="text-[15px] font-semibold text-[#111c14]">
          Software Updates
        </h2>
        <p className="text-[12.5px] text-[#8fa394]">
          Keep the ARIS desktop client current with the latest fixes and
          features.
        </p>
      </div>

      <Card className="system-settings-content-card border border-[#eef1ef]">
        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: "#eaf4ee", color: BRAND }}
            >
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[14px] font-bold text-[#111c14]">
                  ARIS Desktop App Updater
                </h3>
                <Badge tone={status.tone} dot>
                  {status.label}
                </Badge>
              </div>
              <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[#8fa394]">
                <Clock className="h-3 w-3" />
                <span>Last checked: {formatTime(lastChecked)}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!supported ? (
              <p className="text-[11.5px] text-[#8fa394]">
                Open ARIS Desktop to check for and install updates.
              </p>
            ) : installedPendingRestart ? (
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[12px] font-semibold text-white shadow-sm transition hover:opacity-90"
                style={{ background: BRAND }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Restart Now</span>
              </button>
            ) : downloading ? null : available ? (
              <>
                <button
                  type="button"
                  onClick={() => installUpdate()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[12px] font-semibold text-white shadow-sm transition hover:opacity-90"
                  style={{ background: BRAND }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Update &amp; Restart</span>
                </button>
                <button
                  type="button"
                  onClick={() => installOnRestart()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e2e8e4] bg-white px-3.5 text-[12px] font-semibold text-[#3d4a41] transition hover:bg-[#f9fbf9]"
                >
                  <span>Install on Next Restart</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => checkForUpdate()}
                disabled={checking}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e2e8e4] bg-white px-3.5 text-[12px] font-semibold text-[#3d4a41] transition hover:border-[#3a7d4e] hover:text-[#3a7d4e] disabled:opacity-50"
              >
                {checking ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#3a7d4e]" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#3a7d4e]" />
                )}
                <span>{checking ? "Checking…" : "Check for Updates"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Download progress */}
        {downloading && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[11.5px]">
              <span className="font-medium text-[#5a6b5e]">
                Downloading update…
              </span>
              <span className="font-semibold text-[#3a7d4e]">
                {downloadProgress}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#e2e8e4]">
              <div
                className="h-full rounded-full bg-[#3a7d4e] transition-all duration-200"
                style={{ width: `${downloadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="system-settings-status-panel mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#f0cfcb] bg-[#fbecec] p-2.5 text-[11.5px] text-[#c0392b]">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => checkForUpdate()}
              className="shrink-0 font-semibold hover:underline"
            >
              Check again
            </button>
          </div>
        )}

        {/* Update details */}
        <div className="system-settings-info-panel mt-4 rounded-xl border border-[#edf1ee] bg-[#f8faf8] p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center gap-2 text-[12px]">
            <FileText className="h-3.5 w-3.5 text-[#3a7d4e]" />
            <span className="font-semibold text-[#111c14]">Update Details</span>
            <span className="ml-auto flex items-center gap-1.5 text-[11.5px] text-[#5a6b5e]">
              <span>
                {currentVersion ? `v${currentVersion}` : "Unavailable"}
              </span>
              {available && version && (
                <>
                  <ArrowRight className="h-3 w-3 text-[#8fa394]" />
                  <span className="font-semibold text-[#996515]">
                    v{version}
                  </span>
                </>
              )}
            </span>
          </div>

          {available ? (
            notes.length > 0 ? (
              <div className="space-y-1.5 text-[12px] text-[#5a6b5e]">
                {notes.map((n, i) =>
                  n.type === "heading" ? (
                    <p
                      key={i}
                      className="pt-1 font-semibold text-[#111c14] first:pt-0"
                    >
                      {n.text}
                    </p>
                  ) : (
                    <div key={i} className="flex gap-2">
                      <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[#3a7d4e]" />
                      <span className="leading-relaxed">{n.text}</span>
                    </div>
                  ),
                )}
              </div>
            ) : (
              <p className="text-[12px] text-[#8fa394]">
                No release notes were provided for v{version}.
              </p>
            )
          ) : (
            <p className="text-[12px] text-[#8fa394]">
              {!supported
                ? "In-app updates are only available in the installed ARIS Desktop application."
                : currentVersion
                ? `You're on the latest version (v${currentVersion}). No pending update.`
                : "No update information available."}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
