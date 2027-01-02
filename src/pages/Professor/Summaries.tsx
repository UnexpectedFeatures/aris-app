import { useState, useEffect } from "react";
import { loadAppPreferences } from "@/services/appPreferences";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import {
  Card,
  GhostButton,
  Badge,
  Tabs,
  Modal,
  Avatar,
  initialsColor,
  StatCard,
  StatGrid,
} from "@/components/ui";
import {
  fetchMeetingSummariesFromDb,
  summarizeMeetingWithAI,
  type MeetingSummaryItem as MeetingSummary,
  type AiSummaryResult,
} from "@/services/meetingService";
import { saveFile } from "@/services/arExportServices";
import {
  CheckCircle2,
  ListChecks,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Sparkles,
  Video,
} from "lucide-react";

/* ─── Helpers ──────────────────────────────────────────────────────────────── */

function durationInHours(duration: string) {
  const hours = Number(duration.match(/(\d+)h/)?.[1] ?? 0);
  const minutes = Number(duration.match(/(\d+)m/)?.[1] ?? 0);
  return hours + minutes / 60;
}

/* ─── Export ───────────────────────────────────────────────────────────────── */

type ExportFormat = "csv" | "xlsx" | "pdf";

const EXPORT_HEADERS = [
  "Title",
  "Meeting Code",
  "Course",
  "Date",
  "Time",
  "Duration",
  "Transcript",
  "Status",
  "Participants",
  "Overview",
];

const toExportRow = (m: MeetingSummary): string[] => [
  m.title ?? "",
  m.meeting_code ?? "",
  m.course ?? "",
  m.date ?? "",
  m.time ?? "",
  m.duration ?? "",
  m.words ?? "",
  m.status ?? "",
  (m.participants ?? []).join(", "),
  m.overview ?? "",
];

