export type CallSnapshot = { enabled: boolean; called: string[]; revision: number; winnerIds: string[] };

export const hostKeyName = (packId: string) => `grower-bingo:host-key:${packId}`;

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

type StoredCard = {id: string; gridFlat: string[]; size: number};

// Harvest Heroes uses blackout. The earliest completing call wins, not the first phone to refresh.
export function firstBlackoutCards(cards: StoredCard[], called: string[], freeLabel: string): string[] {
  const order = new Map(called.map((label, index) => [label, index]));
  let earliest = Infinity;
  let winners: string[] = [];
  for (const {id, gridFlat, size} of cards) {
    if (gridFlat.length !== size * size || size < 3) continue;
    let finish = -1;
    for (let i = 0; i < gridFlat.length; i++) {
      const label = gridFlat[i];
      if (size % 2 === 1 && i === Math.floor(gridFlat.length / 2) && label === freeLabel) continue;
      finish = Math.max(finish, order.get(label) ?? Infinity);
    }
    if (!Number.isFinite(finish) || finish < 0 || finish > earliest) continue;
    if (finish < earliest) { earliest = finish; winners = []; }
    winners.push(id);
  }
  return winners;
}
