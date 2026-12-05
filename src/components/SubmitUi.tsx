import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { BRAND, BRAND_DARK } from "@/config/navigation";

const BRAND_LIGHT = "#4a9d62";

/* form field styles */
export const inputCls =
  "w-full h-11 px-3.5 rounded-xl border border-[#e2e8e4] bg-[#fafbfa] text-[13.5px] font-medium outline-none transition-colors focus:border-[#3a7d4e] focus:bg-white focus:ring-4 focus:ring-[#3a7d4e]/10";
export const inputStyle = { color: "#111c14" };

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <label
      className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em]"
      style={{ color: "#8fa394" }}
    >
      {children}
    </label>
  );
}

/* section card + header */
export function SectionCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-3xl bg-white p-6 ${className}`}
      style={{ boxShadow: "0 1px 2px rgba(16,32,20,0.05)" }}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  num,
  title,
  subtitle,
  extra,
  actions,
}: {
  num: string;
  title: string;
  subtitle?: string;
  extra?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-[12px] font-bold tracking-wide"
          style={{ background: "#eaf4ee", color: "#2f7043" }}
        >
          {num}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2
              className="text-[15px] font-bold tracking-tight"
              style={{ color: "#111c14" }}
            >
              {title}
            </h2>
            {extra}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[12px]" style={{ color: "#8fa394" }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/* page header */
export function SubmitPageHeader({
  kind,
  title,
  subtitle,
  showSwitcher = true,
}: {
  kind: "AR" | "DTR";
  title: string;
  subtitle?: string;
  showSwitcher?: boolean;
}) {
  const navigate = useNavigate();
  const tabs = [
    { key: "AR", label: "AR", full: "Accomplishment Report", path: "/prof/submit" },
    { key: "DTR", label: "DTR", full: "Daily Time Record", path: "/prof/submit/dtr" },
  ] as const;

  return (
    <section
      className="relative mb-5 overflow-hidden rounded-3xl p-5 sm:p-6"
      style={{
        backgroundColor: BRAND_DARK,
        backgroundImage: [
          "radial-gradient(circle at 90% 0%, rgba(58,125,78,0.40), transparent 46%)",
          "radial-gradient(circle at 0% 120%, rgba(58,125,78,0.20), transparent 42%)",
        ].join(", "),
      }}
    >
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.2em]"
            style={{ color: BRAND_LIGHT }}
          >
            {kind === "AR" ? "Accomplishment report" : "Daily time record"}
          </p>
          <h1 className="mt-1.5 text-[24px] font-bold leading-tight tracking-tight text-white">
            {title}
          </h1>
          {subtitle && (
            <p
              className="mt-1 max-w-[620px] text-[13.5px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              {subtitle}
            </p>
          )}
        </div>

        {showSwitcher && (
          <div
            role="tablist"
            aria-label="Record type"
            className="flex flex-shrink-0 gap-1 rounded-xl p-1"
            style={{
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.09)",
            }}
          >
            {tabs.map((tab) => {
              const active = kind === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={tab.full}
                  onClick={() => {
                    if (!active) navigate(tab.path);
                  }}
                  className={`h-9 min-w-[64px] cursor-pointer rounded-lg px-4 text-[13px] font-semibold transition-colors ${
                    active
                      ? "text-white"
                      : "text-[#bcd5c4] hover:bg-white/10 hover:text-white"
                  }`}
                  style={active ? { background: BRAND } : undefined}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/* sticky action bar */
export const actionBtn = {
  primary:
    "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#3a7d4e] px-5 text-[13px] font-semibold text-white shadow-[0_6px_16px_rgba(58,125,78,0.25)] transition-all hover:bg-[#2f7043] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60",
  danger:
    "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#c0392b] px-5 text-[13px] font-semibold text-white shadow-[0_6px_16px_rgba(192,57,43,0.25)] transition-all hover:bg-[#a93226] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60",
  outline:
    "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#3a7d4e] bg-white px-4 text-[13px] font-semibold text-[#2f7043] transition-colors hover:bg-[#eaf4ee] disabled:cursor-not-allowed disabled:opacity-50",
  ghost:
    "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#e2e8e4] bg-white px-4 text-[13px] font-medium text-[#3d4a41] transition-colors hover:bg-[#f7f9f8] disabled:cursor-not-allowed disabled:opacity-50",
};

export function StickyActionBar({
  status,
  tone = "brand",
  children,
}: {
  status?: ReactNode;
  tone?: "brand" | "danger";
  children: ReactNode;
}) {
  const color = tone === "danger" ? "#c0392b" : "#2f7043";
  return (
    <div className="sticky bottom-3 z-30 mt-6">
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:px-5"
        style={{
          background: "rgba(255,255,255,0.92)",
          backdropFilter: "blur(12px)",
          border: "1px solid #e2e8e4",
          boxShadow: "0 8px 32px rgba(16,32,20,0.10)",
        }}
      >
        <div className="hidden items-center gap-2 sm:flex">
          <span
            className="h-2 w-2 rounded-full"
            style={{ background: tone === "danger" ? "#c0392b" : BRAND }}
          />
          <span className="text-[12.5px] font-semibold" style={{ color }}>
            {status}
          </span>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2.5">
          {children}
        </div>
      </div>
    </div>
  );
}