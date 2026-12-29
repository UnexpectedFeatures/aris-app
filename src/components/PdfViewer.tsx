import { useEffect, useState } from "react";

type Props = {
  bytes: Uint8Array | null;
  heightClassName?: string;
};

export default function PdfViewer({
  bytes,
  heightClassName = "h-[72vh] min-h-[360px] max-h-[900px]",
}: Props) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!bytes) {
      setPdfUrl(null);
      return;
    }

    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: "application/pdf" }),
    );
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes]);

  const openPdf = () => {
    if (!bytes) return;
    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: "application/pdf" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  };

  const downloadPdf = () => {
    if (!bytes) return;
    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: "application/pdf" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "document-preview.pdf";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className={`${heightClassName} flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-[#e2e8e4] bg-[#e5e9e6]`}
    >
      <div
        role="toolbar"
        aria-label="PDF document controls"
        className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#d4dbd6] bg-[#f7f9f7] px-3 py-2 text-xs"
      >
        <span className="min-w-0 flex-1 font-medium text-[#34443a]">
          PDF document
        </span>
        <button
          type="button"
          disabled={!bytes}
          onClick={openPdf}
          className="rounded px-2 py-1.5 text-[#34443a] hover:bg-[#e8eeea] disabled:opacity-40"
        >
          Open PDF
        </button>
        <button
          type="button"
          disabled={!bytes}
          onClick={downloadPdf}
          className="rounded px-2 py-1.5 text-[#34443a] hover:bg-[#e8eeea] disabled:opacity-40"
        >
          Download PDF
        </button>
      </div>
      {pdfUrl ? (
        <iframe
          key={pdfUrl}
          src={`${pdfUrl}#zoom=page-width`}
          title="PDF document preview"
          className="min-h-0 w-full min-w-0 flex-1 border-0 bg-white"
        />
      ) : (
        <div className="min-h-0 w-full min-w-0 flex-1 bg-white" />
      )}
    </div>
  );
}
