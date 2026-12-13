import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  XAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
} from "lucide-react";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import { Card, Badge } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import type { AuditLog, AuditApiResponse } from "@/data/demoAuditLogs";

type DashboardData = {
  trend?: { m: string; v: number }[];
  recent?: {
    type: string;
    label: string;
    time: string;
    status: "Approved" | "Pending" | "Rejected";
  }[];
};

const statusTone = {
  Approved: "green",
  Pending: "amber",
  Rejected: "red",
} as const;

/* Design tokens (all from the existing ARIS palette) */
const INK = "#111c14";
const MUTED = "#8fa394";
const SOFT = "#5a6b5e";
const AR_COLOR = "#3f8ecc";
const BRAND_LIGHT = "#4a9d62";

const tileTone = {
  green: { bg: "#eaf4ee", fg: "#2f7043" },
  amber: { bg: "#fbf1de", fg: "#996515" },
  red: { bg: "#fbecec", fg: "#c0392b" },
  blue: { bg: "#e7f1fa", fg: "#2b6ca3" },
} as const;

function StatTile({
  label,
  value,
  icon,
  tone,
  badge,
  detail,
  progress,
  progressLabel,
  trend,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  tone: keyof typeof tileTone;
  badge?: string;
  detail: string;
  progress?: number;
  progressLabel?: string;
  trend?: number[];
}) {
  const t = tileTone[tone];
  const maxTrend = Math.max(1, ...(trend || []));
  return (
    <Card className="prof-overview-card flex flex-col justify-between gap-3 py-4">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="overview-stat-icon flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl"
          style={{ background: t.bg, color: t.fg }}
        >
          {icon}
        </span>
          <p
            className="truncate text-[12.5px] font-medium"
            style={{ color: MUTED }}
          >
            {label}
          </p>
        </div>
        {badge && (
          <span className="flex-shrink-0">
            <Badge tone={tone}>{badge}</Badge>
          </span>
        )}
      </div>
      <div className="flex min-h-[49px] items-end justify-between gap-3">
        <div className="min-w-0">
          <p
            className="text-[28px] font-bold leading-none tracking-tight tabular-nums"
            style={{ color: INK }}
          >
            {value}
          </p>
          <p className="mt-1 truncate text-[11px]" style={{ color: MUTED }}>
            {detail}
          </p>
        </div>
        <div className="w-[82px] flex-shrink-0 pb-0.5">
          {trend && trend.length > 0 ? (
            <>
              <div
                className="flex h-5 items-end justify-between gap-1"
                aria-hidden="true"
              >
                {trend.slice(-6).map((point, index) => (
                  <span
                    key={index}
                    className="w-1.5 rounded-full"
                    style={{
                      height: `${Math.max(2, (Math.max(0, point) / maxTrend) * 20)}px`,
                      background: t.fg,
                      opacity: 0.45 + (index / Math.max(1, trend.length - 1)) * 0.55,
                    }}
                  />
                ))}
              </div>
              <p className="mt-1 text-right text-[9.5px]" style={{ color: MUTED }}>
                Last 6 months
              </p>
            </>
          ) : progress !== undefined ? (
            <>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#eef1ef]">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, progress))}%`,
                    background: t.fg,
                  }}
                />
              </div>
              <p className="mt-1 truncate text-right text-[9.5px]" style={{ color: MUTED }}>
                {progressLabel}
              </p>
            </>
          ) : (
            <p className="text-right text-[9.5px]" style={{ color: MUTED }}>
              No trend yet
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

export default function ProfOverview() {
  const navigate = useNavigate();
  // Sourced directly from /audit, identical to how aris-web in audit logs gets it
  const { data: rawAudit, loading: loadingAudit } = useResource<
    AuditApiResponse | AuditLog[]
  >("/audit", []);
  const { data: dashboardData, loading: loadingDashboard } =
    useResource<DashboardData>("/professor/dashboard", {
      trend: [],
      recent: [],
    });

  const [date, setDate] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setDate(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const logs: AuditLog[] = useMemo(() => {
    if (Array.isArray(rawAudit)) return rawAudit;
    if (rawAudit && Array.isArray((rawAudit as AuditApiResponse).logs)) {
      return (rawAudit as AuditApiResponse).logs;
    }
    return [];
  }, [rawAudit]);

  const recentSubmissions = useMemo(() => {
    if (logs.length > 0) {
      return logs.slice(0, 6).map((l) => ({
        type: l.type,
        label: l.target || l.record?.period || "Current Cycle",
        time: l.time || l.record?.reviewedAt || "Recently",
        status: (l.result === "Missing" ? "Pending" : l.result) as
          | "Approved"
          | "Pending"
          | "Rejected",
      }));
    }
    return dashboardData?.recent || [];
  }, [logs, dashboardData]);

  const activityTrend = dashboardData?.trend || [];
  const totalCount = logs.length;
  const approvedCount = logs.filter((l) => l.result === "Approved").length;
  const pendingCount = logs.filter(
    (l) => l.result === "Pending" || l.result === "Submitted",
  ).length;

  /* ── Derived display values (read-only, computed from the data above) ── */
  const rejectedCount = logs.filter((l) => {
    const r = String(l.result);
    return r === "Rejected" || r === "Disapproved";
  }).length;
  const otherCount = Math.max(
    0,
    totalCount - approvedCount - pendingCount - rejectedCount,
  );
  const arCount = logs.filter((l) => String(l.type) === "AR").length;
  const dtrCount = logs.filter((l) => String(l.type) === "DTR").length;
  const pct = (n: number) =>
    totalCount > 0 ? Math.round((n / totalCount) * 100) : 0;

  const trendTotal = activityTrend.reduce((sum, t) => sum + t.v, 0);
  const trendPeak = activityTrend.reduce<{ m: string; v: number } | null>(
    (best, t) => (!best || t.v > best.v ? t : best),
    null,
  );
  const trendAvg = activityTrend.length ? trendTotal / activityTrend.length : 0;

  const hero = loadingAudit
    ? {
        title: "Loading your overview…",
        text: "Fetching your latest submissions.",
        cta: "View history",
        path: "/prof/history",
      }
    : rejectedCount > 0
      ? {
          title: `${rejectedCount} submission${rejectedCount > 1 ? "s" : ""} need${rejectedCount > 1 ? "" : "s"} your attention`,
          text: "A reviewer returned a record for correction. Check the remarks, edit, and resubmit.",
          cta: "Review in History",
          path: "/prof/history",
        }
      : pendingCount > 0
        ? {
            title: `${pendingCount} submission${pendingCount > 1 ? "s are" : " is"} awaiting review`,
            text: "Nothing else is needed from you right now. This page updates as reviewers respond.",
            cta: "View history",
            path: "/prof/history",
          }
        : totalCount > 0
          ? {
              title: "You're all caught up",
              text: "Your submissions are in good standing. Start the next one when your cycle opens.",
              cta: "View history",
              path: "/prof/history",
            }
          : {
              title: "No submissions yet",
              text: "Submit your first AR or DTR to start tracking approvals here.",
              cta: "Start a submission",
              path: "/prof/submit",
            };

  const statusRows = [
    { label: "Approved", count: approvedCount, color: BRAND },
    { label: "Pending", count: pendingCount, color: "#d99a2b" },
    { label: "Rejected", count: rejectedCount, color: "#c0392b" },
  ];

  return (
    <div className="flex min-h-full flex-col gap-4 xl:h-full xl:min-h-[620px]">
      {/* status hero */}
      <section
        className="relative flex-shrink-0 overflow-hidden rounded-3xl p-5 sm:p-6"
        style={{
          backgroundColor: BRAND_DARK,
          backgroundImage: [
            "radial-gradient(circle at 88% 0%, rgba(58,125,78,0.40), transparent 46%)",
            "radial-gradient(circle at 0% 115%, rgba(58,125,78,0.20), transparent 42%)",
          ].join(", "),
        }}
      >
        <div className="relative grid items-center gap-6 xl:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: BRAND_LIGHT }}
            >
              Submission status
            </p>
            <h2 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-white">
              {hero.title}
            </h2>
            <p
              className="mt-1.5 max-w-[540px] text-[14px] leading-relaxed"
              style={{ color: "#9fbba8" }}
            >
              {hero.text}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate(hero.path)}
                className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-[13px] font-semibold text-white ${
                  hero.cta === "Review in History"
                    ? "professor-cta"
                    : "transition-all hover:brightness-110 active:scale-[0.99]"
                }`}
                style={{
                  background: BRAND,
                  boxShadow:
                    hero.cta === "Review in History"
                      ? "none"
                      : "0 8px 20px rgba(58,125,78,0.30)",
                }}
              >
                {hero.cta}
                <ArrowRight
                  className={`h-4 w-4 ${
                    hero.cta === "Review in History"
                      ? "professor-cta__arrow"
                      : ""
                  }`}
                />
              </button>
            </div>
          </div>

          {/* current date & time */}
          <div
            className="prof-overview-date min-w-0 rounded-2xl p-4"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.09)",
            }}
          >
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.18em]"
              style={{ color: BRAND_LIGHT }}
            >
              Current date &amp; time
            </p>
            <p className="mt-2 text-[22px] font-bold tracking-tight text-white">
              {date.toLocaleDateString("en-US", { weekday: "long" })} ·{" "}
              {date.toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "numeric",
                hour12: true,
              })}
            </p>
            <p className="mt-1 text-[12.5px]" style={{ color: "#7aaa86" }}>
              {date.toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </p>
          </div>
        </div>
      </section>

      {/* statistics */}
      <div className="grid flex-shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="My Submissions"
          value={loadingAudit ? "—" : String(totalCount)}
          icon={<FileText className="h-5 w-5" />}
          tone="blue"
          badge="All time"
          detail={
            totalCount === 1 ? "record submitted" : "records submitted"
          }
          trend={activityTrend.map((point) => point.v)}
        />
        <StatTile
          label="Approved"
          value={loadingAudit ? "—" : String(approvedCount)}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="green"
          badge={totalCount ? `${pct(approvedCount)}% of total` : "No records"}
          detail={
            totalCount > 0
              ? `${approvedCount} of ${totalCount} submissions`
              : "No submissions yet"
          }
          progress={pct(approvedCount)}
          progressLabel={`${pct(approvedCount)}% approved`}
        />
        <StatTile
          label="Pending Review"
          value={loadingAudit ? "—" : String(pendingCount)}
          icon={<Clock className="h-5 w-5" />}
          tone="amber"
          badge={totalCount ? `${pct(pendingCount)}% of total` : "No records"}
          detail={
            pendingCount > 0 ? "Awaiting review" : "No pending submissions"
          }
          progress={pct(pendingCount)}
          progressLabel={`${pendingCount} pending`}
        />
        <StatTile
          label="Needs Attention"
          value={loadingAudit ? "—" : String(rejectedCount)}
          icon={<AlertCircle className="h-5 w-5" />}
          tone="red"
          badge={totalCount ? `${pct(rejectedCount)}% of total` : "No records"}
          detail={
            rejectedCount > 0 ? "Action required" : "No issues to resolve"
          }
          progress={pct(rejectedCount)}
          progressLabel={`${rejectedCount} need action`}
        />
      </div>

      {/* activity and recent */}
      <div className="grid gap-4 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 xl:min-h-0">
          <Card className="prof-overview-card flex flex-col xl:min-h-0 xl:flex-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[15px] font-semibold" style={{ color: INK }}>
                  Submission activity
                </p>
                <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
                  Records submitted over the last 6 months
                </p>
              </div>
              {activityTrend.length > 0 && (
                <Badge tone="green" dot>
                  On track
                </Badge>
              )}
            </div>

            <div className="relative mt-3 min-h-[120px] flex-1">
              {activityTrend.length > 0 ? (
                <div className="absolute inset-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={activityTrend}
                      margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor={BRAND}
                            stopOpacity={0.28}
                          />
                          <stop
                            offset="100%"
                            stopColor={BRAND}
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        vertical={false}
                        stroke="#eef1ef"
                        strokeDasharray="3 4"
                      />
                      <XAxis
                        dataKey="m"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11, fill: MUTED }}
                      />
                      <Tooltip
                        cursor={{ stroke: "#d6ded8", strokeDasharray: "3 3" }}
                        contentStyle={{
                          borderRadius: 12,
                          border: "1px solid #eef1ef",
                          fontSize: 12,
                          boxShadow: "0 8px 24px rgba(16,32,20,0.10)",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="v"
                        stroke={BRAND}
                        strokeWidth={2.5}
                        fill="url(#pg)"
                        activeDot={{
                          r: 5,
                          fill: "#fff",
                          stroke: BRAND,
                          strokeWidth: 2,
                        }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div
                  className="absolute inset-0 flex items-center justify-center rounded-2xl text-[12.5px]"
                  style={{ background: "#fafbfa", color: MUTED }}
                >
                  {loadingAudit || loadingDashboard
                    ? "Loading activity..."
                    : "No submission activity yet."}
                </div>
              )}
            </div>

            {activityTrend.length > 0 && (
              <div
                className="mt-3 grid grid-cols-3 divide-x border-t pt-3"
                style={{ borderColor: "#eef1ef" }}
              >
                {[
                  ["Total", String(trendTotal)],
                  ["Best month", trendPeak ? `${trendPeak.m} · ${trendPeak.v}` : "—"],
                  ["Monthly average", String(Number(trendAvg.toFixed(1)))],
                ].map(([label, value], i) => (
                  <div
                    key={label}
                    className={`rounded-lg py-1 transition-colors hover:bg-[#f7f9f8] ${
                      i === 0 ? "pr-4" : "px-4"
                    }`}
                    style={{ borderColor: "#eef1ef" }}
                  >
                    <p className="text-[11.5px]" style={{ color: MUTED }}>
                      {label}
                    </p>
                    <p
                      className="mt-0.5 text-[16px] font-bold tracking-tight tabular-nums"
                      style={{ color: INK }}
                    >
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* status breakdown */}
            <Card className="prof-overview-card py-4">
              <p className="text-[13px] font-semibold" style={{ color: INK }}>
                Status breakdown
              </p>
              <div
                className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full"
                style={{ background: "#eef1ef" }}
              >
                {totalCount > 0 &&
                  [
                    ...statusRows,
                    { label: "Other", count: otherCount, color: "#c8d6cb" },
                  ].map((s) => (
                    <span
                      key={s.label}
                      style={{
                        width: `${(s.count / totalCount) * 100}%`,
                        background: s.color,
                      }}
                    />
                  ))}
              </div>
              <div className="mt-3 space-y-1.5">
                {statusRows.map((s) => (
                  <div
                    key={s.label}
                    className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12.5px] transition-colors hover:bg-[#f7f9f8]"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: s.color }}
                    />
                    <span className="flex-1" style={{ color: SOFT }}>
                      {s.label}
                    </span>
                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: INK }}
                    >
                      {s.count}
                    </span>
                    <span
                      className="w-9 text-right text-[11.5px] tabular-nums"
                      style={{ color: MUTED }}
                    >
                      {pct(s.count)}%
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            {/* by record type */}
            <Card className="prof-overview-card py-4">
              <p className="text-[13px] font-semibold" style={{ color: INK }}>
                By record type
              </p>
              <div className="mt-3 space-y-3">
                {[
                  { label: "Accomplishment Report", short: "AR", count: arCount, color: AR_COLOR },
                  { label: "Daily Time Record", short: "DTR", count: dtrCount, color: BRAND },
                ].map((t) => (
                  <div
                    key={t.short}
                    className="rounded-xl p-2 transition-colors hover:bg-[#f7f9f8]"
                  >
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span style={{ color: SOFT }}>
                        <span
                          className="mr-1.5 font-semibold"
                          style={{ color: t.color }}
                        >
                          {t.short}
                        </span>
                        {t.label}
                      </span>
                      <span
                        className="font-semibold tabular-nums"
                        style={{ color: INK }}
                      >
                        {t.count}
                      </span>
                    </div>
                    <div
                      className="mt-1.5 h-2 w-full overflow-hidden rounded-full"
                      style={{ background: "#eef1ef" }}
                    >
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${pct(t.count)}%`,
                          background: t.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>

        {/* recent submissions */}
        <Card className="prof-overview-card flex min-w-0 flex-col xl:min-h-0">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-semibold" style={{ color: INK }}>
              Recent submissions
            </p>
            {recentSubmissions.length > 0 && (
              <span className="text-[12px]" style={{ color: MUTED }}>
                Latest {recentSubmissions.length}
              </span>
            )}
          </div>

          {recentSubmissions.length === 0 ? (
            <div
              className="mt-4 flex flex-1 items-center justify-center rounded-2xl text-[12.5px]"
              style={{ background: "#fafbfa", color: MUTED }}
            >
              {loadingAudit
                ? "Loading recent submissions..."
                : "No recent submissions found."}
            </div>
          ) : (
            <div className="mt-3 flex flex-1 flex-col">
              {recentSubmissions.map((r, i) => (
                <div
                  key={i}
                  className="flex min-h-[46px] flex-1 items-center gap-3 rounded-lg border-t px-2 transition-colors hover:bg-[#f7f9f8] first:border-t-0"
                  style={{ borderColor: "#f2f4f2" }}
                >
                  <span
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl text-[11px] font-bold"
                    style={{
                      background:
                        r.type === "DTR" ? "#eaf4ee" : "#e7f1fa",
                      color: r.type === "DTR" ? BRAND : AR_COLOR,
                    }}
                  >
                    {r.type}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-[13px] font-medium"
                      style={{ color: "#3d4a41" }}
                    >
                      {r.label}
                    </p>
                    <p className="text-[11.5px]" style={{ color: MUTED }}>
                      {r.time}
                    </p>
                  </div>
                  <Badge
                    tone={
                      statusTone[r.status as keyof typeof statusTone] ||
                      "amber"
                    }
                    dot
                  >
                    {r.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => navigate("/prof/history")}
            className="mt-3 inline-flex cursor-pointer items-center gap-1.5 self-start text-[12.5px] font-semibold transition-opacity hover:opacity-70"
            style={{ color: BRAND }}
          >
            View full history
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </Card>
      </div>
    </div>
  );
}