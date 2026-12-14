import { useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { useAuth } from "@/app/authContext";
import { useResource } from "@/hooks/useResource";
import DocumentPreviewPanel from "@/components/DocumentPreviewPanel";
import {
  Badge,
  Card,
  CardHeader,
  GhostButton,
  PageTitle,
  SubmissionDetail,
  statusTone,
  type RecordKind,
  type RecordPayload,
  type StatusKind,
} from "@/components/ui";

type StageItem = { stage_key?: string; label: string };

type AuditLogEntry = {
  id?: string;
  type: RecordKind;
  time: string;
  result: StatusKind;
  action: string;
  target: string;
  stage?: string;
  stages?: StageItem[];
  currentStageIndex?: number;
  isPastFlow?: boolean;
  record: RecordPayload;
};

type HistoryRow = {
  id?: string;
  type: RecordKind;
  period: string;
  submitted: string;
  status: StatusKind;
  stage?: string;
  stages?: StageItem[];
  currentStageIndex?: number;
  isPastFlow?: boolean;
  event: string;
  record: RecordPayload;
};

type LocationState = {
  row?: HistoryRow;
  idx?: number;
};

export default function HistoryDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const state = (location.state as LocationState | null) ?? null;

  const emailQuery = user?.email
    ? `?email=${encodeURIComponent(user.email)}`
    : "";
  const { data: rawData, loading } = useResource<
    { logs?: AuditLogEntry[] } | AuditLogEntry[]
  >(`/audit${emailQuery}`, []);

  const resolved = useMemo(() => {
    if (state?.row) {
      return { row: state.row, idx: state.idx ?? 0 };
    }
    const list: AuditLogEntry[] = Array.isArray(rawData)
      ? rawData
      : rawData && Array.isArray(rawData.logs)
        ? rawData.logs
        : [];
    const decoded = id ? decodeURIComponent(id) : "";
    const foundIdx = list.findIndex(
      (item) => item.id === decoded || item.record?.reference === decoded,
    );
    if (foundIdx === -1) return null;
    const log = list[foundIdx];
    const row: HistoryRow = {
      id: log.id,
      type: log.type,
      period: log.record?.period || "Current Cycle",
      submitted: log.time,
      status: log.result,
      stage: log.stage || "Checker",
      stages: log.stages,
      currentStageIndex: log.currentStageIndex,
      isPastFlow: log.isPastFlow,
      event: `${log.action} · ${log.target}`,
      record: log.record,
    };
    return { row, idx: foundIdx };
  }, [state, rawData, id]);

  const initials = useMemo(() => {
    const name = resolved?.row.record.facultyName || user?.name || "F";
    return name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join("");
  }, [resolved, user]);

  if (!resolved && loading) {
    return (
      <div className="space-y-4">
        <PageTitle
          title="Submission Detail"
          subtitle="Loading submission record..."
          action={
            <GhostButton onClick={() => navigate("/prof/history")}>
              ← Back to History
            </GhostButton>
          }
        />
        <Card className="p-8 text-center text-[13px] text-[#8fa394]">
          Loading submission details...
        </Card>
      </div>
    );
  }

  if (!resolved) {
    return (
      <div className="space-y-4">
        <PageTitle
          title="Submission Not Found"
          subtitle="The requested submission could not be located."
          action={
            <GhostButton onClick={() => navigate("/prof/history")}>
              ← Back to History
            </GhostButton>
          }
        />
        <Card className="p-8 text-center text-[13px] text-[#8fa394]">
          Return to Submission History and select a record to view its details.
        </Card>
      </div>
    );
  }

  const { row, idx } = resolved;
  const isRejected = row.status === "Rejected" || row.status === "Disapproved";
  const handleRevise = () => {
    const submitPath =
      row.type === "DTR" ? "/prof/submit/dtr" : "/prof/submit";
    navigate(submitPath, { state: { reviseSubmission: row } });
  };

  const detailContent = (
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
          {row.isPastFlow ? (
            <Badge tone="amber">Past Flow (Preserved)</Badge>
          ) : (
            <Badge tone="green">Active Flow Pipeline</Badge>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(row.stages && row.stages.length > 0
            ? row.stages
            : [
                { label: "Checker" },
                { label: "Secretary" },
                { label: "HR" },
                { label: "Accounting" },
              ]
          ).map((stg: StageItem, sIdx: number) => {
            const isDone =
              row.status === "Approved" || sIdx < (row.currentStageIndex ?? 0);
            const isStageRejected =
              isRejected && sIdx === (row.currentStageIndex ?? 0);
            const isCurrent =
              !isDone &&
              !isStageRejected &&
              sIdx === (row.currentStageIndex ?? 0);

            const bg = isStageRejected
              ? "#fbecec"
              : isDone
                ? "#eaf4ee"
                : isCurrent
                  ? "#fbf1de"
                  : "#f4f6f5";
            const fg = isStageRejected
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
                    boxShadow: isCurrent ? "0 0 0 1px #e6cf9b inset" : "none",
                  }}
                >
                  {stg.label}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      <SubmissionDetail
        record={row.record}
        type={row.type}
        status={row.status}
        initials={initials}
        colorIndex={idx}
        loggedAt={row.submitted}
        event={row.event}
        onRevise={handleRevise}
      />
    </div>
  );

  return (
    <div className="space-y-4 pb-6">
      <PageTitle
        title={`${row.type === "AR" ? "AR" : "DTR"} Submission Detail · ${row.record.reference}`}
        subtitle={`${row.record.facultyName} · ${row.record.period}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone[row.status]} dot>
              {row.status}
            </Badge>
            {isRejected && (
              <button
                type="button"
                onClick={handleRevise}
                className="px-4 py-2 rounded-xl text-[12.5px] font-bold text-white shadow-xs transition-transform active:scale-98 flex items-center gap-1.5 cursor-pointer"
                style={{ background: "#c0392b" }}
              >
                Edit &amp; Resubmit Changes
              </button>
            )}
            <GhostButton onClick={() => navigate("/prof/history")}>
              ← Back to History
            </GhostButton>
          </div>
        }
      />

      {row.type === "AR" ? (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          <Card className="min-w-0 p-4 sm:p-5 xl:col-span-5">
            {detailContent}
          </Card>
          <Card className="min-w-0 p-4 sm:p-5 xl:sticky xl:top-4 xl:col-span-7">
            <CardHeader
              title="Document Preview"
              description="Rendered Word (.docx) Accomplishment Report."
            />
            <div className="mt-3">
              <DocumentPreviewPanel type="AR" record={row.record} />
            </div>
          </Card>
        </div>
      ) : (
        <Card className="min-w-0 p-4 sm:p-5">{detailContent}</Card>
      )}
    </div>
  );
}
