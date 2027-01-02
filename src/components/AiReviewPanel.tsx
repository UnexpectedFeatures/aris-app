import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import type { AiIssueType, AiReviewIssue } from "@/services/aiReviewService";

const TYPE_LABEL: Record<AiIssueType, string> = {
  typo: "Typo",
  grammar: "Grammar",
  inconsistency: "Inconsistency",
};

const TYPE_BADGE: Record<AiIssueType, string> = {
  typo: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  grammar: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
  inconsistency:
    "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
};

interface AiReviewPanelProps {
  loading: boolean;
  error: string | null;
  summary: string | null;
  issues: AiReviewIssue[];
  courseLabels?: Record<string, string>;
  onApplyFix?: (issue: AiReviewIssue, index: number) => void;
  onDismissIssue?: (index: number) => void;
  onClose?: () => void;
  onRerun?: () => void;
}

export function InlineFieldAiHints({
  issues,
  onApplyFix,
  onDismissIssue,
}: {
  issues: Array<{ issue: AiReviewIssue; index: number }>;
  onApplyFix?: (issue: AiReviewIssue, index: number) => void;
  onDismissIssue?: (index: number) => void;
}) {
  if (issues.length === 0) return null;

  return (
    <div className="mt-1.5 space-y-1">
      {issues.map(({ issue, index }) => {
        const canApply =
          Boolean(onApplyFix) &&
          Boolean(issue.suggestion) &&
          issue.type !== "inconsistency" &&
          (issue.field === "topics" ||
            issue.field === "tasks" ||
            issue.field === "datesHeld" ||
            issue.field === "notes");

        return (
          <div
            key={`${issue.courseId ?? "general"}-${issue.field}-${index}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5 text-[11.5px]"
          >
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span
                className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${TYPE_BADGE[issue.type]}`}
              >
                {TYPE_LABEL[issue.type]}
              </span>
              <span className="text-[#3d4a41]">{issue.reason}</span>
              {issue.original && issue.suggestion && (
                <span className="inline-flex items-center gap-1 text-[11px]">
                  <span className="line-through text-rose-600">
                    {issue.original}
                  </span>
                  <span className="text-[#718576]">→</span>
                  <span className="font-semibold text-emerald-700">
                    {issue.suggestion}
                  </span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {canApply && (
                <button
                  type="button"
                  onClick={() => onApplyFix?.(issue, index)}
                  className="inline-flex items-center gap-1 rounded bg-[#3a7d4e] px-2 py-0.5 text-[10.5px] font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  <Wand2 className="h-2.5 w-2.5" />
                  Apply fix
                </button>
              )}
              {onDismissIssue && (
                <button
                  type="button"
                  onClick={() => onDismissIssue(index)}
                  className="rounded px-1.5 py-0.5 text-[10.5px] text-[#718576] hover:bg-gray-100 hover:text-[#111c14] cursor-pointer"
                >
                  Ignore
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AiReviewPanel({
  loading,
  error,
  summary,
  issues,
  courseLabels = {},
  onApplyFix,
  onDismissIssue,
  onClose,
  onRerun,
}: AiReviewPanelProps) {
  if (!loading && !error && summary === null) {
    return null;
  }

  return (
    <div className="rounded-xl border border-(--border) bg-(--surface) p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-(--brand)" />
          <h3 className="text-sm font-semibold text-(--text)">
            AI Proofread &amp; Consistency Check
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {onRerun && !loading && (
            <button
              type="button"
              onClick={onRerun}
              className="text-xs font-medium text-(--brand) hover:underline cursor-pointer"
            >
              Re-check
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI review"
              className="rounded-md p-1 text-(--muted) hover:bg-(--surface-2) hover:text-(--text) cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-(--muted)">
          <Loader2 className="h-4 w-4 animate-spin text-(--brand)" />
          Checking typos, grammar, and schedule consistency…
        </div>
      )}

      {!loading && error && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && summary !== null && (
        <>
          <div className="flex items-center gap-2 text-xs text-(--muted)">
            {issues.length === 0 ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            )}
            <span>{summary}</span>
          </div>

          {issues.length > 0 && (
            <ul className="space-y-2">
              {issues.map((issue, index) => {
                const canApply =
                  Boolean(onApplyFix) &&
                  Boolean(issue.suggestion) &&
                  issue.type !== "inconsistency" &&
                  (issue.field === "topics" ||
                    issue.field === "tasks" ||
                    issue.field === "datesHeld" ||
                    issue.field === "notes");

                const locationLabel = [
                  issue.courseId
                    ? courseLabels[issue.courseId] || "Course"
                    : "General",
                  issue.field,
                ].join(" · ");

                return (
                  <li
                    key={`${issue.courseId ?? "general"}-${issue.field}-${index}`}
                    className="rounded-lg border border-(--border) bg-(--surface-2) p-3 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${TYPE_BADGE[issue.type]}`}
                        >
                          {TYPE_LABEL[issue.type]}
                        </span>
                        <span className="font-medium text-(--text)">
                          {locationLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {canApply && (
                          <button
                            type="button"
                            onClick={() => onApplyFix?.(issue, index)}
                            className="inline-flex items-center gap-1 rounded-md bg-(--brand) px-2 py-1 text-[11px] font-medium text-white hover:opacity-90 cursor-pointer"
                          >
                            <Wand2 className="h-3 w-3" />
                            Apply fix
                          </button>
                        )}
                        {onDismissIssue && (
                          <button
                            type="button"
                            onClick={() => onDismissIssue(index)}
                            className="rounded-md px-2 py-1 text-[11px] text-(--muted) hover:bg-(--surface) hover:text-(--text) cursor-pointer"
                          >
                            Ignore
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-(--muted)">{issue.reason}</p>

                    {(issue.original || issue.suggestion) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {issue.original && (
                          <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-rose-700 dark:text-rose-300 line-through">
                            {issue.original}
                          </span>
                        )}
                        {issue.original && issue.suggestion && (
                          <span className="text-(--muted)">→</span>
                        )}
                        {issue.suggestion && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300 font-medium">
                            {issue.suggestion}
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
