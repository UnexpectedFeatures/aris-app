import { describe, expect, it } from "vitest";
import { getAutoConnectPort } from "@/services/useAuthenticator";
import type { PortInfo } from "@/data/types";

const port = (name: string, extra: Partial<PortInfo> = {}): PortInfo => ({
  name,
  kind: "usb",
  ...extra,
});

describe("authenticator auto-connect port selection", () => {
  it("uses the only USB serial port", () => {
    expect(getAutoConnectPort([port("COM3")])).toBe("COM3");
  });

  it("selects a uniquely identified authenticator among multiple USB ports", () => {
    expect(
      getAutoConnectPort([
        port("COM3", { product: "USB Serial" }),
        port("COM4", { manufacturer: "ARIS" }),
      ]),
    ).toBe("COM4");
  });

  it("does not guess when USB ports are ambiguous", () => {
    expect(getAutoConnectPort([port("COM3"), port("COM4")])).toBeNull();
  });

  it("ignores non-USB serial ports", () => {
    expect(getAutoConnectPort([{ name: "COM1", kind: "pci" }])).toBeNull();
  });
});
