import { describe, expect, it } from "vitest";
import { matchesFingerprintRegistration } from "@/services/fingerprintValidation";

const registration = {
  authenticator_tag: "auth-00001",
  authenticator_fingerprint: "7",
};

describe("fingerprint user validation", () => {
  it("accepts only a match from the user's registered device and slot", () => {
    expect(
      matchesFingerprintRegistration(
        { matched: true, slot: 7 },
        "auth-00001",
        registration,
      ),
    ).toBe(true);
  });

  it("rejects another person's fingerprint slot", () => {
    expect(
      matchesFingerprintRegistration(
        { matched: true, slot: 8 },
        "auth-00001",
        registration,
      ),
    ).toBe(false);
  });

  it("rejects another authenticator and incomplete match responses", () => {
    expect(
      matchesFingerprintRegistration(
        { matched: true, slot: 7 },
        "auth-00002",
        registration,
      ),
    ).toBe(false);
    expect(
      matchesFingerprintRegistration(
        { matched: false, slot: 7 },
        "auth-00001",
        registration,
      ),
    ).toBe(false);
  });
});
