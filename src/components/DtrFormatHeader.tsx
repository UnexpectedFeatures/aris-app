import { useEffect, useRef, useState } from "react";
import DocxViewer from "./DocxViewer";
import {
  deleteDtrFormat,
  displayFormatName,
  fetchDtrFormat,
  listDtrFormats,
  setMainDtrFormat,
  uploadDtrFormat,
  type DtrFormatFile,
} from "@/services/dtrFormatService";

const formatSize = (size: number | null) =>
  size == null
    ? ""
    : size > 1024 * 1024
      ? `${(size / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(size / 1024))} KB`;

/** Small collapsible header (collapsed by default) for managing the DTR format .docx. */
export default function DtrFormatHeader() {
  const [open, setOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [files, setFiles] = useState<DtrFormatFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewName, setViewName] = useState<string | null>(null);
  const [viewBytes, setViewBytes] = useState<Uint8Array | null>(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DtrFormatFile | null>(
    null,
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);

  const refresh = async () => {
    try {
      setFiles(await listDtrFormats());
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load DTR formats",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPendingDelete(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingDelete]);

  const main = files.find((f) => f.is_main);

  const run = async (key: string, task: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await task();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  };

  const handleUpload = (file?: File) => {
    if (!file) return;
    void run("upload", () => uploadDtrFormat(file));
    if (inputRef.current) inputRef.current.value = "";
  };

  const closeView = () => {
    setViewName(null);
    setViewBytes(null);
    setIsPreviewOpen(false);
  };

  const handleDelete = (file: DtrFormatFile) => {
    setPendingDelete(file);
  };

  const confirmDelete = () => {
    const file = pendingDelete;
    if (!file) return;
    setPendingDelete(null);
    if (viewName === file.name) closeView();
    void run(`delete:${file.name}`, () => deleteDtrFormat(file.name));
  };

  const handleView = async (file: DtrFormatFile) => {
    setViewName(file.name);
    setViewBytes(null);
    setViewLoading(true);
    setError(null);
    try {
      setViewBytes((await fetchDtrFormat(file.name)).bytes);
      setIsPreviewOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load file");
      setViewName(null);
    } finally {
      setViewLoading(false);
    }
  };

  const small =
    "px-2.5 py-1 rounded-lg text-[11.5px] font-bold border transition-colors disabled:opacity-50";

  return (
    <div className="mb-5 rounded-3xl bg-white shadow-[0_1px_2px_rgba(16,32,20,0.05)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={open}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-[#eaf4ee] text-[#3a7d4e]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
          </span>
          <span className="text-[13px] font-bold text-[#111c14]">
            DTR Format Template
          </span>
          <span className="truncate text-[11.5px] text-[#718576]">
            {loading
              ? "Loading…"
              : main
                ? displayFormatName(main.name)
                : "No main format set"}
          </span>
        </div>
        <span
          aria-hidden="true"
          className={`h-2 w-2 flex-shrink-0 border-b-2 border-r-2 border-[#111c14] transition-transform ${
            open ? "-rotate-[135deg]" : "rotate-45"
          }`}
        />
      </button>

      {open && (
        <div className="border-t border-[#eef2ef] px-4 pb-4 pt-3">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11.5px] text-[#718576]">
              Only .docx is supported. Uploading sets the new file as the main
              format.
            </p>
            <div>
              <input
                ref={inputRef}
                type="file"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => handleUpload(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => inputRef.current?.click()}
                className={`${small} border-[#3a7d4e] bg-[#3a7d4e] text-white hover:bg-[#2f7043]`}
              >
                {busy === "upload" ? "Uploading…" : "Upload .docx"}
              </button>
            </div>
          </div>

          {error && (
            <p className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
              {error}
            </p>
          )}

          {files.length === 0 && !loading ? (
            <p className="rounded-xl bg-[#fafbfa] py-4 text-center text-[12px] text-gray-500">
              No DTR format uploaded yet.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {files.map((f) => (
                <li
                  key={f.id ?? f.name}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#e2e8e4] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[12.5px] font-semibold text-[#111c14]">
                      {displayFormatName(f.name)}
                    </span>
                    {f.is_main && (
                      <span className="rounded-full bg-[#3a7d4e] px-2 py-0.5 text-[10px] font-bold text-white">
                        Main
                      </span>
                    )}
                    <span className="text-[11px] text-[#8fa394]">
                      {formatSize(f.size)}
                    </span>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleView(f)}
                      disabled={isPreviewOpen || viewLoading}
                      className={`${small} border-[#e2e8e4] text-[#3d4a41] hover:bg-[#f7f9f8]`}
                    >
                      View
                    </button>
                    {!f.is_main && (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          run(`main:${f.name}`, () => setMainDtrFormat(f.name))
                        }
                        className={`${small} border-[#3a7d4e] text-[#3a7d4e] hover:bg-[#eaf4ee]`}
                      >
                        Set main
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleDelete(f)}
                      className={`${small} border-red-200 text-red-500 hover:bg-red-50`}
                    >
                      {busy === `delete:${f.name}` ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {viewName && (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[12px] font-bold text-[#111c14]">
                  Preview · {displayFormatName(viewName)}
                </span>
                <button
                  type="button"
                  onClick={closeView}
                  className="text-[12px] font-semibold text-gray-500 hover:text-gray-800"
                >
                  Close preview
                </button>
              </div>
              {viewLoading && (
                <p className="py-6 text-center text-[12px] text-gray-500">
                  Fetching file…
                </p>
              )}
              <DocxViewer
                bytes={viewBytes}
                containerRef={viewerRef}
                onError={(e) => setError(e.message)}
              />
            </div>
          )}
        </div>
      )}

      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          onClick={() => setPendingDelete(null)}
          role="presentation"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="dtr-delete-title"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="dtr-delete-title"
              className="text-[14px] font-bold text-[#111c14]"
            >
              Delete DTR format?
            </h3>
            <p className="mt-1.5 text-[12.5px] text-[#718576]">
              "{displayFormatName(pendingDelete.name)}" will be permanently
              deleted.
              {pendingDelete.is_main && " This is the current main format."}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingDelete(null)}
                className={`${small} border-[#e2e8e4] text-[#3d4a41] hover:bg-[#f7f9f8]`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className={`${small} border-red-500 bg-red-500 text-white hover:bg-red-600`}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