async function exportMeetings(
  format: ExportFormat,
  meetings: MeetingSummary[],
) {
  const body = meetings.map(toExportRow);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `meeting-summaries-${stamp}`;

  if (format === "csv") {
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [EXPORT_HEADERS, ...body]
      .map((row) => row.map(esc).join(","))
      .join("\r\n");
    // BOM so Excel reads UTF-8 correctly
    await saveFile(
      new TextEncoder().encode("\uFEFF" + csv),
      `${base}.csv`,
      "CSV",
      "text/csv;charset=utf-8",
    );
    return;
  }

  if (format === "xlsx") {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([EXPORT_HEADERS, ...body]);
    ws["!cols"] = EXPORT_HEADERS.map((h, i) => ({
      // Cap width so long overviews don't create a huge column
      wch: Math.min(
        60,
        Math.max(h.length, ...body.map((r) => String(r[i]).length)) + 2,
      ),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Meeting Summaries");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    await saveFile(
      new Uint8Array(out),
      `${base}.xlsx`,
      "Excel Workbook",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    return;
  }

  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.text("Meeting Summaries", 40, 40);
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(
    `Generated ${stamp} · ${meetings.length} meeting${meetings.length === 1 ? "" : "s"}`,
    40,
    58,
  );
  autoTable(doc, {
    startY: 72,
    head: [EXPORT_HEADERS],
    body,
    styles: { fontSize: 8, cellPadding: 5, overflow: "linebreak" },
    headStyles: { fillColor: [47, 112, 67] },
    alternateRowStyles: { fillColor: [250, 251, 250] },
    columnStyles: { 9: { cellWidth: 200 } }, // Overview
    margin: { left: 40, right: 40 },
  });
  await saveFile(
    new Uint8Array(doc.output("arraybuffer")),
    `${base}.pdf`,
    "PDF",
    "application/pdf",
  );
}

/* ─── Detail modal components ──────────────────────────────────────────────── */

function InfoField({ label, value }: { label: string; value: string }) {
  return (
    <div className="summaries-info-panel min-w-0 rounded-xl border border-[#eef1ef] bg-[#fafbfa] p-3">
      <p
        className="text-[10.5px] font-bold uppercase tracking-widest"
        style={{ color: "#8fa394" }}
      >
        {label}
      </p>
      <p className="text-[13px] mt-1 font-medium" style={{ color: "#111c14" }}>
        {value}
      </p>
    </div>
  );
}

function SummaryView({ m }: { m: MeetingSummary }) {
  return (
    <div className="space-y-3.5">
      <div
        className="summaries-info-panel rounded-2xl border p-4"
        style={{ borderColor: "#eef1ef" }}
      >
        <p className="text-[12px] font-bold mb-2" style={{ color: "#111c14" }}>
          Overview
        </p>
        <p className="text-[13px] leading-relaxed" style={{ color: "#5a6b5e" }}>
          {m.overview}
        </p>
      </div>

      <div
        className="summaries-info-panel rounded-2xl border p-4"
        style={{ borderColor: "#eef1ef" }}
      >
        <p
          className="text-[12px] font-bold mb-2.5"
          style={{ color: "#111c14" }}
        >
          Key Points
        </p>
        <ul className="space-y-2">
          {m.keyPoints.map((k) => (
            <li key={k} className="flex gap-2.5">
              <span
                className="w-1.5 h-1.5 rounded-full mt-[7px] flex-shrink-0"
                style={{ background: BRAND }}
              />
              <span
                className="text-[13px] leading-relaxed"
                style={{ color: "#5a6b5e" }}
              >
                {k}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div
        className="summaries-info-panel rounded-2xl border p-4"
        style={{ borderColor: "#eef1ef" }}
      >
        <p
          className="text-[12px] font-bold mb-2.5"
          style={{ color: "#111c14" }}
        >
          Decisions & Takeaways
        </p>
        <ul className="space-y-2">
          {m.decisions.map((d) => (
            <li key={d} className="flex gap-2.5">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke={BRAND}
                strokeWidth="2.4"
                className="w-3.5 h-3.5 mt-[3px] flex-shrink-0"
              >
                <path d="M5 13l4 4L19 7" />
              </svg>
              <span
                className="text-[13px] leading-relaxed"
                style={{ color: "#5a6b5e" }}
              >
                {d}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div
        className="summaries-info-panel rounded-2xl border overflow-hidden"
        style={{ borderColor: "#eef1ef" }}
      >
        <div
          className="px-4 py-2.5 border-b"
          style={{ background: "#fafbfa", borderColor: "#eef1ef" }}
        >
          <p className="text-[12px] font-bold" style={{ color: "#111c14" }}>
            Action Items
          </p>
        </div>
        {m.actions.map((a, idx) => (
          <div
            key={idx}
            className="summaries-info-row grid grid-cols-1 gap-2 border-t px-4 py-3 sm:grid-cols-[1.1fr_2.4fr_0.9fr] sm:items-center sm:gap-3"
            style={{ borderColor: "#f2f4f2" }}
          >
            <span
              className="text-[12.5px] font-semibold"
              style={{ color: "#111c14" }}
            >
              {a.owner}
            </span>
            <span className="text-[12.5px]" style={{ color: "#5a6b5e" }}>
              {a.task}
            </span>
            <span
              className="text-[12px] text-right tabular-nums"
              style={{ color: "#8fa394" }}
            >
              {a.due}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── AI Summary view ──────────────────────────────────────────────────────── */

function renderInlineFormatting(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#111c14]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part.replace(/\*\*/g, "")}</span>;
  });
}

function FormattedAiSummary({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const sections: Array<{ title: string | null; lines: string[] }> = [];
  let current: { title: string | null; lines: string[] } = {
    title: null,
    lines: [],
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (current.lines.length > 0) current.lines.push("");
      continue;
    }

    const headingMatch =
      trimmed.match(/^#{1,4}\s+(.+)$/) ||
      trimmed.match(/^\d+\.\s+\*\*([^*]+)\*\*:?\s*(.*)$/) ||
      trimmed.match(/^\*\*([^*]+)\*\*:?\s*$/);

    if (headingMatch) {
      if (current.title !== null || current.lines.length > 0) {
        sections.push(current);
      }
      const cleanTitle = headingMatch[1].replace(/\*\*/g, "").replace(/:$/, "").trim();
      const trailing = headingMatch[2]?.trim();
      current = {
        title: cleanTitle,
        lines: trailing ? [trailing] : [],
      };
    } else {
      current.lines.push(trimmed);
    }
  }
  if (current.title !== null || current.lines.length > 0) {
    sections.push(current);
  }

  return (
    <div className="space-y-5">
      {sections.map((section, sIdx) => {
        const nonEmpty = section.lines.filter((l) => l !== "");
        const titleLower = (section.title ?? "").toLowerCase();
        const isOverview =
          titleLower.includes("overview") ||
          (sIdx === 0 && !section.title);
        const isDecisions = titleLower.includes("decision");
        const isActions = titleLower.includes("action");
        const isDiscussion =
          titleLower.includes("discussion") || titleLower.includes("key point");

        const cleanItem = (line: string) =>
          line.replace(/^[-*•]\s+/, "").replace(/^\d+\.\s+/, "");

        if (isOverview) {
          return (
            <div
              key={sIdx}
              className="rounded-xl border-l-4 px-4 py-3.5 space-y-1.5"
              style={{
                borderLeftColor: BRAND,
                background: "#f4f9f5",
              }}
            >
              {section.title && (
                <p
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: BRAND }}
                >
                  {section.title}
                </p>
              )}
              <div className="space-y-1.5 text-[13.5px] leading-relaxed text-[#1e2d23]">
                {nonEmpty.map((line, lIdx) => (
                  <p key={lIdx}>{renderInlineFormatting(cleanItem(line))}</p>
                ))}
              </div>
            </div>
          );
        }

        if (isDecisions) {
          return (
            <div key={sIdx} className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wider text-[#2f7043]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{section.title}</span>
              </div>
              <div className="grid gap-1.5">
                {nonEmpty.map((line, lIdx) => (
                  <div
                    key={lIdx}
                    className="flex items-start gap-2.5 rounded-lg bg-[#f8fbf9] border border-[#e3efe7] px-3 py-2 text-[12.5px] text-[#28382d]"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 flex-shrink-0"
                      style={{ color: BRAND }}
                    />
                    <span>{renderInlineFormatting(cleanItem(line))}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (isActions) {
          return (
            <div key={sIdx} className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wider text-[#111c14]">
                <ListChecks className="h-3.5 w-3.5" style={{ color: BRAND }} />
                <span>{section.title}</span>
              </div>
              <div className="divide-y divide-[#eef2ef] rounded-xl border border-[#e6ece8] bg-white">
                {nonEmpty.map((line, lIdx) => (
                  <div
                    key={lIdx}
                    className="flex items-start gap-3 px-3.5 py-2.5 text-[12.5px] text-[#3d4a41]"
                  >
                    <span
                      className="mt-0.5 flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold text-white flex-shrink-0"
                      style={{ background: BRAND }}
                    >
                      {lIdx + 1}
                    </span>
                    <span className="leading-relaxed">
                      {renderInlineFormatting(cleanItem(line))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return (
          <div key={sIdx} className="space-y-2">
            {section.title && (
              <div className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wider text-[#5a6d60]">
                {isDiscussion && (
                  <MessageSquareText
                    className="h-3.5 w-3.5"
                    style={{ color: BRAND }}
                  />
                )}
                <span>{section.title}</span>
              </div>
            )}
            <ul className="space-y-1.5 pl-1 text-[13px] leading-relaxed text-[#3d4a41]">
              {nonEmpty.map((line, lIdx) => (
                <li key={lIdx} className="flex items-start gap-2.5">
                  <span
                    className="mt-2 h-1.5 w-1.5 rounded-full flex-shrink-0"
                    style={{ background: BRAND }}
                  />
                  <span>{renderInlineFormatting(cleanItem(line))}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function AiSummaryView({
  m,
  aiResult,
  aiLoading,
  aiError,
  onRequest,
}: {
  m: MeetingSummary;
  aiResult: AiSummaryResult | null;
  aiLoading: boolean;
  aiError: string | null;
  onRequest: () => void;
}) {
  if (aiLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: BRAND }} />
        <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
          Summarizing with AI…
        </p>
        <p className="text-[12px]" style={{ color: "#8fa394" }}>
          Sending transcript to Groq AI · waiting for response
        </p>
      </div>
    );
  }

  if (aiError) {
    return (
      <div className="summaries-info-panel space-y-3 rounded-2xl border border-[#f0cfcb] bg-[#fbecec] p-5">
        <p className="text-[13px] font-semibold text-[#c0392b]">{aiError}</p>
        <button
          onClick={onRequest}
          className="summaries-action-button summaries-preserve-hover-color flex items-center gap-2 h-8 px-3 rounded-xl text-[12px] font-semibold text-white"
          style={{ background: BRAND }}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    );
  }

  if (!aiResult) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-12">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center"
          style={{ background: "#f0f7f2" }}
        >
          <Sparkles className="w-7 h-7" style={{ color: BRAND }} />
        </div>
        <div className="text-center">
          <p className="text-[14px] font-semibold" style={{ color: "#111c14" }}>
            AI hasn't summarized this meeting yet
          </p>
          <p className="text-[12px] mt-1" style={{ color: "#8fa394" }}>
            Click the button to summarize the transcript with Groq AI.
          </p>
        </div>
        <button
          onClick={onRequest}
          className="summaries-action-button summaries-preserve-hover-color flex items-center gap-2 h-9 px-5 rounded-xl text-[13px] font-semibold text-white transition-transform active:scale-[0.99]"
          style={{ background: BRAND }}
        >
          <Sparkles className="w-4 h-4" />
          Summarize with AI
        </button>
        {m.transcript.length === 0 && (
          <p className="text-[11.5px] text-red-500">
            No transcript available — AI summary requires transcript data.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {aiResult.model && (
        <div
          className="summaries-info-panel flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-[12px]"
          style={{ background: "#f0f7f2", color: "#2f7043" }}
        >
          <Sparkles className="w-4 h-4 flex-shrink-0" />
          Generated by {aiResult.model} via Groq AI
        </div>
      )}

      <FormattedAiSummary content={aiResult.response} />

      <button
        onClick={onRequest}
        className="summaries-action-button flex items-center gap-2 h-8 px-3 rounded-xl text-[12px] font-semibold border transition-colors hover:bg-[#f0f7f2]"
        style={{ borderColor: "#d2e7d8", color: "#3a7d4e" }}
      >
        <RefreshCw className="w-3.5 h-3.5" />
        Re-summarize
      </button>
    </div>
  );
}

function TranscriptView({ m }: { m: MeetingSummary }) {
  return (
    <div className="space-y-3">
      <div
        className="summaries-info-panel flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-[12px]"
        style={{ background: "#f0f7f2", color: "#2f7043" }}
      >
        <Video className="w-4 h-4 flex-shrink-0" />
        Recorded via Google Meet · {m.duration} · {m.words}
      </div>
      {m.transcript.length === 0 ? (
        <p className="text-[12.5px] italic py-4 text-center" style={{ color: "#718576" }}>
          No transcript was captured for this session. Make sure Closed Captions (CC) are enabled in Google Meet.
        </p>
      ) : (
        m.transcript.map((l, i) => (
          <div key={i} className="summaries-info-row flex gap-3 rounded-xl px-2 py-2">
            <span
              className="text-[11px] tabular-nums pt-0.5 w-14 flex-shrink-0"
              style={{ color: "#b6c3ba" }}
            >
              {l.t}
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold" style={{ color: BRAND }}>
                {l.who}
              </p>
              <p
                className="text-[12.5px] leading-relaxed mt-0.5"
                style={{ color: "#3d4a41" }}
              >
                {l.text}
              </p>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/* ─── Page ─────────────────────────────────────────────────────────────────── */

export default function ProfSummaries() {
  const [meetings, setMeetings] = useState<MeetingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState<{
    id: string;
    tab: "Summary" | "Full Transcript" | "AI Summary";
  } | null>(null);

  // Per-meeting AI state keyed by meeting id
  const [aiResults, setAiResults] = useState<Record<string, AiSummaryResult>>(
    {},
  );
  const [aiLoading, setAiLoading] = useState<Record<string, boolean>>({});
  const [aiErrors, setAiErrors] = useState<Record<string, string>>({});

  const handleAiSummarize = async (m: MeetingSummary) => {
    if (m.transcript.length === 0) {
      setAiErrors((e) => ({
        ...e,
        [m.id]: "No transcript available to summarize.",
      }));
      return;
    }
    setAiErrors((e) => ({ ...e, [m.id]: "" }));
    setAiLoading((l) => ({ ...l, [m.id]: true }));
    try {
      const result = await summarizeMeetingWithAI(m);
      setAiResults((r) => ({ ...r, [m.id]: result }));
    } catch (err) {
      setAiErrors((e) => ({
        ...e,
        [m.id]: err instanceof Error ? err.message : "Unknown error.",
      }));
    } finally {
      setAiLoading((l) => ({ ...l, [m.id]: false }));
    }
  };

  const loadSummaries = async () => {
    setLoading(true);
    try {
      const records = await fetchMeetingSummariesFromDb();
      setMeetings(records);
    } catch (err) {
      console.warn("Could not load summaries from DB:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummaries();
  }, []);

  // Exports every meeting currently listed on the page
  const handleExport = async (format: ExportFormat) => {
    setExportOpen(false);
    if (meetings.length === 0 || exporting) return;
    setExporting(true);
    try {
      await exportMeetings(format, meetings);
    } catch (err) {
      console.error(`Export (${format}) failed`, err);
      window.alert(
        `Could not export ${format.toUpperCase()}. Please try again.`,
      );
    } finally {
      setExporting(false);
    }
  };

  const active = meetings.find((m) => m.id === open?.id) ?? null;

  return (
    <div className="summaries-page flex flex-col gap-4 pb-2">
      <section
        className="relative rounded-3xl p-5 sm:p-6"
        style={{
          backgroundColor: BRAND_DARK,
          backgroundImage: [
            "radial-gradient(circle at 88% 0%, rgba(58,125,78,0.40), transparent 46%)",
            "radial-gradient(circle at 0% 115%, rgba(58,125,78,0.20), transparent 42%)",
          ].join(", "),
        }}
      >
        <div className="relative grid items-center gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: "#4a9d62" }}
            >
              Meeting records
            </p>
            <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
              Meeting Summaries
            </h1>
            <p
              className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              Google Meet recordings are transcribed and logged from PostgreSQL.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GhostButton
              className="group summaries-action-button"
              onClick={() => {
                if (!loading) void loadSummaries();
              }}
            >
              <RefreshCw
                className={`w-4 h-4 text-[#3a7d4e] ${
                  loading ? "animate-spin" : ""
                }`}
              />
              Sync DB
            </GhostButton>
            <div className="relative">
              <GhostButton
                className="summaries-action-button"
                onClick={() => {
                  const tableFmt =
                    loadAppPreferences().defaultTableExportFormat;
                  if (tableFmt === "ask") {
                    setExportOpen((o) => !o);
                  } else {
                    void handleExport(tableFmt);
                  }
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className={`w-4 h-4 ${exporting ? "animate-pulse" : ""}`}
                >
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
                </svg>
                {exporting ? "Exporting..." : "Export"}
              </GhostButton>
              {exportOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setExportOpen(false)}
                  />
                  <div
                    className="absolute right-0 mt-1.5 w-44 z-30 rounded-xl border bg-white shadow-lg overflow-hidden"
                    style={{ borderColor: "#eef1ef" }}
                  >
                    <p
                      className="px-3 pt-2.5 pb-1 text-[10.5px] uppercase tracking-wide font-semibold"
                      style={{ color: "#b6c3ba" }}
                    >
                      {meetings.length} meeting
                      {meetings.length === 1 ? "" : "s"}
                    </p>
                    {(
                      [
                        ["csv", "CSV (.csv)"],
                        ["xlsx", "Excel (.xlsx)"],
                        ["pdf", "PDF (.pdf)"],
                      ] as [ExportFormat, string][]
                    ).map(([fmt, label]) => (
                      <button
                        key={fmt}
                        type="button"
                        disabled={meetings.length === 0}
                        onClick={() => handleExport(fmt)}
                        className="summaries-export-option w-full text-left px-3 py-2 text-[12.5px] hover:bg-[#fafbfa] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        style={{ color: "#3d4a41" }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <StatGrid>
        {[
          ["Recordings", String(meetings.length)],
          ["Transcribed", String(meetings.length)],
          [
            "Summarized",
            String(
              meetings.filter((meeting) => meeting.status === "Summarized")
                .length,
            ),
          ],
          [
            "Hours Recorded",
            meetings
              .reduce(
                (hours, meeting) => hours + durationInHours(meeting.duration),
                0,
              )
              .toFixed(1),
          ],
        ].map(([l, v]) => (
          <StatCard
            key={l}
            label={l}
            value={v}
            className="summaries-info-card"
          />
        ))}
      </StatGrid>

      {loading ? (
        <Card className="summaries-info-card text-center py-12">
          <RefreshCw className="h-8 w-8 mx-auto text-[#3a7d4e] animate-spin mb-2 opacity-80" />
          <p className="text-[14px] font-semibold" style={{ color: "#111c14" }}>
            Loading meeting summaries from database...
          </p>
          <p className="text-[12px] mt-1" style={{ color: "#8fa394" }}>
            Fetching recorded sessions and transcripts from PostgreSQL.
          </p>
        </Card>
      ) : meetings.length === 0 ? (
        <Card className="summaries-info-card text-center py-12">
          <Sparkles className="h-10 w-10 mx-auto text-[#8fa394] mb-2 opacity-60" />
          <p className="text-[14px] font-semibold" style={{ color: "#111c14" }}>
            No meeting summaries found
          </p>
          <p className="text-[12px] mt-1" style={{ color: "#8fa394" }}>
            Google Meet sessions conducted on ARIS will appear here
            automatically with their room code, duration, and time in/out.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {meetings.map((m, i) => (
            <Card key={m.id} className="summaries-meeting-card">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <Avatar initials="GM" color={initialsColor(i)} size={38} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <p
                        className="text-[14px] font-bold tracking-tight truncate"
                        style={{ color: "#111c14" }}
                      >
                        {m.title}
                      </p>
                      {m.meeting_code && (
                        <span className="rounded-full bg-[#f0f7f2] px-2 py-0.5 text-[11px] font-mono font-semibold text-[#3a7d4e] border border-[#d2e7d8]">
                          {m.meeting_code}
                        </span>
                      )}
                    </div>
                    <p
                      className="text-[12px] mt-0.5"
                      style={{ color: "#8fa394" }}
                    >
                      {m.course} · {m.date} · {m.time} · {m.duration}
                    </p>
                  </div>
                </div>
                <Badge tone="green" dot>
                  {m.status}
                </Badge>
              </div>

              <p
                className="text-[12.5px] leading-relaxed mt-3 line-clamp-2"
                style={{ color: "#5a6b5e" }}
              >
                {m.overview}
              </p>

              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                  <span
                    className="px-2 py-0.5 rounded-full font-semibold"
                    style={{ background: "#f0f2f0", color: "#5a6b5e" }}
                  >
                    {m.words}
                  </span>
                  <span style={{ color: "#b6c3ba" }}>
                    {m.participants.length} participants
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <GhostButton
                    className="summaries-action-button"
                    onClick={() =>
                      setOpen({ id: m.id, tab: "Full Transcript" })
                    }
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      className="w-3.5 h-3.5"
                    >
                      <path d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3z" />
                      <path d="M19 11a7 7 0 01-14 0" />
                    </svg>
                    Full transcript
                  </GhostButton>
                  <button
                    onClick={() => {
                      setOpen({ id: m.id, tab: "AI Summary" });
                      if (!aiResults[m.id] && !aiLoading[m.id]) {
                        void handleAiSummarize(m);
                      }
                    }}
                    className="summaries-action-button flex items-center gap-2 h-9 px-4 rounded-xl text-[13px] font-semibold border transition-colors hover:bg-[#f0f7f2]"
                    style={{ borderColor: "#d2e7d8", color: "#3a7d4e" }}
                  >
                    {aiLoading[m.id] ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {aiLoading[m.id] ? "Summarizing…" : "Summarize with AI"}
                  </button>
                  <button
                    onClick={() => setOpen({ id: m.id, tab: "Summary" })}
                    className="summaries-action-button summaries-preserve-hover-color flex items-center gap-2 h-9 px-4 rounded-xl text-[13px] font-semibold text-white transition-transform active:scale-[0.99]"
                    style={{ background: BRAND }}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      className="w-3.5 h-3.5"
                    >
                      <path d="M4 6h16M4 11h16M4 16h9" />
                    </svg>
                    Summary
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={!!active}
        onClose={() => setOpen(null)}
        title={active ? active.title : "Meeting Summary"}
        size="lg"
        align="left"
        actions={
          <GhostButton
            className="summaries-action-button"
            onClick={() => setOpen(null)}
          >
            Close
          </GhostButton>
        }
      >
        {active && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <InfoField label="Date" value={active.date} />
              <InfoField label="Time" value={active.time} />
              <InfoField label="Duration" value={active.duration} />
              <InfoField label="Transcript" value={active.words} />
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <Badge tone="green" dot>
                {active.status}
              </Badge>
              {active.meeting_code && (
                <span className="font-mono text-[12px] text-[#3a7d4e] bg-[#f0f7f2] px-2 py-0.5 rounded-full border border-[#d2e7d8]">
                  Code: {active.meeting_code}
                </span>
              )}
              <span className="text-[12px]" style={{ color: "#8fa394" }}>
                Participants: {active.participants.join(" · ")}
              </span>
            </div>

            <div className="summaries-filter-tabs">
              <Tabs
                tabs={["Summary", "Full Transcript", "AI Summary"]}
                value={open?.tab ?? "Summary"}
                onChange={(t) =>
                  setOpen({
                    id: active.id,
                    tab: t as "Summary" | "Full Transcript" | "AI Summary",
                  })
                }
              />
            </div>

            <div className="pt-1">
              {open?.tab === "Full Transcript" ? (
                <TranscriptView m={active} />
              ) : open?.tab === "AI Summary" ? (
                <AiSummaryView
                  m={active}
                  aiResult={aiResults[active.id] ?? null}
                  aiLoading={aiLoading[active.id] ?? false}
                  aiError={aiErrors[active.id] ?? null}
                  onRequest={() => void handleAiSummarize(active)}
                />
              ) : (
                <SummaryView m={active} />
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
