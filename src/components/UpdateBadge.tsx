import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useUpdater } from "@/providers/UpdateProvider";

function Icon({
  size = 18,
  className,
  children,
}: {
  size?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

const AlertIcon = (p: { size?: number; className?: string }) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </Icon>
);

const UpdateIcon = (p: { size?: number; className?: string }) => (
  <Icon {...p}>
    <polyline points="8 17 12 21 16 17" />
    <line x1="12" y1="12" x2="12" y2="21" />
    <path d="M20.88 18.09A5 5 0 0018 9h-1.26A8 8 0 103 16.29" />
  </Icon>
);

const CloseIcon = (p: { size?: number; className?: string }) => (
  <Icon {...p}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </Icon>
);

/**
 * Renders nothing unless an update is available (or was just installed
 * and is waiting for restart). Check failures stay silent.
 */
export function UpdateBadge() {
  const {
    available,
    version,
    downloading,
    downloadProgress,
    installedPendingRestart,
    error,
    checkForUpdate,
    installUpdate,
    installOnRestart,
  } = useUpdater();

  const [dismissed, setDismissed] = useState(false);
  const dismissedVersionRef = useRef<string | null>(null);

  useEffect(() => {
    checkForUpdate();
  }, [checkForUpdate]);

  useEffect(() => {
    if (available && version !== dismissedVersionRef.current) {
      setDismissed(false);
    }
  }, [available, version]);

  // Only show when an update exists. `error` is displayed inside the card
  // (install failures), never on its own (e.g. failed/offline update check).
  const shouldShow = available && !dismissed && !installedPendingRestart;

  const handleDismiss = () => {
    dismissedVersionRef.current = version;
    setDismissed(true);
  };

  return (
    <div className="pointer-events-none fixed inset-x-4 top-4 z-[1000] flex justify-end">
      <AnimatePresence>
        {shouldShow && (
          <motion.div
            initial={{ opacity: 0, x: 40, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.96 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="pointer-events-auto w-full max-w-sm rounded-2xl border border-[#e2e8e4] bg-white p-4 shadow-xl"
          >
            <div className="flex items-start gap-2">
              {error ? (
                <AlertIcon className="mt-0.5 shrink-0 text-[#c0392b]" />
              ) : (
                <UpdateIcon className="mt-0.5 shrink-0 text-[#3a7d4e]" />
              )}

              <div className="flex-1 min-w-0">
                {error ? (
                  <>
                    <p className="mb-1 text-sm font-semibold text-[#c0392b]">
                      Update failed
                    </p>
                    <p className="mb-3 break-words text-xs text-[#5a6b5e]">
                      {error}
                    </p>
                    <button
                      type="button"
                      onClick={checkForUpdate}
                      className="w-full rounded-xl bg-[#f0f2f0] py-2 text-xs font-semibold text-[#111c14] transition-colors hover:bg-[#e2e8e4]"
                    >
                      Check for Updates
                    </button>
                  </>
                ) : (
                  <>
                    <p className="mb-1 text-sm font-semibold text-[#111c14]">
                      Update available
                    </p>
                    <p className="mb-3 text-xs leading-relaxed text-[#5a6b5e]">
                      Version {version} is ready to install. Dismiss this and
                      you can still install it from Settings → Download Manager.
                    </p>

                    {downloading ? (
                      <div className="space-y-1">
                        <div
                          className="h-1.5 w-full overflow-hidden rounded-full bg-[#e2e8e4]"
                          role="progressbar"
                          aria-label="Update download progress"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={downloadProgress}
                        >
                          <div
                            className="h-full bg-[#3a7d4e] transition-all"
                            style={{
                              width: `${Math.min(100, Math.max(0, downloadProgress))}%`,
                            }}
                          />
                        </div>
                        <p className="text-center text-xs text-[#5a6b5e]">
                          {downloadProgress}%
                        </p>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={installUpdate}
                          className="flex-1 rounded-xl bg-[#2f7043] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#276039]"
                        >
                          Install Now
                        </button>
                        <button
                          type="button"
                          onClick={installOnRestart}
                          className="flex-1 rounded-xl bg-[#f0f2f0] py-2 text-xs font-semibold text-[#111c14] transition-colors hover:bg-[#e2e8e4]"
                        >
                          On Next Restart
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                disabled={downloading}
                aria-label="Dismiss update notice"
                className="-mr-1 -mt-1 rounded-lg p-1 text-[#8fa394] transition-colors hover:bg-[#f0f2f0] hover:text-[#111c14] disabled:cursor-not-allowed disabled:opacity-50"
                title="Dismiss"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {installedPendingRestart && !downloading && (
        <motion.div
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          className="pointer-events-auto mt-2 w-full max-w-sm rounded-2xl border border-[#d7ebdd] bg-white p-3 shadow-xl"
        >
          <p className="text-xs text-[#5a6b5e]">
            Update v{version} will install on next restart.
          </p>
        </motion.div>
      )}
    </div>
  );
}
