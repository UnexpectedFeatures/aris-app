import { useState, useEffect } from "react";
import { RouterProvider } from "react-router";
import Login from "@/components/Login";
import { AuthContext } from "@/app/authContext";
import { desktopRouter } from "@/desktop/routes";
import type { UserAccount } from "@/data/demoAccounts";
import { signInWithGoogle } from "@/services/authService";
import { apiClient, clearDesktopSessionStorage } from "@/services/apiClient";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { UpdateBadge } from "@/components/UpdateBadge";
import CustomTitleBar from "@/components/CustomTitleBar";
import ExportToastHost from "@/components/ExportToastHost";
import MeetSessionHost from "@/components/MeetSessionHost";
import AuthenticatorConnectionHost from "@/components/AuthenticatorConnectionHost";
import NotificationWatcherHost from "@/components/NotificationWatcherHost";
import {
  applyPreferenceDomEffects,
  loadAppPreferences,
  useAppPreferences,
} from "@/services/appPreferences";

type MainOTAFile = {
  name: string;
  content: string;
};

type OTAStatus = "idle" | "checking" | "installed" | "failed";

function getOTAErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object") {
    const value = error as {
      message?: unknown;
      error?: unknown;
      response?: { data?: { message?: unknown; error?: unknown } };
    };
    const responseData = value.response?.data;
    const message =
      responseData?.message ??
      responseData?.error ??
      value.message ??
      value.error;
    if (typeof message === "string" && message.trim()) return message;
    try {
      return JSON.stringify(error);
    } catch {
      return "Unknown provisioning error";
    }
  }
  return "Unknown provisioning error";
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(
      () =>
        reject(
          new Error(
            `${label} timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
          ),
        ),
      timeoutMs,
    );
    promise.then(
      (value) => {
        window.clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

async function installFirstLaunchOTA(setStatus: (status: OTAStatus) => void) {
  if (localStorage.getItem("aris-ota-provisioned") === "true") {
    setStatus("installed");
    return;
  }

  setStatus("checking");
  localStorage.setItem("aris-ota-status", "checking");
  try {
    const response = await apiClient.get<MainOTAFile>("/system/ota/main", {
      timeout: 30_000,
    });
    const payload =
      (response.data as MainOTAFile & { data?: MainOTAFile }).data ??
      response.data;
    if (!payload?.content) {
      throw new Error("The main OTA response did not contain a script.");
    }
    await withTimeout(
      invoke("run_ota_script", { scriptBase64: payload.content }),
      5 * 60_000,
      "OTA installer",
    );
    localStorage.setItem("aris-ota-provisioned", "true");
    localStorage.setItem("aris-ota-status", "installed");
    localStorage.removeItem("aris-ota-error");
    setStatus("installed");
  } catch (error) {
    console.error("[ARIS OTA] First-launch provisioning failed:", error);
    const message = getOTAErrorMessage(error);
    localStorage.setItem("aris-ota-status", "failed");
    localStorage.setItem("aris-ota-error", message);
    setStatus("failed");
  }
}

function isTokenExpired(token: string | null): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")),
    ) as { exp?: number };
    if (typeof payload.exp === "number") {
      return payload.exp * 1000 <= Date.now();
    }
    return false;
  } catch {
    return false;
  }
}

function getStoredUser(): UserAccount | null {
  try {
    const token =
      localStorage.getItem("aris-desktop-token") ??
      sessionStorage.getItem("aris-desktop-token");
    if (isTokenExpired(token)) {
      clearDesktopSessionStorage();
      return null;
    }
    const rawUser =
      localStorage.getItem("aris-desktop-user") ??
      sessionStorage.getItem("aris-desktop-user");
    const user = JSON.parse(rawUser ?? "null") as UserAccount | null;
    return user?.id &&
      user?.email &&
      user?.name &&
      (user.role === "administrator" ||
        user.role === "professor" ||
        user.role === "staff")
      ? user
      : null;
  } catch {
    clearDesktopSessionStorage();
    return null;
  }
}

export default function DesktopApp() {
  const [user, setUser] = useState<UserAccount | null>(getStoredUser);
  const [otaStatus, setOtaStatus] = useState<OTAStatus>(() =>
    localStorage.getItem("aris-ota-provisioned") === "true"
      ? "installed"
      : "idle",
  );

  useEffect(() => {
    const onUserUpdated = () => {
      setUser(getStoredUser());
    };
    window.addEventListener("aris-user-updated", onUserUpdated);
    return () => window.removeEventListener("aris-user-updated", onUserUpdated);
  }, []);

  const { preferences: appPrefs } = useAppPreferences();
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const initialPrefs = loadAppPreferences();
    applyPreferenceDomEffects(initialPrefs);
    if (isTauri()) {
      document.documentElement.dataset.arisTitlebar = "true";
      void invoke("set_minimize_to_tray", {
        enabled: initialPrefs.minimizeToTray,
      }).catch(() => {});
      if (initialPrefs.startMinimizedToTray) {
        void invoke("hide_main_window").catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (user) void installFirstLaunchOTA(setOtaStatus);
  }, [user]);

  const signIn = async (idToken: string) => {
    const session = await signInWithGoogle(idToken);
    const serializedUser = JSON.stringify(session.user);
    localStorage.setItem("aris-desktop-user", serializedUser);
    sessionStorage.setItem("aris-desktop-user", serializedUser);
    if (session.token) {
      localStorage.setItem("aris-desktop-token", session.token);
      sessionStorage.setItem("aris-desktop-token", session.token);
    }
    localStorage.setItem("aris-google-id-token", idToken);
    sessionStorage.setItem("aris-google-id-token", idToken);
    localStorage.setItem("aris-google-email", session.user.email);
    sessionStorage.setItem("aris-google-email", session.user.email);
    localStorage.setItem("aris-last-oauth-email", session.user.email);
    const destination =
      session.user.role === "administrator" ? "/admin" : "/prof";
    await desktopRouter.navigate(destination);
    setUser(session.user);
  };

  const signOut = () => {
    clearDesktopSessionStorage();
    setUser(null);
  };

  if (!user) {
    return (
      <div className="flex h-screen flex-col overflow-hidden">
        <CustomTitleBar />
        {appPrefs.showUpdateNotification && <UpdateBadge />}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Login audience="desktop" onGoogleSignIn={signIn} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <CustomTitleBar />
      <div className="relative min-h-0 flex-1">
        {appPrefs.showUpdateNotification && <UpdateBadge />}
        <ExportToastHost />
        <MeetSessionHost />
        <AuthenticatorConnectionHost />
        <NotificationWatcherHost userEmail={user.email} />
        {appPrefs.showConnectionStatus && !isOnline && (
          <div
            role="status"
            className="fixed left-1/2 top-12 z-100 -translate-x-1/2 rounded-full border border-[#f0c78a] bg-[#fdf4e3] px-4 py-1.5 text-[12px] font-semibold text-[#8a5710] shadow-md"
          >
            You are offline — changes may not sync until connection returns.
          </div>
        )}
        <AuthContext.Provider value={{ signOut, user }}>
          {otaStatus === "checking" && (
            <div className="fixed bottom-4 right-4 z-100 rounded-xl bg-[#18251c] px-4 py-3 text-[12px] text-white shadow-lg">
              Installing ARIS updates...
            </div>
          )}
          {otaStatus === "failed" && (
            <div className="fixed bottom-4 right-4 z-100 max-w-sm rounded-xl bg-[#c0392b] px-4 py-3 text-[12px] text-white shadow-lg">
              ARIS update installation failed. Check DevTools and retry after
              fixing the OTA file.
            </div>
          )}
          <RouterProvider router={desktopRouter} />
        </AuthContext.Provider>
      </div>
    </div>
  );
}
