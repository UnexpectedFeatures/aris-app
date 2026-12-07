/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useMemo, useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "@/app/authContext";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import { useResource } from "@/hooks/useResource";
import { type AuditLog, type AuditApiResponse } from "@/data/demoAuditLogs";
import {
  Card,
  GhostButton,
  SearchInput,
  Badge,
  Tabs,
  Modal,
  statusTone,
  SubmissionDetail,
  StatCard,
  StatGrid,
  type RecordKind,
  type RecordPayload,
  type StatusKind,
} from "@/components/ui";
import {
  formatArPeriodRange,
  formatArMonth,
  formatManilaTimestamp,
} from "@/utils/arRecordDisplay";

type HistoryRecord = {
  id?: string;
  type: RecordKind;
  period: string;
  units: string;
  submitted: string;
  status: StatusKind;
  stage?: string;
  currentStage?: string;
  stages?: any[];
  isPastFlow?: boolean;
  currentStageIndex?: number;
  /** One-line summary of the event shown in the detail modal. */
  event: string;
  record: RecordPayload;
};

export type LatestSubmission = {
  type: RecordKind;
  period: string;
  units: string;
  reference: string;
  filed: string;
  status: StatusKind;
  currentStage: string;
  currentSince: string;
  remark?: string;
  reviewer?: string;
  rawRecord?: HistoryRecord;
};

/* ─── Export ───────────────────────────────────────────────────────────────── */

type ExportFormat = "csv" | "xlsx" | "pdf";

const EXPORT_HEADERS = [
  "Type",
  "Period",
  "Units",
  "Stage",
  "Submitted",
  "Status",
  "Reference",
];

const toExportRow = (r: HistoryRecord): string[] => [
  r.type,
  formatArPeriodRange(r.period ?? "", r.submitted),
  r.units ?? "",
  r.stage || "Checker",
  formatManilaTimestamp(r.submitted),
  r.status,
  r.record?.reference || r.id || "",
];

// Tauri's webview ignores <a download>, so use the native save dialog there
// and fall back to a normal browser download everywhere else.
async function saveFile(
  bytes: Uint8Array,
  filename: string,
  filterName: string,
  mime: string,
) {
  if ("__TAURI_INTERNALS__" in window) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    const ext = filename.split(".").pop() as string;
    const path = await save({
      defaultPath: filename,
      filters: [{ name: filterName, extensions: [ext] }],
    });
    if (!path) return; // user cancelled
    await writeFile(path, bytes);
    return;
  }
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: mime }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportRecords(
  format: ExportFormat,
  records: HistoryRecord[],
  userName?: string,
) {
  const body = records.map(toExportRow);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `submission-history-${stamp}`;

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
      wch: Math.max(h.length, ...body.map((r) => String(r[i]).length)) + 2,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Submission History");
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
  doc.text("Submission History", 40, 40);
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(
    `${userName ? `${userName} · ` : ""}Generated ${stamp} · ${records.length} record${records.length === 1 ? "" : "s"}`,
    40,
    58,
  );
  autoTable(doc, {
    startY: 72,
    head: [EXPORT_HEADERS],
    body,
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [47, 112, 67] },
    alternateRowStyles: { fillColor: [250, 251, 250] },
    margin: { left: 40, right: 40 },
  });
  await saveFile(
    new Uint8Array(doc.output("arraybuffer")),
    `${base}.pdf`,
    "PDF",
    "application/pdf",
  );
}

/* ─── Latest submission routing ────────────────────────────────────────────── */

type StageState = "done" | "current" | "pending" | "rejected";

type RoutingStage = {
  label: string;
  owner: string;
  note: string;
  when?: string;
  state: StageState;
  icon: ReactNode;
};

const stageIcon = (path: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-4 h-4"
  >
    {path}
  </svg>
);

const AMBER = "#d99a2b";
const RED = "#c0392b";

