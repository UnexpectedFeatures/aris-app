import { useRef, useState } from "react"
import { LifeBuoy, Loader2, ShieldCheck } from "lucide-react"
import { cancel, onUrl, start } from "@fabianlars/tauri-plugin-oauth"
import { openUrl } from "@tauri-apps/plugin-opener"
import { invoke } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import arisLogo from "@/assets/brand/image.png"
import { GhostButton, Modal, PrimaryButton } from "@/components/ui"

const BRAND = "#3a7d4e"
const BRAND_LIGHT = "#4a9d62"
const SUPPORT_EMAIL = "admin@ucc.edu.ph"
const supportMailto = (subject: string, body: string) =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

/* Design tokens used only by this screen (all taken from the existing ARIS palette). */
const PANEL_BG = "#0d1a10" // same as --color-sidebar
const INK = "#111c14"
const MUTED = "#8fa394"
const SOFT = "#5a6b5e"

const oauthCallbackPage = `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ARIS sign-in complete</title>
    <style>
      :root { color-scheme: light; font-family: Inter, Segoe UI, sans-serif; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f0f4f8; color: #111c14; }
      main { width: min( calc(100% - 40px), 420px ); box-sizing: border-box; padding: 36px 32px; text-align: center; background: white; border-radius: 20px; box-shadow: 0 16px 40px rgba(16, 32, 20, .12); }
      .mark { width: 56px; height: 56px; margin: 0 auto 20px; display: grid; place-items: center; border-radius: 16px; background: #eaf4ee; color: #3a7d4e; font-size: 28px; font-weight: 800; }
      h1 { margin: 0; color: #064b3b; font-size: 22px; }
      p { margin: 10px 0 0; color: #68798a; font-size: 14px; line-height: 1.5; }
      .hint { margin-top: 22px; color: #8fa394; font-size: 12px; }
    </style>
  </head>
  <body>
    <main>
      <div class="mark" aria-hidden="true">&#10003;</div>
      <h1>Sign-in complete</h1>
      <p>You are signed in to ARIS. You can return to the desktop app now.</p>
      <p class="hint">This tab will close automatically.</p>
    </main>
    <script>
      window.setTimeout(function () {
        window.close();
        document.querySelector(".hint").textContent = "You can close this tab and return to ARIS.";
      }, 900);
    </script>
  </body>
</html>
`

