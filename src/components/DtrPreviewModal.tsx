import { useEffect, useRef, useState } from "react";
import DocxViewer from "./DocxViewer";
import { fetchMainDtrFormat } from "@/services/dtrFormatService";
import {
  buildDtrDocx,
  exportDocx,
  exportImages,
  exportPdf,
  resolveFieldValues,
  safeFileName,
  scanTemplateFields,
  type DtrExportData,
} from "@/services/dtrExportService";

type Props = {
  open: boolean;
  onClose: () => void;
  data: DtrExportData;
};

type Status = "loading" | "ready" | "error";

export default function DtrPreviewModal({ open, onClose, data }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [rendered, setRendered] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  // Rebuild from the latest data every time the modal opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus("loading");
    setError(null);
    setBytes(null);
    setRendered(false);

    (async () => {
      try {
        const template = await fetchMainDtrFormat();
        const fields = scanTemplateFields(template.bytes);
        const fieldValues = resolveFieldValues(fields, {}, data);
        const built = buildDtrDocx(template.bytes, data, fieldValues);
        if (!cancelled) {
          setBytes(built);
          setStatus("ready");
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to build preview",
          );
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const baseName =
    safeFileName(`DTR_${data.facultyName}_${data.period}`) ||
    "Daily_Time_Record";

  const runExport = async (kind: "pdf" | "docx" | "image") => {
    if (!bytes) return;
    setExporting(kind);
    setError(null);
    try {
      if (kind === "docx") await exportDocx(bytes, baseName);
      else if (!containerRef.current) throw new Error("Preview not ready");
      else if (kind === "pdf") await exportPdf(containerRef.current, baseName);
      else await exportImages(containerRef.current, baseName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(null);
    }
  };

  const btn =
    "px-4 py-2 rounded-xl text-[12.5px] font-bold border border-[#3a7d4e] text-[#3a7d4e] bg-[#eaf4ee] hover:bg-[#dcebe1] transition-colors disabled:opacity-50";
  const canExport = status === "ready" && !exporting;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-[980px] flex-col rounded-2xl border border-[#e2e8e4] bg-white p-5 shadow-2xl">
        <div className="mb-3 flex items-start justify-between">
          <div>
            <h3 className="text-[16px] font-bold text-[#111c14]">
              Preview · {data.period}
            </h3>
            <p className="text-[12px] text-[#718576]">
              Uploaded DTR format with your punch records appended as the last
              page.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[20px] leading-none text-gray-400 hover:text-gray-700"
          >
            ✕
          </button>
        </div>

        {status === "loading" && (
          <div className="py-16 text-center text-[13px] text-gray-500">
            Building preview…
          </div>
        )}

        {status === "error" && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700">
            {error}
            <p className="mt-1 text-[12px] text-red-600/80">
              Make sure a .docx DTR format has been uploaded and set as main.
            </p>
          </div>
        )}

        {status === "ready" && (
          <>
            {!rendered && (
              <div className="py-2 text-center text-[12px] text-gray-500">
                Rendering pages…
              </div>
            )}
            <DocxViewer
              bytes={bytes}
              containerRef={containerRef}
              onRendered={() => setRendered(true)}
              onError={(e) => {
                setError(e.message);
                setStatus("error");
              }}
            />
            {error && <p className="mt-2 text-[12px] text-red-600">{error}</p>}
          </>
        )}

        <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#eef2ef] pt-3">
          <span className="mr-auto text-[11.5px] text-[#718576]">
            {exporting ? `Exporting ${exporting}…` : "Export as"}
          </span>
          <button
            type="button"
            className={btn}
            disabled={!canExport || !rendered}
            onClick={() => runExport("pdf")}
          >
            PDF
          </button>
          <button
            type="button"
            className={btn}
            disabled={!canExport}
            onClick={() => runExport("docx")}
          >
            DOCX
          </button>
          <button
            type="button"
            className={btn}
            disabled={!canExport || !rendered}
            onClick={() => runExport("image")}
          >
            Image
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-[12px] font-semibold text-gray-600 hover:bg-gray-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
