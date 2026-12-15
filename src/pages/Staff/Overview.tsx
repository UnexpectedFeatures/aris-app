import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import SubmissionActivityCard from "@/components/SubmissionActivityCard";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import { Badge, Card, PageTitle, StatCard, StatGrid } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import type { AuditLog, AuditApiResponse } from "@/data/demoAuditLogs";

export default function StaffOverview() {
  const navigate = useNavigate();
  const [date, setDate] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setDate(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sourced directly from /audit, identical to how aris-web in audit logs gets it
  const { data: rawAudit, loading } = useResource<
    AuditApiResponse | AuditLog[]
  >("/audit", []);

  const logs: AuditLog[] = useMemo(() => {
    if (Array.isArray(rawAudit)) return rawAudit;
    if (rawAudit && Array.isArray((rawAudit as AuditApiResponse).logs)) {
      return (rawAudit as AuditApiResponse).logs;
    }
    return [];
  }, [rawAudit]);

  const pendingCount = logs.filter(
    (l) => l.result === "Pending" || l.result === "Submitted",
  ).length;
  const approvedCount = logs.filter((l) => l.result === "Approved").length;
  const rejectedCount = logs.filter(
    (l) => l.result === "Rejected" || l.result === "Flagged",
  ).length;

  const activityTrend = useMemo(() => {
    const now = new Date();
    const months: { key: string; month: string; approved: number; rejected: number }[] = [];
    const byKey = new Map<string, { key: string; month: string; approved: number; rejected: number }>();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const bucket = {
        key,
        month: d.toLocaleDateString("en-US", { month: "short" }),
        approved: 0,
        rejected: 0,
      };
      months.push(bucket);
      byKey.set(key, bucket);
    }

    let hasDatedActivity = false;
    for (const log of logs) {
      const rawDate = log.record?.reviewedAt?.split(" · ")[0] || "";
      if (!rawDate) continue;
      const parsed = new Date(rawDate);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = `${parsed.getFullYear()}-${parsed.getMonth()}`;
      const bucket = byKey.get(key);
      if (!bucket) continue;
      if (log.result === "Approved") {
        bucket.approved += 1;
        hasDatedActivity = true;
      } else if (
        log.result === "Rejected" ||
        log.result === "Flagged" ||
        log.result === "Disapproved"
      ) {
        bucket.rejected += 1;
        hasDatedActivity = true;
      }
    }

    return hasDatedActivity ? months : [];
  }, [logs]);

  const pendingReviews = useMemo(() => {
    const pendings = logs.filter(
      (l) => l.result === "Pending" || l.result === "Submitted",
    );
    if (pendings.length > 0) {
      return pendings.slice(0, 4).map((l) => ({
        type: l.type,
        label: l.target || l.record?.period || "Current Cycle",
        time: l.time || l.record?.reviewedAt || "Recently",
      }));
    }
    return [];
  }, [logs]);

  return (
    <div className="pb-2">
      <PageTitle
        title="Overview"
        subtitle="Your AR / DTR submissions at a glance."
      />

      <StatGrid className="mb-3">
        <StatCard
          label="Pending Review"
          value={loading ? "—" : String(pendingCount)}
          badge={
            pendingCount > 0 ? <Badge tone="amber">Pending</Badge> : undefined
          }
        />
        <StatCard
          label="Approved"
          value={loading ? "—" : String(approvedCount)}
          badge={
            approvedCount > 0 ? <Badge tone="green">Approved</Badge> : undefined
          }
        />
        <StatCard
          label="Rejected / Revise"
          value={loading ? "—" : String(rejectedCount)}
          badge={
            rejectedCount > 0 ? <Badge tone="red">Rejected</Badge> : undefined
          }
        />
        <StatCard
          label="On-time Rate"
          value="—"
        />
      </StatGrid>

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <SubmissionActivityCard kind="reviews" months={activityTrend} loading={loading} />

        <div className="space-y-3">
          <Card style={{ background: BRAND_DARK }}>
            <p
              className="text-[11px] font-semibold uppercase tracking-widest"
              style={{ color: "#5f8c6c" }}
            >
              Current date &amp; time
            </p>
            <p
              className="mt-1.5 text-[22px] font-bold tracking-tight"
              style={{ color: "#fff" }}
            >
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
          </Card>
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <p
                className="text-[13px] font-semibold"
                style={{ color: "#111c14" }}
              >
                Pending reviews
              </p>
              <button
                type="button"
                onClick={() => navigate("/staff/approvals")}
                className="text-[11px] font-semibold"
                style={{ color: BRAND }}
              >
                View all
              </button>
            </div>
            {pendingReviews.length === 0 ? (
              <p className="text-[12px] text-center py-6 text-[#8fa394]">
                {loading ? "Loading pending reviews..." : "No pending reviews."}
              </p>
            ) : (
              <div className="space-y-3">
                {pendingReviews.map((review, index) => (
                  <button
                    key={`${review.label}-${index}`}
                    type="button"
                    onClick={() => navigate("/staff/approvals")}
                    className="flex w-full items-center gap-2 text-left"
                  >
                    <span
                      className="w-6 flex-shrink-0 text-[10px] font-semibold"
                      style={{ color: BRAND }}
                    >
                      {review.type}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-[11.5px]"
                        style={{ color: "#3d4a41" }}
                      >
                        {review.label}
                      </span>
                      <span
                        className="block text-[10px]"
                        style={{ color: "#8fa394" }}
                      >
                        {review.time}
                      </span>
                    </span>
                    <Badge tone="amber" dot>
                      Pending
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
