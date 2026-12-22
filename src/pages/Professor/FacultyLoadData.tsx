import { useCallback, useEffect, useState } from "react";
import {
  compareLoads,
  emptyRow,
  extractLoad,
  getActiveLoad,
  rowErrors,
  saveLoad,
  type Field,
  type LoadRow,
} from "@/services/facultyLoadService";

const COLUMNS: { field: Field; label: string; width: string }[] = [
  { field: "subject_code", label: "Subject code", width: "min-w-[7rem]" },
  { field: "description", label: "Description", width: "min-w-[18rem]" },
  { field: "units", label: "Units", width: "min-w-[4rem]" },
  { field: "year_section", label: "Yr / section", width: "min-w-[8rem]" },
  { field: "course", label: "Course", width: "min-w-[5rem]" },
  { field: "days", label: "Days", width: "min-w-[6rem]" },
  { field: "times", label: "Time", width: "min-w-[14rem]" },
  { field: "room", label: "Room", width: "min-w-[4rem]" },
  { field: "college", label: "College", width: "min-w-[5rem]" },
  { field: "campus", label: "Campus", width: "min-w-[7rem]" },
  { field: "mode", label: "Mode", width: "min-w-[6rem]" },
];

const MAX: Partial<Record<Field, number>> = {
  subject_code: 30,
  year_section: 50,
  course: 50,
  room: 50,
  college: 100,
  campus: 100,
};

const primary =
  "rounded-md bg-[#047857] px-4 py-2 text-sm font-semibold text-white hover:bg-[#065F46] active:bg-[#064E3B] disabled:opacity-50";
const secondary =
  "rounded-md border border-[#D6D6D6] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#EDEDED]";
const panel = "mt-5 rounded-lg border border-[#D6D6D6] bg-white";

const sumUnits = (rows: LoadRow[]) =>
  rows.reduce((sum, r) => sum + (Number(r.units) || 0), 0);

function ReadOnlyTable({ rows }: { rows: LoadRow[] }) {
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function FacultyLoad() {
  const [rows, setRows] = useState<LoadRow[]>([]);
  const [current, setCurrent] = useState<LoadRow[] | null>(null); // null until loaded
  const [loadError, setLoadError] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [deactivate, setDeactivate] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);

  const loadCurrent = useCallback(
    () =>
      getActiveLoad().then(
        (data) => {
          setCurrent(data);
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
    loadCurrent();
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
      setDeactivate(false);
      // Ask if unsure, so nothing is replaced without the user knowing.
      setAsking(current === null || current.length > 0);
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
        text: "Fix the highlighted cells. Each day needs its own time.",
        error: true,
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await saveLoad(rows, deactivate);
      setRows([]);
      setFileName("");
      setMessage({ text: "Schedule saved.", error: false });
      await loadCurrent();
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#F5F5F5] p-4 text-[#1E293B] sm:p-8">
      <h1 className="text-2xl font-bold">Faculty load</h1>
      <p className="mt-1 text-sm text-[#64748B]">
        Upload your schedule, check the rows against the document, then save.
      </p>

      <details className="mt-5 overflow-hidden rounded-lg border-2 border-[#047857] bg-white">
        <summary className="cursor-pointer bg-[#ECFDF5] p-3 font-semibold text-[#065F46] hover:bg-[#D1FAE5]">
          Current Schedule
          {current &&
            ` (${current.length} courses, ${sumUnits(current)} units)`}
        </summary>
        {loadError ? (
          <div className="flex flex-wrap items-center gap-3 p-3 text-sm text-red-700">
            {loadError}
            <button className={secondary} onClick={loadCurrent}>
              Try again
            </button>
          </div>
        ) : current === null ? (
          <p className="p-3 text-sm text-[#64748B]">Loading…</p>
        ) : current.length ? (
          <ReadOnlyTable rows={current} />
        ) : (
          <p className="p-3 text-sm text-[#64748B]">
            No active schedule. Upload one below.
          </p>
        )}
      </details>

      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFile(e.dataTransfer.files[0]);
        }}
        className="mt-5 flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed border-[#D6D6D6] bg-white p-8 text-center hover:border-[#047857] focus-within:border-[#047857]"
      >
        <span className="font-semibold text-[#047857]">
          {busy
            ? "Working…"
            : fileName || "Drop your schedule here or choose a file"}
        </span>
        <span className="mt-1 text-sm text-[#64748B]">DOCX or PDF</span>
        <input
          type="file"
          accept=".docx,.pdf"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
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
          Compared with current load: {newCount} new, {changedCount} changed,{" "}
          {rows.length - newCount - changedCount} unchanged,{" "}
          {comparison.removed.length} not in this upload. Units:{" "}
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
                              <option value="F2f">F2f</option>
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
            No rows yet. Upload a file or add one yourself.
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
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-[#047857]"
              checked={deactivate}
              onChange={(e) => setDeactivate(e.target.checked)}
            />
            Set previous schedule inactive
          </label>
          <button
            className={primary}
            disabled={busy || !rows.length}
            onClick={handleSave}
          >
            Save schedule
          </button>
        </div>
      </section>

      {comparison && comparison.removed.length > 0 && (
        <section className={panel}>
          <div className="p-3">
            <h2 className="font-semibold">Not in this upload</h2>
            <p className="text-sm text-[#64748B]">
              {deactivate
                ? "These will be set to inactive when you save."
                : "These will stay active when you save."}
            </p>
          </div>
          <ReadOnlyTable rows={comparison.removed} />
        </section>
      )}

      {comparison &&
        !deactivate &&
        comparison.matches.some((m) => m.previous) && (
          <p className="mt-3 text-sm text-amber-800">
            Your previous schedule is staying active, so courses in both will
            appear twice after saving.
          </p>
        )}

      {asking && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="replace-title"
            className="w-full max-w-md rounded-lg bg-white p-6"
          >
            <h2 id="replace-title" className="text-lg font-bold">
              Remove your previous schedule?
            </h2>
            <p className="mt-2 text-sm text-[#64748B]">
              If you remove it, its courses are set to inactive when you save
              this one. Nothing is deleted. You can compare both and change this
              before saving.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                autoFocus
                className={secondary}
                onClick={() => {
                  setDeactivate(false);
                  setAsking(false);
                }}
              >
                Keep it
              </button>
              <button
                className={primary}
                onClick={() => {
                  setDeactivate(true);
                  setAsking(false);
                }}
              >
                Remove it
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