function getRoutingStages(submission: LatestSubmission): RoutingStage[] {
  const isApproved = submission.status === "Approved";
  const isRejected =
    submission.status === "Rejected" || submission.status === "Disapproved";
  const rawRec = submission.rawRecord;
  const snapshotStages = rawRec?.stages;

  const deviceStage: RoutingStage = {
    label: "Device",
    owner: "Your device",
    note: "Filed successfully",
    when: submission.filed,
    state: "done",
    icon: stageIcon(
      <>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
      </>,
    ),
  };

  // If dynamic snapshot stages are attached to this submission:
  if (Array.isArray(snapshotStages) && snapshotStages.length > 0) {
    let curStageIdx =
      typeof rawRec?.currentStageIndex === "number" && rawRec.currentStageIndex >= 0
        ? rawRec.currentStageIndex
        : -1;
    if (curStageIdx === -1) {
      curStageIdx = snapshotStages.findIndex(
        (s: any) =>
          s.stage_key === submission.currentStage ||
          s.stage_key?.toLowerCase() === submission.currentStage?.toLowerCase() ||
          s.label?.toLowerCase() === submission.currentStage?.toLowerCase() ||
          s.role_name?.toLowerCase() === submission.currentStage?.toLowerCase(),
      );
    }
    const activeIdx = curStageIdx >= 0 ? curStageIdx : 0;

    const dynamicStages: RoutingStage[] = snapshotStages.map((stg: any, i: number) => {
      let state: StageState;
      if (isApproved) {
        state = "done";
      } else if (i < activeIdx) {
        state = "done";
      } else if (i === activeIdx) {
        state = isRejected ? "rejected" : "current";
      } else {
        state = "pending";
      }

      let note = "Awaiting review";
      if (state === "done") {
        note = stg.is_final || i === snapshotStages.length - 1 ? "Cleared for payroll" : "Verified";
      } else if (state === "current") {
        note = stg.is_final || i === snapshotStages.length - 1 ? "Payroll computation" : "Reviewing entries";
      } else if (state === "rejected") {
        note = "Disapproved";
      }

      const r = (stg.role_name || stg.label || "").toLowerCase();
      let icon = stageIcon(
        <>
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 12l2 2 4-4" />
        </>,
      );
      if (r.includes("sec") || r.includes("dept")) {
        icon = stageIcon(
          <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />,
        );
      } else if (r.includes("hr") || r.includes("human")) {
        icon = stageIcon(
          <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />,
        );
      } else if (r.includes("account") || r.includes("payroll") || stg.is_final) {
        icon = stageIcon(
          <>
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h8" />
          </>,
        );
      } else if (r.includes("reg") || r.includes("dean") || r.includes("chair")) {
        icon = stageIcon(
          <>
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
          </>,
        );
      }

      return {
        label: stg.label,
        owner: stg.role_name || stg.label,
        note,
        when: state === "done" || state === "current" || state === "rejected" ? submission.currentSince : undefined,
        state,
        icon,
      };
    });

    return [deviceStage, ...dynamicStages];
  }

  // Fallback to legacy canonical 4 stages for past applications
  const stage = (submission.currentStage || "Checker").toLowerCase();
  const stageRank = isApproved
    ? 5
    : stage.includes("account") || stage.includes("payroll")
      ? 4
      : stage.includes("hr") || stage.includes("human")
        ? 3
        : stage.includes("sec") ||
            stage.includes("dept") ||
            stage.includes("department")
          ? 2
          : 1;

  const getState = (rank: number): StageState => {
    if (rank < stageRank) return "done";
    if (rank === stageRank)
      return isApproved ? "done" : isRejected ? "rejected" : "current";
    return "pending";
  };

  return [
    deviceStage,
    {
      label: "Checker",
      owner: "Faculty Checker",
      note:
        getState(1) === "done"
          ? "Verified"
          : getState(1) === "current"
            ? "Reviewing entries"
            : getState(1) === "rejected"
              ? "Disapproved"
              : "Awaiting review",
      when:
        getState(1) === "done" ||
        getState(1) === "current" ||
        getState(1) === "rejected"
          ? submission.filed
          : undefined,
      state: getState(1),
      icon: stageIcon(
        <>
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 12l2 2 4-4" />
        </>,
      ),
    },
    {
      label: "Secretary",
      owner: "College Secretary",
      note:
        getState(2) === "done"
          ? "Endorsed"
          : getState(2) === "current"
            ? "Routing to HR"
            : getState(2) === "rejected"
              ? "Disapproved"
              : "Awaiting checker",
      when:
        getState(2) === "current" || (getState(2) === "done" && stageRank > 2)
          ? submission.currentSince
          : undefined,
      state: getState(2),
      icon: stageIcon(
        <>
          <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </>,
      ),
    },
    {
      label: "HR",
      owner: "Human Resources",
      note:
        getState(3) === "done"
          ? "Verified & Endorsed"
          : getState(3) === "current"
            ? "Auditing records"
            : getState(3) === "rejected"
              ? "Disapproved"
              : "Awaiting endorsement",
      when:
        getState(3) === "current" || (getState(3) === "done" && stageRank > 3)
          ? submission.currentSince
          : undefined,
      state: getState(3),
      icon: stageIcon(
        <>
          <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </>,
      ),
    },
    {
      label: "Accounting",
      owner: "Payroll Office",
      note: isApproved
        ? "Cleared for payroll"
        : getState(4) === "current"
          ? "Payroll computation"
          : getState(4) === "rejected"
            ? "Disapproved"
            : "Awaiting HR approval",
      when:
        isApproved || getState(4) === "current"
          ? submission.currentSince
          : undefined,
      state: getState(4),
      icon: stageIcon(
        <>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h8" />
        </>,
      ),
    },
  ];
}

function getHistoryStageColor(stageName?: string, stages?: any[]): string {
  if (!stageName) return "#3a7d4e";
  if (Array.isArray(stages)) {
    const found = stages.find(
      (s) =>
        s.label?.toLowerCase() === stageName.toLowerCase() ||
        s.role_name?.toLowerCase() === stageName.toLowerCase(),
    );
    if (found?.color) return found.color;
  }
  const s = stageName.toLowerCase();
  if (s.includes("account") || s.includes("payroll")) return "#2f7043";
  if (s.includes("hr") || s.includes("human")) return "#b45309";
  if (s.includes("sec") || s.includes("dept")) return "#1d4ed8";
  if (s.includes("reg") || s.includes("dean") || s.includes("chair")) return "#c0392b";
  return "#3a7d4e";
}

function getHistoryStageBadgeBg(stageName?: string, stages?: any[]): string {
  const color = getHistoryStageColor(stageName, stages);
  return `${color}18`;
}

