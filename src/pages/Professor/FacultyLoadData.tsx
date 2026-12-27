import { useCallback, useEffect, useState } from "react";
import {
  compareLoads,
  deleteAllocation,
  emptyRow,
  extractLoad,
  getAllocationOptions,
  getMyAllocations,
  rowErrors,
  saveAllocations,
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

const primary =
  "rounded-md bg-[#047857] px-4 py-2 text-sm font-semibold text-white hover:bg-[#065F46] active:bg-[#064E3B] disabled:opacity-50";
const secondary =
  "rounded-md border border-[#D6D6D6] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#EDEDED]";
const panel = "mt-5 rounded-lg border border-[#D6D6D6] bg-white";

const sumUnits = (rows: LoadRow[]) =>
  rows.reduce((sum, r) => sum + (Number(r.units) || 0), 0);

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
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead className="bg-[#EDEDED] text-left">
          <tr>
            {COLUMNS.map((c) => (
              <th key={c.field} className="px-2 py-2 font-semibold">
                {c.label}
              </th>
            ))}
            {onDelete && (
              <th className="px-2 py-2">
                <span className="sr-only">Remove</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-[#EDEDED]">
              {COLUMNS.map((c) => (
                <td key={c.field} className={`px-2 py-2 ${c.width}`}>
                  {row[c.field]}
                </td>
              ))}
              {onDelete && (
                <td className="px-2 py-2 text-right">
                  {row.id && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDelete(row.id!)}
                      className="rounded px-2 py-1 text-xs font-medium text-[#64748B] hover:bg-[#EDEDED] hover:text-red-700 disabled:opacity-50"
                      aria-label={`Delete ${row.subject_code}`}
                    >
                      Remove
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
  const [showErrors, setShowErrors] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);

  const loadCurrent = useCallback(
    (year?: string, sem?: string) =>
      getMyAllocations(year, sem).then(
        (data) => {
          setCurrent(data.rows);
          setAcademicYear((prev) => prev || data.academic_year);
          setSemester((prev) => (year ? (sem as typeof prev) : data.semester));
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
      setShowErrors(false);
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
    if (rows.some((r) => rowErrors(r).length)) {
      setShowErrors(true);
      setMessage({
        text: "Fix the highlighted cells. Use Yr / section like 1-A, a valid Program, Room for F2F/Hybrid, and one time per day.",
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

  return (
    <main className="min-h-screen bg-[#F5F5F5] p-4 text-[#1E293B] sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Faculty Load &amp; Allocations</h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Import your DOCX faculty load or review your assigned subject
            allocations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold text-[#475569]">
            Academic Year
            <input
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="2026-2027"
              className="ml-2 w-28 rounded border border-[#C4C4C4] bg-white px-2 py-1 text-sm font-normal"
            />
          </label>
          <label className="text-xs font-semibold text-[#475569]">
            Semester
            <select
              value={semester}
              onChange={(e) => {
                const nextSem = e.target.value as "1st" | "2nd" | "Summer";
                setSemester(nextSem);
                void loadCurrent(academicYear, nextSem);
              }}
              className="ml-2 rounded border border-[#C4C4C4] bg-white px-2 py-1 text-sm font-normal"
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
            className={secondary}
            onClick={() => void loadCurrent(academicYear, semester)}
          >
            Refresh
          </button>
        </div>
      </div>

      <details
        open
        className="mt-5 overflow-hidden rounded-lg border-2 border-[#047857] bg-white"
      >
        <summary className="cursor-pointer bg-[#ECFDF5] p-3 font-semibold text-[#065F46] hover:bg-[#D1FAE5]">
          Current Allocations ({academicYear || "—"} · {semester})
          {current &&
            ` — ${current.length} sections, ${sumUnits(current)} units`}
        </summary>
        {loadError ? (
          <div className="flex flex-wrap items-center gap-3 p-3 text-sm text-red-700">
            {loadError}
            <button
              className={secondary}
              onClick={() => void loadCurrent(academicYear, semester)}
            >
              Try again
            </button>
          </div>
        ) : current === null ? (
          <p className="p-3 text-sm text-[#64748B]">Loading…</p>
        ) : current.length ? (
          <ReadOnlyTable rows={current} onDelete={handleDelete} busy={busy} />
        ) : (
          <p className="p-3 text-sm text-[#64748B]">
            No allocations for this term yet. Upload a DOCX schedule below or
            contact your administrator.
          </p>
        )}
      </details>

      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleFile(e.dataTransfer.files[0]);
        }}
        className="mt-5 flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed border-[#D6D6D6] bg-white p-8 text-center hover:border-[#047857] focus-within:border-[#047857]"
      >
        <span className="font-semibold text-[#047857]">
          {busy
            ? "Working…"
            : fileName || "Drop your DOCX faculty load here or choose a file"}
        </span>
        <span className="mt-1 text-sm text-[#64748B]">DOCX (.docx)</span>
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
        <p
          role="status"
          className={`mt-3 text-sm font-medium ${message.error ? "text-red-700" : "text-[#047857]"}`}
        >
          {message.text}
        </p>
      )}

      {comparison && (
        <p className="mt-5 text-sm font-semibold">
          Compared with current allocations: {newCount} new, {changedCount}{" "}
          updated, {rows.length - newCount - changedCount} unchanged. Units:{" "}
          {sumUnits(current!)} now, {sumUnits(rows)} in this upload.
        </p>
      )}

      <section className={panel}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-[#EDEDED] text-left">
              <tr>
                {comparison && <th className="px-2 py-2">Status</th>}
                {COLUMNS.map((c) => (
                  <th key={c.field} className="px-2 py-2 font-semibold">
                    {c.label}
                  </th>
                ))}
                <th>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const errors = showErrors ? rowErrors(row) : [];
                const match = comparison?.matches[i];
                return (
                  <tr key={row.key} className="border-t border-[#EDEDED]">
                    {match && (
                      <td className="px-2 font-semibold">
                        {!match.previous ? (
                          <span className="text-[#047857]">New</span>
                        ) : match.changed.length ? (
                          <span className="text-amber-700">Changed</span>
                        ) : (
                          <span className="text-[#64748B]">Same</span>
                        )}
                      </td>
                    )}
                    {COLUMNS.map((c) => {
                      const changed = match?.changed.includes(c.field);
                      const tone = errors.includes(c.field)
                        ? "border-red-600 bg-red-50"
                        : changed
                          ? "border-amber-500 bg-amber-50"
                          : "border-[#C4C4C4] bg-white hover:border-[#94A3B8]";
                      const props = {
                        "aria-label": `${c.label}, row ${i + 1}`,
                        "aria-invalid": errors.includes(c.field),
                        value: row[c.field],
                        className: `w-full rounded border px-2 py-1.5 focus:border-[#047857] focus:outline-none focus:ring-2 focus:ring-[#047857]/40 ${tone}`,
                      };
                      return (
                        <td
                          key={c.field}
                          className={`p-1 align-top ${c.width}`}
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
                            <span className="block px-2 pt-1 text-xs text-amber-800">
                              Was: {match?.previous?.[c.field] || "blank"}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-2">
                      <button
                        onClick={() =>
                          setRows((rs) => rs.filter((r) => r.key !== row.key))
                        }
                        aria-label={`Remove row ${i + 1}`}
                        className="rounded px-2 py-1 text-[#64748B] hover:bg-[#EDEDED] hover:text-red-700"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p className="p-6 text-center text-sm text-[#64748B]">
            No staged rows yet. Upload a DOCX file or add a row to import into
            allocations.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6D6D6] p-3">
          <button
            className={secondary}
            onClick={() => setRows((rs) => [...rs, emptyRow()])}
          >
            Add row
          </button>
          <span className="text-sm font-semibold">
            Total units: {sumUnits(rows)}
          </span>
          <button
            className={primary}
            disabled={busy || !rows.length}
            onClick={() => void handleSave()}
          >
            Save to Allocations
          </button>
        </div>
      </section>
    </main>
  );
}
