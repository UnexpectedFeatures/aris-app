import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { BRAND_DARK } from "@/config/navigation";
import { loadAppPreferences } from "@/services/appPreferences";
import { saveFile } from "@/services/arExportServices";
import {
  compareLoads,
  deleteAllocation,
  emptyRow,
  extractLoad,
  getAllocationOptions,
  getMyAllocations,
  saveAllocations,
  validateRowsLive,
  type Field,
  type LoadRow,
} from "@/services/facultyLoadService";

const COLUMNS: { field: Field; label: string; width: string }[] = [
  { field: "subject_code", label: "Subject code", width: "min-w-[7rem]" },
  { field: "description", label: "Description", width: "min-w-[16rem]" },
  { field: "units", label: "Units", width: "min-w-[4rem]" },
  { field: "year_section", label: "Yr / section", width: "min-w-[7rem]" },
  { field: "course", label: "Program", width: "min-w-[6rem]" },
  { field: "days", label: "Days", width: "min-w-[6rem]" },
  { field: "times", label: "Time", width: "min-w-[13rem]" },
  { field: "room", label: "Room", width: "min-w-[5rem]" },
  { field: "mode", label: "Mode", width: "min-w-[6rem]" },
];

const MAX: Partial<Record<Field, number>> = {
  subject_code: 30,
  year_section: 20,
  course: 50,
  room: 50,
};

const SEMESTERS: ("1st" | "2nd" | "Summer")[] = ["1st", "2nd", "Summer"];

type ExportFormat = "csv" | "xlsx" | "pdf";

