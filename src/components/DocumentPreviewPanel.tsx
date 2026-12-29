import { useEffect, useMemo, useState } from "react";
import PdfViewer from "@/components/PdfViewer";
import { GhostButton, type RecordPayload } from "@/components/ui";
import {
  buildArDocx,
  exportDocx,
  resolveFieldValues,
  safeFileName,
  scanTemplateFields,
  type ArExportData,
} from "@/services/arExportServices";
import { base64ToBytes, fetchMainArFormat } from "@/services/arFormatService";
import { convertDocxPreview } from "@/services/documentPreviewService";

type ExportFileShape = {
  name?: string;
  mimetype?: string;
  content?: string;
};

export type RecordWithExportFile = RecordPayload & {
  exportFile?: ExportFileShape;
};

function toArExportData(record: RecordPayload): ArExportData {
  return {
    period: record.period || "",
    facultyName: record.facultyName || "",
    facultyNumber: record.facultyNumber || "",
    college: record.college || "",
    notes: record.notes,
    courses: (record.tables ?? []).map((tbl) => ({
      code: tbl.title.split("—")[0]?.trim() || tbl.title,
      title: tbl.title,
      units: "",
      datesHeld: tbl.datesHeld || tbl.meta || "",
      topics: tbl.topics || record.topics || "",
      tasks: tbl.tasks || record.tasks || "",
      rows: (tbl.rows ?? []).map((r) => ({
        code: String(r[0] ?? ""),
        section: String(r[1] ?? ""),
        units: r[2] ?? "",
        days: String(r[3] ?? ""),
        time: String(r[4] ?? ""),
        campus: String(r[5] ?? ""),
      })),
    })),
  };
}

export default function DocumentPreviewPanel({
  record,
  type,
  heightClassName = "h-[74vh]",
}: {
  record: RecordWithExportFile;
  type: "AR" | "DTR";
  heightClassName?: string;
}) {
  const [generatedBytes, setGeneratedBytes] = useState<Uint8Array | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [converting, setConverting] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const attachedContent = record.exportFile?.content;
  const baseName =
    safeFileName(
      record.exportFile?.name?.replace(/\.docx$/i, "") ||
        `${type}_${record.facultyName}_${record.period}`,
    ) || type;
  const fileName = `${baseName}.docx`;

  const { attachedBytes, decodeError } = useMemo(() => {
    if (!attachedContent) return { attachedBytes: null, decodeError: null };
    try {
      return { attachedBytes: base64ToBytes(attachedContent), decodeError: null };
    } catch {
      return {
        attachedBytes: null,
        decodeError: "Unable to decode the attached .docx preview.",
      };
    }
  }, [attachedContent]);

  useEffect(() => {
    if (attachedContent || type === "DTR") {
      setGeneratedBytes(null);
      setGenError(null);
      setGenerating(false);
      return;
    }

    let cancelled = false;
    setGenerating(true);
    setGenError(null);
    setGeneratedBytes(null);

    fetchMainArFormat()
      .then((tpl) => {
        if (cancelled) return;
        const data = toArExportData(record);
        const fields = scanTemplateFields(tpl.bytes);
        const values = resolveFieldValues(fields, {}, data);
        const built = buildArDocx(tpl.bytes, data, values);
        if (!cancelled) setGeneratedBytes(built);
      })
      .catch((err) => {
        if (!cancelled) {
          setGenError(
            err instanceof Error
              ? err.message
              : "Unable to generate .docx preview from the main AR template.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attachedContent, record, type]);

  const activeBytes = attachedBytes ?? generatedBytes;

  useEffect(() => {
    if (!activeBytes) {
      setPreviewBytes(null);
      setPreviewError(null);
      setConverting(false);
      return;
    }

    let cancelled = false;
    setConverting(true);
    setPreviewBytes(null);
    setPreviewError(null);

    convertDocxPreview(type === "AR" ? "ar" : "dtr", activeBytes)
      .then((pdf) => {
        if (!cancelled) setPreviewBytes(pdf);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreviewError(
            err instanceof Error
              ? err.message
              : "Unable to convert the document preview.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setConverting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeBytes, type]);

  const errorMessage = decodeError || genError || previewError;

  const handleDownload = async () => {
    if (!activeBytes) return;
    setDownloading(true);
    try {
      await exportDocx(activeBytes, baseName);
    } finally {
      setDownloading(false);
    }
  };

  if (type === "DTR" && !attachedContent) {
    return <p className="text-[13px] text-[#5a6b5e]">This DTR submission has no saved Word document.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className="text-[12px] font-medium truncate"
          style={{ color: "#5a6b5e" }}
        >
          {fileName}
          {!attachedContent && generatedBytes
            ? " · Generated from main AR template"
            : ""}
        </span>
        {activeBytes && (
          <GhostButton
            onClick={() => void handleDownload()}
            disabled={downloading}
          >
            {downloading ? "Saving..." : "Download .docx"}
          </GhostButton>
        )}
      </div>

      {generating ? (
        <div
          className="rounded-xl border border-[#e2e8e4] bg-[#fafbfa] py-14 text-center text-[13px]"
          style={{ color: "#5a6b5e" }}
        >
          Generating document preview...
        </div>
      ) : converting ? (
        <div
          className="rounded-xl border border-[#e2e8e4] bg-[#fafbfa] py-14 text-center text-[13px]"
          style={{ color: "#5a6b5e" }}
        >
          Converting document preview...
        </div>
      ) : errorMessage ? (
        <div
          className="rounded-xl border px-3.5 py-2.5 text-[12.5px]"
          style={{
            background: "#fef2f2",
            borderColor: "#fecaca",
            color: "#991b1b",
          }}
        >
          {errorMessage}
        </div>
      ) : (
        <PdfViewer bytes={previewBytes} heightClassName={heightClassName} />
      )}
    </div>
  );
}
