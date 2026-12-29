import { isAxiosError } from "axios";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Loader2, Pencil, Send } from "lucide-react";
import { dtrTable, type RecordPayload } from "@/components/ui";
import {
  SubmitPageHeader,
  StickyActionBar,
  actionBtn,
} from "@/components/SubmitUi";
import Pager from "@/components/theme";
import {
  applyTransactionFilters,
  formatPunch,
  loadTransactions,
  useTransactionsStore,
} from "@/stores/biometricsTransactionsStore";
import { fetchBiometricsTransactions } from "@/services/biometricsService";
import { useAuth } from "@/app/authContext";
import { useResource } from "@/hooks/useResource";
import { isDemoMode, saveResource } from "@/services/dataSource";
import type { AuditApiResponse, AuditLog } from "@/data/demoAuditLogs";
import DocxViewer from "@/components/DocxViewer";
import PdfViewer from "@/components/PdfViewer";
import ExportFormatModal from "@/components/ExportFormatModal";
import { loadAppPreferences } from "@/services/appPreferences";
import { convertDocxPreview } from "@/services/documentPreviewService";
import {
  buildDtrExport,
  bytesToBase64,
  exportDocx,
  safeFileName,
  type DtrExportData,
  type DtrExportRow,
} from "@/services/dtrExportService";
import {
  matchesDtrPeriod,
  parseDtrPeriodSelection,
  type DtrPeriod,
} from "@/utils/dtrPeriod";

type DtrRevisionSubmission = {
  id?: string;
  period?: string;
  stage?: string;
  remark?: string;
  record?: Partial<RecordPayload> & { id?: string };
};

type DtrLocationState = {
  reviseSubmission?: DtrRevisionSubmission;
};

type PunchRecord = {
  punch_time: string;
  punch_state_display?: string | null;
  area_alias?: string | null;
};

type ApprovalStageLite = {
  stage_key: string;
  label: string;
  role_name?: string;
  stage_order: number;
  document_type?: string;
  is_active?: boolean;
};

const FETCH_ALL_PAGE_SIZE = 100;

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function getDtrDateRange(monthValue: string, period: DtrPeriod) {
  const match = /^(\d{4})-(\d{2})$/.exec(monthValue);
  if (!match) throw new Error("Select a valid month and year.");

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || month < 1 || month > 12) {
    throw new Error("Select a valid month and year.");
  }

  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    isLeapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1];
  const monthText = String(month).padStart(2, "0");
  const monthName = new Date(`${year}-${month}-01`).toLocaleString("en-PH", {
    month: "long",
  });
  const formatDate = (day: number) =>
    `${match[1]}-${monthText}-${String(day).padStart(2, "0")}`;

  const startDay = period === "first-half" ? 1 : 16;
  const endDay = period === "first-half" ? 15 : daysInMonth;
  const periodLabel = `${monthName} ${year} (${period === "first-half" ? "1–15" : "16–end"})`;

  return {
    startDate: formatDate(startDay),
    endDate: formatDate(endDay),
    periodLabel,
  };
}

// Fetches every page of punches for a range (the store only holds the current page)
async function fetchAllPunches(
  startDate: string,
  endDate: string,
): Promise<PunchRecord[]> {
  const all: PunchRecord[] = [];
  for (let page = 1; ; page++) {
    const body = await fetchBiometricsTransactions({
      page,
      limit: FETCH_ALL_PAGE_SIZE,
      emp_code: "",
      start_date: startDate,
      end_date: endDate,
    });
    const batch = (body?.data ?? []) as PunchRecord[];
    all.push(...batch);
    if (batch.length < FETCH_ALL_PAGE_SIZE) break;
  }
  return all;
}

// Shared by the submission payload and the preview/export document
const punchToRow = (rec: PunchRecord): DtrExportRow => {
  const { date, time } = formatPunch(rec.punch_time);
  return [date, time, rec.punch_state_display ?? "—", rec.area_alias ?? "—"];
};

const fieldClass =
  "mt-1 h-10 rounded-xl border border-[#e2e8e4] bg-white px-3 text-[13px] text-[#111c14] outline-none focus:border-[#3a7d4e] focus:ring-4 focus:ring-[#3a7d4e]/10";

