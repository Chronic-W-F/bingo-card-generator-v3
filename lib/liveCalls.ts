export type CallSnapshot = { enabled: boolean; called: string[]; revision: number };

export const hostKeyName = (packId: string) => `syndicate-nights:host-key:${packId}`;

export function validCalls(value: unknown, allowed: string[]): value is string[] {
  if (!Array.isArray(value) || value.length > allowed.length) return false;
  const pool = new Set(allowed);
  return new Set(value).size === value.length &&
    value.every(label => typeof label === "string" && pool.has(label));
}

export function sameCalls(a: string[], b: string[]) {
  return a.length === b.length && a.every((label, i) => label === b[i]);
}

export function cellHighlight(called: boolean, manual: boolean, free: boolean) {
  return called ? "called" : free || manual ? "marked" : "none";
}
