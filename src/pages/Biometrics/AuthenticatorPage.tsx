/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Cable,
  CircleHelp,
  Fingerprint,
  MonitorPlay,
  Settings2,
} from "lucide-react";
import { authenticatorApi as api } from "../../services/rustMiddleware";
import { blockedText, useAuthenticator } from "../../services/useAuthenticator";
import { toBridgeError, type BridgeError } from "../../data/types";
import {
  alertErr,
  alertOk,
  btn,
  btnDanger,
  btnPrimary,
  card,
  input,
} from "../../components/theme";
import { BRAND_DARK } from "@/config/navigation";
import { useAuth } from "@/app/authContext";
import { Badge } from "@/components/ui";
import { fetchUsers } from "@/services/adminService";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EnrollableUser {
  id: string;
  employee_id: string;
  username: string;
  firstname: string;
  lastname: string;
  email: string;
  position: string | null;
  department: string | null;
}

interface UsersPayload {
  professors: EnrollableUser[];
  staffs: EnrollableUser[];
}

const userLabel = (u: EnrollableUser) =>
  `${u.lastname}, ${u.firstname} — ${u.employee_id}`;

// ─── Shared helpers ───────────────────────────────────────────────────────────

const STEPS = [
  "First scan",
  "Lift finger",
  "Second scan",
  "Processing",
  "Saved to ARIS",
];

const STEP_TEXT: Record<string, (s?: number) => string> = {
  place_finger: (s) =>
    s === 2
      ? "Place the same finger on the sensor again."
      : "Place your finger on the sensor.",
  finger_detected: () => "Finger detected. Keep it still…",
  remove_finger: () => "Remove your finger.",
  processing: () => "Processing fingerprint template…",
};

function stepIndex(step?: string, sample?: number) {
  switch (step) {
    case "place_finger":
    case "finger_detected":
      return sample === 2 ? 2 : 0;
    case "remove_finger":
      return 1;
    case "processing":
      return 3;
    default:
      return 0;
  }
}

function errText(e: BridgeError) {
  const hints: Record<string, string> = {
    enrollment_blocked: "Enrollment is blocked by the device. ",
    unauthorized: "The enrollment token was rejected; re-enter it. ",
    enroll_mismatch: "The two scans did not match; use the same finger. ",
    scan_timeout: "No finger was detected in time. ",
  };
  return `${hints[e.code] ?? ""}${e.message} (${e.code})`;
}

// ─── Shared sub-components ────────────────────────────────────────────────────

