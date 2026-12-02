import { useEffect, type RefObject } from "react";
import { renderAsync } from "docx-preview";

type Props = {
  bytes: Uint8Array | null;
  /** Owned by the parent so it can read the rendered pages for export. */
  containerRef: RefObject<HTMLDivElement | null>;
  onRendered?: () => void;
  onError?: (error: Error) => void;
};

export default function DocxViewer({
  bytes,
  containerRef,
  onRendered,
  onError,
}: Props) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !bytes) return;
    let cancelled = false;
    el.innerHTML = "";

    renderAsync(bytes, el, undefined, {
      className: "docx",
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
    })
      .then(() => {
        if (!cancelled) onRendered?.();
      })
      .catch((err) => {
        if (!cancelled) {
          onError?.(err instanceof Error ? err : new Error("Preview failed"));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bytes]);

  return (
    <div
      ref={containerRef}
      className="max-h-[68vh] overflow-auto rounded-xl border border-[#e8eeea] bg-[#e5e9e6] p-3"
    />
  );
}
