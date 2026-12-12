import { useCallback, useEffect, useRef, type RefObject } from "react";
import { renderAsync } from "docx-preview";

type Props = {
  bytes: Uint8Array | null;
  /** Owned by the parent so it can read the rendered pages for export. */
  containerRef: RefObject<HTMLDivElement | null>;
  onRendered?: () => void;
  onError?: (error: Error) => void;
  heightClassName?: string;
};

export default function DocxViewer({
  bytes,
  containerRef,
  onRendered,
  onError,
  heightClassName = "h-[72vh]",
}: Props) {
  const naturalWidthRef = useRef<number>(0);

  const applyFitScale = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const wrapper = el.querySelector<HTMLElement>(".docx-wrapper");
    if (!wrapper) return;

    wrapper.style.padding = "12px";
    wrapper.style.background = "transparent";

    if (!naturalWidthRef.current) {
      wrapper.style.zoom = "1";
      const page = wrapper.querySelector<HTMLElement>("section.docx");
      const pageWidth = page ? page.offsetWidth + 24 : wrapper.scrollWidth;
      if (pageWidth > 0) naturalWidthRef.current = pageWidth;
    }

    const natural = naturalWidthRef.current;
    const available = el.clientWidth - 16;
    if (natural > 0 && available > 0) {
      const scale = Math.min(1, available / natural);
      wrapper.style.zoom = String(scale);
    }
  }, [containerRef]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !bytes) return;
    let cancelled = false;
    naturalWidthRef.current = 0;
    el.innerHTML = "";

    renderAsync(bytes, el, undefined, {
      className: "docx",
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
    })
      .then(() => {
        if (!cancelled) {
          applyFitScale();
          onRendered?.();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onError?.(err instanceof Error ? err : new Error("Preview failed"));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bytes, containerRef, applyFitScale, onRendered, onError]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => applyFitScale());
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef, applyFitScale]);

  return (
    <div
      ref={containerRef}
      className={`${heightClassName} overflow-y-auto overflow-x-hidden rounded-xl border border-[#e8eeea] bg-[#e5e9e6] p-2`}
    />
  );
}
