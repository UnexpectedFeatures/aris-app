import { FileText, Printer } from "lucide-react";
import { GhostButton, Modal } from "@/components/ui";

export default function ExportFormatModal({
  isOpen,
  onClose,
  onSelect,
  disabled = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (format: "pdf" | "docx") => void;
  disabled?: boolean;
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Choose Export Format"
      actions={
        <div className="flex w-full justify-end">
          <GhostButton onClick={onClose}>Cancel</GhostButton>
        </div>
      }
    >
      <p className="text-[13px] text-[#5a6b5e]">
        Select the file format you want to export for this document.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onClose();
            onSelect("pdf");
          }}
          className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#e2e8e4] bg-[#f8faf9] p-3.5 text-left transition-colors hover:border-[#3a7d4e] hover:bg-[#f4faf6] disabled:opacity-50"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eaf4ee] text-[#2f7043]">
            <Printer className="h-5 w-5" />
          </span>
          <span>
            <span className="block text-[13.5px] font-semibold text-[#111c14]">
              PDF Document
            </span>
            <span className="block text-[11.5px] text-[#8fa394]">
              Print-ready layout (.pdf)
            </span>
          </span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onClose();
            onSelect("docx");
          }}
          className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#e2e8e4] bg-[#f8faf9] p-3.5 text-left transition-colors hover:border-[#3a7d4e] hover:bg-[#f4faf6] disabled:opacity-50"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eaf4ee] text-[#2f7043]">
            <FileText className="h-5 w-5" />
          </span>
          <span>
            <span className="block text-[13.5px] font-semibold text-[#111c14]">
              Word Document
            </span>
            <span className="block text-[11.5px] text-[#8fa394]">
              Editable document (.docx)
            </span>
          </span>
        </button>
      </div>
    </Modal>
  );
}