async function exportFacultyLoad(
  format: ExportFormat,
  rows: LoadRow[],
  academicYear: string,
  semester: string,
) {
  const headers = COLUMNS.map((c) => c.label);
  const body = rows.map((r) => COLUMNS.map((c) => String(r[c.field] || "—")));
  const stamp = new Date().toISOString().slice(0, 10);
  const termSlug = `${academicYear || "term"}-${semester}`
    .replace(/[^a-z0-9-]+/gi, "-")
    .toLowerCase();
  const base = `faculty-load-${termSlug}-${stamp}`;

  if (format === "csv") {
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [headers, ...body]
      .map((row) => row.map(esc).join(","))
      .join("\r\n");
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
    const ws = XLSX.utils.aoa_to_sheet([headers, ...body]);
    ws["!cols"] = headers.map((h, i) => ({
      wch: Math.max(h.length, ...body.map((r) => String(r[i]).length)) + 2,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Faculty Load");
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
  doc.text("Faculty Load & Allocations", 40, 40);
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(
    `SY ${academicYear || "—"} · ${semester} Semester · ${rows.length} subject${rows.length === 1 ? "" : "s"} · ${sumUnits(rows)} units · Generated ${stamp}`,
    40,
    58,
  );
  autoTable(doc, {
    startY: 72,
    head: [headers],
    body,
    styles: { fontSize: 8.5, cellPadding: 5 },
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

const sumUnits = (rows: LoadRow[]) =>
  rows.reduce((sum, r) => sum + (Number(r.units) || 0), 0);

function modeBadgeClass(mode: LoadRow["mode"]) {
  if (mode === "Online") return "bg-[#e7f1fa] text-[#2b6ca3]";
  if (mode === "Hybrid") return "bg-amber-50 text-amber-800";
  return "bg-[#e8f3eb] text-[#2f7043]";
}

function ReadOnlyTable({
  rows,
  onDelete,
  busy,
}: {
  rows: LoadRow[];
  onDelete?: (id: string) => void;
  busy?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#eef1ef]">
      <table className="w-full border-collapse text-left text-[13px]">
        <thead className="bg-[#FAFBFA] text-[11px] uppercase tracking-wide text-[#8fa394]">
          <tr>
            {COLUMNS.map((c) => (
              <th key={c.field} className="px-3.5 py-2.5 font-semibold">
                {c.label}
              </th>
            ))}
            {onDelete && (
              <th className="px-3.5 py-2.5 text-right font-semibold">
                <span className="sr-only">Remove</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className="border-t border-[#f2f4f2] text-[12.5px] text-[#111C14] transition-colors hover:bg-[#FAFBFA]"
            >
              {COLUMNS.map((c) => (
                <td key={c.field} className={`px-3.5 py-3 ${c.width}`}>
                  {c.field === "subject_code" ? (
                    <span className="inline-block rounded-md bg-[#eaf4ee] px-2 py-0.5 text-[11px] font-bold text-[#2f7043]">
                      {row[c.field]}
                    </span>
                  ) : c.field === "mode" && row[c.field] ? (
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${modeBadgeClass(row.mode)}`}
                    >
                      {row[c.field]}
                    </span>
                  ) : (
                    row[c.field] || "—"
                  )}
                </td>
              ))}
              {onDelete && (
                <td className="px-3.5 py-3 text-right">
                  {row.id && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDelete(row.id!)}
                      className="rounded-lg p-1.5 text-[#718076] transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                      aria-label={`Delete ${row.subject_code}`}
                      title={`Delete ${row.subject_code}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function FacultyLoad() {
  const [rows, setRows] = useState<LoadRow[]>([]);
  const [current, setCurrent] = useState<LoadRow[] | null>(null);
  const [academicYear, setAcademicYear] = useState("");
  const [semester, setSemester] = useState<"1st" | "2nd" | "Summer">("1st");
  const [loadError, setLoadError] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);

  const schoolYearOptions = useMemo(() => {
    const baseYear = new Date().getFullYear();
    const list = new Set<string>();
    for (let y = baseYear - 3; y <= baseYear + 2; y++) {
      list.add(`${y}-${y + 1}`);
    }
    if (academicYear && /^\d{4}-\d{4}$/.test(academicYear)) {
      list.add(academicYear);
    }
    return [...list].sort((a, b) => b.localeCompare(a));
  }, [academicYear]);

  const liveIssues = useMemo(
    () => validateRowsLive(rows, current ?? []),
    [rows, current],
  );
  const issueRowCount = Object.keys(liveIssues).length;

  const loadCurrent = useCallback(
    (year?: string, sem?: string) =>
      getMyAllocations(year, sem).then(
        (data) => {
          setCurrent(data.rows);
          setAcademicYear((prev) => prev || data.academic_year);
          setSemester(year ? (sem as "1st" | "2nd" | "Summer") : data.semester);
          setLoadError("");
        },
        (e: Error) => {
          setCurrent(null);
          setLoadError(e.message);
        },
      ),
    [],
  );

  useEffect(() => {
    let active = true;
    getAllocationOptions()
      .then((opts) => {
        if (!active) return;
        setAcademicYear(opts.current_term.academic_year);
        setSemester(opts.current_term.semester);
        return loadCurrent(
          opts.current_term.academic_year,
          opts.current_term.semester,
        );
      })
      .catch(() => {
        if (active) void loadCurrent();
      });
    return () => {
      active = false;
    };
  }, [loadCurrent]);

  const comparison =
    current?.length && rows.length ? compareLoads(current, rows) : null;
  const newCount = comparison?.matches.filter((m) => !m.previous).length ?? 0;
  const changedCount =
    comparison?.matches.filter((m) => m.changed.length).length ?? 0;

  async function handleFile(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const extracted = await extractLoad(file);
      setRows(extracted);
      setFileName(file.name);
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  function update(key: string, field: Field, value: string) {
    setRows((rs) =>
      rs.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
  }

  async function handleSave() {
    if (issueRowCount > 0) {
      setMessage({
        text: `Fix ${issueRowCount} highlighted row${issueRowCount === 1 ? "" : "s"} before saving.`,
        error: true,
      });
      return;
    }
    if (!/^\d{4}-\d{4}$/.test(academicYear.trim())) {
      setMessage({
        text: "Enter academic year in YYYY-YYYY format (e.g. 2026-2027).",
        error: true,
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await saveAllocations(rows, academicYear.trim(), semester);
      setRows([]);
      setFileName("");
      setImportModalOpen(false);
      setMessage({
        text: `Allocations saved (${result.inserted} added, ${result.updated} updated).`,
        error: false,
      });
      await loadCurrent(academicYear.trim(), semester);
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setMessage(null);
    try {
      await deleteAllocation(id);
      setMessage({ text: "Allocation removed.", error: false });
      await loadCurrent(academicYear.trim(), semester);
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(format: ExportFormat) {
    setExportOpen(false);
    if (!current?.length || exporting) return;
    setExporting(true);
    setMessage(null);
    try {
      await exportFacultyLoad(format, current, academicYear.trim(), semester);
    } catch (e) {
      setMessage({
        text: `Could not export ${format.toUpperCase()}: ${(e as Error).message}`,
        error: true,
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex min-h-full w-full flex-col gap-4 pb-6">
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
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: "#4a9d62" }}
            >
              Teaching schedule
            </p>
            <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
              Faculty Load &amp; Allocations
            </h1>
            <p
              className="mt-1.5 max-w-[560px] text-[13.5px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              Import your DOCX faculty load or review your active subject
              allocations for the selected academic term.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-2 backdrop-blur-xs">
            <label className="flex items-center gap-1.5 px-2 text-xs font-medium text-[#c5d9cb]">
              <span>SY</span>
              <select
                value={academicYear}
                onChange={(e) => {
                  const nextYear = e.target.value;
                  setAcademicYear(nextYear);
                  void loadCurrent(nextYear, semester);
                }}
                className="rounded-lg border border-white/15 bg-[#193020] px-2.5 py-1 text-xs font-semibold text-white focus:border-[#4a9d62] focus:outline-none"
              >
                {schoolYearOptions.map((sy) => (
                  <option key={sy} value={sy}>
                    {sy}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 px-2 text-xs font-medium text-[#c5d9cb]">
              <span>Sem</span>
              <select
                value={semester}
                onChange={(e) => {
                  const nextSem = e.target.value as "1st" | "2nd" | "Summer";
                  setSemester(nextSem);
                  void loadCurrent(academicYear, nextSem);
                }}
                className="rounded-lg border border-white/15 bg-[#193020] px-2.5 py-1 text-xs font-semibold text-white focus:border-[#4a9d62] focus:outline-none"
              >
                {SEMESTERS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => void loadCurrent(academicYear, semester)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
            <div className="relative">
              <button
                type="button"
                disabled={busy || exporting || !current?.length}
                onClick={() => {
                  const tableFmt =
                    loadAppPreferences().defaultTableExportFormat;
                  if (tableFmt === "ask") {
                    setExportOpen((o) => !o);
                  } else {
                    void handleExport(tableFmt);
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {exporting ? "Exporting…" : "Export"}
              </button>
              {exportOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setExportOpen(false)}
                  />
                  <div
                    className="absolute right-0 z-30 mt-1.5 w-44 overflow-hidden rounded-xl border bg-white shadow-lg"
                    style={{ borderColor: "#eef1ef" }}
                  >
                    <p
                      className="px-3 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-wide"
                      style={{ color: "#8fa394" }}
                    >
                      {current?.length ?? 0} subject
                      {(current?.length ?? 0) === 1 ? "" : "s"}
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
                        onClick={() => void handleExport(fmt)}
                        className="w-full cursor-pointer px-3 py-2 text-left text-[12.5px] hover:bg-[#fafbfa]"
                        style={{ color: "#3d4a41" }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setMessage(null);
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4a9d62] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#3c8551]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import DOCX
            </button>
          </div>
        </div>
      </section>

      {message && !importModalOpen && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium ${
            message.error
              ? "border border-red-200 bg-red-50 text-red-700"
              : "border border-[#cfe3d6] bg-[#eaf4ee] text-[#2f7043]"
          }`}
        >
          {message.error ? (
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="whitespace-pre-line">{message.text}</span>
        </div>
      )}

      <section className="flex-1 rounded-3xl border border-[#eef1ef] bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#eaf4ee] text-[#2f7043]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[16px] font-semibold text-[#111c14]">
                Current Allocations
              </h2>
              <p className="text-[12px] text-[#718076]">
                {academicYear || "—"} · {semester} Semester
              </p>
            </div>
          </div>

          {current && (
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#f3f6f3] px-3 py-1 text-xs font-semibold text-[#243129]">
                {current.length} section{current.length === 1 ? "" : "s"}
              </span>
              <span className="rounded-full bg-[#eaf4ee] px-3 py-1 text-xs font-semibold text-[#2f7043]">
                {sumUnits(current)} units
              </span>
            </div>
          )}
        </div>

        {loadError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {loadError}
            </span>
            <button
              type="button"
              className="rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              onClick={() => void loadCurrent(academicYear, semester)}
            >
              Try again
            </button>
          </div>
        ) : current === null ? (
          <p className="py-6 text-center text-sm text-[#8fa394]">
            Loading allocations…
          </p>
        ) : current.length ? (
          <ReadOnlyTable rows={current} onDelete={handleDelete} busy={busy} />
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d8e3db] bg-[#fafbfa] px-4 py-10 text-center text-sm text-[#718076]">
            <p>
              No allocations for this term yet. Import a DOCX schedule or
              contact your administrator.
            </p>
            <button
              type="button"
              onClick={() => {
                setMessage(null);
                setImportModalOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2f7043] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#245a35]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import DOCX Schedule
            </button>
          </div>
        )}
      </section>

      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2 backdrop-blur-xs sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy)
              setImportModalOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-docx-title"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !busy) setImportModalOpen(false);
            }}
            className="flex max-h-[94vh] w-full max-w-[95vw] flex-col overflow-hidden rounded-3xl border border-[#eef1ef] bg-white shadow-2xl"
          >
            <header className="flex items-center justify-between gap-3 border-b border-[#eef1ef] px-5 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#eaf4ee] text-[#2f7043]">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="import-docx-title"
                    className="text-[16px] font-semibold text-[#111c14]"
                  >
                    Import DOCX Schedule
                  </h2>
                  <p className="text-[12px] text-[#718076]">
                    Extract courses from your Word schedule, review the rows,
                    then save to {academicYear || "—"} ({semester}).
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setImportModalOpen(false)}
                aria-label="Close import modal"
                className="rounded-xl p-1.5 text-[#718076] transition-colors hover:bg-[#f3f6f3] hover:text-[#111c14] disabled:opacity-50"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>

            <div className="overflow-y-auto p-5 sm:p-6">
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFile(e.dataTransfer.files[0]);
                }}
                className="flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-[#c7dbcd] bg-[#f7fbf8] px-4 py-7 text-center transition-colors hover:border-[#2f7043] hover:bg-[#f0f7f2] focus-within:border-[#2f7043]"
              >
                <span className="mb-3 grid size-11 place-items-center rounded-2xl border border-[#d9e7dd] bg-white text-[#2f7043] shadow-2xs">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold text-[#111c14]">
                  {busy
                    ? "Working…"
                    : fileName ||
                      "Drop your DOCX faculty load here or choose a file"}
                </span>
                <span className="mt-1 text-xs text-[#718076]">
                  Microsoft Word (.docx)
                </span>
                <input
                  type="file"
                  accept=".docx"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    void handleFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>

              {message && (
                <div
                  role="status"
                  className={`mt-4 flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium ${
                    message.error
                      ? "border border-red-200 bg-red-50 text-red-700"
                      : "border border-[#cfe3d6] bg-[#eaf4ee] text-[#2f7043]"
                  }`}
                >
                  {message.error ? (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="whitespace-pre-line">{message.text}</span>
                </div>
              )}

              {comparison && (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-[#f7f9f8] px-4 py-2.5 text-xs font-semibold text-[#243129]">
                  <span className="rounded-full bg-[#eaf4ee] px-2.5 py-0.5 text-[#2f7043]">
                    {newCount} new
                  </span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800">
                    {changedCount} updated
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[#64748B]">
                    {rows.length - newCount - changedCount} unchanged
                  </span>
                  <span className="ml-auto text-[#5a6b5e]">
                    Units: {sumUnits(current!)} now → {sumUnits(rows)} in upload
                  </span>
                </div>
              )}

              {issueRowCount > 0 && (
                <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                  <p className="font-semibold">
                    Live check ({issueRowCount} row
                    {issueRowCount === 1 ? "" : "s"}):
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {rows.map((row, idx) => {
                      const issue = liveIssues[row.key];
                      if (!issue) return null;
                      return (
                        <li key={row.key}>
                          <span className="font-semibold">Row {idx + 1}:</span>{" "}
                          {issue.messages.join(" ")}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="mt-4 overflow-hidden rounded-2xl border border-[#eef1ef]">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13px]">
                    <thead className="bg-[#FAFBFA] text-[11px] uppercase tracking-wide text-[#8fa394]">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">#</th>
                        {(comparison || issueRowCount > 0) && (
                          <th className="px-3 py-2.5 font-semibold">Status</th>
                        )}
                        {COLUMNS.map((c) => (
                          <th
                            key={c.field}
                            className="px-2.5 py-2.5 font-semibold"
                          >
                            {c.label}
                          </th>
                        ))}
                        <th className="px-2 py-2.5">
                          <span className="sr-only">Remove</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => {
                        const issue = liveIssues[row.key];
                        const errors = issue?.fields ?? [];
                        const match = comparison?.matches[i];
                        return (
                          <tr
                            key={row.key}
                            className={`border-t border-[#f2f4f2] hover:bg-[#fafbfa] ${issue ? "bg-red-50/30" : ""}`}
                          >
                            <td className="px-3 py-2 text-xs font-semibold text-[#64748B]">
                              {i + 1}
                            </td>
                            {(comparison || issueRowCount > 0) && (
                              <td className="px-3 py-2 text-xs font-semibold">
                                {issue ? (
                                  <span
                                    title={issue.messages.join(" ")}
                                    className="inline-block rounded-full bg-red-100 px-2 py-0.5 text-red-700"
                                  >
                                    Issue
                                  </span>
                                ) : match ? (
                                  !match.previous ? (
                                    <span className="rounded-full bg-[#eaf4ee] px-2 py-0.5 text-[#2f7043]">
                                      New
                                    </span>
                                  ) : match.changed.length ? (
                                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
                                      Changed
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-[#f0f2f0] px-2 py-0.5 text-[#64748B]">
                                      Same
                                    </span>
                                  )
                                ) : (
                                  <span className="rounded-full bg-[#eaf4ee] px-2 py-0.5 text-[#2f7043]">
                                    Ready
                                  </span>
                                )}
                              </td>
                            )}
                            {COLUMNS.map((c) => {
                              const changed = match?.changed.includes(c.field);
                              const tone = errors.includes(c.field)
                                ? "border-red-500 bg-red-50"
                                : changed
                                  ? "border-amber-400 bg-amber-50"
                                  : "border-[#dce3de] bg-white hover:border-[#9fbba8]";
                              const props = {
                                "aria-label": `${c.label}, row ${i + 1}`,
                                "aria-invalid": errors.includes(c.field),
                                value: row[c.field],
                                className: `w-full rounded-xl border px-2.5 py-1.5 text-[12.5px] text-[#111c14] focus:border-[#2f7043] focus:outline-none focus:ring-2 focus:ring-[#2f7043]/20 ${tone}`,
                              };
                              return (
                                <td
                                  key={c.field}
                                  className={`p-1.5 align-top ${c.width}`}
                                >
                                  {c.field === "mode" ? (
                                    <select
                                      {...props}
                                      onChange={(e) =>
                                        update(row.key, c.field, e.target.value)
                                      }
                                    >
                                      <option value="">Select</option>
                                      <option value="F2F">F2F</option>
                                      <option value="Hybrid">Hybrid</option>
                                      <option value="Online">Online</option>
                                    </select>
                                  ) : (
                                    <input
                                      {...props}
                                      maxLength={MAX[c.field]}
                                      onChange={(e) =>
                                        update(row.key, c.field, e.target.value)
                                      }
                                    />
                                  )}
                                  {changed && (
                                    <span className="block px-1 pt-1 text-[11px] text-amber-800">
                                      Was:{" "}
                                      {match?.previous?.[c.field] || "blank"}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="px-2 py-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setRows((rs) =>
                                    rs.filter((r) => r.key !== row.key),
                                  )
                                }
                                aria-label={`Remove row ${i + 1}`}
                                className="rounded-lg p-1.5 text-[#8fa394] transition-colors hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!rows.length && (
                  <p className="px-4 py-8 text-center text-sm text-[#8fa394]">
                    No staged rows yet. Upload a DOCX file or add a row to
                    import into allocations.
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eef1ef] bg-[#FAFBFA] px-4 py-3">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce3de] bg-white px-3.5 py-2 text-xs font-semibold text-[#243129] transition-colors hover:bg-[#f3f6f3]"
                    onClick={() => setRows((rs) => [...rs, emptyRow()])}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add row
                  </button>
                  <div className="flex flex-wrap items-center gap-3">
                    {rows.length > 0 && (
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          issueRowCount > 0
                            ? "bg-red-50 text-red-700"
                            : "bg-[#eaf4ee] text-[#2f7043]"
                        }`}
                      >
                        {issueRowCount > 0
                          ? `${issueRowCount} row${issueRowCount === 1 ? "" : "s"} need attention`
                          : "All rows look good"}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-[#5a6b5e]">
                      Staged total: {sumUnits(rows)} units
                    </span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#2f7043] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#245a35] disabled:opacity-50"
                      disabled={busy || !rows.length || issueRowCount > 0}
                      onClick={() => void handleSave()}
                    >
                      Save to Allocations
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
