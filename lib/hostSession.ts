export type CallerState = {
  packId: string;
  savedAt: number | null;
  pool: string[];
  remaining: string[];
  called: string[];
  lastBatch: string[];
};

export function validPackId(value: unknown): value is string {
  return typeof value === "string" && /^pack_syn_[a-zA-Z0-9_-]{1,100}$/.test(value) && value !== "pack_unknown";
}

export function readProgress(raw: string, packId: string): CallerState | null {
  try {
    const state = JSON.parse(raw);
    if (!state || state.packId !== packId || !validPackId(packId)) return null;
    const {pool, remaining, called, lastBatch} = state;
    const isList = (value: unknown) => Array.isArray(value) && value.length <= 10000 &&
      value.every(item => typeof item === "string" && item.trim().length > 0 && item.length <= 1000);
    if (![pool,remaining,called,lastBatch].every(isList) || pool.length < 24) return null;
    const allowed = new Set(pool);
    const deck = [...remaining,...called];
    if (allowed.size !== pool.length || deck.length !== pool.length ||
      new Set(deck).size !== pool.length || !deck.every(item => allowed.has(item))) return null;
    if (lastBatch.length > called.length ||
      !lastBatch.every((item: string,index: number) => item === called[called.length-lastBatch.length+index])) return null;
    return {...state, savedAt: Number.isFinite(state.savedAt) ? state.savedAt : null};
  } catch { return null; }
}
