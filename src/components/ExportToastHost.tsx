import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { EXPORT_COMPLETE_EVENT } from "@/services/arExportServices";

type ExportToastState = {
  id: number;
  filename: string;
  savedPath?: string;
};

export default function ExportToastHost() {
  const [toast, setToast] = useState<ExportToastState | null>(null);

  useEffect(() => {
    const onExportComplete = (event: Event) => {
      const detail = (
        event as CustomEvent<{ filename?: string; savedPath?: string }>
      ).detail;
      if (!detail?.filename) return;
      setToast({
        id: Date.now(),
        filename: detail.filename,
        savedPath: detail.savedPath,
      });
    };

    window.addEventListener(EXPORT_COMPLETE_EVENT, onExportComplete);
    return () => {
      window.removeEventListener(EXPORT_COMPLETE_EVENT, onExportComplete);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-[1100] flex max-w-sm items-center gap-2.5 rounded-2xl border border-[#2b4c33] bg-[#0d1a10] px-4 py-3 text-[13px] text-white shadow-xl"
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#3a7d4e]/25 text-[#4cd964]">
        <Check className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-tight">Export complete</p>
        <p
          className="mt-0.5 truncate text-[11.5px] text-[#b7cabd]"
          title={toast.savedPath || toast.filename}
        >
          Saved {toast.filename}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Dismiss export notification"
        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#8fa394] transition-colors hover:bg-white/10 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