export default function DtrSubmitPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const reviseSubmission = (
    location.state as DtrLocationState | null
  )?.reviseSubmission;
  const isRevision = Boolean(reviseSubmission);
  const savedStart = reviseSubmission?.record?.periodStart;
  const revisionPeriod = savedStart ? {
    month: savedStart.slice(0, 7),
    period: savedStart.endsWith("-16") ? "second-half" : "first-half",
  } as const : parseDtrPeriodSelection(
    reviseSubmission?.period || reviseSubmission?.record?.period,
  );
  const revisionRef =
    reviseSubmission?.record?.reference ||
    reviseSubmission?.id ||
    reviseSubmission?.record?.id ||
    "";
  const revisionReason =
    reviseSubmission?.record?.remark ||
    reviseSubmission?.remark ||
    "Returned for faculty correction. Please review the DTR and resubmit.";
  const revisionReviewer =
    reviseSubmission?.record?.reviewer ||
    reviseSubmission?.stage ||
    "Faculty Checker";
  const { user } = useAuth();
  const s = useTransactionsStore();
  const initialDefaultDtr = useMemo(() => {
    const mode = loadAppPreferences().defaultDtrPeriod;
    const now = new Date();
    const day = now.getDate();
    if (mode === "previous") {
      if (day <= 15) {
        const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        return {
          month: `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`,
          period: "second-half" as DtrPeriod,
        };
      }
      return {
        month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
        period: "first-half" as DtrPeriod,
      };
    }
    return {
      month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
      period: (day <= 15 ? "first-half" : "second-half") as DtrPeriod,
    };
  }, []);

  const [month, setMonth] = useState(
    () => revisionPeriod?.month ?? initialDefaultDtr.month,
  );
  const [period, setPeriod] = useState<DtrPeriod>(
    () => revisionPeriod?.period ?? initialDefaultDtr.period,
  );
  const [loaded, setLoaded] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { data: history, loading: checkingHistory, error: historyError, reload: reloadHistory } =
    useResource<AuditApiResponse | AuditLog[]>(`/audit?email=${encodeURIComponent(user.email)}`, []);
  const selectedRange = getDtrDateRange(month, period);
  const historyRows = Array.isArray(history) ? history : history?.logs ?? [];
  const alreadySubmitted = !isRevision && historyRows.some((entry) =>
    entry.type === "DTR" && matchesDtrPeriod(entry.record, selectedRange),
  );
  const unavailable = !isRevision && (checkingHistory || !!historyError || alreadySubmitted);
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [monthsLoading, setMonthsLoading] = useState(true);

  const { data: profile, loading: profileLoading } = useResource<{ department?: string | null; default_campus?: string }>(
    "/users/me/profile",
    {},
  );
  const { data: rawDtrStages } = useResource<ApprovalStageLite[]>(
    "/approvals/stages?document_type=DTR",
    [],
  );

  const dtrCollege = useMemo(
    () => profile?.department?.trim() || "",
    [profile?.department],
  );

  const initialStage = useMemo(() => {
    const stages = (Array.isArray(rawDtrStages) ? rawDtrStages : [])
      .filter(
        (s) =>
          s.is_active !== false &&
          (!s.document_type ||
            s.document_type === "DTR" ||
            s.document_type === "ALL"),
      )
      .sort((a, b) => a.stage_order - b.stage_order);
    return (
      stages[0] ?? {
        stage_key: "DTR-AP-STG-1",
        label: "Checker",
        role_name: "Checker",
        stage_order: 1,
      }
    );
  }, [rawDtrStages]);

  // Preview / export state
  const [isPreparing, setIsPreparing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [askExportOpen, setAskExportOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewSource, setPreviewSource] = useState<DtrExportData | null>(
    null,
  );
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewPdfBytes, setPreviewPdfBytes] = useState<Uint8Array | null>(
    null,
  );
  const [previewPdfLoading, setPreviewPdfLoading] = useState(false);
  const [previewPdfError, setPreviewPdfError] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);


  // Load months that have biometric data so the selector only shows valid options
  const loadAvailableMonths = async () => {
    try {
      const now = new Date();
      const startDate = `${now.getFullYear() - 1}-01-01`;
      const endDate = `${now.getFullYear() + 1}-12-31`;

      const body = await fetchBiometricsTransactions({
        page: 1,
        limit: 2000,
        emp_code: "",
        start_date: startDate,
        end_date: endDate,
      });

      const records = (body?.data ?? []) as Array<{ punch_time: string }>;
      const monthSet = new Set<string>();
      records.forEach((rec) => {
        const d = new Date(rec.punch_time);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        monthSet.add(ym);
      });

      const months = Array.from(monthSet).sort();
      setAvailableMonths(months);

      if (!isRevision) {
        // Default to current month if it has data, else first available month
        const current = currentMonth();
        if (months.includes(current)) {
          setMonth(current);
        } else if (months.length > 0) {
          setMonth(months[0]);
        }
      }
    } catch {
      if (!isRevision) {
        // Fall back to current month if discovery fails
        setMonth(currentMonth());
      }
    } finally {
      setMonthsLoading(false);
    }
  };

  useEffect(() => {
    void loadAvailableMonths();
  }, []);

  const loading = s.loading;
  const error = localError ?? s.error;
  const records = loaded ? s.records : [];

  const fetchRange = async () => {
    setSubmitNotice(null);
    setLocalError(null);

    try {
      const { startDate, endDate } = getDtrDateRange(month, period);
      await applyTransactionFilters({
        emp_code: "",
        start_date: startDate,
        end_date: endDate,
      });
    } catch (e) {
      setLocalError(
        e instanceof Error ? e.message : "Failed to load DTR transactions.",
      );
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    void fetchRange();
  }, [month, period]);

  /* ── DTR format fields + export data ── */
  // Page-level data (no punch rows) used to prefill the format fields
  const fieldData = useMemo<DtrExportData>(() => {
    let periodLabel = "";
    let startDate = "";
    try {
      ({ periodLabel, startDate } = getDtrDateRange(month, period));
    } catch {
      /* invalid month: leave blank */
    }
    return {
      period: periodLabel,
      periodStart: startDate,
      facultyName: user?.name?.toUpperCase() ?? "Faculty",
      facultyNumber: user?.employee_id ?? "—",
      college: dtrCollege,
      campus: profile?.default_campus,
      rows: [],
    };
  }, [month, period, user?.name, user?.employee_id, dtrCollege, profile?.default_campus]);

  // Pulls every page of punches for the selected period, not just the displayed one
  const buildExportData = async (): Promise<DtrExportData> => {
    const { startDate, endDate } = getDtrDateRange(month, period);
    const punches = await fetchAllPunches(startDate, endDate);
    return { ...fieldData, rows: punches.map(punchToRow) };
  };

  /* ── Submit ── */
  const handleSubmit = async () => {
    if (unavailable || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitNotice(null);

    try {
      const { startDate, endDate, periodLabel } = getDtrDateRange(
        month,
        period,
      );

      // Pull every page for the period, not just the one currently displayed
      const punches = await fetchAllPunches(startDate, endDate);
      const punchCount = punches.length;
      const punchCountLabel = `${punchCount} punch record${punchCount === 1 ? "" : "s"}`;

      const reference = isRevision
        ? revisionRef || `DTR-${Date.now()}`
        : `DTR-${Date.now()}`;
      const existingId = isRevision
        ? reviseSubmission?.id || reviseSubmission?.record?.id || reference
        : undefined;
      const now = new Date().toLocaleString();
      const facultyName = user?.name?.toUpperCase() ?? "Faculty";
      const facultyNumber = user?.employee_id ?? "—";
      const college = dtrCollege;

      // Build DTR rows for the record payload (matches backend audit format)
      const dtrRows = punches.map(punchToRow);

      const tables = [
        dtrTable(
          `DTR Log Summary — ${startDate} – ${endDate}`,
          `${punchCountLabel} logged`,
          dtrRows,
        ),
      ];

      const record = {
        id: existingId || reference,
        reference,
        is_revision: isRevision,
        type: "DTR" as const,
        period: periodLabel,
        units: punchCountLabel,
        submitted: now,
        status: "Pending" as const,
        stage: initialStage.label,
        currentStage: initialStage.label,
        stage_key: initialStage.stage_key,
        approval_stage: initialStage.stage_key,
        stage_order: initialStage.stage_order,
        email: user?.email,
        facultyEmail: user?.email,
        facultyName,
        facultyNumber,
        event: isRevision
          ? `DTR resubmitted with corrections · ${periodLabel}`
          : `DTR submitted · ${periodLabel}`,
        // For the dedicated dtr-submissions endpoint:
        periodStart: startDate,
        periodEnd: endDate,
        record: {
          id: existingId,
          period: periodLabel,
          reference,
          email: user?.email,
          facultyEmail: user?.email,
          facultyName,
          facultyNumber,
          college,
          tables,
          notes: undefined as string | undefined,
          attachment: undefined as string | undefined,
          reviewer: initialStage.role_name || initialStage.label,
          reviewedAt: now,
          remark: isRevision
            ? `Resubmitted with corrections. Queued for ${initialStage.role_name || initialStage.label} review.`
            : "Received and queued for review.",
        },
      };

      // Build the filled DTR document and attach it to the submission.
      let payload: Record<string, unknown>;
      try {
        const { bytes, values } = await buildDtrExport(
          { ...fieldData, rows: dtrRows },
          {},
        );
        payload = {
          ...record,
          record: {
            ...record.record,
            templateFields: values,
            exportFile: {
              name: `${safeFileName(`DTR_${facultyName}_${periodLabel}`)}.docx`,
              mimetype:
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              content: bytesToBase64(bytes),
            },
          },
        };
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : "Unable to build the DTR document.",
        );
        setIsSubmitting(false);
        return;
      }

      await saveResource(
        "/professor/dtr-submissions",
        payload,
        isDemoMode && isRevision ? "PUT" : "POST",
      );

      // Sync local demo audit store so History immediately shows the new submission
      try {
        const auditKeys = [
          "aris:demo:/audit",
          `aris:demo:/audit?email=${encodeURIComponent(user?.email ?? "")}`,
        ];
        const initials = facultyName
          .split(" ")
          .map((w: string) => w[0] ?? "")
          .join("")
          .slice(0, 2)
          .toUpperCase();
        const newAuditEntry: AuditLog = {
          id: existingId || reference,
          actor: facultyName,
          init: initials,
          type: "DTR",
          action: isRevision
            ? "DTR resubmitted · Returned for correction addressed"
            : `DTR submitted · ${periodLabel}`,
          target: `${periodLabel} · ${punchCountLabel}`,
          time: now,
          result: "Pending",
          stage: initialStage.label,
          stage_role: initialStage.role_name || initialStage.label,
          stage_key: initialStage.stage_key,
          approval_stage: initialStage.stage_key,
          stage_order: initialStage.stage_order,
          record: record.record,
        };
        for (const k of auditKeys) {
          try {
            const stored = localStorage.getItem(k);
            if (stored) {
              const parsed = JSON.parse(stored) as unknown;
              const isArr = Array.isArray(parsed);
              const logs: AuditLog[] = isArr
                ? (parsed as AuditLog[])
                : ((parsed as AuditApiResponse)?.logs ?? []);
              const updated = logs.map((log) => {
                const matches =
                  (Boolean(existingId) && log.id === existingId) ||
                  log.record?.reference === reference;
                if (!isRevision || !matches) return log;
                return {
                  ...log,
                  ...newAuditEntry,
                  record: { ...log.record, ...newAuditEntry.record },
                };
              });
              const next = isRevision ? updated : [newAuditEntry, ...logs];
              localStorage.setItem(
                k,
                JSON.stringify(
                  isArr ? next : { ...(parsed as object), logs: next },
                ),
              );
            } else {
              localStorage.setItem(k, JSON.stringify([newAuditEntry]));
            }
          } catch {
            /* ignore per-key errors */
          }
        }
      } catch (syncErr) {
        console.warn("Could not sync local audit store:", syncErr);
      }

      navigate("/prof/history");
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 409) reloadHistory();
      setSubmitError(
        isAxiosError(err) && err.response?.status === 409
          ? err.response.data?.message || "This DTR has already been submitted."
          : err instanceof Error
            ? err.message
            : "Unable to submit DTR. Please try again.",
      );
      setIsSubmitting(false);
    }
  };

  /* ── Preview (DTR format + punches appended as a new page) ── */
  const canExport = !profileLoading && loaded && !loading && !error && records.length > 0;
  const selectableMonths =
    isRevision &&
    revisionPeriod &&
    !availableMonths.includes(revisionPeriod.month)
      ? [...availableMonths, revisionPeriod.month].sort()
      : availableMonths;

  const handlePreview = async () => {
    setIsPreparing(true);
    setSubmitError(null);
    try {
      const data = await buildExportData();
      const { bytes } = await buildDtrExport(data, {});
      setPreviewSource(data);
      setPreviewBytes(bytes);
      setIsPreviewOpen(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Unable to prepare preview.",
      );
    } finally {
      setIsPreparing(false);
    }
  };

  useEffect(() => {
    if (!isPreviewOpen || !previewBytes) {
      setPreviewPdfBytes(null);
      setPreviewPdfError(null);
      setPreviewPdfLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewPdfBytes(null);
    setPreviewPdfError(null);
    setPreviewPdfLoading(true);

    convertDocxPreview("dtr", previewBytes)
      .then((bytes) => {
        if (!cancelled) setPreviewPdfBytes(bytes);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setPreviewPdfError(
            reason instanceof Error
              ? reason.message
              : "Unable to convert the DTR preview to PDF.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewPdfLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isPreviewOpen, previewBytes]);

  // Prints the preview pages through the browser's own renderer.
  const printPreview = (fileName: string) => {
    const src = previewRef.current;
    const firstPage = src?.querySelector<HTMLElement>("section.docx");
    if (!src || !firstPage) throw new Error("Preview not ready");
    const { width, height } = firstPage.getBoundingClientRect();

    const root = document.createElement("div");
    root.className = "dtr-print-root";
    root.innerHTML = src.innerHTML;

    const style = document.createElement("style");
    style.textContent = `
      @page { size: ${width}px ${height}px; margin: 0; }
      @media screen { .dtr-print-root { display: none; } }
      @media print {
        body > *:not(.dtr-print-root) { display: none !important; }
        .dtr-print-root .docx-wrapper { background: none !important; padding: 0 !important; }
        .dtr-print-root section.docx { box-shadow: none !important; margin: 0 !important; break-after: page; }
      }`;

    const previousTitle = document.title;
    const cleanup = () => {
      root.remove();
      style.remove();
      document.title = previousTitle;
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    document.title = fileName;
    document.head.appendChild(style);
    document.body.appendChild(root);
    window.print();
  };

  const exportFromPreview = async (kind: "docx" | "pdf") => {
    if (!previewBytes || !previewSource) return;
    setSubmitError(null);
    const base = safeFileName(
      `DTR_${previewSource.facultyName}_${previewSource.period}`,
    );

    if (kind === "pdf") {
      try {
        printPreview(base);
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : "Export failed");
      }
      return;
    }

    setIsExporting(true);
    try {
      await exportDocx(previewBytes, base);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  };

  const closePreview = () => {
    setIsPreviewOpen(false);
    setPreviewBytes(null);
    setPreviewSource(null);
    setPreviewPdfBytes(null);
    setPreviewPdfError(null);
  };

  return (
    <div className="mx-auto max-w-[1180px] pb-6">
      <SubmitPageHeader
        kind="DTR"
        showSwitcher={!isRevision}
        title={isRevision ? "Revise & Resubmit DTR" : "Submit DTR"}
        subtitle={
          isRevision
            ? `Make corrections to submission ${revisionRef} and resubmit it for review.`
            : "Review your biometric transactions for a semi-monthly period."
        }
      />

      {isRevision && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-100 text-amber-700">
              <Pencil className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-amber-900">
                Returned DTR ({revisionRef})
              </h2>
              <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-amber-700">
                Reviewer feedback
              </p>
              <p className="mt-1 text-[13px] font-semibold leading-relaxed text-amber-950">
                {revisionReason}
              </p>
              <p className="mt-1.5 text-[11.5px] text-amber-800">
                Returned by: <span className="font-semibold">{revisionReviewer}</span>
              </p>
              <p className="mt-2.5 text-[12px] leading-snug text-amber-800">
                Review the biometric transactions and preview the document for
                this period. Resubmitting rebuilds the DTR and resets its status
                to <strong>Pending</strong> at the first approval stage.
              </p>
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void fetchRange();
        }}
        className="mb-6 rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgba(16,32,20,0.05)]"
        style={{ fontFamily: "inherit" }}
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <label className="grid text-[11px] font-bold uppercase tracking-wider text-[#5a6b5e]">
            Month and year
            <select
              required
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className={fieldClass}
              disabled={monthsLoading || isRevision}
            >
              {monthsLoading ? (
                <option disabled>Loading months…</option>
              ) : selectableMonths.length === 0 ? (
                <option disabled>No transactions found</option>
              ) : (
                selectableMonths.map((m) => {
                  const [yr, mo] = m.split("-");
                  const monthName = new Date(`${yr}-${mo}-01`).toLocaleString(
                    "en-PH",
                    {
                      month: "long",
                      timeZone: "UTC",
                    },
                  );
                  return (
                    <option key={m} value={m}>
                      {monthName} {yr}
                    </option>
                  );
                })
              )}
            </select>
          </label>
          <label className="grid text-[11px] font-bold uppercase tracking-wider text-[#5a6b5e]">
            Period
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as DtrPeriod)}
              className={fieldClass}
              disabled={isRevision}
            >
              <option value="first-half">1–15</option>
              <option value="second-half">16–end of month</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-xl px-5 text-[13px] font-bold text-white transition-opacity disabled:opacity-60 sm:w-28"
            style={{ background: "#3a7d4e" }}
          >
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </form>

      <section
        className="mb-6 rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgba(16,32,20,0.05)]"
        aria-live="polite"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#111c14]">
            Biometric Transactions
          </h2>
          {loaded && !error && (
            <span className="text-[12px] text-[#718076]">
              {s.total} {s.total === 1 ? "record" : "records"}
            </span>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700"
          >
            {error}
          </div>
        )}
        {submitNotice && (
          <div
            role="status"
            className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800"
          >
            {submitNotice}
          </div>
        )}
        {submitError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700"
          >
            <span>{submitError}</span>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
              className="text-sm font-bold text-red-500 hover:text-red-700"
            >
              ✕
            </button>
          </div>
        )}

        <div className="min-h-[320px] overflow-x-auto">
          <table className="w-full min-w-[640px] table-fixed text-left text-[13px]">
            <colgroup>
              <col className="w-[16%]" />
              <col className="w-[14%]" />
              <col className="w-[18%]" />
              <col className="w-[20%]" />
              <col className="w-[16%]" />
              <col className="w-[16%]" />
            </colgroup>
            <thead>
              <tr className="text-[11px] font-bold uppercase tracking-wide text-[#718076]">
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 pr-4">Time</th>
                <th className="py-2 pr-4">Verify</th>
                <th className="py-2 pr-4">Area</th>
                <th className="py-2 pr-4">State</th>
                <th className="py-2">Terminal</th>
              </tr>
            </thead>
            <tbody>
              {!loading &&
                records.map((record) => {
                  const { date, time } = formatPunch(record.punch_time);
                  return (
                    <tr
                      key={record.id}
                      className="border-t border-[#edf1ee] text-[#26352a]"
                    >
                      <td className="truncate py-2.5 pr-4">{date}</td>
                      <td className="truncate py-2.5 pr-4">{time}</td>
                      <td className="py-2.5 pr-4">
                        <span className="rounded-full bg-[#f0f4f1] px-2 py-1 text-[11px] text-[#5a6b5e]">
                          {record.verify_type_display}
                        </span>
                      </td>
                      <td className="truncate py-2.5 pr-4">
                        {record.area_alias ?? "—"}
                      </td>
                      <td className="truncate py-2.5 pr-4">
                        {record.punch_state_display ?? "—"}
                      </td>
                      <td className="truncate py-2.5 text-[12px] text-[#718076]">
                        {record.terminal_sn}
                      </td>
                    </tr>
                  );
                })}
              {(loading || !loaded) && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-[13px] text-[#718076]"
                  >
                    Loading transactions…
                  </td>
                </tr>
              )}
              {loaded && !loading && !error && records.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-[13px] text-[#718076]"
                  >
                    No transactions found for this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {loaded && !localError && (
          <Pager
            page={s.page}
            totalPages={s.totalPages}
            total={s.total}
            disabled={s.loading}
            onChange={(p) => void loadTransactions(p)}
          />
        )}
      </section>

      <StickyActionBar
        tone={isRevision ? "danger" : "brand"}
        status={
          isRevision
            ? `Revision mode: ${revisionRef}`
            : historyError ? "Unable to check submission history." : alreadySubmitted ? `DTR already submitted for ${selectedRange.periodLabel}` : "Review your records before submitting"
        }
      >
        <button
          type="button"
          disabled={!canExport || isPreparing || isExporting}
          onClick={handlePreview}
          className={actionBtn.ghost}
        >
          {isPreparing ? "Preparing…" : "Preview and Export"}
        </button>
        <button
          type="button"
          onClick={() => navigate(isRevision ? "/prof/history" : "/prof/submit")}
          className={actionBtn.ghost}
        >
          Cancel
        </button>
        {!isRevision && historyError && <button type="button" className={actionBtn.ghost} onClick={reloadHistory}>Retry period check</button>}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={
            unavailable ||
            profileLoading ||
            !loaded ||
            loading ||
            isSubmitting ||
            !!error ||
            records.length === 0
          }
          className={isRevision ? actionBtn.danger : actionBtn.primary}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Submitting…
            </>
          ) : alreadySubmitted ? "Already submitted" : !isRevision && checkingHistory ? "Checking period..." : (
            <>
              {isRevision ? (
                <>
                  <Pencil className="h-4 w-4" />
                  Resubmit with Changes
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit DTR
                </>
              )}
            </>
          )}
        </button>
      </StickyActionBar>

      {isPreviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePreview();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Export preview"
            onKeyDown={(e) => e.key === "Escape" && closePreview()}
            className="flex max-h-[92vh] w-full max-w-[960px] flex-col rounded-2xl border border-[#e2e8e4] bg-white shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-[#eef2ef] px-5 py-3.5">
              <div>
                <h3 className="text-[15px] font-bold text-[#111c14]">
                  Export Preview
                </h3>
                <p className="text-[11.5px] text-[#718576]">
                  DTR format template with your punch records on the last pages.
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="text-gray-400 hover:text-gray-700 text-[20px] leading-none"
              >
                ✕
              </button>
            </header>
            <div className="flex-1 overflow-auto bg-[#f0f2f0] p-4">
              {previewPdfLoading ? (
                <p className="py-10 text-center text-[12.5px] text-gray-500">
                  Converting preview with LibreOffice…
                </p>
              ) : previewPdfError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700"
                >
                  {previewPdfError}
                </p>
              ) : (
                <PdfViewer bytes={previewPdfBytes} />
              )}
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#eef2ef] px-5 py-3">
              <button
                type="button"
                onClick={closePreview}
                className="px-4 py-2 rounded-xl text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Close
              </button>
              {(() => {
                const defaultFmt = loadAppPreferences().defaultExportFormat;
                if (defaultFmt === "ask") {
                  return (
                    <button
                      type="button"
                      disabled={isExporting || !previewBytes}
                      onClick={() => setAskExportOpen(true)}
                      className="rounded-xl border px-4 py-2 text-[12px] font-bold uppercase disabled:opacity-50"
                      style={{
                        borderColor: "#3a7d4e",
                        backgroundColor: "#3a7d4e",
                        color: "#ffffff",
                      }}
                    >
                      {isExporting ? "Exporting…" : "Export…"}
                    </button>
                  );
                }
                const targetKind: "pdf" | "docx" =
                  defaultFmt === "docx" ? "docx" : "pdf";
                return (
                  <button
                    type="button"
                    disabled={isExporting || !previewBytes}
                    onClick={() => void exportFromPreview(targetKind)}
                    className="rounded-xl border px-4 py-2 text-[12px] font-bold uppercase disabled:opacity-50"
                    style={{
                      borderColor: "#3a7d4e",
                      backgroundColor: "#3a7d4e",
                      color: "#ffffff",
                    }}
                  >
                    {isExporting
                      ? "Exporting…"
                      : `${targetKind === "pdf" ? "Print or " : ""}Export ${targetKind}`}
                  </button>
                );
              })()}
            </footer>
          </section>
        </div>
      )}

      {isPreviewOpen && previewBytes && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: -10000,
            top: 0,
            zIndex: -1,
            pointerEvents: "none",
            width: 960,
          }}
        >
          <DocxViewer
            bytes={previewBytes}
            containerRef={previewRef}
            onError={(e) => setSubmitError(e.message)}
          />
        </div>
      )}

      <ExportFormatModal
        isOpen={askExportOpen}
        onClose={() => setAskExportOpen(false)}
        disabled={isExporting || !previewBytes}
        onSelect={(format) => void exportFromPreview(format)}
      />
    </div>
  );
}
