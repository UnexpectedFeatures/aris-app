export interface FingerprintRegistration {
  authenticator_tag: string;
  authenticator_fingerprint: string;
}

export function matchesFingerprintRegistration(
  match: unknown,
  deviceId: string,
  registration: FingerprintRegistration,
): boolean {
  if (deviceId.trim() !== registration.authenticator_tag.trim()) return false;
  if (!match || typeof match !== "object") return false;

  const result = match as { matched?: unknown; slot?: unknown };
  if (result.matched !== true) return false;

  const slot = result.slot;
  if (
    (typeof slot !== "number" || !Number.isInteger(slot) || slot < 0) &&
    (typeof slot !== "string" || !/^\d+$/.test(slot))
  ) {
    return false;
  }
  return String(slot) === registration.authenticator_fingerprint.trim();
}