function EnrollSteps({
  current,
  failedAt,
}: {
  current: number;
  failedAt?: number;
}) {
  return (
    <ol className="flex min-w-[520px] items-start">
      {STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        const failed = i === failedAt;
        const dot = failed
          ? "border-red-500 bg-red-50 text-red-600"
          : done
            ? "border-[#2f7043] bg-[#2f7043] text-white"
            : active
              ? "border-[#2f7043] bg-white text-[#2f7043]"
              : "border-[#e2e8e4] bg-white text-[#8fa394]";
        return (
          <li key={label} className="flex flex-1 items-start last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold ${dot}`}
              >
                {failed ? "!" : done ? "✓" : i + 1}
              </span>
              <span
                className="whitespace-nowrap text-[11px]"
                style={{ color: "#8fa394" }}
              >
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <span
                className={`mx-1 mt-3.5 h-px flex-1 ${
                  done ? "bg-[#2f7043]" : "bg-[#e2e8e4]"
                }`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ─── Admin-only sub-components ────────────────────────────────────────────────

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            className="text-[15px] font-semibold"
            style={{ color: "#111c14" }}
          >
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-[12px]" style={{ color: "#8fa394" }}>
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#eef1ef] bg-[#fafbfa] p-3">
      <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
        {label}
      </p>
      <p
        className="mt-0.5 truncate text-[22px] font-bold tracking-tight"
        style={{ color: "#111c14" }}
      >
        {value}
      </p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt style={{ color: "#8fa394" }}>{label}</dt>
      <dd className="truncate">{children}</dd>
    </>
  );
}

function AuthenticatorHero({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section
      className="relative overflow-hidden rounded-3xl p-5 sm:p-6"
      style={{
        backgroundColor: BRAND_DARK,
        backgroundImage: [
          "radial-gradient(circle at 88% 0%, rgba(58,125,78,0.40), transparent 46%)",
          "radial-gradient(circle at 0% 115%, rgba(58,125,78,0.20), transparent 42%)",
        ].join(", "),
      }}
    >
      <div
        className={`relative grid items-center gap-5 ${
          action ? "sm:grid-cols-[minmax(0,1fr)_auto]" : ""
        }`}
      >
        <div>
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.2em]"
            style={{ color: "#4a9d62" }}
          >
            Authenticator
          </p>
          <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
            {title}
          </h1>
          <p
            className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed"
            style={{ color: "#9fbba8" }}
          >
            {description}
          </p>
        </div>
        {action && <div className="justify-self-start sm:justify-self-end">{action}</div>}
      </div>
    </section>
  );
}

// ─── User (professor) view ────────────────────────────────────────────────────

const TUTORIAL: { title: string; body: string; icon: ReactNode }[] = [
  {
    title: "Connect the authenticator",
    body: "Plug the ARIS authenticator into a USB port on this workstation. Close any Arduino Serial Monitor first.",
    icon: <Cable className="h-4 w-4" aria-hidden="true" />,
  },
  {
    title: "Set the COM port",
    body: "Click Refresh, pick the authenticator from the COM port list, then press Connect. The status badge should turn green.",
    icon: <Settings2 className="h-4 w-4" aria-hidden="true" />,
  },
  {
    title: "Go to the Meet page",
    body: "Keep the authenticator connected and open the Meet page from the sidebar.",
    icon: <MonitorPlay className="h-4 w-4" aria-hidden="true" />,
  },
  {
    title: "Launch a meet",
    body: "Start your meet while the authenticator is connected. Attendance is captured through the fingerprint sensor.",
    icon: <Fingerprint className="h-4 w-4" aria-hidden="true" />,
  },
];

function HowToUse({
  hasPorts,
  connected,
}: {
  hasPorts: boolean;
  connected: boolean;
}) {
  // Steps 1–2 are detectable from device state; 3–4 happen on other pages.
  const done = [hasPorts || connected, connected, false, false];
  const current = done.findIndex((d) => !d);
  const completedCount = done.filter(Boolean).length;

  return (
    <div
      className="rounded-3xl border border-[#eef1ef] bg-white p-5 shadow-[0_1px_2px_rgba(16,32,20,0.05)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eaf4ee] text-[#2f7043]">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[14px] font-semibold" style={{ color: "#111c14" }}>
              Quick start
            </h2>
            <p className="mt-0.5 text-[12px] leading-relaxed" style={{ color: "#8fa394" }}>
              Follow these steps to take attendance with the authenticator.
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-[#f3f6f3] px-2.5 py-1 text-[10px] font-semibold text-[#5a6b5e]">
          {completedCount} / {TUTORIAL.length} done
        </span>
      </div>

      <div
        className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#eef1ef]"
        role="progressbar"
        aria-label="Authenticator setup progress"
        aria-valuemin={0}
        aria-valuemax={TUTORIAL.length}
        aria-valuenow={completedCount}
      >
        <div
          className="h-full rounded-full bg-[#3a7d4e] transition-[width]"
          style={{ width: `${(completedCount / TUTORIAL.length) * 100}%` }}
        />
      </div>

      <ol className="mt-4 space-y-2">
        {TUTORIAL.map((s, i) => {
          const isDone = done[i];
          const isCurrent = i === current;
          const stateLabel = isDone ? "Done" : isCurrent ? "Current" : "Up next";
          const stateColor = isDone
            ? "#2f7043"
            : isCurrent
              ? "#2f7043"
              : "#8fa394";
          return (
            <li
              key={s.title}
              aria-current={isCurrent ? "step" : undefined}
              className={`rounded-2xl border p-3 transition-colors ${
                isCurrent
                  ? "border-[#cfe6d8] bg-[#f3f8f4]"
                  : isDone
                    ? "border-[#e3eee6] bg-white"
                    : "border-[#eef1ef] bg-[#fafbfa]"
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    isDone || isCurrent
                      ? "bg-[#e4f1e8] text-[#2f7043]"
                      : "bg-white text-[#8fa394]"
                  }`}
                >
                  {s.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <p className="text-[12.5px] font-semibold" style={{ color: "#111c14" }}>
                      <span className="mr-1.5 text-[10px] font-semibold tracking-wide text-[#8fa394]">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {s.title}
                    </p>
                    <span
                      className="text-[10px] font-semibold"
                      style={{ color: stateColor }}
                    >
                      {stateLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed" style={{ color: "#738579" }}>
                    {s.body}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {connected && (
        <div className={`${alertOk} mt-4`}>
          Authenticator connected. Go to the Meet page and launch your meet.
        </div>
      )}

      <div className="mt-4 rounded-2xl border border-[#eef1ef] bg-[#fafbfa] p-3.5">
        <div className="flex items-center gap-2">
          <CircleHelp className="h-4 w-4 shrink-0 text-[#5a6b5e]" aria-hidden="true" />
          <p className="text-[12px] font-semibold" style={{ color: "#111c14" }}>
            Troubleshooting
          </p>
        </div>
        <ul className="mt-2 space-y-1.5 pl-6 text-[11.5px] leading-relaxed" style={{ color: "#738579" }}>
          <li>No port listed? Re-plug the USB cable, then press Refresh.</li>
          <li>Connecting may reboot the device (~3 s). Wait before retrying.</li>
          <li>Don&apos;t disconnect while a meet is running.</li>
        </ul>
      </div>
    </div>
  );
}

function ProfessorAuthenticatorPage() {
  const a = useAuthenticator();
  const [port, setPort] = useState("");

  const { status, info, enroll } = a;
  const running = enroll.phase === "starting" || enroll.phase === "running";
  const dev = status.device;

  const connLabel = a.connecting
    ? "Connecting"
    : !status.connected
      ? "Disconnected"
      : running || status.busy
        ? "Busy"
        : info && !info.sensorConnected
          ? "Sensor unavailable"
          : "Connected";

  useEffect(() => {
    if (status.connected && status.portName) {
      setPort(status.portName);
    } else if (!status.connected) {
      setPort("");
    }
  }, [status.connected, status.portName]);

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-4">
      <AuthenticatorHero
        title="Fingerprint Authenticator"
        description="Connect the ARIS biometric device to this workstation."
      />

      {/* Global error */}
      {a.error && (
        <div className={alertErr} role="alert">
          {errText(a.error)}{" "}
          <button className="ml-2 underline font-medium" onClick={a.clearError}>
            Dismiss
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {/* ── Device connection card ── */}
        <div
          className="rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgba(16,32,20,0.05)]"
          style={{
            border: status.connected
              ? "1px solid #cfe6d8"
              : "1px solid #eef1ef",
          }}
        >
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2
                className="text-[14px] font-semibold"
                style={{ color: "#111c14" }}
              >
                Device Connection
              </h2>
              <p className="text-[12px] mt-0.5" style={{ color: "#8fa394" }}>
                Select the COM port for the ARIS authenticator.
              </p>
            </div>
            <Badge tone={status.connected ? "green" : "gray"} dot>
              {connLabel}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className={`${input} min-w-0 flex-1`}
              value={port}
              onChange={(e) => setPort(e.target.value)}
              disabled={status.connected}
            >
              <option value="">
                {a.ports.length ? "Select a COM port…" : "No devices detected"}
              </option>
              {a.ports.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                  {p.product ? ` — ${p.product}` : ""}
                </option>
              ))}
            </select>
            <button
              className={btn}
              onClick={() => void a.refreshPorts()}
              disabled={status.connected}
            >
              Refresh
            </button>
          </div>

          <div className="flex gap-2 mt-3">
            <button
              className={btnPrimary}
              onClick={() => void a.connect(port)}
              disabled={!port || status.connected || a.connecting}
            >
              {a.connecting ? "Connecting…" : "Connect"}
            </button>
            <button
              className={btn}
              onClick={() => void a.disconnect()}
              disabled={!status.connected || running}
            >
              Disconnect
            </button>
          </div>

          {/* Device details — compact */}
          {dev && (
            <div
              className="mt-4 pt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 border-t text-[12px]"
              style={{ borderColor: "#f0f4f1" }}
            >
              <div>
                <span style={{ color: "#8fa394" }}>Device</span>
                <p
                  className="font-medium truncate"
                  style={{ color: "#111c14" }}
                >
                  {dev.deviceId}
                </p>
              </div>
              <div>
                <span style={{ color: "#8fa394" }}>Firmware</span>
                <p className="font-medium" style={{ color: "#111c14" }}>
                  {dev.firmwareVersion ?? "—"}
                </p>
              </div>
              <div>
                <span style={{ color: "#8fa394" }}>Sensor</span>
                <p className="font-medium" style={{ color: "#111c14" }}>
                  {info
                    ? info.sensorConnected
                      ? "Connected"
                      : "Disconnected"
                    : (dev.sensorStatus ?? "—")}
                </p>
              </div>
              <div>
                <span style={{ color: "#8fa394" }}>Slots free</span>
                <p className="font-medium" style={{ color: "#111c14" }}>
                  {info?.slotsFree != null
                    ? `${info.slotsFree} / ${info.capacity ?? "?"}`
                    : "—"}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ── Tutorial card ── */}
        <HowToUse hasPorts={a.ports.length > 0} connected={status.connected} />
      </div>
    </div>
  );
}

// ─── Admin view ───────────────────────────────────────────────────────────────

function AdminAuthenticatorPage({
  users,
  usersLoading,
  usersError,
}: {
  users: UsersPayload;
  usersLoading: boolean;
  usersError: string | null;
}) {
  const a = useAuthenticator();
  const [port, setPort] = useState("");
  const [slot, setSlot] = useState(1);
  const [timeoutMs, setTimeoutMs] = useState(15000);
  const [tokenInput, setTokenInput] = useState("");
  const [advOut, setAdvOut] = useState("");
  const [delSlot, setDelSlot] = useState(1);
  const [confirm, setConfirm] = useState<null | "delete" | "clear">(null);
  const [clearText, setClearText] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");

  const { status, info, enroll, sync } = a;
  const running = enroll.phase === "starting" || enroll.phase === "running";
  const dev = status.device;
  const connLabel = a.connecting
    ? "Connecting"
    : !status.connected
      ? "Disconnected"
      : running || status.busy
        ? "Operation in progress"
        : info && !info.sensorConnected
          ? "Sensor unavailable"
          : "Device detected";
  const canEnroll =
    status.connected &&
    !running &&
    sync.status !== "saving" &&
    !!selectedUserId &&
    !!info?.sensorConnected &&
    !!info?.enrollmentAllowed &&
    (a.tokenConfigured || !dev?.enrollAuthRequired);
  const unavailable = !status.connected || !info || !info.sensorConnected;
  const show = (v: number | null | undefined) =>
    unavailable || v == null ? "—" : String(v);

  const adv = async (label: string, fn: () => Promise<unknown>) => {
    try {
      setAdvOut(`${label}: ${JSON.stringify(await fn(), null, 2)}`);
    } catch (e) {
      setAdvOut(`${label} failed: ${errText(toBridgeError(e))}`);
    }
  };

  const enrollmentStatus = !status.connected
    ? "Connect to an authenticator"
    : running || status.busy
      ? "Enrollment blocked: another operation is running"
      : !info
        ? "Enrollment blocked: sensor communication error"
        : !info.sensorConnected
          ? "Enrollment blocked: sensor disconnected"
          : info.enrollmentAllowed
            ? "Ready for enrollment"
            : `Enrollment blocked: ${blockedText(info.enrollmentBlockedReason)}`;
  const ready = canEnroll && enrollmentStatus === "Ready for enrollment";

  const showSteps = running || enroll.phase === "done";
  const stepCurrent =
    enroll.phase === "done"
      ? sync.status === "saved"
        ? STEPS.length
        : 4
      : stepIndex(enroll.step, enroll.sample);
  const stepFailed =
    enroll.phase === "done" && sync.status === "failed" ? 4 : undefined;

  useEffect(() => {
    if (status.connected && status.portName) {
      setPort(status.portName);
    } else if (!status.connected) {
      setPort("");
    }
  }, [status.connected, status.portName]);

  return (
    <div className="pb-4">
      <div className="grid gap-4">
        <AuthenticatorHero
          title="Authenticator"
          description="Connect your ARIS authenticator and enroll fingerprints."
          action={
            <Badge tone={status.connected ? "green" : "gray"} dot>
              {connLabel}
            </Badge>
          }
        />

        {a.error && (
          <div className={alertErr} role="alert">
            {errText(a.error)}{" "}
            <button className="ml-2 underline" onClick={a.clearError}>
              Dismiss
            </button>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            title="USB connection"
            description="Close Arduino Serial Monitor first. Opening the port may reboot the ESP32 (~3 s)."
          >
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={`${input} min-w-0 flex-1`}
                value={port}
                onChange={(e) => setPort(e.target.value)}
                disabled={status.connected}
              >
                <option value="">
                  {a.ports.length ? "Select a COM port" : "No devices detected"}
                </option>
                {a.ports.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                    {p.product ? ` — ${p.product}` : ""}
                  </option>
                ))}
              </select>
              <button
                className={btn}
                onClick={() => void a.refreshPorts()}
                disabled={status.connected}
              >
                Refresh
              </button>
            </div>
            <div className="flex gap-2">
              <button
                className={btnPrimary}
                onClick={() => void a.connect(port)}
                disabled={!port || status.connected || a.connecting}
              >
                {a.connecting ? "Connecting…" : "Connect"}
              </button>
              <button
                className={btn}
                onClick={() => void a.disconnect()}
                disabled={!status.connected || running}
              >
                Disconnect
              </button>
            </div>
            {dev && (
              <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 border-t border-[#eef1ef] pt-3 text-sm">
                <Field label="Authenticator">{dev.deviceId}</Field>
                <Field label="Port / baud">
                  {status.portName} @ {status.baudRate}
                </Field>
                <Field label="Firmware">{dev.firmwareVersion ?? "—"}</Field>
                <Field label="Sensor model">{dev.model ?? "—"}</Field>
                <Field label="Sensor">
                  {info
                    ? info.sensorConnected
                      ? "connected"
                      : "disconnected"
                    : (dev.sensorStatus ?? "—")}
                </Field>
              </dl>
            )}
          </Section>

          <Section
            title="Fingerprint sensor"
            action={
              <button
                className={btn}
                onClick={() => void a.refreshInfo()}
                disabled={!status.connected || running}
              >
                Refresh
              </button>
            }
          >
            {a.infoError && (
              <div className={alertErr}>{errText(a.infoError)}</div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Capacity" value={show(info?.capacity)} />
              <Stat label="Registered" value={show(info?.templateCount)} />
              <Stat label="Free slots" value={show(info?.slotsFree)} />
              <Stat label="Security level" value={show(info?.securityLevel)} />
            </div>
            <div
              className={`rounded-xl border px-3 py-2 text-sm font-medium ${
                ready
                  ? "border-[#cfe6d8] bg-[#eaf4ee] text-[#2f7043]"
                  : "border-[#eef1ef] bg-[#fafbfa] text-[#5a6b5e]"
              }`}
            >
              {enrollmentStatus}
            </div>
            <p className="text-xs text-[#8fa394]">
              Storage verification:{" "}
              {unavailable ? "—" : (info?.emptinessCheck ?? "—")}
            </p>
          </Section>
        </div>

        <Section
          title="Fingerprint enrollment"
          description="Enrolls a fingerprint on this authenticator for the selected user."
        >
          <label className="grid gap-1 text-xs text-[#8fa394]">
            User
            <select
              className={`${input} w-full`}
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              disabled={!canEnroll || running || usersLoading}
            >
              <option value="">
                {usersLoading ? "Loading users…" : "Select a user…"}
              </option>
              {users.professors.length > 0 && (
                <optgroup label="Professors">
                  {users.professors.map((u) => (
                    <option key={u.id} value={u.id}>
                      {userLabel(u)}
                    </option>
                  ))}
                </optgroup>
              )}
              {users.staffs.length > 0 && (
                <optgroup label="Staff">
                  {users.staffs.map((u) => (
                    <option key={u.id} value={u.id}>
                      {userLabel(u)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {usersError && <span className="text-red-600">{usersError}</span>}
          </label>

          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-xs text-[#8fa394]">
              Slot
              <input
                type="number"
                className={`${input} w-24`}
                min={0}
                max={Math.max(0, (info?.capacity ?? 1) - 1)}
                value={slot}
                onChange={(e) => setSlot(Number(e.target.value))}
              />
            </label>
            <label className="grid gap-1 text-xs text-[#8fa394]">
              Step timeout (ms)
              <input
                type="number"
                className={`${input} w-32`}
                min={1000}
                max={60000}
                step={1000}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
              />
            </label>
            <button
              className={btnPrimary}
              disabled={!canEnroll}
              onClick={() =>
                void a.startEnrollment(slot, timeoutMs, selectedUserId)
              }
            >
              Start enrollment
            </button>
            <button
              className={btn}
              disabled={!running}
              onClick={() => void a.cancelEnrollment()}
            >
              Cancel
            </button>
          </div>
          {!canEnroll && status.connected && !running && (
            <p className="text-xs text-[#8fa394]">
              {!selectedUserId ? "Select a user. " : ""}
              {!a.tokenConfigured && dev?.enrollAuthRequired
                ? "Save the enrollment token. "
                : ""}
              {enrollmentStatus}
            </p>
          )}

          {showSteps && (
            <div className="rounded-2xl border border-[#eef1ef] bg-[#fafbfa] p-4">
              <div className="overflow-x-auto">
                <EnrollSteps current={stepCurrent} failedAt={stepFailed} />
              </div>
              {running && (
                <div className="mt-4 text-center text-sm" aria-live="polite">
                  <strong>
                    {enroll.step
                      ? (STEP_TEXT[enroll.step]?.(enroll.sample) ?? enroll.step)
                      : "Starting enrollment…"}
                  </strong>
                  {enroll.retry && (
                    <p className="mt-1 text-[#8fa394]">
                      Capture retry: {enroll.retry.replace(/_/g, " ")}. Adjust
                      your finger and try again.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {enroll.phase === "done" && enroll.result && (
            <>
              {sync.status === "saving" && (
                <div className="rounded-2xl border border-[#eef1ef] bg-[#fafbfa] px-3 py-2 text-sm">
                  Fingerprint enrolled on device. Saving to ARIS…
                </div>
              )}
              {sync.status === "saved" && (
                <div className={alertOk}>
                  Fingerprint enrolled and saved to ARIS (ID{" "}
                  {enroll.result.fingerprintId}, templates:{" "}
                  {enroll.result.templateCount ?? "—"},{" "}
                  {Math.round(enroll.result.durationMs / 1000)} s).
                </div>
              )}
              {sync.status === "failed" && (
                <div className={alertErr} role="alert">
                  <p className="font-semibold">
                    Enrolled on device, but saving to ARIS failed.
                  </p>
                  <p className="mt-1">{sync.error}</p>
                  <p className="mt-1 text-xs">
                    Retry the save, or erase the device templates under Advanced
                    management. Until then this authenticator stays blocked.
                  </p>
                  <button className={`${btn} mt-2`} onClick={a.retrySave}>
                    Retry save
                  </button>
                </div>
              )}
            </>
          )}
          {enroll.phase === "cancelled" && (
            <div className={alertErr}>
              Enrollment cancelled. Nothing was stored.
            </div>
          )}
          {enroll.phase === "failed" && enroll.error && (
            <div className={alertErr}>
              Enrollment failed: {errText(enroll.error)}
            </div>
          )}
        </Section>

        {/* Enrollment token — admin only */}
        <Section
          title="Enrollment token"
          description="Same value as ENROLL_AUTH_TOKEN in the firmware."
          action={
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs ${
                a.tokenConfigured
                  ? "border-[#cfe6d8] bg-[#eaf4ee] text-[#2f7043]"
                  : "border-[#e2e8e4] bg-white text-[#8fa394]"
              }`}
            >
              {a.tokenConfigured ? "Configured" : "Not configured"}
            </span>
          }
        >
          {dev && !dev.enrollAuthRequired && (
            <p className="text-sm text-[#8fa394]">
              The device does not require a token.
            </p>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!tokenInput.trim()) return;
              try {
                await api.saveToken(tokenInput);
                setTokenInput("");
                await a.refreshToken();
              } catch (err) {
                a.setError(toBridgeError(err));
              }
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="password"
              autoComplete="off"
              className={`${input} min-w-64 flex-1`}
              placeholder="Enrollment token (stored in the OS credential manager)"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
            />
            <button type="submit" className={btn} disabled={!tokenInput.trim()}>
              Save token
            </button>
            <button
              type="button"
              className={btn}
              disabled={!a.tokenConfigured}
              onClick={async () => {
                try {
                  await api.clearToken();
                  await a.refreshToken();
                } catch (e) {
                  a.setError(toBridgeError(e));
                }
              }}
            >
              Remove
            </button>
          </form>
        </Section>

        {/* Advanced management — admin only */}
        <details className={card}>
          <summary className="cursor-pointer text-base font-semibold">
            Advanced management
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={btn}
              disabled={!status.connected}
              onClick={() =>
                void adv("health_check", () => api.send("health_check"))
              }
            >
              Health check
            </button>
            <button
              className={btn}
              disabled={!status.connected}
              onClick={() => void adv("ping", () => api.send("ping"))}
            >
              Ping
            </button>
            <button
              className={btn}
              disabled={!status.connected}
              onClick={() =>
                void adv("get_status", () => api.send("get_status"))
              }
            >
              Get status
            </button>
            <button
              className={btn}
              disabled={!status.connected}
              onClick={() =>
                void adv("finger_detected", () => api.send("finger_detected"))
              }
            >
              Finger detected
            </button>
          </div>
          {advOut && (
            <pre className="mt-3 max-h-64 overflow-auto rounded-xl border border-[#eef1ef] bg-[#fafbfa] p-3 text-xs">
              {advOut}
            </pre>
          )}

          <h3 className="mt-4 text-sm font-semibold text-red-600">
            Destructive (requires enrollment token)
          </h3>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs text-[#8fa394]">
              Slot
              <input
                type="number"
                className={`${input} w-24`}
                min={0}
                value={delSlot}
                onChange={(e) => setDelSlot(Number(e.target.value))}
              />
            </label>
            <button
              className={btnDanger}
              disabled={!status.connected || running}
              onClick={() => setConfirm("delete")}
            >
              Delete template…
            </button>
            <button
              className={btnDanger}
              disabled={!status.connected || running}
              onClick={() => setConfirm("clear")}
            >
              Clear ALL templates…
            </button>
          </div>
          {confirm && (
            <div
              className="mt-3 space-y-2 rounded-2xl border border-[#f0cfcb] bg-white p-3 text-sm"
              role="alertdialog"
            >
              {confirm === "delete" ? (
                <p>
                  Delete the fingerprint template in slot{" "}
                  <strong>{delSlot}</strong>? This cannot be undone.
                </p>
              ) : (
                <>
                  <p>
                    <strong>
                      All fingerprint templates on this authenticator will be
                      erased.
                    </strong>{" "}
                    Everyone enrolled will lose access. Type ERASE to confirm.
                  </p>
                  <input
                    className={input}
                    value={clearText}
                    onChange={(e) => setClearText(e.target.value)}
                  />
                </>
              )}
              <div className="flex gap-2">
                <button
                  className={btn}
                  onClick={() => {
                    setConfirm(null);
                    setClearText("");
                  }}
                >
                  Cancel
                </button>
                <button
                  className={btnDanger}
                  disabled={confirm === "clear" && clearText !== "ERASE"}
                  onClick={async () => {
                    const which = confirm;
                    setConfirm(null);
                    setClearText("");
                    await adv(
                      which === "delete"
                        ? "delete_template"
                        : "clear_templates",
                      () =>
                        which === "delete"
                          ? api.deleteTemplate(delSlot)
                          : api.clearTemplates(),
                    );
                    void a.refreshInfo();
                  }}
                >
                  Confirm
                </button>
              </div>
            </div>
          )}
        </details>
      </div>
    </div>
  );
}

// ─── Entry point ──────────────────────────────────────────────────────────────

export default function AuthenticatorPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "administrator";
  const [users, setUsers] = useState<UsersPayload>({
    professors: [],
    staffs: [],
  });
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    setUsersLoading(true);
    setUsersError(null);
    (async () => {
      try {
        // Handles both the full envelope and an already-unwrapped payload.
        const res: any = await fetchUsers();
        const d = res?.data?.professors || res?.data?.staffs ? res.data : res;
        if (cancelled) return;
        setUsers({
          professors: d?.professors ?? [],
          staffs: d?.staffs ?? [],
        });
      } catch (e) {
        if (!cancelled)
          setUsersError(
            e instanceof Error ? e.message : "Failed to load users.",
          );
      } finally {
        if (!cancelled) setUsersLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  if (isAdmin)
    return (
      <AdminAuthenticatorPage
        users={users}
        usersLoading={usersLoading}
        usersError={usersError}
      />
    );
  return <ProfessorAuthenticatorPage />;
}