/** google colors */
function GoogleMark({ className = "h-[18px] w-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

export default function Login({
  onGoogleSignIn,
}: {
  onGoogleSignIn: (idToken: string) => Promise<void>;
  audience?: string;
}) {
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [isContactOpen, setIsContactOpen] = useState(false)
  const submittingRef = useRef(false)
  const signInAttemptRef = useRef(0)

  const contactSupport = () => {
    const body = `Hello IT Administration,\n\nI need help with my ARIS Professor account.`
    window.location.href = supportMailto("ARIS support request", body)
    setIsContactOpen(false)
  }

  /* sign-in logic */
  const signInWithGoogle = async () => {
    if (submittingRef.current) return
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
    if (!clientId) {
      setError("Google sign-in is not configured.")
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    const state = crypto.randomUUID()
    const attempt = ++signInAttemptRef.current
    let port: number | undefined
    let unlisten: (() => void) | undefined
    let unlistenFocus: (() => void) | undefined
    let callbackTimeout: number | undefined
    let focusTimeout: number | undefined
    let settled = false
    let callbackReceived = false
    let resolveCallback: (() => void) | undefined
    const callback = new Promise<void>((resolve) => {
      resolveCallback = resolve
    })
    const finish = (failure?: string) => {
      if (settled || signInAttemptRef.current !== attempt) return
      settled = true
      if (failure) setError(failure)
      submittingRef.current = false
      setSubmitting(false)
      signInAttemptRef.current++
      resolveCallback?.()
    }

    try {
      port = await start({
        ports: [8765, 8766, 8767],
        response: oauthCallbackPage,
      })
      let appLostFocus = false
      unlistenFocus = await getCurrentWindow().onFocusChanged(({ payload: focused }) => {
        if (!focused) {
          appLostFocus = true
          return
        }
        if (!appLostFocus || callbackReceived || settled) return
        if (focusTimeout !== undefined) window.clearTimeout(focusTimeout)
        focusTimeout = window.setTimeout(() => {
          if (!callbackReceived) finish()
        }, 800)
      })
      callbackTimeout = window.setTimeout(() => {
        finish("Sign-in timed out. Try again.")
      }, 60_000)

      unlisten = await onUrl(async (redirectUrl) => {
        if (settled || signInAttemptRef.current !== attempt) return
        callbackReceived = true
        if (focusTimeout !== undefined) window.clearTimeout(focusTimeout)
        try {
          const callbackUrl = new URL(redirectUrl)
          const params = new URLSearchParams(callbackUrl.hash.slice(1) || callbackUrl.search.slice(1))
          if (params.get("state") !== state) {
            throw new Error("Google sign-in returned an invalid state.")
          }
          const idToken = params.get("id_token")
          if (!idToken) {
            throw new Error("Google sign-in did not return an identity token.")
          }
          const accessToken = params.get("access_token")
          if (accessToken) {
            sessionStorage.setItem("aris-google-access-token", accessToken)
            localStorage.setItem("aris-google-access-token", accessToken)
          }
          await onGoogleSignIn(idToken)
          finish()
        } catch (reason) {
          finish(reason instanceof Error ? reason.message : "Unable to sign in with Google.")
        }
      })
      const redirectUri = `http://127.0.0.1:${port}`
      const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth")
      authUrl.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "token id_token",
        scope: "openid email profile https://www.googleapis.com/auth/meetings.space.created",
        nonce: crypto.randomUUID(),
        state,
        prompt: "select_account",
        include_granted_scopes: "true",
      }).toString()
      const isMac = /mac/i.test(navigator.platform || navigator.userAgent)
      if (isMac) {
        await openUrl(authUrl.toString())
      } else {
        try {
          await invoke("open_oauth_window", { url: authUrl.toString() });
        } catch {
          await openUrl(authUrl.toString());
        }
      }
      await callback
    } catch (reason) {
      finish(reason instanceof Error ? `Unable to complete Google sign-in: ${reason.message}` : `Unable to complete Google sign-in: ${String(reason)}`)
    } finally {
      finish()
      if (callbackTimeout !== undefined) window.clearTimeout(callbackTimeout)
      if (focusTimeout !== undefined) window.clearTimeout(focusTimeout)
      unlisten?.()
      unlistenFocus?.()
      if (port) await cancel(port).catch(() => undefined)
      try {
        await invoke("close_oauth_window");
      } catch {
        // ignore
      }
    }
  }

  /* ui */
  return (
    <div
      className="relative h-svh w-full overflow-y-auto"
      style={{ fontFamily: "'DM Sans', 'Inter', system-ui, sans-serif", backgroundColor: PANEL_BG }}
    >
      <style>{`
        @keyframes aris-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes aris-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes aris-sway-a { from { transform: translateX(-34px); } to { transform: translateX(34px); } }
        @keyframes aris-sway-b { from { transform: translateX(28px); } to { transform: translateX(-28px); } }
        .aris-rise { animation: aris-rise .55s cubic-bezier(.2,.7,.2,1) both; }
        .aris-fade { animation: aris-fade .7s ease-out .2s both; }
        .aris-hill-a { animation: aris-sway-a 22s ease-in-out infinite alternate; }
        .aris-hill-b { animation: aris-sway-b 28s ease-in-out infinite alternate; }
        @media (prefers-reduced-motion: reduce) {
          .aris-rise, .aris-fade, .aris-hill-a, .aris-hill-b { animation: none; }
        }
      `}</style>

      {/* Theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(circle at 50% -10%, rgba(58,125,78,0.38), transparent 52%)",
            "radial-gradient(circle at 92% 40%, rgba(58,125,78,0.12), transparent 40%)",
            "radial-gradient(circle at 6% 55%, rgba(58,125,78,0.10), transparent 38%)",
          ].join(", "),
        }}
      >
        <svg
          viewBox="0 0 1440 400"
          preserveAspectRatio="none"
          className="absolute bottom-0 h-[36vh] w-full"
        >
          <path className="aris-hill-a" d="M-80 220 L0 220 C240 140 420 120 640 170 C860 220 1080 130 1440 90 L1520 90 L1520 400 L-80 400 Z" fill="#12281a" />
          <path className="aris-hill-b" d="M-80 280 L0 280 C200 230 460 210 700 250 C980 295 1200 220 1440 200 L1520 200 L1520 400 L-80 400 Z" fill="#173222" />
          <path className="aris-hill-a" d="M-80 340 L0 340 C260 300 520 290 760 320 C1040 352 1240 310 1440 300 L1520 300 L1520 400 L-80 400 Z" fill="#1d3f2a" />
        </svg>
      </div>

      <div className="relative z-10 flex min-h-svh flex-col">
        {/* Top bar */}
        <header className="flex h-[72px] flex-shrink-0 items-center justify-between px-6 sm:px-10">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
            >
              <img src={arisLogo} alt="" className="h-6 w-6 object-contain" />
            </div>
            <span className="text-[16px] font-semibold tracking-wide text-white">ARIS</span>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setIsContactOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 cursor-pointer"
              style={{ color: "#bcd5c4" }}
            >
              <LifeBuoy className="h-4 w-4" />
              Contact support
            </button>
          </div>
        </header>

        {/* Center card */}
        <main className="flex flex-1 flex-col items-center justify-center px-6 pb-6 pt-4">
          <div
            className="aris-rise w-full max-w-[400px] rounded-3xl bg-white p-8 text-center sm:p-9"
            style={{ boxShadow: "0 1px 2px rgba(16,32,20,0.06), 0 28px 80px rgba(0,0,0,0.45)" }}
          >
            <div
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl"
              style={{ background: "#eaf4ee" }}
            >
              <img src={arisLogo} alt="ARIS" className="h-10 w-10 object-contain" />
            </div>

            <h1 className="mt-5 text-[26px] font-bold leading-tight tracking-tight" style={{ color: INK }}>
              Welcome back
            </h1>
            <p className="mt-1.5 text-[14px]" style={{ color: MUTED }}>
              Sign in to your Professor account.
            </p>

            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={submitting}
              aria-busy={submitting}
              className="mt-7 flex h-12 w-full items-center justify-center gap-3 rounded-xl text-[14px] font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3a7d4e]/25 disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
              style={{ background: BRAND, boxShadow: "0 8px 20px rgba(58,125,78,0.28), 0 1px 2px rgba(16,32,20,0.10)" }}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white">
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" style={{ color: BRAND }} />
                ) : (
                  <GoogleMark />
                )}
              </span>
              {submitting ? "Signing in…" : "Continue with Google"}
            </button>

            <div aria-live="polite">
              {submitting && !error && (
                <p className="mt-3 text-[12.5px]" style={{ color: SOFT }}>
                  Continue in the Google window that just opened.
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="mt-4 rounded-2xl border px-3.5 py-2.5 text-left text-[13px]"
                  style={{ background: "#fbecec", borderColor: "#f2caca", color: "#c0392b" }}
                >
                  {error}
                </p>
              )}
            </div>

            <div
              className="mt-4 flex items-center justify-center gap-2 text-[12.5px]"
              style={{ color: SOFT }}
            >
              <ShieldCheck className="h-4 w-4 flex-shrink-0" style={{ color: BRAND }} />
              <span>Use your registered institutional Google account.</span>
            </div>

            <div className="my-6 h-px w-full" style={{ background: "#eef1ef" }} />

            <p className="text-[13px]" style={{ color: MUTED }}>
              Need access?{" "}
              <button
                type="button"
                onClick={() => setIsContactOpen(true)}
                className="font-semibold transition-opacity hover:opacity-70 focus-visible:outline-none focus-visible:underline cursor-pointer"
                style={{ color: BRAND }}
              >
                Contact IT administration
              </button>
            </p>
          </div>

          {/* info background */}
          <div className="aris-fade mt-8 text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.2em]" style={{ color: BRAND_LIGHT }}>
              Accomplishment Report Information System
            </p>
            <div
              className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px]"
              style={{ color: "#8fb09a" }}
            >
              <span>Streamlined reporting</span>
              <span className="h-1 w-1 rounded-full" style={{ background: "#3a5a45" }} />
              <span>Transparent approvals</span>
              <span className="h-1 w-1 rounded-full" style={{ background: "#3a5a45" }} />
              <span>Stronger performance</span>
            </div>
          </div>
        </main>

        <footer className="flex-shrink-0 pb-5 text-center text-[12px]" style={{ color: "#a9c4b2" }}>
          © {new Date().getFullYear()} ARIS
        </footer>
      </div>

      <Modal
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
        title="Contact IT administration"
        align="left"
        icon={
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eaf4ee] text-[#2f7043]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m3 7 9 6 9-6" />
            </svg>
          </div>
        }
        actions={
          <>
            <GhostButton onClick={() => setIsContactOpen(false)}>Close</GhostButton>
            <PrimaryButton onClick={contactSupport}>Email IT</PrimaryButton>
          </>
        }
      >
        <div className="space-y-3">
          <p>
            For account access or technical support, contact IT administration.
          </p>
          <a
            href={supportMailto("ARIS support request", "Hello IT Administration,\n\nI need help with my ARIS professor account.")}
            className="font-semibold underline underline-offset-2"
            style={{ color: BRAND }}
          >
            {SUPPORT_EMAIL}
          </a>
        </div>
      </Modal>
    </div>
  )
}