import { useRef, useState, type ChangeEvent } from "react";
import { AlertCircle, Check, FileSpreadsheet, FileText, FolderOpen, Info } from "lucide-react";
import { Card, GhostButton, PageTitle, PrimaryButton } from "@/components/ui";

export default function FacultyLoadImport() {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    if (!/\.(xlsx|csv|pdf)$/i.test(selected.name)) {
      setError("Choose an Excel (.xlsx), CSV (.csv), or PDF (.pdf) file.");
      return;
    }
    setFile(selected);
    setError("");
  }

  const extension = file?.name.split(".").pop()?.toUpperCase();
  const FileIcon = extension === "PDF" ? FileText : FileSpreadsheet;

  return (
    <section className="w-full max-w-4xl pb-6">
      <PageTitle title="Import" subtitle="Choose a faculty load document from your device." />
      <Card className="overflow-hidden">
        <header className="mb-5 flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eaf3ed] text-[#367247]">
            <FileSpreadsheet size={21} aria-hidden="true" />
          </span>
          <h2 className="text-lg font-semibold tracking-tight text-[#17291d]">Faculty load</h2>
        </header>

        <input ref={picker} type="file" accept=".xlsx,.csv,.pdf" aria-label="Faculty load document"
          className="hidden" onChange={selectFile} />
        {file ? (
          <div className="rounded-2xl border border-[#c9dece] bg-[#f5f9f6] p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-[#d9e5dc] bg-white text-[#367247]">
                <FileIcon size={24} aria-hidden="true" />
              </span>
              <div className="min-w-0" role="status">
                <p className="flex items-center gap-1 text-xs font-medium text-[#39754a]">
                  <Check size={14} aria-hidden="true" /> File selected
                </p>
                <p className="mt-1 break-all text-base font-semibold text-[#17291d]">{file.name}</p>
                <p className="mt-1 text-xs text-[#54685a]">{extension} &middot; {Math.ceil(file.size / 1024).toLocaleString()} KB</p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-[#dbe7de] pt-4">
              <GhostButton onClick={() => picker.current?.click()}>Replace file</GhostButton>
              <button type="button" className="rounded text-sm text-[#56665b] hover:text-red-700 focus-visible:outline-[#3a7d4e]"
                onClick={() => { setFile(null); setError(""); }}>Remove</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-[#b8d0bf] bg-[#f5f9f6] px-4 py-9 text-center sm:py-12">
            <span className="mb-4 grid size-14 place-items-center rounded-2xl border border-[#dae7dd] bg-white text-[#39754a] shadow-sm">
              <FolderOpen size={27} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <PrimaryButton onClick={() => picker.current?.click()}>Choose file</PrimaryButton>
            <p className="mt-3 text-xs text-[#54685a]">Excel (.xlsx), CSV, or PDF</p>
          </div>
        )}

        {error && <p role="alert" className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle size={16} aria-hidden="true" />{error}
        </p>}
        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#586b5e]">
          <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          Files stay on your device. Importing teaching assignments will be available in a future update.
        </p>
      </Card>
    </section>
  );
}