function StageNode({ s }: { s: RoutingStage }) {
  const accent =
    s.state === "done"
      ? BRAND
      : s.state === "current"
        ? AMBER
        : s.state === "rejected"
          ? RED
          : "#c8d2cb";

  return (
    <div className="flex flex-col items-center text-center px-2">
      <span
        className="relative z-10 w-9 h-9 rounded-full flex items-center justify-center transition-all"
        style={{
          background:
            s.state === "done" ? BRAND : s.state === "rejected" ? RED : "#fff",
          border: `2px solid ${accent}`,
          color: s.state === "done" || s.state === "rejected" ? "#fff" : accent,
          boxShadow:
            s.state === "current"
              ? `0 0 0 4px ${AMBER}22`
              : s.state === "rejected"
                ? `0 0 0 4px ${RED}22`
                : "none",
        }}
      >
        {s.state === "done" ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <path d="M5 13l4 4L19 7" />
          </svg>
        ) : s.state === "rejected" ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        ) : (
          s.icon
        )}
      </span>
      <p
        className="text-[12.5px] font-semibold mt-2.5"
        style={{
          color:
            s.state === "current"
              ? "#996515"
              : s.state === "rejected"
                ? "#c0392b"
                : s.state === "done"
                  ? "#111c14"
                  : "#b6c3ba",
        }}
      >
        {s.label}
      </p>
      <p className="text-[11px] mt-0.5" style={{ color: "#8fa394" }}>
        {s.owner}
      </p>
      <p
        className="text-[10.5px] mt-1 leading-snug"
        style={{
          color:
            s.state === "pending"
              ? "#c8d2cb"
              : s.state === "rejected"
                ? "#c0392b"
                : "#5a6b5e",
        }}
      >
        {s.note}
      </p>
      <p
        className="text-[10.5px] mt-1 tabular-nums"
        style={{ color: s.state === "pending" ? "#c8d2cb" : "#8fa394" }}
      >
        {s.when ?? "—"}
      </p>
    </div>
  );
}

function LatestSubmissionCard({
  submission,
  onRevise,
}: {
  submission: LatestSubmission | null;
  onRevise?: (rec: HistoryRecord) => void;
}) {
  if (!submission || !submission.reference) {
    return (
      <Card className="mb-4 py-8 text-center border-dashed">
        <p className="text-[13px] font-medium" style={{ color: "#5a6b5e" }}>
          No active submissions filed yet
        </p>
        <p className="text-[12px] mt-1" style={{ color: "#8fa394" }}>
          Submit an Accomplishment Report or DTR to track real-time approval
          routing.
        </p>
      </Card>
    );
  }

  const isApproved = submission.status === "Approved";
  const isRejected =
    submission.status === "Rejected" || submission.status === "Disapproved";
  const routingStages = getRoutingStages(submission);

  const curRoutingIdx = routingStages.findIndex(
    (s) =>
      s.label.toLowerCase() === submission.currentStage?.toLowerCase() ||
      s.owner.toLowerCase() === submission.currentStage?.toLowerCase() ||
      s.state === "current",
  );
  const nextStageNode =
    curRoutingIdx >= 0 && curRoutingIdx + 1 < routingStages.length
      ? routingStages[curRoutingIdx + 1]
      : null;
  const nextStop = nextStageNode
    ? `${nextStageNode.label} (${nextStageNode.owner})`
    : "Payroll Disbursement";

  return (
    <Card className="mb-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
            Latest Submission
          </p>
          <p className="text-[12px] mt-0.5" style={{ color: "#8fa394" }}>
            {submission.type} · {submission.period} · {submission.units} · filed{" "}
            {submission.filed}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {submission.rawRecord?.isPastFlow && (
            <span
              className="text-[11px] px-2 py-0.5 rounded-full font-semibold border border-amber-200"
              style={{ background: "#fbf1de", color: "#996515" }}
            >
              Past Flow (Preserved)
            </span>
          )}
          <Badge tone={statusTone[submission.status]} dot>
            {submission.status}
          </Badge>
          <span
            className="text-[11.5px] px-2 py-0.5 rounded-full font-semibold"
            style={{ background: "#f0f2f0", color: "#5a6b5e" }}
          >
            Ref {submission.reference}
          </span>
        </div>
      </div>

      <div
        className="flex items-center gap-2 mt-3.5 px-3.5 py-2.5 rounded-xl text-[12px]"
        style={{
          background: isApproved
            ? "#eaf4ee"
            : isRejected
              ? "#fbecec"
              : "#fbf1de",
          color: isApproved ? "#2f7043" : isRejected ? "#c0392b" : "#996515",
        }}
      >
        {isApproved ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="w-4 h-4 shrink-0"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M5 13l4 4L19 7"
            />
          </svg>
        ) : isRejected ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="w-4 h-4 shrink-0"
          >
            <circle cx="12" cy="12" r="9" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="w-4 h-4 shrink-0"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        )}
        <span>
          {isApproved
            ? "Fully verified and approved for payroll processing."
            : isRejected
              ? `Disapproved at the ${submission.currentStage} stage — returned for faculty correction.`
              : `Currently with the ${submission.currentStage} since ${submission.currentSince} — next stop: ${nextStop}.`}
        </span>
      </div>

      {isRejected && (
        <div
          className="mt-3.5 p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            background: "#fff5f5",
            borderColor: "#fed7d7",
          }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#c0392b]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="w-3.5 h-3.5"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              Rejection Reason &amp; Reviewer Feedback:
            </div>
            <p className="text-[13px] font-semibold text-[#9b1c1c] mt-1 leading-snug">
              {submission.remark ||
                "Returned for faculty correction. Please update the necessary entries and resubmit."}
            </p>
            {submission.reviewer && (
              <p className="text-[11.5px] text-[#8fa394] mt-1">
                Returned by:{" "}
                <span className="font-semibold text-[#5a6b5e]">
                  {submission.reviewer}
                </span>{" "}
                ({submission.currentStage})
              </p>
            )}
          </div>
          {onRevise && submission.rawRecord && (
            <button
              type="button"
              onClick={() => onRevise(submission.rawRecord!)}
              className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white shadow-xs transition-transform active:scale-98 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              style={{ background: "#c0392b" }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-4 h-4"
              >
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              Edit &amp; Resubmit Changes
            </button>
          )}
        </div>
      )}

      <div className="mt-5 overflow-x-auto">
        <div className="relative min-w-[720px]">
          {/* connector rail: from the centre of each stage to the next */}
          <div className="absolute top-[17px] left-0 right-0 h-[2px]">
            {Array.from({ length: Math.max(0, routingStages.length - 1) }).map((_, i) => {
              const fromDone = routingStages[i].state === "done";
              const toReached = routingStages[i + 1].state !== "pending";
              const toRejected = routingStages[i + 1].state === "rejected";
              const color = toRejected
                ? RED
                : fromDone && toReached
                  ? BRAND
                  : "#e2e8e4";

              const segmentWidth = 100 / routingStages.length;
              const segmentLeft = segmentWidth / 2 + i * segmentWidth;

              return (
                <span
                  key={i}
                  className="absolute h-[2px] rounded-full transition-colors"
                  style={{
                    left: `${segmentLeft}%`,
                    width: `${segmentWidth}%`,
                    background: color,
                  }}
                />
              );
            })}
          </div>
          <div
            className="relative grid"
            style={{
              gridTemplateColumns: `repeat(${routingStages.length}, minmax(0, 1fr))`,
            }}
          >
            {routingStages.map((s) => (
              <StageNode key={s.label} s={s} />
            ))}
          </div>
        </div>
      </div>

      <p className="text-[11.5px] mt-3" style={{ color: "#b6c3ba" }}>
        The record moves automatically to the next stage upon verification.
      </p>
    </Card>
  );
}

