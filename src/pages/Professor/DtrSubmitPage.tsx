import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Loader2, Send } from "lucide-react";
import { dtrTable } from "@/components/ui";
import {
  FieldLabel,
  SectionCard,
  SectionHeader,
  SubmitPageHeader,
  StickyActionBar,
  actionBtn,
  inputCls,
  inputStyle,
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
import { loadResource, saveResource } from "@/services/dataSource";
import type { AuditApiResponse, AuditLog } from "@/data/demoAuditLogs";
import DocxViewer from "@/components/DocxViewer";
import { fetchMainDtrFormat } from "@/services/dtrFormatService";
import {
  buildDtrExport,
  bytesToBase64,
  exportDocx,
  resolveFieldValues,
  safeFileName,
  scanTemplateFields,
  type DtrExportData,
  type DtrExportRow,
} from "@/services/dtrExportService";

type DtrPeriod = "first-half" | "second-half";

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

const FETCH_ALL_PAGE_SIZE = 2000;
const FETCH_ALL_MAX_PAGES = 50;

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
  for (let page = 1; page <= FETCH_ALL_MAX_PAGES; page++) {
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
  const { user } = useAuth();
  const s = useTransactionsStore();
  const [month, setMonth] = useState(currentMonth);
  const [period, setPeriod] = useState<DtrPeriod>("first-half");
  const [loaded, setLoaded] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicatePeriod, setDuplicatePeriod] = useState<string | null>(null);
  const [duplicateModalConfirmed, setDuplicateModalConfirmed] = useState(false);
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [monthsLoading, setMonthsLoading] = useState(true);

  const { data: profile } = useResource<{ department?: string | null; default_campus?: string }>(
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
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewSource, setPreviewSource] = useState<DtrExportData | null>(
    null,
  );
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const templateRef = useRef<Uint8Array | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  const handleDuplicateModalClose = () => setShowDuplicateModal(false);
  const handleDuplicateModalConfirm = () => {
    setDuplicateModalConfirmed(true);
    setShowDuplicateModal(false);
  };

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

      // Default to current month if it has data, else first available month
      const current = currentMonth();
      if (months.includes(current)) {
        setMonth(current);
      } else if (months.length > 0) {
        setMonth(months[0]);
      }
    } catch {
      // Fall back to current month if discovery fails
      setMonth(currentMonth());
    } finally {
      setMonthsLoading(false);
    }
  };

  useEffect(() => {
    void loadAvailableMonths();
  }, []);

  const [modalAnimate, setModalAnimate] = useState(false);

  // Animate modal in when it opens
  useEffect(() => {
    if (showDuplicateModal) {
      setModalAnimate(true);
    } else {
      setModalAnimate(false);
    }
  }, [showDuplicateModal]);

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

  const checkExistingSubmission = async (periodLabel: string) => {
    const endpoint = user?.email
      ? `/audit?email=${encodeURIComponent(user.email)}`
      : "/audit";
    try {
      const response = await loadResource<AuditApiResponse | AuditLog[]>(
        endpoint,
        [],
      );
      const logs: AuditLog[] = Array.isArray(response)
        ? response
        : Array.isArray((response as AuditApiResponse)?.logs)
          ? (response as AuditApiResponse).logs
          : [];
      return logs.some(
        (entry) =>
          entry?.type === "DTR" &&
          (entry?.action?.includes(periodLabel) ||
            entry?.target?.includes(periodLabel) ||
            entry?.record?.period?.includes(periodLabel)),
      );
    } catch {
      return false;
    }
  };

  /* ── DTR format fields + export data ── */
  const [templateFields, setTemplateFields] = useState<string[]>([]);
  const [fieldOverrides, setFieldOverrides] = useState<Record<string, string>>(
    {},
  );
  const [fieldsLoading, setFieldsLoading] = useState(false);

  // Page-level data (no punch rows) used to prefill the format fields
  const fieldData = useMemo<DtrExportData>(() => {
    let periodLabel = "";
    try {
      periodLabel = getDtrDateRange(month, period).periodLabel;
    } catch {
      /* invalid month: leave blank */
    }
    return {
      period: periodLabel,
      facultyName: user?.name?.toUpperCase() ?? "Faculty",
      facultyNumber: user?.employee_id ?? "—",
      college: dtrCollege,
      campus: profile?.default_campus,
      rows: [],
    };
  }, [month, period, user?.name, user?.employee_id, dtrCollege, profile?.default_campus]);

  const fieldValues = useMemo(
    () => resolveFieldValues(templateFields, fieldOverrides, fieldData),
    [templateFields, fieldOverrides, fieldData],
  );

  const rescanTemplate = async (): Promise<string[]> => {
    setFieldsLoading(true);
    try {
      const { bytes } = await fetchMainDtrFormat();
      templateRef.current = bytes;
      const fields = scanTemplateFields(bytes);
      setTemplateFields(fields);
      return fields;
    } catch {
      templateRef.current = null;
      setTemplateFields([]);
      return [];
    } finally {
      setFieldsLoading(false);
    }
  };

  useEffect(() => {
    void rescanTemplate();
  }, []);

  // The format may have been re-uploaded since the form was built.
  const assertFieldsCurrent = (fields: string[]) => {
    if (fields.join("\n") === templateFields.join("\n")) return;
    setTemplateFields(fields);
    throw new Error(
      "The DTR format changed. Review the updated format fields, then try again.",
    );
  };

  // Pulls every page of punches for the selected period, not just the displayed one
  const buildExportData = async (): Promise<DtrExportData> => {
    const { startDate, endDate } = getDtrDateRange(month, period);
    const punches = await fetchAllPunches(startDate, endDate);
    return { ...fieldData, rows: punches.map(punchToRow) };
  };

  /* ── Submit ── */
  const handleSubmit = async () => {
    setSubmitError(null);
    setSubmitNotice(null);

    // Check for existing submission in the same month/period
    const { periodLabel } = getDtrDateRange(month, period);
    const exists = await checkExistingSubmission(periodLabel);
    if (exists && !duplicateModalConfirmed) {
      setDuplicatePeriod(periodLabel);
      setShowDuplicateModal(true);
      return;
    }
    void requestFields("submit");
  };

  const runSubmit = async () => {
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

      const reference = `DTR-${Date.now()}`;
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
        id: reference,
        reference,
        is_revision: false,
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
        event: `DTR submitted · ${periodLabel}`,
        // For the dedicated dtr-submissions endpoint:
        periodStart: startDate,
        periodEnd: endDate,
        record: {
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
          remark: "Received and queued for review.",
        },
      };

      // Build the filled DTR document and attach it to the submission.
      let payload: Record<string, unknown>;
      try {
        const { bytes, fields, values } = await buildDtrExport(
          { ...fieldData, rows: dtrRows },
          fieldOverrides,
        );
        assertFieldsCurrent(fields);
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
        const newAuditEntry = {
          id: reference,
          actor: facultyName,
          init: initials,
          type: "DTR",
          action: `DTR submitted · ${periodLabel}`,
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
              const logs: unknown[] = isArr
                ? (parsed as unknown[])
                : (((parsed as Record<string, unknown>)?.logs as unknown[]) ??
                  []);
              const next = [newAuditEntry, ...logs];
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

      // 1. Try the dedicated DTR endpoint first
      try {
        await saveResource("/professor/dtr-submissions", payload);
        navigate("/prof/history");
        return;
      } catch {
        // fall through to the generic submissions endpoint
      }

      // 2. Fallback: generic accomplishment-reports / submissions endpoint
      try {
        await saveResource("/professor/accomplishment-reports", payload);
      } catch {
        await saveResource("/professor/submissions", payload);
      }

      navigate("/prof/history");
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Unable to submit DTR. Please try again.",
      );
      setIsSubmitting(false);
    }
  };

  /* ── Preview (DTR format + punches appended as a new page) ── */
  const canExport = loaded && !loading && !error && records.length > 0;

  const handlePreview = async () => {
    setIsPreparing(true);
    setSubmitError(null);
    try {
      setPreviewSource(await buildExportData());
      setIsPreviewOpen(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Unable to prepare preview.",
      );
    } finally {
      setIsPreparing(false);
    }
  };

  // Rebuilds the preview whenever the punches or the format fields change
  useEffect(() => {
    if (!isPreviewOpen || !previewSource) return;
    let cancelled = false;
    setPreviewLoading(true);

    (async () => {
      try {
        const { bytes } = await buildDtrExport(
          previewSource,
          fieldOverrides,
          templateRef.current?.slice(),
        );
        if (!cancelled) setPreviewBytes(bytes);
      } catch (err) {
        if (cancelled) return;
        setSubmitError(
          err instanceof Error ? err.message : "Unable to build preview",
        );
        setIsPreviewOpen(false);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isPreviewOpen, previewSource, fieldOverrides]);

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
  };

  /* ── Fill-in dialog shown before preview / submit ── */
  type FieldsAction = "preview" | "submit";
  const [fieldsAction, setFieldsAction] = useState<FieldsAction | null>(null);

  const runAction = (action: FieldsAction) => {
    if (action === "preview") void handlePreview();
    else void runSubmit();
  };

  // Rescans the format, then asks for its fields. No {tags} → runs straight away.
  const requestFields = async (action: FieldsAction) => {
    const fields = await rescanTemplate();
    if (fields.length === 0) {
      runAction(action);
      return;
    }
    setFieldsAction(action);
  };

  const confirmFields = () => {
    const action = fieldsAction;
    setFieldsAction(null);
    if (action) runAction(action);
  };

  return (
    <div className="mx-auto max-w-[1180px] pb-6">
      <SubmitPageHeader
        kind="DTR"
        title="Submit DTR"
        subtitle="Review your biometric transactions for a semi-monthly period."
      />

      {showDuplicateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm bg-black/40">
          <div
            className={`bg-white rounded-xl p-6 max-w-md w-full shadow-2xl transition-all duration-300 ease-out ${modalAnimate ? "scale-100 opacity-100" : "scale-95 opacity-0"}`}
          >
            <h3 className="text-xl font-bold text-[#111c14] mb-4">
              DTR Already Submitted
            </h3>
            <p className="text-[#5a6b5e] mb-6">
              You have already submitted a DTR for {duplicatePeriod}. Would you
              like to submit again for this month?
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleDuplicateModalClose}
                className="flex-1 rounded-xl border px-5 py-2.5 text-[13px] font-semibold text-[#5a6b5e] transition-all hover:bg-[#f7f9f8] active:scale-[0.98]"
                style={{ borderColor: "#e2e8e4" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDuplicateModalConfirm}
                className="flex-1 rounded-xl px-5 py-2.5 text-[13px] font-bold text-white transition-all active:scale-[0.98]"
                style={{ background: "#3a7d4e" }}
              >
                Submit Anyway
              </button>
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
              disabled={monthsLoading}
            >
              {monthsLoading ? (
                <option disabled>Loading months…</option>
              ) : availableMonths.length === 0 ? (
                <option disabled>No transactions found</option>
              ) : (
                availableMonths.map((m) => {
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

      {/* ── DTR Format Fields (scanned from the uploaded template) ── */}
      <SectionCard>
        <SectionHeader
          num="{ }"
          title="DTR Format Fields"
          subtitle="Scanned from the {placeholders} in the uploaded DTR format. Filled in on preview and submit."
          actions={
            <button
              type="button"
              onClick={() => void rescanTemplate()}
              disabled={fieldsLoading}
              className="px-3 py-1.5 rounded-lg text-[12px] font-bold border border-[#3a7d4e] text-[#3a7d4e] hover:bg-[#eaf4ee] transition-colors disabled:opacity-50"
            >
              {fieldsLoading ? "Scanning…" : "Rescan format"}
            </button>
          }
        />
        {templateFields.length === 0 ? (
          <p className="text-[12.5px] text-[#718576]">
            {fieldsLoading
              ? "Scanning DTR format…"
              : "No {placeholders} found in the DTR format."}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {templateFields.map((field) => (
              <div key={field}>
                <FieldLabel>
                  {field.replace(/([a-z])([A-Z])/g, "$1 $2")}
                </FieldLabel>
                <input
                  type="text"
                  value={fieldValues[field] ?? ""}
                  onChange={(e) =>
                    setFieldOverrides((prev) => ({
                      ...prev,
                      [field]: e.target.value,
                    }))
                  }
                  className={inputCls}
                  style={inputStyle}
                />
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <StickyActionBar status="Review your records before submitting">
        <button
          type="button"
          disabled={!canExport || isPreparing || isExporting || fieldsLoading}
          onClick={() => void requestFields("preview")}
          className={actionBtn.ghost}
        >
          {isPreparing ? "Preparing…" : "Preview and Export"}
        </button>
        <button
          type="button"
          onClick={() => navigate("/prof/submit")}
          className={actionBtn.ghost}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={
            !loaded ||
            loading ||
            isSubmitting ||
            !!error ||
            records.length === 0
          }
          className={actionBtn.primary}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Submitting…
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              Submit DTR
            </>
          )}
        </button>
      </StickyActionBar>

      {/* ── Fill-in dialog ── */}
      {fieldsAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFieldsAction(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmFields();
            }}
            onKeyDown={(e) => e.key === "Escape" && setFieldsAction(null)}
            className="flex max-h-[90vh] w-full max-w-[560px] flex-col rounded-2xl border border-[#e2e8e4] bg-white shadow-2xl"
          >
            <header className="border-b border-[#eef2ef] px-6 py-4">
              <h3 className="text-[15px] font-bold text-[#111c14]">
                Fill in DTR Format Details
              </h3>
              <p className="text-[11.5px] text-[#718076]">
                These fill the {"{placeholders}"} in the DTR format before it is{" "}
                {fieldsAction === "submit" ? "submitted" : "previewed"}.
              </p>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {templateFields.map((field, i) => {
                const value = fieldValues[field] ?? "";
                return (
                  <div key={field}>
                    <FieldLabel>
                      {field.replace(/([a-z])([A-Z])/g, "$1 $2")}
                    </FieldLabel>
                    <input
                      type="text"
                      autoFocus={i === 0}
                      value={value}
                      onChange={(e) =>
                        setFieldOverrides((prev) => ({
                          ...prev,
                          [field]: e.target.value,
                        }))
                      }
                      className={inputCls}
                      style={{
                        ...inputStyle,
                        borderColor: value.trim() ? "#e2e8e4" : "#fcd34d",
                      }}
                    />
                    {!value.trim() && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        Empty. This will print blank.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <footer className="flex justify-end gap-2 border-t border-[#eef2ef] px-6 py-4">
              <button
                type="button"
                onClick={() => setFieldsAction(null)}
                className="px-4 py-2 rounded-xl text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl px-5 py-2 text-[12px] font-bold text-white"
                style={{ background: "#3a7d4e" }}
              >
                {fieldsAction === "submit"
                  ? "Continue & Submit"
                  : "Continue to Preview"}
              </button>
            </footer>
          </form>
        </div>
      )}

      {/* ── PREVIEW MODAL: template + appended DTR page ── */}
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
              {previewLoading && !previewBytes && (
                <p className="py-10 text-center text-[12.5px] text-gray-500">
                  Building preview…
                </p>
              )}
              <DocxViewer
                bytes={previewBytes}
                containerRef={previewRef}
                onError={(e) => setSubmitError(e.message)}
              />
            </div>
            <footer className="flex justify-end gap-2 border-t border-[#eef2ef] px-5 py-3">
              <button
                type="button"
                onClick={closePreview}
                className="px-4 py-2 rounded-xl text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Close
              </button>
              {(["docx", "pdf"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  disabled={isExporting || previewLoading || !previewBytes}
                  onClick={() => void exportFromPreview(kind)}
                  className="rounded-xl border px-4 py-2 text-[12px] font-bold uppercase disabled:opacity-50"
                  style={{ borderColor: "#3a7d4e", color: "#3a7d4e" }}
                >
                  {isExporting
                    ? "Exporting…"
                    : `${kind === "pdf" ? "Print or" : ""} Export ${kind}`}
                </button>
              ))}
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
