export const MAX_CARDS_PER_PACK = 500;
export const PACK_HISTORY_KEY = "grower-bingo:packHistory:v1";

export type SavedGame = {
  id: string;
  title: string;
  count: number;
  createdAt: number;
};

export function parseCardQuantity(raw: unknown): number | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  if (!/^\d{1,3}$/.test(String(raw).trim())) return null;
  const value = Number(raw);
  return value >= 1 && value <= MAX_CARDS_PER_PACK ? value : null;
}

function isSavedGame(value: unknown): value is SavedGame {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<SavedGame>;
  return typeof entry.id === "string" && /^pack_[\w-]{1,100}$/.test(entry.id) &&
    typeof entry.title === "string" && Number.isInteger(entry.count) &&
    Number.isFinite(entry.createdAt);
}

export function recordSavedGames(raw: string | null, ...games: (SavedGame | null)[]): SavedGame[] {
  let existing: unknown;
  try { existing = JSON.parse(raw || "[]"); } catch {}
  const all = [...games.filter(isSavedGame), ...(Array.isArray(existing) ? existing.filter(isSavedGame) : [])];
  return [...new Map(all.reverse().map(game => [game.id, game])).values()]
    .sort((a,b) => b.createdAt - a.createdAt);
}

export function canCreateDifferentGame(currentId: string, confirmedId: string, phrase: string) {
  return !currentId || (currentId === confirmedId && phrase.trim().toUpperCase() === "NEW");
}
