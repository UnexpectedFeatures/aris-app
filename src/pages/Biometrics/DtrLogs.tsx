import { useEffect, useState } from "react";
import {
  applyTransactionFilters,
  formatPunch,
  fullName,
  loadTransactions,
  TransactionFilters,
  useTransactionsStore,
} from "../../stores/biometricsTransactionsStore";
import Pager, {
  alertErr,
  btn,
  btnPrimary,
  card,
  input as inputCls,
} from "../../components/theme";
import { saveFile } from "../../services/arExportServices";
import { BRAND_DARK } from "@/config/navigation";
import { RefreshCw } from "lucide-react";

/* ─── Export ───────────────────────────────────────────────────────────────── */

type ExportFormat = "csv" | "xlsx" | "pdf";
type TransactionRecord = ReturnType<
  typeof useTransactionsStore
>["records"][number];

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
  const s = useTransactionsStore();
  const [draft, setDraft] = useState<TransactionFilters>(s.filters);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    void loadTransactions(1);
  }, []);

  const hasFilters = !!(s.filters.start_date || s.filters.end_date);

  // Exports exactly the rows the table is showing (current page + filters)
  const handleExport = async (format: ExportFormat) => {
    setExportOpen(false);
    if (!s.records.length || exporting) return;
    setExporting(true);
    try {
      await exportTransactions(format, s.records, s.filters, {
        page: s.page,
        totalPages: s.totalPages,
      });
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
    <div className="flex flex-col gap-4 pb-4">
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
                disabled={s.loading || exporting || !s.records.length}
                onClick={() => setExportOpen((o) => !o)}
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
                      {s.records.length} record
                      {s.records.length === 1 ? "" : "s"}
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
              disabled={s.loading}
              onClick={() => void loadTransactions()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  s.loading ? "animate-spin" : "group-active:animate-spin"
                }`}
                aria-hidden="true"
              />
              {s.loading ? "Loading…" : "Refresh"}
            </button>
          </div>
        </div>
      </section>

      <section className={card}>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void applyTransactionFilters(draft);
          }}
        >
          <label className="grid gap-1 text-xs text-[#8fa394]">
            Start date
            <input
              type="date"
              className={`${inputCls} dtr-date-input`}
              value={draft.start_date}
              onChange={(e) =>
                setDraft({ ...draft, start_date: e.target.value })
              }
            />
          </label>
          <label className="grid gap-1 text-xs text-[#8fa394]">
            End date
            <input
              type="date"
              className={`${inputCls} dtr-date-input`}
              value={draft.end_date}
              onChange={(e) => setDraft({ ...draft, end_date: e.target.value })}
            />
          </label>
          <button
            type="submit"
            disabled={
              s.loading ||
              !draft.start_date ||
              !draft.end_date ||
              !Number.isFinite(Date.parse(draft.start_date)) ||
              !Number.isFinite(Date.parse(draft.end_date)) ||
              new Date(draft.end_date) < new Date(draft.start_date)
            }
            className={`${btnPrimary} dtr-logs-primary-action`}
          >
            Apply
          </button>
          {hasFilters && (
            <button
              type="button"
              className={`${btn} dtr-logs-action-button`}
              disabled={s.loading}
              onClick={() => {
                const empty = { emp_code: "", start_date: "", end_date: "" };
                setDraft(empty);
                void applyTransactionFilters(empty);
              }}
            >
              Clear
            </button>
          )}
        </form>

        {s.error && <div className={alertErr}>{s.error}</div>}

        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-[13px]">
            <thead className="bg-[#FAFBFA] text-[11px] uppercase tracking-wide text-[#B6C3BA]">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="px-5 py-2.5 font-semibold">Time</th>
                <th className="px-5 py-2.5 font-semibold">Employee</th>
                <th className="px-5 py-2.5 font-semibold">Verify</th>
                <th className="px-5 py-2.5 font-semibold">Area</th>
                <th className="py-2 pr-4">State</th>
                <th className="px-5 py-2.5 font-semibold">Terminal</th>
              </tr>
            </thead>
            <tbody>
              {s.records.map((r) => {
                const { date, time } = formatPunch(r.punch_time);
                return (
                  <tr
                    key={r.id}
                    className="border-t border-[#F2F4F2] text-[12.5px] text-[#111C14] transition-colors hover:bg-[#FAFBFA]"
                  >
                    <td className="px-5 py-3">{date}</td>
                    <td className="px-5 py-3">{time}</td>
                    <td className="px-5 py-3">
                      {fullName(r)}
                      <span className="ml-1 text-[11.5px] text-[#8FA394]">
                        #{r.emp_code}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className="rounded-full bg-[#F0F2F0] px-2 py-1 text-[11px] text-[#5A6B5E]">
                        {r.verify_type_display}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-[#5A6B5E]">
                      {r.area_alias ?? "—"}
                    </td>
                    <td className="py-2 pr-4">
                      {r.punch_state_display ?? "—"}
                    </td>
                    <td className="px-5 py-3 text-[12px] text-[#718076]">
                      {r.terminal_sn}
                    </td>
                  </tr>
                );
              })}
              {!s.records.length && !s.loading && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-10 text-center text-[13px] text-[#8FA394]"
                  >
                    No transactions.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="dtr-logs-pager">
          <Pager
            page={s.page}
            totalPages={s.totalPages}
            total={s.total}
            disabled={s.loading}
            onChange={(p) => void loadTransactions(p)}
          />
        </div>
      </section>
    </div>
  );
}
