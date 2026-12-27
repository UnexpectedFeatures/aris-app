import { useEffect, useMemo, useState } from "react";
import {
  formatPunch,
  fullName,
} from "../../stores/biometricsTransactionsStore";
import type { BiometricTransaction } from "../../stores/biometricsTransactionsStore";
import type { TransactionFilters } from "../../stores/biometricsTransactionsStore";
import { fetchBiometricsTransactions } from "../../services/biometricsService";
import { alertErr, btn, card } from "../../components/theme";
import { saveFile } from "../../services/arExportServices";
import { loadAppPreferences } from "@/services/appPreferences";
import { BRAND_DARK } from "@/config/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  RefreshCw,
} from "lucide-react";

/* ─── Export ───────────────────────────────────────────────────────────────── */

type ExportFormat = "csv" | "xlsx" | "pdf";
type TransactionRecord = BiometricTransaction;

const EXPORT_HEADERS = [
  "Date",
  "Time",
  "Employee",
  "Employee Code",
  "Verify",
  "Area",
  "State",
  "Terminal",
];

const PAGE_SIZE = 100;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthRange(date: Date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  return {
    start_date: dateKey(new Date(year, month, 1)),
    end_date: dateKey(new Date(year, month + 1, 0)),
  };
}

const toExportRow = (r: TransactionRecord): string[] => {
  const { date, time } = formatPunch(r.punch_time);
  return [
    date,
    time,
    fullName(r),
    String(r.emp_code ?? ""),
    r.verify_type_display ?? "",
    r.area_alias ?? "",
    r.punch_state_display ?? "",
    r.terminal_sn ?? "",
  ];
};

