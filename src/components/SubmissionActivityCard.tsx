import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";
import { BRAND } from "@/config/navigation";

type ActivityProps = { loading: boolean } & (
  | { kind: "submissions"; months: { m: string; v: number }[] }
  | { kind: "reviews"; months: { month: string; approved: number; rejected: number }[] }
);

export default function SubmissionActivityCard(props: ActivityProps) {
  const months = props.kind === "submissions"
    ? props.months.map(({ m, v }) => ({ month: m, count: v, approved: 0, rejected: 0 }))
    : props.months.map((point) => ({ ...point, count: point.approved + point.rejected }));
  const total = months.reduce((sum, point) => sum + point.count, 0);
  const peak = months.reduce((best, point) => point.count > best.count ? point : best, months[0]);
  const hasActivity = total > 0;

  return (
    <Card className="flex min-w-0 flex-col">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[16px] font-semibold tracking-tight text-[#18291e]">Submission activity</h2>
        {months.length > 0 && (
          <span className="text-xs text-[#56695c]">
            {months[0].month}{months.length > 1 && ` – ${months[months.length - 1].month}`}
          </span>
        )}
      </header>
      {hasActivity ? (
        <>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
            <strong className="text-[30px] leading-none font-semibold tracking-tight tabular-nums text-[#173c26]">{total.toLocaleString()}</strong>
            <span className="text-xs text-[#56695c]">{props.kind === "reviews" ? "reviewed" : "submitted"}</span>
          </div>
          <div className="mt-4 h-36 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="#e3ebe5" strokeDasharray="3 4" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tickMargin={7} height={25} tick={{ fontSize: 11, fill: "#56695c" }} />
                <YAxis width={32} allowDecimals={false} tickCount={4} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#56695c" }} />
                <Tooltip cursor={{ fill: "#f0f5f1" }} contentStyle={{ borderRadius: 10, borderColor: "#dce7df", fontSize: 12 }} />
                {props.kind === "submissions" ? (
                  <Bar dataKey="count" name="Submitted" fill={BRAND} maxBarSize={32} radius={[4, 4, 0, 0]} />
                ) : (
                  <>
                    <Bar dataKey="approved" name="Approved" fill={BRAND} maxBarSize={20} radius={[3, 3, 0, 0]} />
                    <Bar dataKey="rejected" name="Rejected" fill="#bb6457" maxBarSize={20} radius={[3, 3, 0, 0]} />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-[#e7ede8] pt-3 text-xs text-[#56695c]">
            {props.kind === "reviews" ? (
              <>
                <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm" style={{ backgroundColor: BRAND }} />Approved</span>
                <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm bg-[#bb6457]" />Rejected</span>
              </>
            ) : (
              <>
                <span>Peak month <strong className="ml-1 text-[#233c2b]">{peak.month} · {peak.count}</strong></span>
                <span>Monthly average <strong className="ml-1 text-[#233c2b]">{Number((total / months.length).toFixed(1))}</strong></span>
              </>
            )}
          </div>
        </>
      ) : (
        <p role="status" className="mt-4 grid min-h-32 place-items-center rounded-xl bg-[#f6f9f6] px-4 text-center text-sm text-[#56695c]">
          {props.loading ? "Loading activity…" : props.kind === "reviews" ? "No approved or rejected submissions in the last six months." : "No submissions in this period."}
        </p>
      )}
    </Card>
  );
}
