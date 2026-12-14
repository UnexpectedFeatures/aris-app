import { describe, expect, it } from "vitest";
import { parseDtrPeriodSelection } from "@/utils/dtrPeriod";

describe("parseDtrPeriodSelection", () => {
  it("parses first- and second-half DTR period labels", () => {
    expect(parseDtrPeriodSelection("March 2026 (1–15)")).toEqual({
      month: "2026-03",
      period: "first-half",
    });
    expect(parseDtrPeriodSelection("March 2026 (16–end)")).toEqual({
      month: "2026-03",
      period: "second-half",
    });
  });

  it("rejects malformed or unknown periods", () => {
    expect(parseDtrPeriodSelection("March 2026")).toBeNull();
    expect(parseDtrPeriodSelection("NotAMonth 2026 (1–15)")).toBeNull();
  });
});
