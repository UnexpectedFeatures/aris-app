import { useCallback, useEffect, useRef, useState } from "react";
import { authenticatorApi as api, EVT, on } from "./rustMiddleware";
import { enrollFingerprint } from "./biometricsService";
import { loadAppPreferences } from "./appPreferences";
import { sendWindowsNotification } from "./windowsNotifications";
import {
  toBridgeError,
  type BridgeError,
  type ConnectionStatus,
  type DeviceEvent,
  type EnrollResult,
  type EnrollState,
  type PortInfo,
  type TemplateInfo,
} from "../data/types";

const DISCONNECTED: ConnectionStatus = {
  connected: false,
  portName: null,
  baudRate: 115200,
  busy: false,
  device: null,
};
const IDLE: EnrollState = { phase: "idle" };
const AUTO_CONNECT_POLL_MS = 3000;
let autoConnectDisabled = false;
let connectionAttempt: {
  portName: string;
  promise: Promise<ConnectionStatus>;
} | null = null;

export interface SyncState {
  status: "idle" | "saving" | "saved" | "failed";
  error: string | null;
}
const SYNC_IDLE: SyncState = { status: "idle", error: null };

function serverMessage(e: unknown): string {
  const m = (e as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data?.message;
  if (m) return Array.isArray(m) ? m.join(", ") : m;
  return e instanceof Error ? e.message : "Could not save to ARIS.";
}

export function getAutoConnectPort(ports: PortInfo[]): string | null {
  const usbPorts = ports.filter((port) => port.kind === "usb");
  if (usbPorts.length === 1) return usbPorts[0].name;

  const identifiedPorts = usbPorts.filter((port) =>
    `${port.manufacturer ?? ""} ${port.product ?? ""}`
      .toLowerCase()
      .match(/aris|authenticator/),
  );
  return identifiedPorts.length === 1 ? identifiedPorts[0].name : null;
}

function connectAuthenticatorPort(portName: string) {
  if (connectionAttempt?.portName === portName) {
    return connectionAttempt.promise;
  }

  const promise = api.connect(portName).finally(() => {
    if (connectionAttempt?.promise === promise) connectionAttempt = null;
  });
  connectionAttempt = { portName, promise };
  return promise;
}

export function useAuthenticator() {
  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>(DISCONNECTED);
  const [statusReady, setStatusReady] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [info, setInfo] = useState<TemplateInfo | null>(null);
  const [infoError, setInfoError] = useState<BridgeError | null>(null);
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [enroll, setEnroll] = useState<EnrollState>(IDLE);
  const [sync, setSync] = useState<SyncState>(SYNC_IDLE);
  const [error, setError] = useState<BridgeError | null>(null);
  const enrollingRef = useRef(false);
  const autoConnectAttemptedPortsRef = useRef(new Set<string>());
  // The professor/staff selected for the current enrollment (not the signed-in admin).
  const enrollUserIdRef = useRef<string | null>(null);

  const refreshPorts = useCallback(async () => {
    try {
      const nextPorts = await api.listPorts();
      setPorts(nextPorts);
      const connectedPorts = new Set(
        nextPorts.filter((port) => port.kind === "usb").map((port) => port.name),
      );
      for (const attemptedPort of autoConnectAttemptedPortsRef.current) {
        if (!connectedPorts.has(attemptedPort)) {
          autoConnectAttemptedPortsRef.current.delete(attemptedPort);
        }
      }
    } catch (e) {
      setError(toBridgeError(e));
    }
  }, []);

  const refreshInfo = useCallback(async () => {
    try {
      const t = await api.templateInfo();
      setInfo(t);
      setInfoError(null);
      return t;
    } catch (e) {
      setInfo(null); // never show stale/zero values when the read failed
      setInfoError(toBridgeError(e));
      return null;
    }
  }, []);

  const refreshToken = useCallback(async () => {
    try {
      setTokenConfigured(await api.tokenConfigured());
    } catch (e) {
      setTokenConfigured(false);
      setError(toBridgeError(e));
    }
  }, []);

  useEffect(() => {
    void refreshPorts();
    void refreshToken();
    void api
      .connectionStatus()
      .then((connection) => {
        setStatus(connection);
        setStatusReady(true);
      })
      .catch((e) => {
        setError(toBridgeError(e));
      });

    const subs = [
      on<ConnectionStatus>(EVT.connected, (connection) => {
        setStatus(connection);
        void sendWindowsNotification({
          title: "Biometric Authenticator Connected",
          body: connection.portName
            ? `Connected on ${connection.portName}`
            : "USB fingerprint scanner is ready.",
          category: "meetHardware",
        });
      }),
      on<unknown>(EVT.disconnected, () => {
        autoConnectAttemptedPortsRef.current.clear();
        setStatus(DISCONNECTED);
        setInfo(null);
        setInfoError(null);
        void sendWindowsNotification({
          title: "Biometric Authenticator Disconnected",
          body: "The USB fingerprint scanner was disconnected.",
          category: "meetHardware",
        });
        if (enrollingRef.current)
          setEnroll({
            phase: "failed",
            error: {
              code: "disconnected",
              message: "Device disconnected during enrollment",
              retryable: true,
            },
          });
      }),
      on<BridgeError>(EVT.error, (e) => setError(toBridgeError(e))),
      on<DeviceEvent>(EVT.enrollmentProgress, (ev) => {
        const d = ev.data ?? {};
        if (ev.event === "capture_retry") {
          setEnroll((s) => ({
            ...s,
            phase: "running",
            retry: String(d.reason ?? "retry"),
          }));
        } else {
          setEnroll((s) => ({
            ...s,
            phase: "running",
            step: String(d.step ?? ""),
            sample: Number(d.sample ?? 0),
            retry: undefined,
          }));
        }
      }),
    ];
    return () => {
      subs.forEach((p) => void p.then((un) => un()));
    };
  }, [refreshPorts, refreshToken]);

  useEffect(() => {
    if (status.connected) return;
    const timer = window.setInterval(() => void refreshPorts(), AUTO_CONNECT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [refreshPorts, status.connected]);

  const connect = useCallback(
    async (port: string) => {
      autoConnectDisabled = false;
      setConnecting(true);
      setError(null);
      try {
        setStatus(await connectAuthenticatorPort(port));
        await refreshInfo();
      } catch (e) {
        setError(toBridgeError(e));
      } finally {
        setConnecting(false);
      }
    },
    [refreshInfo],
  );

  useEffect(() => {
    if (
      !statusReady ||
      status.connected ||
      connecting ||
      autoConnectDisabled ||
      !loadAppPreferences().autoConnectAuthenticator
    ) {
      return;
    }

    const portName = getAutoConnectPort(ports);
    if (!portName || autoConnectAttemptedPortsRef.current.has(portName)) return;

    autoConnectAttemptedPortsRef.current.add(portName);
    void connect(portName);
  }, [connect, connecting, ports, status.connected, statusReady]);

  const disconnect = useCallback(async () => {
    autoConnectDisabled = true;
    try {
      setStatus(await api.disconnect());
      setInfo(null);
    } catch (e) {
      setError(toBridgeError(e));
    }
  }, []);

  // Saves the enrolled fingerprint to ARIS for the SELECTED user (not the signed-in admin).
  const saveEnrollment = useCallback(async (result: EnrollResult) => {
    const userId = enrollUserIdRef.current;
    if (!userId) {
      setSync({ status: "failed", error: "No user selected for enrollment." });
      return;
    }
    setSync({ status: "saving", error: null });
    try {
      await enrollFingerprint({
        user_id: userId,
        authenticator_tag: result.deviceId,
        biometrics_fingerprint: String(result.fingerprintId),
      });
      setSync({ status: "saved", error: null });
    } catch (e) {
      setSync({ status: "failed", error: serverMessage(e) });
    }
  }, []);

  const startEnrollment = useCallback(
    async (slot: number, timeoutMs: number, userId: string) => {
      setError(null);
      setSync(SYNC_IDLE);
      setEnroll({ phase: "starting" });
      const fail = (err: BridgeError) =>
        setEnroll({ phase: "failed", error: err });
      if (!userId)
        return fail({
          code: "no_user_selected",
          message: "Select a user to enroll",
          retryable: false,
        });
      enrollUserIdRef.current = userId;

      // Pre-flight with FRESH device data; the firmware stays the final authority.
      const t = await refreshInfo();
      if (!status.connected || !status.device)
        return fail({
          code: "not_connected",
          message: "Connect to an authenticator first",
          retryable: false,
        });
      if (!tokenConfigured && status.device.enrollAuthRequired)
        return fail({
          code: "token_not_configured",
          message: "Save the enrollment token first",
          retryable: false,
        });
      if (!t)
        return fail({
          code: "info_unavailable",
          message: "Could not read sensor information",
          retryable: true,
        });
      if (!t.sensorConnected)
        return fail({
          code: "sensor_unavailable",
          message: "Fingerprint sensor is not connected",
          retryable: true,
        });
      if (!t.enrollmentAllowed)
        return fail({
          code: "enrollment_blocked",
          message: blockedText(t.enrollmentBlockedReason),
          retryable: false,
        });
      if (t.capacity != null && (slot < 0 || slot >= t.capacity))
        return fail({
          code: "invalid_slot",
          message: `Slot must be between 0 and ${t.capacity - 1}`,
          retryable: false,
        });

      enrollingRef.current = true;
      try {
        const result = await api.enroll(slot, timeoutMs);
        setEnroll({ phase: "done", result });
        void saveEnrollment(result);
      } catch (e) {
        const err = toBridgeError(e);
        setEnroll(
          err.code === "cancelled"
            ? { phase: "cancelled", error: err }
            : { phase: "failed", error: err },
        );
      } finally {
        enrollingRef.current = false;
        void refreshInfo();
      }
    },
    [refreshInfo, saveEnrollment, status, tokenConfigured],
  );

  const retrySave = useCallback(() => {
    if (enroll.phase === "done" && enroll.result) {
      void saveEnrollment(enroll.result);
    }
  }, [enroll, saveEnrollment]);

  const cancelEnrollment = useCallback(async () => {
    try {
      await api.send("cancel");
    } catch (e) {
      setError(toBridgeError(e));
    }
  }, []);

  return {
    ports,
    status,
    connecting,
    info,
    infoError,
    tokenConfigured,
    enroll,
    sync,
    error,
    clearError: () => setError(null),
    resetEnroll: () => {
      setEnroll(IDLE);
      setSync(SYNC_IDLE);
    },
    refreshPorts,
    refreshInfo,
    refreshToken,
    connect,
    disconnect,
    startEnrollment,
    retrySave,
    cancelEnrollment,
    setError,
  };
}

export function blockedText(reason: string | null): string {
  switch (reason) {
    case "templates_present":
      return "A fingerprint is already registered on this authenticator";
    case "sensor_disconnected":
      return "The fingerprint sensor is disconnected";
    case "sensor_comm_error":
      return "Sensor communication error";
    case "emptiness_unverified":
      return "Could not verify that sensor storage is empty";
    default:
      return reason ?? "Enrollment is not available";
  }
}