export default function ProfHistory() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleRevise = (recordToRevise: HistoryRecord) => {
    setSelected(null);
    navigate("/prof/submit", { state: { reviseSubmission: recordToRevise } });
  };
  const emailQuery = user?.email
    ? `?email=${encodeURIComponent(user.email)}`
    : "";
  // Sourced directly from /audit, identical to how aris-web in audit logs gets it
  const {
    data: rawData,
    loading,
    reload,
  } = useResource<AuditApiResponse | AuditLog[]>(`/audit${emailQuery}`, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, 4000);
    return () => window.clearInterval(interval);
  }, [reload]);

  const logs: AuditLog[] = useMemo(() => {
    if (Array.isArray(rawData)) return rawData;
    if (rawData && Array.isArray((rawData as AuditApiResponse).logs)) {
      return (rawData as AuditApiResponse).logs;
    }
    return [];
  }, [rawData]);

  const allRecords: HistoryRecord[] = useMemo(() => {
    return logs.map((log: any) => {
      const stageRole =
        log.stage ||
        log.stage_label ||
        log.stage_role ||
        "Checker";

      const status: StatusKind =
        log.result === "Missing"
          ? "Flagged"
          : log.result === "Approved"
            ? "Approved"
            : log.result === "Rejected" ||
                log.result === "Disapproved" ||
                log.status === "Rejected" ||
                log.status === "Disapproved" ||
                log.record?.submissionStatus === "Rejected" ||
                log.record?.submissionStatus === "Disapproved"
              ? "Rejected"
              : "Pending";

      const units = log.target?.includes("·")
        ? log.target.split("·")[1].trim()
        : log.record?.tables?.length
          ? `${log.record.tables.length} course${log.record.tables.length === 1 ? "" : "s"}`
          : log.type === "DTR"
            ? "22 days"
            : "3 courses";
      const period =
        log.record?.period ||
        (log.target?.includes("·")
          ? log.target.split("·")[0].trim()
          : "Current Cycle");
      const submitted = log.record?.reviewedAt || log.time || "Recently";

      const rawSnap = log.stages || log.workflow_snapshot;
      const parsedSnap = typeof rawSnap === "string" ? JSON.parse(rawSnap) : rawSnap;
      const resolvedStages = Array.isArray(parsedSnap)
        ? parsedSnap
        : Array.isArray(parsedSnap?.stages)
          ? parsedSnap.stages
          : null;

      const resolvedIsPastFlow =
        log.isPastFlow !== undefined
          ? log.isPastFlow
          : !resolvedStages || resolvedStages.length === 0;

      let resolvedStageIndex =
        typeof log.currentStageIndex === "number" && log.currentStageIndex >= 0
          ? log.currentStageIndex
          : -1;
      if (resolvedStageIndex === -1 && resolvedStages) {
        resolvedStageIndex = resolvedStages.findIndex(
          (s: any) =>
            s.stage_key === log.stage_key ||
            s.stage_key === log.approval_stage ||
            s.label?.toLowerCase() === stageRole.toLowerCase() ||
            s.role_name?.toLowerCase() === stageRole.toLowerCase(),
        );
      }
      if (resolvedStageIndex === -1) resolvedStageIndex = 0;

      const currentStageLabel =
        resolvedStages?.[resolvedStageIndex]?.label ||
        log.stage ||
        log.stage_label ||
        stageRole;

      return {
        id: log.id || log.record?.reference,
        type: log.type,
        period,
        units,
        submitted,
        status,
        stage: currentStageLabel,
        currentStage: currentStageLabel,
        stages: resolvedStages,
        isPastFlow: resolvedIsPastFlow,
        currentStageIndex: resolvedStageIndex,
        event: log.action
          ? `${log.action} · ${log.target}`
          : log.target || `${log.type} submitted`,
        record: log.record,
      } as HistoryRecord;
    });
  }, [logs]);

  // Scope to the logged in professor if matched, and deduplicate resubmitted records
  const records: HistoryRecord[] = useMemo(() => {
    let source = allRecords;
    if (user?.email || user?.name) {
      const userEmail = user?.email?.toLowerCase().trim();
      const userName = user?.name?.toLowerCase().trim();

      const matched = allRecords.filter((r) => {
        const rec = r.record;
        if (!rec) return false;
        const fName = rec.facultyName?.toLowerCase().trim() || "";
        const email = ((rec as any).email || "").toLowerCase().trim();
        return (
          (userEmail && email && email === userEmail) ||
          (userName &&
            fName &&
            (fName.includes(userName) || userName.includes(fName)))
        );
      });
      if (matched.length > 0) source = matched;
    }

    // Deduplicate so resubmissions or multiple database records for the same submission never duplicate
    const uniqueMap = new Map<string, HistoryRecord>();
    for (const r of source) {
      // Group key: prefer exact reference, else id, else type+period+faculty
      const refKey =
        r.record?.reference ||
        r.id ||
        `${r.type}-${r.period}-${r.record?.facultyNumber || ""}`;

      if (!uniqueMap.has(refKey)) {
        uniqueMap.set(refKey, r);
      } else {
        const existing = uniqueMap.get(refKey)!;
        const timeExisting =
          new Date(
            existing.record?.reviewedAt || existing.submitted,
          ).getTime() || 0;
        const timeCurrent =
          new Date(r.record?.reviewedAt || r.submitted).getTime() || 0;
        // Prefer the newest state. Pending resubmissions replace an older
        // rejection, while an explicit rejected/disapproved state is preserved.
        if (
          timeCurrent > timeExisting ||
          (r.status === "Pending" &&
            (existing.status === "Rejected" ||
              existing.status === "Disapproved")) ||
          ((r.status === "Rejected" || r.status === "Disapproved") &&
            existing.status !== "Rejected" &&
            existing.status !== "Disapproved")
        ) {
          uniqueMap.set(refKey, r);
        }
      }
    }

    return Array.from(uniqueMap.values());
  }, [allRecords, user]);

  const latestSubmission: LatestSubmission | null = useMemo(() => {
    if (records.length === 0) return null;
    const sorted = [...records].sort((a, b) => {
      const timeA = new Date(a.record?.reviewedAt || a.submitted).getTime();
      const timeB = new Date(b.record?.reviewedAt || b.submitted).getTime();
      if (!isNaN(timeA) && !isNaN(timeB)) return timeB - timeA;
      return 0;
    });
    const latest = sorted[0] || records[0];
    return {
      type: latest.type,
      period: formatArPeriodRange(latest.period, latest.submitted),
      units: latest.units,
      reference: latest.record?.reference || latest.id || "AR-001",
      filed: formatManilaTimestamp(latest.submitted),
      status: latest.status,
      currentStage: latest.currentStage || latest.stage || "Checker",
      currentSince: formatManilaTimestamp(latest.submitted),
      remark: latest.record?.remark,
      reviewer: latest.record?.reviewer,
      rawRecord: latest,
    };
  }, [records]);
  const [tab, setTab] = useState("All");
  const [viewMode, setViewMode] = useState<"separated" | "unified">("separated");
  const [searchQuery, setSearchQuery] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<{
    row: HistoryRecord;
    idx: number;
  } | null>(null);
  const tabs = ["All", "AR", "DTR"];
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .filter(Boolean)
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "ME";

  const rows = records.filter((r) => {
    if (tab !== "All" && r.type !== tab) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchPeriod = r.period?.toLowerCase().includes(q);
      const matchRef =
        r.id?.toLowerCase().includes(q) ||
        r.record?.reference?.toLowerCase().includes(q);
      const matchUnits = r.units?.toLowerCase().includes(q);
      const matchStage = r.stage?.toLowerCase().includes(q);
      const matchStatus = r.status?.toLowerCase().includes(q);
      return Boolean(
        matchPeriod || matchRef || matchUnits || matchStage || matchStatus,
      );
    }
    return true;
  });
  const approvedCount = records.filter(
    (record) => record.status === "Approved",
  ).length;
  const pendingCount = records.filter(
    (record) => record.status === "Pending",
  ).length;
  const rejectedCount = records.filter(
    (record) => record.status === "Rejected" || record.status === "Disapproved",
  ).length;

  // Unified cycle view: group by period
  type ProfCycleGroup = {
    period: string;
    ar: HistoryRecord | null;
    dtr: HistoryRecord | null;
    readiness: "ready" | "pending" | "blocked";
  };

  const unifiedGroups: ProfCycleGroup[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const source = records.filter((r) => {
      if (!q) return true;
      const matchPeriod = r.period?.toLowerCase().includes(q);
      const matchMonth = formatArMonth(r.period, r.submitted).toLowerCase().includes(q);
      const matchRef =
        r.id?.toLowerCase().includes(q) ||
        r.record?.reference?.toLowerCase().includes(q);
      const matchUnits = r.units?.toLowerCase().includes(q);
      const matchStage = r.stage?.toLowerCase().includes(q);
      const matchStatus = r.status?.toLowerCase().includes(q);
      return Boolean(
        matchPeriod || matchMonth || matchRef || matchUnits || matchStage || matchStatus,
      );
    });

    const map = new Map<string, { ar: HistoryRecord | null; dtr: HistoryRecord | null }>();
    for (const r of source) {
      const month = formatArMonth(r.period, r.submitted);
      const existing = map.get(month) ?? { ar: null, dtr: null };
      if (r.type === "AR") {
        if (!existing.ar) existing.ar = r;
      } else {
        if (!existing.dtr) existing.dtr = r;
      }
      map.set(month, existing);
    }

    return Array.from(map.entries()).sort(([monthA], [monthB]) =>
      monthB.localeCompare(monthA, undefined, { numeric: true }),
    ).map(([period, { ar, dtr }]) => {
      const arStatus = ar?.status;
      const dtrStatus = dtr?.status;
      const isBlocked =
        arStatus === "Rejected" || arStatus === "Disapproved" ||
        dtrStatus === "Rejected" || dtrStatus === "Disapproved";
      const isReady = arStatus === "Approved" && dtrStatus === "Approved";

      return {
        period,
        ar,
        dtr,
        readiness: isBlocked ? ("blocked" as const) : isReady ? ("ready" as const) : ("pending" as const),
      };
    });
  }, [records, searchQuery]);

  const unifiedStats = useMemo(() => ({
    total: unifiedGroups.length,
    ready: unifiedGroups.filter((g) => g.readiness === "ready").length,
    pending: unifiedGroups.filter((g) => g.readiness === "pending").length,
    blocked: unifiedGroups.filter((g) => g.readiness === "blocked").length,
  }), [unifiedGroups]);

  // Exports exactly what the table is showing (current tab + search)
  const handleExport = async (format: ExportFormat) => {
    setExportOpen(false);
    if (rows.length === 0 || exporting) return;
    setExporting(true);
    try {
      await exportRecords(format, rows, user?.name);
    } catch (err) {
      console.error(`Export (${format}) failed`, err);
      window.alert(
        `Could not export ${format.toUpperCase()}. Please try again.`,
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="pb-2">
      <section
        className="relative mb-4 overflow-hidden rounded-3xl p-5 sm:p-6"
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
              Submission archive
            </p>
            <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
              Submission History
            </h1>
            <p
              className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              Every AR / DTR you have filed, with its verification outcome.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-1 rounded-xl border p-0.5"
              style={{
                borderColor: "rgba(255,255,255,0.12)",
                background: "rgba(255,255,255,0.05)",
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode("separated")}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors"
                style={{
                  background: viewMode === "separated" ? "#fff" : "transparent",
                  color: viewMode === "separated" ? "#111c14" : "#b6c3ba",
                  boxShadow:
                    viewMode === "separated" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="w-3.5 h-3.5"
                >
                  <rect x="2" y="2" width="12" height="12" rx="1.5" />
                  <path d="M2 6h12M6 2v12" />
                </svg>
                Individual
              </button>
              <button
                type="button"
                onClick={() => setViewMode("unified")}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors"
                style={{
                  background: viewMode === "unified" ? "#fff" : "transparent",
                  color: viewMode === "unified" ? "#111c14" : "#b6c3ba",
                  boxShadow:
                    viewMode === "unified" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="w-3.5 h-3.5"
                >
                  <rect x="2" y="2" width="5" height="12" rx="1" />
                  <rect x="9" y="2" width="5" height="12" rx="1" />
                </svg>
                Unified Month
              </button>
            </div>
            <GhostButton onClick={() => reload()}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              >
                <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Refresh
            </GhostButton>
            <div className="relative">
              <GhostButton onClick={() => setExportOpen((o) => !o)}>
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
                      {rows.length} record{rows.length === 1 ? "" : "s"}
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
                        disabled={rows.length === 0}
                        onClick={() => handleExport(fmt)}
                        className="w-full text-left px-3 py-2 text-[12.5px] hover:bg-[#fafbfa] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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

      {latestSubmission && (
        <LatestSubmissionCard
          submission={latestSubmission}
          onRevise={handleRevise}
        />
      )}

      {viewMode === "unified" && (
        <div className="space-y-4 mb-4">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "Total Cycles", value: unifiedStats.total, color: "#111c14" },
              { label: "Payroll Ready", value: unifiedStats.ready, color: "#2f7043" },
              { label: "Pending Review", value: unifiedStats.pending, color: "#996515" },
              { label: "Blocked", value: unifiedStats.blocked, color: "#c0392b" },
            ].map((s) => (
              <Card key={s.label} className="py-4">
                <p className="text-[28px] font-bold leading-none tracking-tight tabular-nums" style={{ color: s.color }}>
                  {s.value}
                </p>
                <p className="mt-1.5 text-[12px] font-medium" style={{ color: "#8fa394" }}>
                  {s.label}
                </p>
              </Card>
            ))}
          </div>

          <div className="flex items-center gap-2 mb-1">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search cycles by period, reference..."
              className="w-72"
            />
          </div>

          {unifiedGroups.length === 0 ? (
            <Card className="py-12 text-center">
              <p className="text-[13px]" style={{ color: "#8fa394" }}>
                {searchQuery ? "No matching pay cycles found." : "No submission records filed yet."}
              </p>
            </Card>
          ) : (
            unifiedGroups.map((group, gi) => {
              const readinessColor =
                group.readiness === "ready"
                  ? "#2f7043"
                  : group.readiness === "blocked"
                    ? "#c0392b"
                    : "#996515";
              const readinessBg =
                group.readiness === "ready"
                  ? "#eaf4ee"
                  : group.readiness === "blocked"
                    ? "#fbecec"
                    : "#fbf1de";
              const readinessLabel =
                group.readiness === "ready"
                  ? "Payroll Ready"
                  : group.readiness === "blocked"
                    ? "Blocked"
                    : "Pending Review";
              const readinessIcon =
                group.readiness === "ready"
                  ? "M5 13l4 4L19 7"
                  : group.readiness === "blocked"
                    ? "M6 6l12 12M18 6L6 18"
                    : "M12 7v5l3 2";

              const renderSide = (item: HistoryRecord | null, kind: "AR" | "DTR") => {
                if (!item) {
                  const submitPath = kind === "AR" ? "/prof/submit" : "/prof/dtr-submit";
                  return (
                    <div
                      className="flex-1 rounded-xl border-2 border-dashed p-4 flex flex-col items-center justify-center gap-2 min-h-[120px]"
                      style={{ borderColor: "#e2e8e4" }}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="#b6c3ba" strokeWidth="1.6" className="w-5 h-5">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M9 12h6M12 9v6" strokeLinecap="round" />
                      </svg>
                      <p className="text-[12px] font-medium" style={{ color: "#8fa394" }}>
                        No {kind} submitted for this cycle
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate(submitPath)}
                        className="px-3 py-1 rounded-lg text-[11.5px] font-semibold text-white transition-transform active:scale-98 cursor-pointer"
                        style={{ background: kind === "AR" ? "#3f8ecc" : BRAND }}
                      >
                        Submit {kind}
                      </button>
                    </div>
                  );
                }

                const isRejected = item.status === "Rejected" || item.status === "Disapproved";

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelected({ row: item, idx: gi })}
                    className="flex-1 rounded-xl border p-4 text-left transition-all hover:shadow-md cursor-pointer min-h-[120px] flex flex-col justify-between"
                    style={{
                      borderColor:
                        item.status === "Approved"
                          ? "#cfe6d8"
                          : isRejected
                            ? "#f0cfcb"
                            : "#e8eeea",
                      background: "#fff",
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <Badge tone={kind === "AR" ? "blue" : "green"}>{kind}</Badge>
                        <Badge tone={statusTone[item.status]} dot>
                          {item.status}
                        </Badge>
                      </div>
                      <p className="text-[13px] font-semibold" style={{ color: "#111c14" }}>
                        {item.units || (kind === "AR" ? "Teaching Load" : "Biometric Punches")}
                      </p>
                      <p className="text-[11px] truncate mt-0.5" style={{ color: "#8fa394" }}>
                        Ref {item.record?.reference || item.id || "—"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t" style={{ borderColor: "#f4f6f5" }}>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{
                            background: getHistoryStageColor(item.stage, item.stages),
                          }}
                        />
                        <span className="text-[11.5px] font-medium truncate" style={{ color: "#5a6b5e" }}>
                          {item.stage || "Checker"}
                        </span>
                        <span className="text-[10.5px] truncate" style={{ color: "#b6c3ba" }}>
                          · {formatManilaTimestamp(item.submitted)}
                        </span>
                      </div>
                      {isRejected && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRevise(item);
                          }}
                          className="px-2 py-0.5 rounded-md text-[11px] font-bold text-white shadow-2xs hover:opacity-90 flex items-center gap-1 shrink-0 cursor-pointer"
                          style={{ background: "#c0392b" }}
                          title="Edit and resubmit changes"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="w-3 h-3"
                          >
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                );
              };

              return (
                <Card key={`${group.period}-${gi}`} className="p-4">
                  <div className="flex items-center justify-between gap-3 mb-3.5 flex-wrap">
                    <div>
                      <p className="text-[14px] font-bold" style={{ color: "#111c14" }}>
                        {group.period}
                      </p>
                      <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
                        Month Submissions &amp; Readiness
                      </p>
                    </div>
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold flex-shrink-0"
                      style={{ background: readinessBg, color: readinessColor }}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3">
                        {group.readiness === "ready" ? (
                          <path d={readinessIcon} />
                        ) : group.readiness === "blocked" ? (
                          <path d={readinessIcon} />
                        ) : (
                          <><circle cx="12" cy="12" r="9" /><path d={readinessIcon} /></>
                        )}
                      </svg>
                      {readinessLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {renderSide(group.ar, "AR")}
                    {renderSide(group.dtr, "DTR")}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {viewMode === "separated" && (
        <>
          <StatGrid className="mb-4">
            {[
              ["Total Filed", loading ? "—" : String(records.length)],
              ["Approved", loading ? "—" : String(approvedCount)],
              ["Pending", loading ? "—" : String(pendingCount)],
              ["Rejected", loading ? "—" : String(rejectedCount)],
            ].map(([l, v]) => (
              <StatCard key={l} label={l} value={v} />
            ))}
          </StatGrid>

          <Card className="p-0 overflow-x-auto">
            <div
              className="flex items-center justify-between p-4 border-b"
              style={{ borderColor: "#eef1ef" }}
            >
              <Tabs tabs={tabs} value={tab} onChange={setTab} />
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search records by period, reference..."
              />
            </div>
            <div
              className="grid min-w-[760px] grid-cols-[0.7fr_1.2fr_1.1fr_1.1fr_1.4fr_1fr] px-5 py-2.5 text-[11px] uppercase tracking-wide font-semibold"
              style={{ color: "#b6c3ba", background: "#fafbfa" }}
            >
              <span>Type</span>
              <span>Period</span>
              <span>Units</span>
              <span>Stage</span>
              <span>Submitted</span>
              <span className="text-right">Status</span>
            </div>
            {rows.length === 0 ? (
              <div className="py-14 text-center text-[#8fa394] text-[13px]">
                {loading
                  ? "Loading submissions..."
                  : "No submission records found."}
              </div>
            ) : (
              rows.map((r, i) => (
                <div
                  key={r.id || i}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelected({ row: r, idx: i })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected({ row: r, idx: i });
                    }
                  }}
                  title="View submission detail"
                  className="grid min-w-[760px] w-full text-left grid-cols-[0.7fr_1.2fr_1.1fr_1.1fr_1.4fr_1fr] items-center px-5 py-3 border-t transition-colors hover:bg-[#fafbfa] cursor-pointer select-none"
                  style={{ borderColor: "#f2f4f2" }}
                >
                  <span
                    className="text-[12px] font-semibold"
                    style={{ color: r.type === "DTR" ? BRAND : "#3f8ecc" }}
                  >
                    {r.type}
                  </span>
                  <span className="text-[13px]" style={{ color: "#3d4a41" }}>
                    {formatArPeriodRange(r.period, r.submitted)}
                  </span>
                  <span
                    className="text-[13px] tabular-nums"
                    style={{ color: "#8fa394" }}
                  >
                    {r.units}
                  </span>
                  <span className="text-[12px]">
                    <span
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-medium text-[11.5px]"
                      style={{
                        background: getHistoryStageBadgeBg(r.stage, r.stages),
                        color: getHistoryStageColor(r.stage, r.stages),
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{
                          background: getHistoryStageColor(r.stage, r.stages),
                        }}
                      />
                      {r.stage || "Checker"}
                    </span>
                  </span>
                  <span className="text-[13px]" style={{ color: "#8fa394" }}>
                    {formatManilaTimestamp(r.submitted)}
                  </span>
                  <span className="flex items-center justify-end gap-2">
                    <Badge tone={statusTone[r.status]} dot>
                      {r.status}
                    </Badge>
                    {(r.status === "Rejected" || r.status === "Disapproved") && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRevise(r);
                        }}
                        className="px-2 py-0.5 rounded-md text-[11px] font-bold text-white shadow-2xs hover:opacity-90 flex items-center gap-1 cursor-pointer"
                        style={{ background: "#c0392b" }}
                        title="Edit and resubmit changes"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="w-3 h-3"
                        >
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        Edit
                      </button>
                    )}
                  </span>
                </div>
              ))
            )}
          </Card>
        </>
      )}

      <Modal
        isOpen={!!selected}
        onClose={() => setSelected(null)}
        title={
          selected
            ? `${selected.row.type === "AR" ? "AR" : "DTR"} Submission Detail`
            : "Submission Detail"
        }
        size="lg"
        align="left"
        actions={
          <div className="flex items-center gap-2">
            <GhostButton onClick={() => setSelected(null)}>Close</GhostButton>
            {selected &&
              (selected.row.status === "Rejected" ||
                selected.row.status === "Disapproved") && (
                <button
                  type="button"
                  onClick={() => handleRevise(selected.row)}
                  className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white shadow-xs transition-transform active:scale-98 flex items-center gap-1.5 cursor-pointer"
                  style={{ background: "#c0392b" }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="w-4 h-4"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  Edit &amp; Resubmit Changes
                </button>
              )}
          </div>
        }
      >
        {selected && (
          <div className="space-y-4">
            {/* Approval Flow Timeline Rail */}
            <div
              className="rounded-2xl p-4 border"
              style={{ background: "#fafbfa", borderColor: "#eef1ef" }}
            >
              <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                <span className="text-[12px] font-bold text-[#111c14] uppercase tracking-wider">
                  Approval Process Flow
                </span>
                {selected.row.isPastFlow ? (
                  <Badge tone="amber">Past Flow (Preserved)</Badge>
                ) : (
                  <Badge tone="green">Active Flow Pipeline</Badge>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  selected.row.stages && selected.row.stages.length > 0
                    ? selected.row.stages
                    : [
                        { label: "Checker" },
                        { label: "Secretary" },
                        { label: "HR" },
                        { label: "Accounting" },
                      ]
                ).map((stg: any, sIdx: number) => {
                  const isDone =
                    selected.row.status === "Approved" ||
                    sIdx < (selected.row.currentStageIndex ?? 0);
                  const isRejected =
                    (selected.row.status === "Rejected" ||
                      selected.row.status === "Disapproved") &&
                    sIdx === (selected.row.currentStageIndex ?? 0);
                  const isCurrent =
                    !isDone &&
                    !isRejected &&
                    sIdx === (selected.row.currentStageIndex ?? 0);

                  const bg = isRejected
                    ? "#fbecec"
                    : isDone
                      ? "#eaf4ee"
                      : isCurrent
                        ? "#fbf1de"
                        : "#f4f6f5";
                  const fg = isRejected
                    ? "#c0392b"
                    : isDone
                      ? "#2f7043"
                      : isCurrent
                        ? "#996515"
                        : "#8fa394";

                  return (
                    <span
                      key={stg.stage_key || `${stg.label}-${sIdx}`}
                      className="flex items-center gap-1.5"
                    >
                      {sIdx > 0 && (
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#d6ded8"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          className="w-3 h-3 flex-shrink-0"
                        >
                          <path d="M9 6l6 6-6 6" />
                        </svg>
                      )}
                      <span
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold"
                        style={{
                          background: bg,
                          color: fg,
                          boxShadow: isCurrent
                            ? "0 0 0 1px #e6cf9b inset"
                            : "none",
                        }}
                      >
                        {isDone && (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="w-3 h-3"
                          >
                            <path d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                        {isRejected && (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinecap="round"
                            className="w-3 h-3"
                          >
                            <path d="M6 6l12 12M18 6L6 18" />
                          </svg>
                        )}
                        {stg.label}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>

            <SubmissionDetail
              record={selected.row.record}
              type={selected.row.type}
              status={selected.row.status}
              initials={initials}
              colorIndex={selected.idx}
              loggedAt={selected.row.submitted}
              event={selected.row.event}
              onRevise={() => handleRevise(selected.row)}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
