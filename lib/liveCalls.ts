export const PATTERNS = {
  across: "Across", line: "Any Line", x: "X", corners: "Four Corners",
  border: "Black Hole (Outside Border)", blackout: "Blackout",
} as const;
export type Pattern = keyof typeof PATTERNS;
export const isPattern = (x:unknown): x is Pattern => typeof x==="string" && Object.hasOwn(PATTERNS,x);
export type RoundWin = {winners:{cardId:string;name?:string}[]};

export function recordRoundWin(previous:RoundWin[], winnerIds:string[], winnerNames:Record<string,string>):RoundWin[] {
  if(!winnerIds.length) return previous;
  return [...previous,{winners:[...new Set(winnerIds)].map(cardId=>({
    cardId,...(winnerNames[cardId]?{name:winnerNames[cardId]}:{}),
  }))}];
}

export type CallSnapshot = {
  enabled:boolean; called:string[]; revision:number; winnerIds:string[];
  endedAt?:number | null;
  retiredIds?:string[];
  bundleMode?:boolean; bundleLocked?:boolean; bundledCount?:number; bundleCardIds?:string[];
  roundWins?:RoundWin[];
  tieNotice?:string;
  pattern:Pattern; winnerNames?:Record<string,string>;
};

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

// Eligibility belongs to the card ID, never to the player's display name.
export function eligibleCards<T extends {id:string}>(cards:T[], retiredIds:string[], names?:Record<string,string>) {
  const retired=new Set(retiredIds);
  return cards.filter(card => !retired.has(card.id) && (!names || Object.hasOwn(names,card.id)));
}

export type StoredCard = {id: string; gridFlat: string[]; size: number};

function shapes(size:number, pattern:Pattern):number[][] {
  const row=Array.from({length:size},(_,i)=>i);
  const rows=row.map(r=>row.map(c=>r*size+c));
  const cols=row.map(c=>row.map(r=>r*size+c));
  const diag=row.map(i=>i*size+i);
  const anti=row.map(i=>i*size+size-1-i);
  if(pattern==="across") return rows;
  if(pattern==="line") return [...rows,...cols,diag,anti];
  if(pattern==="x") return [[...new Set([...diag,...anti])]];
  if(pattern==="corners") return [[0,size-1,size*(size-1),size*size-1]];
  if(pattern==="border") return [rows.flat().filter(i=>i<size || i>=size*(size-1) || i%size===0 || i%size===size-1)];
  return [rows.flat()];
}

// The earliest completing call wins, not the first phone to refresh.
export function firstPattern(cards:StoredCard[],called:string[],freeLabel:string,pattern:Pattern) {
  const order=new Map(called.map((label,index)=>[label,index]));
  const masks=new Map<number,number[][]>();
  let earliest=Infinity;
  let winnerIds:string[]=[];
  for(const {id,gridFlat,size} of cards){
    if(size<3 || size>5 || gridFlat.length!==size*size) continue;
    if(!masks.has(size)) masks.set(size,shapes(size,pattern));
    const center=size%2===1?Math.floor(gridFlat.length/2):-1;
    const required=masks.get(size)!;
    const finish=Math.min(...required.map(mask=>Math.max(...mask.map(i=>
      i===center&&gridFlat[i]===freeLabel ? -1 : order.get(gridFlat[i])??Infinity))));
    if(!Number.isFinite(finish)||finish<0||finish>earliest) continue;
    if(finish<earliest){earliest=finish;winnerIds=[];}
    winnerIds.push(id);
  }
  return {winnerIds,callCount:winnerIds.length?earliest+1:called.length};
}

export function firstBlackoutCards(cards:StoredCard[],called:string[],freeLabel:string) {
  return firstPattern(cards,called,freeLabel,"blackout").winnerIds;
}
