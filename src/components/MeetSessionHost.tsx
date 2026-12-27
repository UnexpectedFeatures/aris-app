import { useEffect } from "react";
import { Check, Fingerprint } from "lucide-react";
import { GhostButton, Modal, PrimaryButton } from "@/components/ui";
import {
  cancelVerify,
  dismissNotice,
  initMeetListeners,
  runScan,
  useMeetSession,
} from "@/stores/meetSessionStore";
import { loadAppPreferences } from "@/services/appPreferences";

/**
 * Mount ONCE in the app layout (outside any routed page) so the Meet
 * listeners, fingerprint modal and toast survive page navigation.
 */
export default function MeetSessionHost() {
  const { verify, notice } = useMeetSession();

  useEffect(() => {
    initMeetListeners();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismissNotice, 3500);
    return () => clearTimeout(timer);
  }, [notice?.id]);

  useEffect(() => {
    if (!verify.open || verify.phase !== "failed" || !verify.retryable) return;
    if (!loadAppPreferences().autoRetryBiometricScan) return;
    const timer = setTimeout(() => void runScan(), 1200);
    return () => clearTimeout(timer);
  }, [verify.open, verify.phase, verify.retryable]);

  return (
    <>
      {notice && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-2xl bg-[#0d1a10] px-4 py-3 text-[13px] font-medium text-white shadow-xl animate-fade-in border border-[#2b4c33]">
          <Check className="h-4 w-4 text-[#4cd964]" />
          <span>{notice.text}</span>
        </div>
      )}

      <Modal
        isOpen={verify.open}
        onClose={cancelVerify}
        title={
          verify.purpose === "in" ? "Verify to Launch Meet" : "Verify Time Out"
        }
        actions={
          <div className="flex items-center justify-end gap-2 w-full">
            <GhostButton className="meet-cancel-button" onClick={cancelVerify}>
              {verify.purpose === "in" ? "Cancel" : "Skip for now"}
            </GhostButton>
            {verify.phase === "failed" && !verify.retryable && (
              <PrimaryButton onClick={() => void runScan()}>
                <Fingerprint className="h-4 w-4" />
                Try again
              </PrimaryButton>
            )}
          </div>
        }
      >
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <div
            className={`flex h-16 w-16 items-center justify-center rounded-full ${
              verify.phase === "failed" ? "bg-red-50" : "bg-[#f0f7f2]"
            }`}
          >
            <Fingerprint
              className={`h-8 w-8 ${
                verify.phase === "failed"
                  ? "text-red-600"
                  : verify.phase === "scanning"
                    ? "animate-pulse text-[#3a7d4e]"
                    : "text-[#3a7d4e]"
              }`}
            />
          </div>
          {verify.phase === "failed" ? (
            <>
              <p className="text-[13px] text-red-700">{verify.error}</p>
              {verify.retryable && (
                <p className="text-[12px] text-[#8fa394]" aria-live="polite">
                  Retrying automatically. Place your finger when prompted.
                </p>
              )}
            </>
          ) : (
            <p
              className="text-[13px] font-semibold text-[#111c14]"
              aria-live="polite"
            >
              Place your finger on the authenticator…
            </p>
          )}
          <p className="text-[12px] text-[#8fa394]">
            {verify.purpose === "in"
              ? "Verification is required before the meeting can start."
              : "The meeting has ended. Verify to record your time out."}
          </p>
        </div>
      </Modal>
    </>
  );
}