async function exportTransactions(
  format: ExportFormat,
  records: TransactionRecord[],
  filters: TransactionFilters,
  pageInfo: { page: number; totalPages: number },
) {
  const body = records.map(toExportRow);
  const stamp = new Date().toISOString().slice(0, 10);
  const range =
    filters.start_date && filters.end_date
      ? `_${filters.start_date}_to_${filters.end_date}`
      : "";
  const base = `biometric-transactions${range}-${stamp}`;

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
    XLSX.utils.book_append_sheet(wb, ws, "Transactions");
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
  doc.text("Biometric Transactions", 40, 40);
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(
    [
      filters.start_date && filters.end_date
        ? `${filters.start_date} to ${filters.end_date}`
        : "All dates",
      `Generated ${stamp} · ${records.length} record${records.length === 1 ? "" : "s"} · Page ${pageInfo.page} of ${pageInfo.totalPages}`,
    ].join(" · "),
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

/* ─── Page ─────────────────────────────────────────────────────────────────── */

export default function DtrLogsPage() {
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [selectedDay, setSelectedDay] = useState(() => dateKey(new Date()));
  const [records, setRecords] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const range = monthRange(month);

    async function loadMonth() {
      setLoading(true);
      setError(null);
      setRecords([]);
      try {
        const all: TransactionRecord[] = [];
        let totalPages = 1;

        for (let page = 1; page <= totalPages; page++) {
          if (cancelled) return;
          const body = await fetchBiometricsTransactions({
            page,
            limit: PAGE_SIZE,
            emp_code: "",
            ...range,
          });
          const batch = Array.isArray(body?.data)
            ? (body.data as TransactionRecord[])
            : [];
          all.push(...batch);

          const reportedTotalPages = Number(body?.pagination?.totalPages);
          if (Number.isInteger(reportedTotalPages) && reportedTotalPages >= 0) {
            totalPages = reportedTotalPages;
          } else if (batch.length >= PAGE_SIZE) {
            totalPages = page + 1;
          } else {
            break;
          }
        }

        if (!cancelled) setRecords(all);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load transactions.",
          );
          setRecords([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadMonth();
    return () => {
      cancelled = true;
    };
  }, [month, refreshKey]);

  const recordsByDay = useMemo(() => {
    const grouped = new Map<string, TransactionRecord[]>();
    for (const record of records) {
      const key = formatPunch(record.punch_time).date;
      const dayRecords = grouped.get(key) ?? [];
      dayRecords.push(record);
      grouped.set(key, dayRecords);
    }
    return grouped;
  }, [records]);

  const monthDays = useMemo(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const leadingDays = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const cellCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;

    return Array.from({ length: cellCount }, (_, index) => {
      const day = index - leadingDays + 1;
      return day > 0 && day <= daysInMonth
        ? dateKey(new Date(year, monthIndex, day))
        : null;
    });
  }, [month]);

  const selectedDayRecords = recordsByDay.get(selectedDay) ?? [];
  const range = monthRange(month);
  const monthTitle = new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
  }).format(month);
  const selectedDayTitle = new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${selectedDay}T00:00:00`));

  // Export all transactions shown in the selected calendar month.
  const handleExport = async (format: ExportFormat) => {
    setExportOpen(false);
    if (!records.length || exporting) return;
    setExporting(true);
    try {
      await exportTransactions(
        format,
        records,
        {
          emp_code: "",
          ...range,
        },
        { page: 1, totalPages: 1 },
      );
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
    <div className="flex min-h-full w-full flex-col gap-4">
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
        <div className="relative grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: "#4a9d62" }}
            >
              Activity logs
            </p>
            <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
              Biometrics Transaction Logs
            </h1>
            <p
              className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              Raw punch logs from the authenticator terminal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                className={btn}
                disabled={loading || exporting || !records.length}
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
                      style={{ color: "#b6c3ba" }}
                    >
                      {records.length} record
                      {records.length === 1 ? "" : "s"}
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
              className={`${btn} dtr-logs-action-button group inline-flex items-center justify-center gap-2`}
              disabled={loading}
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loading ? "animate-spin" : "group-active:animate-spin"
                }`}
                aria-hidden="true"
              />
              {loading ? "Loading…" : "Refresh"}
            </button>
          </div>
        </div>
      </section>

      <section className={`${card} flex flex-1 flex-col`}>
        {error && <div className={alertErr}>{error}</div>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold text-[#111c14]">
              {monthTitle}
            </h2>
            <p className="mt-0.5 text-[12px] text-[#8fa394]">
              {records.length} transaction{records.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center rounded-xl bg-[#f3f6f3] p-1"
              role="group"
              aria-label="Transaction view"
            >
              <button
                type="button"
                aria-pressed={viewMode === "calendar"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  viewMode === "calendar"
                    ? "bg-white text-[#2f7043] shadow-sm"
                    : "text-[#718076] hover:text-[#2f7043]"
                }`}
                onClick={() => setViewMode("calendar")}
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Calendar
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  viewMode === "list"
                    ? "bg-white text-[#2f7043] shadow-sm"
                    : "text-[#718076] hover:text-[#2f7043]"
                }`}
                onClick={() => setViewMode("list")}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                List
              </button>
            </div>
            <button
              type="button"
              className={btn}
              aria-label="Previous month"
              disabled={loading}
              onClick={() => {
                const previous = new Date(
                  month.getFullYear(),
                  month.getMonth() - 1,
                  1,
                );
                setMonth(previous);
                setSelectedDay(dateKey(previous));
              }}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={btn}
              aria-label="Next month"
              disabled={loading}
              onClick={() => {
                const next = new Date(
                  month.getFullYear(),
                  month.getMonth() + 1,
                  1,
                );
                setMonth(next);
                setSelectedDay(dateKey(next));
              }}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {viewMode === "calendar" ? (
          <div className="mt-3 grid flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] lg:items-stretch">
            <div className="min-w-0 grid grid-rows-[auto_1fr] gap-1">
              <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="py-1 text-center text-[9px] font-semibold uppercase tracking-wide text-[#8fa394] sm:text-[10px]"
                  >
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid auto-rows-fr grid-cols-7 gap-0.5 sm:gap-1">
                {monthDays.map((day, index) => {
                  if (!day) {
                    return <div key={`empty-${index}`} aria-hidden="true" />;
                  }

                  const count = recordsByDay.get(day)?.length ?? 0;
                  const selected = day === selectedDay;
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-label={`${day}, ${count} transaction${count === 1 ? "" : "s"}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedDay(day)}
                      className={`flex min-h-[64px] flex-col justify-between rounded-lg border p-1.5 text-left transition-colors sm:min-h-[82px] sm:p-2 ${
                        selected
                          ? "border-[#2f7043] bg-[#f0f7f2]"
                          : "border-[#eef1ef] bg-white hover:bg-[#fafbfa]"
                      }`}
                    >
                      <span className="text-[11px] font-semibold text-[#243129] sm:text-[12px]">
                        {Number(day.slice(-2))}
                      </span>
                      {count > 0 && (
                        <span className="mt-1 block rounded-md bg-[#e8f3eb] px-0.5 py-0.5 text-center text-[8px] font-semibold text-[#2f7043] sm:text-[9px]">
                          {count} log{count === 1 ? "" : "s"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0 flex h-full flex-col border-t border-[#eef1ef] pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
              <h3 className="mb-3 text-[14px] font-semibold text-[#243129]">
                {selectedDayTitle}
              </h3>
              {loading ? (
                <p className="py-6 text-center text-[13px] text-[#8fa394]">
                  Loading transactions…
                </p>
              ) : selectedDayRecords.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-[#8fa394]">
                  No transactions for this day.
                </p>
              ) : (
                <CalendarDayTransactions records={selectedDayRecords} />
              )}
            </div>
          </div>
        ) : loading ? (
          <p className="py-8 text-center text-[13px] text-[#8fa394]">
            Loading transactions…
          </p>
        ) : records.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-[#8fa394]">
            No transactions for this month.
          </p>
        ) : (
          <TransactionTable records={records} showDate />
        )}
      </section>
    </div>
  );
}

function formatVerifyDisplay(value?: string | null) {
  if (!value) return "";
  return value.trim().toLowerCase() === "manual copy" ? "Verified" : value;
}

function CalendarDayTransactions({
  records,
}: {
  records: TransactionRecord[];
}) {
  return (
    <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
      {records.map((record) => {
        const { time } = formatPunch(record.punch_time);
        const verifyLabel = formatVerifyDisplay(record.verify_type_display);
        return (
          <article
            key={record.id}
            className="rounded-xl border border-[#eef1ef] bg-[#FAFBFA] p-3 text-[12px] transition-colors hover:border-[#d5e3d8] hover:bg-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-[#111C14]">
                {time}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {record.punch_state_display && (
                  <span className="rounded-full bg-[#e8f3eb] px-2 py-0.5 text-[10.5px] font-semibold text-[#2f7043]">
                    {record.punch_state_display}
                  </span>
                )}
                {verifyLabel && (
                  <span className="rounded-full bg-[#F0F2F0] px-2 py-0.5 text-[10.5px] font-medium text-[#5A6B5E]">
                    {verifyLabel}
                  </span>
                )}
              </div>
            </div>

            <p className="mt-1.5 font-semibold text-[#243129]">
              {fullName(record)}
              <span className="ml-1.5 text-[11px] font-normal text-[#8FA394]">
                #{record.emp_code}
              </span>
            </p>

            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[#eef1ef] pt-2 text-[11px]">
              <div>
                <dt className="text-[#8FA394]">Area</dt>
                <dd className="truncate font-medium text-[#5A6B5E]">
                  {record.area_alias ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[#8FA394]">Terminal</dt>
                <dd className="truncate font-medium text-[#5A6B5E]">
                  {record.terminal_sn || "—"}
                </dd>
              </div>
            </dl>
          </article>
        );
      })}
    </div>
  );
}

function TransactionTable({
  records,
  showDate = false,
}: {
  records: TransactionRecord[];
  showDate?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-190 text-left text-[13px]">
        <thead className="bg-[#FAFBFA] text-[11px] uppercase tracking-wide text-[#B6C3BA]">
          <tr>
            {showDate && <th className="px-5 py-2.5 font-semibold">Date</th>}
            <th className="px-5 py-2.5 font-semibold">Time</th>
            <th className="px-5 py-2.5 font-semibold">Employee</th>
            <th className="px-5 py-2.5 font-semibold">Verify</th>
            <th className="px-5 py-2.5 font-semibold">Area</th>
            <th className="py-2 pr-4">State</th>
            <th className="px-5 py-2.5 font-semibold">Terminal</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const { date, time } = formatPunch(record.punch_time);
            return (
              <tr
                key={record.id}
                className="border-t border-[#F2F4F2] text-[12.5px] text-[#111C14] transition-colors hover:bg-[#FAFBFA]"
              >
                {showDate && <td className="px-5 py-3">{date}</td>}
                <td className="px-5 py-3">{time}</td>
                <td className="px-5 py-3">
                  {fullName(record)}
                  <span className="ml-1 text-[11.5px] text-[#8FA394]">
                    #{record.emp_code}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <span className="rounded-full bg-[#F0F2F0] px-2 py-1 text-[11px] text-[#5A6B5E]">
                    {record.verify_type_display}
                  </span>
                </td>
                <td className="px-5 py-3 text-[#5A6B5E]">
                  {record.area_alias ?? "—"}
                </td>
                <td className="py-2 pr-4">
                  {record.punch_state_display ?? "—"}
                </td>
                <td className="px-5 py-3 text-[12px] text-[#718076]">
                  {record.terminal_sn}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
