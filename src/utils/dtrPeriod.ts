export type DtrPeriod = "first-half" | "second-half";

export function matchesDtrPeriod(
  record: { periodStart?: string; period?: string },
  range: { startDate: string; periodLabel: string },
): boolean {
  if (record.periodStart) return record.periodStart === range.startDate;
  if (record.period === range.periodLabel) return true;
  const firstDate = record.period?.split(/\s+[–-]\s+/)[0];
  const expected = new Date(range.startDate + "T00:00:00Z").toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  return firstDate === expected;
}

export type DtrPeriodSelection = {
  month: string;
  period: DtrPeriod;
};

export function parseDtrPeriodSelection(
  periodLabel: string | undefined,
): DtrPeriodSelection | null {
  if (!periodLabel) return null;

  const match = /^([A-Za-z]+)\s+(\d{4})\s+\((1[–-]15|16[–-]end)\)$/i.exec(
    periodLabel.trim(),
  );
  if (!match) return null;

  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const monthIndex = months.findIndex(
    (month) => month.toLowerCase() === match[1].toLowerCase(),
  );
  const year = Number(match[2]);
  if (monthIndex < 0 || !Number.isInteger(year) || year < 1) return null;

  return {
    month: `${year}-${String(monthIndex + 1).padStart(2, "0")}`,
    period: match[3].startsWith("16") ? "second-half" : "first-half",
  };
}
